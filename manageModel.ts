import Papa from 'papaparse';
import type {Bank, Workspace} from './accountModel';
import {ImportMappedRow, frequencies, isValidImportDate} from './statement';
import {parseLimit} from './advancedAnalytics';

export type Draft = ImportMappedRow & {
  notes?: string;
  template?: number;
  keep?: boolean;
  categoryId?: number;
};
export const fresh = (today: string): Draft => ({
  accountId: '',
  date: today,
  description: '',
  type: 'debit',
  amount: '',
  category: '',
  isRecurring: false,
  frequency: 'monthly',
  start: today,
  ignored: false,
});
const norm = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
function key(date: string, description: string, delta: number) {
  return JSON.stringify([date, norm(description), delta]);
}
export function preview(
  bank: Bank,
  rows: Draft[],
  catalog: NonNullable<Workspace['catalog']>,
) {
  const known = new Set(bank.activity.map(r => key(r[1], r[3], r[4])));
  let net = 0,
    historical = 0,
    blocked = 0,
    duplicates = 0;
  const checked = rows.map(r => {
    const paise = parseLimit(r.amount);
    const amount = (paise ?? 0) * (r.type === 'debit' ? -1 : 1);
    const description = r.description.trim();
    const matches = catalog.filter(c =>
      r.categoryId !== undefined
        ? c[0] === r.categoryId
        : norm(c[1]) === norm(r.category || 'Uncategorized'),
    );
    const category = matches.length === 1 ? matches[0] : undefined;
    const error = !isValidImportDate(r.date)
      ? 'Check date'
      : !description || description.length > 200
      ? 'Check description'
      : !paise
      ? 'Check positive amount (up to two decimals)'
      : !r.type
      ? 'Choose credit or debit'
      : !category
      ? 'Choose an active category'
      : r.isRecurring &&
        (!frequencies.includes(r.frequency) || !isValidImportDate(r.start))
      ? 'Check recurring schedule'
      : '';
    const identity = key(r.date, description, amount);
    const duplicate = known.has(identity);
    if (duplicate && !r.ignored) {
      duplicates++;
    }
    const past = r.date + 'T23:59:59' <= bank.baselineAt;
    const include = !r.ignored && (!duplicate || !!r.keep);
    if (include && error) {
      blocked++;
    }
    if (include && !error) {
      known.add(identity);
      if (past) {
        historical++;
      } else {
        net += amount;
      }
    }
    return {
      error,
      duplicate,
      past,
      include,
      amount,
      payload: {
        date: r.date,
        description,
        paise,
        type: r.type.toUpperCase(),
        categoryId: category?.[0],
        category: category?.[1],
        notes: r.notes?.trim() || undefined,
        frequency: r.isRecurring ? r.frequency : undefined,
        start: r.isRecurring ? r.start : undefined,
        template: r.template,
      },
    };
  });
  const selected = checked
    .filter(c => c.include && !c.error)
    .map(c => c.payload);
  return {checked, selected, blocked, historical, duplicates, net};
}
export function reviewedCsv(result: ReturnType<typeof preview>) {
  return Papa.unparse(
    result.selected.map(r => ({
      date: r.date,
      Transaction: r.description,
      Type: r.type,
      Amount: ((r.paise ?? 0) / 100).toFixed(2),
      Category: r.category,
      isRecurring: !!r.frequency,
      recurringFrequency: r.frequency,
      firstRecurringDate: r.start,
    })),
    {escapeFormulae: true},
  );
}
