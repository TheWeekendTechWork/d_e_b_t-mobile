import type {Bank} from './accountModel';
import {Day, series, span, shift} from './analytics';
import {rules} from './merchantRules';
import {localBrief} from './advancedAnalytics';

export const purposes = [
  'Expenditure',
  'Investment',
  'Internal transfer',
  'Debt repayment',
  'Needs review',
];
export const palette = ['#146B44', '#4165A4', '#7251A0', '#AE5022', '#737C76'];
export function transactions(accounts: Bank[]) {
  return accounts
    .flatMap(a =>
      a.activity.map(
        ([id, date, at, description, amount, categoryId, category, kind]) => ({
          id,
          date,
          at,
          description,
          amount,
          categoryId,
          category: category || 'Uncategorized',
          kind,
          account: a.name,
          accountId: a.id,
        }),
      ),
    )
    .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
}
export type Entries = ReturnType<typeof transactions>;
export function totals(items: Entries) {
  let incoming = 0,
    outgoing = 0;
  for (const t of items) {
    incoming += Math.max(t.amount, 0);
    outgoing += Math.max(-t.amount, 0);
  }
  return {incoming, outgoing, net: incoming - outgoing, count: items.length};
}
export function grouped(items: Entries, by: (t: Entries[number]) => string) {
  const map = new Map<string, Entries>();
  for (const item of items) {
    const name = by(item);
    const group = map.get(name) ?? [];
    group.push(item);
    map.set(name, group);
  }
  return [...map]
    .map(([name, rows]) => ({name, rows, amount: totals(rows).outgoing}))
    .sort((a, b) => b.amount - a.amount);
}
export function analyze(
  all: Entries,
  first: string,
  last: string,
  compare: boolean,
) {
  const rows = all.filter(t => t.date >= first && t.date <= last);
  const {incoming, outgoing, net} = totals(rows);
  const debits = rows.filter(t => t.amount < 0);
  const breakdown = purposes.map((name, i) => ({
    name,
    color: palette[i],
    amount: totals(debits.filter(t => t.kind === name)).outgoing,
  }));
  const map = new Map<string, Day>();
  for (const t of rows) {
    const day = map.get(t.date) ?? {
      date: t.date,
      count: 0,
      incoming: 0,
      outgoing: 0,
      expense: 0,
    };
    day.incoming += Math.max(t.amount, 0);
    day.outgoing += Math.max(-t.amount, 0);
    day.count++;
    if (t.kind === 'Expenditure') {
      day.expense = (day.expense ?? 0) - t.amount;
    }
    map.set(t.date, day);
  }
  const days = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  const peak = days.reduce<Day | undefined>(
    (best, d) => (!best || d.outgoing > best.outgoing ? d : best),
    undefined,
  );
  const length = span(first, last);
  const prior =
    compare && span('0001-01-01', first) > length ? shift(first, -length) : '';
  const previous = prior
    ? all.filter(t => t.date >= prior && t.date < first)
    : [];
  const [expense, investment, transfers, debt, review] = breakdown.map(
    g => g.amount,
  );
  const brief = localBrief({
    incoming,
    outgoing,
    expense,
    investment,
    transfers,
    debt,
    review,
    peak: peak?.outgoing ?? 0,
  });
  return {
    rows,
    first,
    last,
    incoming,
    outgoing,
    net,
    days,
    map,
    peak,
    length,
    prior,
    previous,
    debits,
    breakdown,
    brief,
    ...series(days, first, last),
  };
}
export type Summary = ReturnType<typeof analyze>;
export function merchant(raw: string) {
  let text = raw
    .toLowerCase()
    .trim()
    .replace(/^nach-.*?-(dr|cr)-/, '');
  if (/^(upi|imps|neft|rtgs|pos|nach|ecs|ach)\b/.test(text)) {
    const parts = text.split(/[/|:-]+/);
    if (parts.length > 1) {
      text =
        parts
          .slice(1)
          .find(
            p =>
              /[a-z]/.test(p) &&
              !['dr', 'cr', 'upi', 'payment', 'transfer'].includes(p.trim()) &&
              !/\d{5}/.test(p),
          ) ?? '';
    }
  }
  text = text
    .replace(/^(upi|pos|nach|imps|neft|rtgs)\s+/, '')
    .replace(/@\w+/g, ' ')
    .split(/[^a-z0-9_\u0080-\uffff]+/)
    .filter(w => w && !/\d{5}/.test(w))
    .join(' ')
    .replace(/ (pvt ltd|private limited|limited|ltd)$/, '');
  return !text ||
    ['payment', 'transfer', 'upi', 'nach', 'debit', 'pos'].includes(text)
    ? 'Unknown payee'
    : text.replace(/\b[a-z]/g, c => c.toUpperCase());
}
function median(nums: number[]) {
  const x = [...nums].sort((a, b) => a - b);
  return (x[Math.floor(x.length / 2)] + x[Math.floor((x.length - 1) / 2)]) / 2;
}
function cadence(items: Entries) {
  if (items.length < 3) {
    return;
  }
  const [a, b, c] = items.slice(-3);
  const amounts = [a, b, c].map(t => -t.amount);
  if (Math.max(...amounts) > 1.1 * Math.min(...amounts)) {
    return;
  }
  const gaps = [span(a.date, b.date) - 1, span(b.date, c.date) - 1];
  const intervals: [string, number, number][] = [
    ['Weekly', 6, 8],
    ['Fortnightly', 13, 15],
    ['Monthly', 26, 33],
    ['Quarterly', 87, 94],
  ];
  return intervals.find(([, lo, hi]) =>
    gaps.every(g => g >= lo && g <= hi),
  )?.[0];
}
export function signals(
  all: Entries,
  first: string,
  last: string,
  active: Set<string>,
) {
  const since = shift(first, -Math.min(190, span('0001-01-01', first) - 1));
  const history = new Map<number, number[]>(),
    payments = new Map<string, Entries>(),
    known = new Map<string, string[]>();
  const pending: Entries = [],
    anomalies: {item: Entries[number]; baseline: number}[] = [],
    spending: Entries = [];
  const key = (t: Entries[number]) =>
    t.accountId + '/' + merchant(t.description);
  for (const t of all
    .filter(x => x.amount < 0 && x.date >= since && x.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    const name = merchant(t.description),
      id = key(t);
    if (
      name !== 'Unknown payee' &&
      active.has(t.category) &&
      !['Uncategorized', 'Other', 'Bank Transfer'].includes(t.category)
    ) {
      const labels = known.get(id) ?? [];
      labels.push(t.category);
      known.set(id, labels);
    }
    if (!['Expenditure', 'Needs review'].includes(t.kind)) {
      continue;
    }
    if (name !== 'Unknown payee') {
      const list = payments.get(id) ?? [];
      list.push(t);
      payments.set(id, list);
    }
    const sample = history.get(t.accountId) ?? [];
    if (t.date >= first) {
      spending.push(t);
      if (t.category === 'Uncategorized') {
        pending.push(t);
      }
      if (sample.length >= 8) {
        const baseline = median(sample),
          mad = median(sample.map(n => Math.abs(n - baseline)));
        if (-t.amount > Math.max(3 * baseline, baseline + 6 * mad)) {
          anomalies.push({item: t, baseline});
        }
      }
    }
    sample.push(-t.amount);
    if (sample.length > 20) {
      sample.shift();
    }
    history.set(t.accountId, sample);
  }
  const suggestions = pending
    .flatMap(item => {
      const labels = known.get(key(item)) ?? [];
      const text = ' ' + merchant(item.description).toLowerCase() + ' ';
      const matches = Object.entries(rules).filter(([, terms]) =>
        terms.some(word => text.includes(' ' + word + ' ')),
      );
      const category =
        labels.length >= 2 && new Set(labels).size === 1
          ? labels[0]
          : !labels.length && matches.length === 1
          ? matches[0][0]
          : '';
      return active.has(category)
        ? [
            {
              item,
              category,
              reason: labels.length
                ? labels.length + ' matching debits'
                : 'Merchant keyword',
            },
          ]
        : [];
    })
    .sort((a, b) => a.item.amount - b.item.amount)
    .slice(0, 50);
  const recurring = [...payments.values()].flatMap(items => {
    const interval = cadence(items),
      item = items[items.length - 1];
    return interval && item.date >= first ? [{interval, item, items}] : [];
  });
  return {
    merchants: grouped(spending, t => merchant(t.description)).slice(0, 10),
    suggestions,
    recurring,
    uncategorized: pending.length,
    anomalies: anomalies
      .sort((a, b) => a.item.amount - b.item.amount)
      .slice(0, 20),
  };
}
