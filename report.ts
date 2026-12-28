import {series, shift, span, startFor} from './analytics';
import type {Account} from './Dashboard';

export type Row = [
  id: number,
  date: string,
  at: string,
  description: string,
  amount: number,
  categoryId: number | null,
  category: string | null,
  kind: string,
  recurring?: number,
];
export const periods = [
  '7D',
  '30D',
  'This month',
  '90D',
  '6M',
  '1Y',
  'All time',
  'Custom',
];
export const measures = ['Income', 'Expenditure', 'Investment'];
export function range(period: string, today: string, from: string, to: string) {
  const end = period === 'Custom' ? to : today;
  const start =
    period === 'Custom'
      ? from
      : period === 'All time'
      ? ''
      : period === 'This month'
      ? today.slice(0, 7) + '-01'
      : startFor(period.toLowerCase(), today);
  const valid = (v: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    v >= '0001-01-01' &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().startsWith(v);
  return {
    start,
    end,
    invalid:
      period === 'Custom' &&
      (!valid(start) || !valid(end) || start > end || end > today),
  };
}
export function report(
  accounts: Account[],
  start: string,
  end: string,
  today: string,
) {
  const prior =
    start && span('0001-01-01', start) > span(start, end)
      ? shift(start, -span(start, end))
      : '';
  const until = shift(today, 30);
  const daily = new Map<string, number>();
  let opening = 0,
    base = 0,
    review = 0;
  const month = new Map<string, number>();
  const all = accounts
    .flatMap(a =>
      (a.activity ?? []).map(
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
  const rows = all.filter(t => t.date >= start && t.date <= end);
  const previous = prior
    ? all.filter(t => t.date >= prior && t.date < start)
    : [];
  const scoped = accounts.map(a => {
    const items = rows.filter(t => t.accountId === a.id);
    let incoming = 0,
      outgoing = 0;
    for (const t of items) {
      if (t.amount > 0) {
        incoming += t.amount;
      } else {
        outgoing -= t.amount;
      }
      daily.set(t.date, (daily.get(t.date) ?? 0) + t.amount);
    }
    opening += a.balance;
    base += a.balance;
    return {
      ...a,
      incoming,
      outgoing,
      entries: items.length,
      recent: items.slice(0, 5),
    };
  });
  for (const t of all) {
    if (t.date >= start) {
      opening -= t.amount;
    }
    if (t.date > until) {
      base -= t.amount;
    }
    if (t.date.slice(0, 7) === end.slice(0, 7)) {
      if (t.kind === 'Needs review') {
        review -= t.amount;
      }
      if (t.kind === 'Expenditure') {
        month.set(t.category, (month.get(t.category) ?? 0) - t.amount);
      }
    }
  }
  const days = [...daily]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, net]) => ({
      date,
      incoming: Math.max(net, 0),
      outgoing: Math.max(-net, 0),
      count: 1,
    }));
  const {unit, buckets} = series(days, start || days[0]?.date || end, end);
  const points = buckets.map(b => ({...b, balance: opening + b.net}));
  const metrics = measures.map(kind => {
    const current = rows.filter(t => t.kind === kind);
    const before = previous.filter(t => t.kind === kind);
    const sum = (items: typeof rows) =>
      items.reduce((n, t) => n + Math.abs(t.amount), 0);
    const groups = new Map<number | null, typeof rows>();
    for (const item of current) {
      const group = groups.get(item.categoryId) ?? [];
      group.push(item);
      groups.set(item.categoryId, group);
    }
    return {
      kind,
      current,
      before,
      total: sum(current),
      prior: sum(before),
      groups: [...groups.values()]
        .map(items => ({items, name: items[0].category, total: sum(items)}))
        .sort((a, b) => b.total - a.total),
    };
  });
  return {
    scoped,
    rows,
    metrics,
    prior,
    unit,
    points,
    opening,
    base,
    until,
    review,
    month: [...month].sort((a, b) => b[1] - a[1]),
  };
}
export type Report = ReturnType<typeof report>;
