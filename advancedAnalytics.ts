import {shift, span, type Day} from './analytics';
import {money} from './ledger';

export const rupees = (paise: number) => money(String(paise / 100));

export function parseLimit(value: string) {
  const parts = value.trim().split('.');
  if (parts.length > 2 || !/^\d{1,10}$/.test(parts[0])) {
    return null;
  }
  if (parts.length === 2 && !/^\d{1,2}$/.test(parts[1])) {
    return null;
  }
  const [whole, fraction = ''] = parts;
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return amount > 0 ? amount : null;
}

// Use only complete trailing weeks within the selected range. Every forecast
// weekday therefore has the same sample size and missing days count as zero.
export function project(
  days: Day[],
  first: string,
  last: string,
  horizon: number,
) {
  if (!days.length || last > '9999-11-30') {
    return null;
  }
  const weeks = Math.min(8, Math.floor(span(first, last) / 7));
  if (weeks < 2) {
    return null;
  }
  const start = shift(last, 1 - weeks * 7);
  const sample = days.filter(d => d.date >= start && d.date <= last);
  if (
    sample.length < 4 ||
    span(sample[0].date, sample[sample.length - 1].date) < 8 ||
    span(sample[sample.length - 1].date, last) > 7
  ) {
    return null;
  }
  const weekdays = Array.from({length: 7}, () => ({incoming: 0, outgoing: 0}));
  for (const d of sample) {
    const bucket = weekdays[new Date(d.date).getUTCDay()];
    bucket.incoming += d.incoming;
    bucket.outgoing += d.outgoing;
  }
  let credits = 0,
    debits = 0;
  const points = Array.from({length: horizon}, (_, i) => {
    const date = shift(last, i + 1);
    const bucket = weekdays[new Date(date).getUTCDay()];
    credits += bucket.incoming;
    debits += bucket.outgoing;
    const incoming = Math.round(credits / weeks);
    const outgoing = Math.round(debits / weeks);
    return {date, incoming, outgoing, net: incoming - outgoing};
  });
  return {
    weeks,
    start,
    active: sample.length,
    points,
    final: points[horizon - 1],
  };
}

export interface Flow {
  name: string;
  amount: number;
  color: string;
}

// Left and right must conserve mass. The balancing entry is movement,
// never inferred borrowing, income or savings.
export function sankey(incoming: number, breakdown: Flow[]) {
  const outgoing = breakdown.reduce((s, g) => s + g.amount, 0);
  const total = Math.max(incoming, outgoing);
  const left = [
    {name: 'Credits', amount: incoming, color: '#177d57'},
    {name: 'Net outflow', amount: outgoing - incoming, color: '#bc5937'},
  ].filter(g => g.amount > 0);
  const right = [
    ...breakdown,
    {name: 'Net inflow', amount: incoming - outgoing, color: '#188879'},
  ].filter(g => g.amount > 0);
  function layout(groups: Flow[]) {
    let offset = 0;
    return groups.map((g, i) => {
      const height = (180 * g.amount) / total;
      const center = 100 + offset;
      const edge = center + (i - (groups.length - 1) / 2) * 38;
      offset += height;
      return {...g, height, center, edge};
    });
  }
  return {left: layout(left), right: layout(right), total};
}

export interface SummaryInputs {
  incoming: number;
  outgoing: number;
  expense: number;
  review: number;
  investment: number;
  transfers: number;
  debt: number;
  peak: number;
}

// Extractive TextRank: vote between related facts, then select distinct
// topics. All monetary values come verbatim from the ledger calculations.
export function localBrief(s: SummaryInputs) {
  const net = s.incoming - s.outgoing;
  const lead =
    net === 0
      ? 'Credits and debits were equal.'
      : 'Cash flow was ' +
        (net > 0 ? 'positive' : 'negative') +
        ' by ' +
        rupees(Math.abs(net)) +
        '.';
  const facts = [
    [
      s.expense,
      'Classified expenditure was ' + rupees(s.expense) + '.',
      'outflow classified spending',
    ],
    [
      s.review,
      'Debits totaling ' +
        rupees(s.review) +
        ' still need review, so expenditure is incomplete.',
      'outflow spending review',
    ],
    [
      s.investment,
      'Investment contributions accounted for ' + rupees(s.investment) + '.',
      'outflow classified investment',
    ],
    [
      s.debt,
      'Debt repayments totaled ' + rupees(s.debt) + '.',
      'outflow classified repayments',
    ],
    [
      s.transfers,
      'Internal transfers moved ' +
        rupees(s.transfers) +
        ' out of the selected accounts.',
      'outflow classified transfers',
    ],
    [
      s.peak,
      'The largest single day of debits was ' + rupees(s.peak) + '.',
      'outflow peak',
    ],
  ] as const;
  const nodes = facts.filter(([amount]) => amount > 0);
  if (!nodes.length) {
    return lead + ' No debits were recorded.';
  }
  const weights = nodes.map(([, , words], i) =>
    nodes.map(([, , other], j) =>
      i === j
        ? 0
        : words.split(' ').filter(w => other.split(' ').includes(w)).length,
    ),
  );
  const sums = weights.map(row => row.reduce((a, b) => a + b, 0));
  const prior = nodes.map(
    ([amount]) => amount / nodes.reduce((a, n) => a + n[0], 0),
  );
  let scores = prior;
  for (let step = 0; step < 20; step++) {
    scores = prior.map(
      (p, i) =>
        0.4 * p +
        0.6 *
          scores.reduce(
            (a, v, j) => a + (v * weights[j][i]) / (sums[j] || 1),
            0,
          ),
    );
  }
  const ranked = nodes.map((node, i) => ({
    text: node[1],
    score: scores[i] + (node[2].includes('review') ? 1 : 0),
  }));
  return [
    lead,
    ...ranked
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(n => n.text),
  ].join(' ');
}
