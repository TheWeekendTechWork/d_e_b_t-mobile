// Same local examples and similarity thresholds as the desktop header classifier.
import type {ColumnMapping, CanonicalFieldKey} from './statement';
const examples = {
  date: 'posting date|booked on|booking dt|entry date|operation date|posted on|txn dt|transaction timestamp',
  transaction:
    'narrative|memo|payment details|merchant name|transaction remarks|payment narrative|description|payee|statement particulars',
  type: 'direction|entry type|debit credit indicator|dr cr flag|transaction nature|flow direction',
  amount:
    'transaction value|payment amount|amount in rupees|entry amount|txn value|local currency amount',
  balance:
    'running balance|closing bal|ledger balance|balance after transaction|available balance',
  debit:
    'money out|withdrawal value|paid out|outgoing amount|debit amount|funds withdrawn',
  credit:
    'money in|deposit value|paid in|incoming amount|credit amount|funds received',
  ignore:
    'value date|account number|reference number|cheque number|branch|opening balance|transaction id',
} as const;
type Label = keyof typeof examples;
function features(text: string) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .slice(0, 64);
  const padded = ' ' + words + ' ';
  const tokens = new Set(words.split(' ').filter(Boolean));
  for (let i = 0; i < padded.length - 2; i++) {
    tokens.add(padded.slice(i, i + 3));
  }
  return tokens;
}
const samples = (Object.keys(examples) as Label[]).flatMap(field =>
  examples[field]
    .split('|')
    .map(example => ({field, tokens: features(example)})),
);
const counts = new Map<string, number>();
samples.forEach(({tokens}) =>
  tokens.forEach(t => counts.set(t, (counts.get(t) ?? 0) + 1)),
);
function vector(tokens: Set<string>) {
  const weights = new Map<string, number>();
  let length = 0;
  for (const token of tokens) {
    const weight =
      1 + Math.log((samples.length + 1) / ((counts.get(token) ?? 0) + 1));
    weights.set(token, weight);
    length += weight * weight;
  }
  weights.forEach((w, k) => weights.set(k, w / Math.sqrt(length)));
  return weights;
}
const model = samples.map(({field, tokens}) => ({
  field,
  weights: vector(tokens),
}));
export function suggestMore(columns: string[], mapping: ColumnMapping) {
  const next = {...mapping};
  const candidates = columns.flatMap(column => {
    const query = vector(features(column));
    const scores = new Map<Label, number>();
    for (const {field, weights} of model) {
      let score = 0;
      query.forEach((w, k) => {
        score += w * (weights.get(k) ?? 0);
      });
      scores.set(field, Math.max(scores.get(field) ?? 0, score));
    }
    const [[field, score], [, second]] = Array.from(scores).sort(
      (a, b) => b[1] - a[1],
    );
    return field !== 'ignore' && score >= 0.46 && score - second >= 0.12
      ? [{field: field as CanonicalFieldKey, score, column}]
      : [];
  });
  const applied: string[] = [];
  for (const {field, column, score} of candidates.sort(
    (a, b) => b.score - a.score,
  )) {
    if (next[field] || Object.values(next).includes(column)) {
      continue;
    }
    if (['debit', 'credit'].includes(field) && (next.type || next.amount)) {
      continue;
    }
    if (['type', 'amount'].includes(field) && (next.debit || next.credit)) {
      continue;
    }
    next[field] = column;
    applied.push(field + ' ' + Math.round(score * 100) + '%');
  }
  return {next, applied};
}
