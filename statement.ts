// Adapted from the desktop statement mapper for local Android documents.
import Papa from 'papaparse';
import type * as Excel from 'xlsx';
export type ImportFileType = 'csv' | 'xlsx' | 'xls' | 'pdf';

export interface ParsedImportData {
  columns: string[];
  rows: string[][];
  fileName: string;
  fileType: ImportFileType;
}

export type CanonicalFieldKey =
  | 'date'
  | 'transaction'
  | 'type'
  | 'amount'
  | 'balance'
  | 'debit'
  | 'credit'
  | 'category'
  | 'recurring'
  | 'frequency'
  | 'start';

export interface CanonicalFieldDef {
  key: CanonicalFieldKey;
  label: string;
  required: boolean;
}

export const CANONICAL_FIELDS: CanonicalFieldDef[] = [
  {key: 'date', label: 'Date', required: true},
  {key: 'transaction', label: 'Transaction', required: true},
  {key: 'type', label: 'Type', required: true},
  {key: 'amount', label: 'Amount', required: true},
  {key: 'debit', label: 'Debit column', required: false},
  {key: 'credit', label: 'Credit column', required: false},
  {key: 'balance', label: 'Running balance', required: false},
  {key: 'category', label: 'Category', required: false},
  {key: 'frequency', label: 'Frequency', required: false},
  {key: 'start', label: 'First recurring date', required: false},
  {key: 'recurring', label: 'Recurring', required: false},
];

export type ColumnMapping = Record<CanonicalFieldKey, string>;

export function createEmptyMapping(): ColumnMapping {
  return {
    date: '',
    transaction: '',
    type: '',
    amount: '',
    balance: '',
    debit: '',
    credit: '',
    category: '',
    recurring: '',
    frequency: '',
    start: '',
  };
}

export interface ImportMappedRow {
  accountId: string;
  date: string;
  description: string;
  type: 'credit' | 'debit' | '';
  amount: string;
  category: string;
  isRecurring: boolean;
  frequency: string;
  start: string;
  /** When true, row is excluded from import submission. */
  ignored: boolean;
}

function cellToDisplayString(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value);
}

function makeUniqueColumnNames(labels: string[]): string[] {
  const seen = new Map<string, number>();
  return labels.map((label, index) => {
    const base = label.trim() || `Column ${index + 1}`;
    const key = base.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) {
      return base;
    }
    return `${base} (${count + 1})`;
  });
}

const CSV_HEADER_KEYWORDS = [
  'transaction date',
  'value date',
  'description',
  'particulars',
  'narration',
  'amount',
  'debit',
  'credit',
  'dr / cr',
  'dr/cr',
  'balance',
  'reference',
  'ref no',
  'sl. no.',
  'serial',
  'withdrawal',
  'deposit',
  'chq',
  'type',
  'date',
];

function scoreCsvHeaderRow(cells: unknown[]): number {
  let score = 0;
  for (const cell of cells) {
    const normalized = cellToDisplayString(cell).trim().toLowerCase();
    if (!normalized) {
      continue;
    }
    for (const keyword of CSV_HEADER_KEYWORDS) {
      if (normalized.includes(keyword)) {
        score += 1;
        break;
      }
    }
  }
  return score;
}

/** Bank exports often include preamble rows before the real column header. */
export function findCsvHeaderRowIndex(matrix: unknown[][]): number {
  let bestIndex = 0;
  let bestScore = 0;
  const searchLimit = Math.min(matrix.length, 60);

  for (let index = 0; index < searchLimit; index += 1) {
    const row = matrix[index] ?? [];
    const score = scoreCsvHeaderRow(row);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  return bestScore >= 3 ? bestIndex : 0;
}

function isLikelyCsvFooterRow(row: unknown[]): boolean {
  const first = cellToDisplayString(row[0]).trim().toLowerCase();
  if (!first) {
    return false;
  }
  return (
    first.startsWith('closing balance') ||
    first.startsWith('important note') ||
    first.startsWith('the transaction date') ||
    first.startsWith('the number of transactions') ||
    first.startsWith('csv statement') ||
    first.startsWith('you may call') ||
    first.startsWith('write to us')
  );
}

function matrixToImportData(
  matrix: unknown[][],
  fileName: string,
  fileType: ImportFileType,
): ParsedImportData {
  if (matrix.length > 2001 || matrix.some(r => r.length > 100)) {
    throw new Error('Use up to 2000 rows and 100 columns.');
  }
  if (matrix.length === 0) {
    throw new Error('The file has no rows to import.');
  }

  const headerIndex = findCsvHeaderRowIndex(matrix);
  const headerRow = matrix[headerIndex] ?? [];
  const width = Math.max(
    headerRow.length,
    ...matrix.slice(headerIndex + 1).map(row => row.length),
  );

  const columns = makeUniqueColumnNames(
    Array.from({length: width}, (_, index) => {
      const label = cellToDisplayString(headerRow[index]).trim();
      return label || `Column ${index + 1}`;
    }),
  );

  const rows = matrix
    .slice(headerIndex + 1)
    .filter(row => !isLikelyCsvFooterRow(row))
    .filter(row =>
      row.some(cell => cellToDisplayString(cell).trim().length > 0),
    )
    .map(row => columns.map((_, index) => cellToDisplayString(row[index])));

  if (columns.length === 0) {
    throw new Error('The file has no column headers.');
  }

  return normalizeStatement({columns, rows, fileName, fileType});
}

function header(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function suggestMapping(columns: string[]): ColumnMapping {
  const find = (pattern: RegExp) =>
    columns.find(c => pattern.test(header(c))) ?? '';
  return {
    date: find(
      /^(transactiondate(time)?|txndate(time)?|trandate|transdate|date|postingdate)$/,
    ),
    transaction: find(
      /^(transaction|description|narration|particulars|transaction(particulars|details|description)|remarks|details)$/,
    ),
    amount: find(/^(transaction)?(amount|amt)(inr|rs)?$/),
    type: find(
      /^(drcr|crdr|type|transactiontype|debitcredit|creditdebit|drcrindicator)$/,
    ),
    balance: find(/^(closing|running|ledger)?bal(ance)?(inr|rs)?$/),
    debit: '',
    credit: '',
    category: find(/^category$/),
    recurring: find(/^(is)?recurring$/),
    frequency: find(/^recurringfrequency$/),
    start: find(/^(firstrecurringdate|recurringstartdate)$/),
  };
}

function normalizeStatement(data: ParsedImportData): ParsedImportData {
  const {columns} = data;
  const mapping = suggestMapping(columns);

  const date = columns.indexOf(mapping.date);
  const debit = columns.findIndex(c =>
    /^(withdrawals?|debit|dr)(amt|amount)?(inr|rs)?$/.test(header(c)),
  );
  const credit = columns.findIndex(c =>
    /^(deposits?|credit|cr)(amt|amount)?(inr|rs)?$/.test(header(c)),
  );
  const split = debit >= 0 && credit >= 0 && !(mapping.type && mapping.amount);
  const amount = columns.indexOf(mapping.amount);
  const suffix = /\(?(dr|cr)\)?\s*$/i;
  const combined =
    !split &&
    !mapping.type &&
    amount >= 0 &&
    data.rows.some(row => suffix.test(row[amount]));
  const rows: string[][] = [];
  for (const row of data.rows) {
    const first = row.find(c => c.trim())?.trim() ?? '';
    if (/^(statement summary|grand total|end of statement)/i.test(first)) {
      break;
    }
    if (
      /^opening balance/i.test(first) ||
      /^[*=-]+$/.test(first) ||
      (date >= 0 && header(row[date]) === header(mapping.date))
    ) {
      continue;
    }
    if (split) {
      const present = (value: string) =>
        value.trim() !== '-' && Number(value.trim().replace(/,/g, '')) !== 0;
      const dr = present(row[debit]),
        cr = present(row[credit]);
      // Ambiguous rows must be corrected or ignored in the review grid.
      row.unshift(
        dr === cr ? '' : dr ? 'Debit' : 'Credit',
        dr === cr ? '' : row[dr ? debit : credit],
      );
    }
    if (combined) {
      const direction = row[amount].match(suffix)?.[1] ?? '';
      row[amount] = row[amount].replace(suffix, '').trim();
      row.unshift(direction);
    }
    rows.push(row);
  }
  if (combined) {
    columns.unshift('Type');
  }
  if (split) {
    // Keep manual mapping unambiguous when a bank includes a redundant total.
    for (const name of ['Type', 'Amount']) {
      const index = columns.indexOf(name);
      if (index >= 0) {
        columns[index] = 'Original ' + name;
      }
    }
    columns.unshift('Type', 'Amount');
  }
  if (!rows.length) {
    throw new Error('No statement transactions found.');
  }
  return {...data, rows};
}

export function parseCsv(text: string) {
  const delimiter = [',', ';', '\t'].sort(
    (a, b) =>
      Math.max(...text.split(/\r?\n/, 60).map(line => line.split(b).length)) -
      Math.max(...text.split(/\r?\n/, 60).map(line => line.split(a).length)),
  )[0];
  const result = Papa.parse<string[]>(text, {
    delimiter,
    skipEmptyLines: 'greedy',
  });
  if (result.errors.length) {
    throw new Error('Malformed CSV. Check the quotes and separators.');
  }
  return matrixToImportData(result.data, 'statement.csv', 'csv');
}

export function getMissingRequiredMappings(
  mapping: ColumnMapping,
): CanonicalFieldDef[] {
  if (mapping.debit || mapping.credit) {
    return CANONICAL_FIELDS.filter(
      ({key}) =>
        ['date', 'transaction', 'debit', 'credit'].includes(key) &&
        !mapping[key],
    );
  }
  return CANONICAL_FIELDS.filter(
    field => field.required && mapping[field.key].length === 0,
  );
}

export function getDuplicateMappings(mapping: ColumnMapping): string[] {
  const seen = new Map<string, CanonicalFieldKey[]>();
  for (const field of CANONICAL_FIELDS) {
    const column = mapping[field.key];
    if (!column) {
      continue;
    }
    const existing = seen.get(column) ?? [];
    existing.push(field.key);
    seen.set(column, existing);
  }
  return [...seen.entries()]
    .filter(([, fields]) => fields.length > 1)
    .map(([column]) => column);
}

export function mappingIsValid(mapping: ColumnMapping): boolean {
  return (
    getMissingRequiredMappings(mapping).length === 0 &&
    getDuplicateMappings(mapping).length === 0
  );
}

export function mappingValidationMessage(mapping: ColumnMapping): string {
  const missing = getMissingRequiredMappings(mapping);
  if (missing.length > 0) {
    return `Map required fields: ${missing
      .map(field => field.label)
      .join(', ')}.`;
  }

  const duplicates = getDuplicateMappings(mapping);
  if (duplicates.length > 0) {
    return `Each source column can map to only one field. Duplicate: ${duplicates.join(
      ', ',
    )}.`;
  }

  return '';
}

function isValidCalendarDate(
  year: string,
  month: string,
  day: string,
): boolean {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return false;
  }
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
}

/** Normalize common import date formats to ISO `YYYY-MM-DD`. */
export function normalizeImportDate(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  const named = trimmed.match(
    /^(\d{1,2})[- /]([a-z]{3})[- /](\d{2}|\d{4})(?:\s|$)/i,
  );
  if (named) {
    const month =
      'jan feb mar apr may jun jul aug sep oct nov dec'
        .split(' ')
        .indexOf(named[2].toLowerCase()) + 1;
    return normalizeImportDate(`${named[1]}/${month}/${named[3]}`);
  }
  const short = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})(?:\s|$)/);
  if (short) {
    return normalizeImportDate(`${short[1]}/${short[2]}/20${short[3]}`);
  }
  const isoPrefix = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoPrefix) {
    const [, year, month, day] = isoPrefix;
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${month}-${day}`;
    }
  }

  const datePart = trimmed.split(/[ T]/)[0] ?? trimmed;

  const dmyMatch = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${month}-${day}`;
    }
  }

  const ymdMatch = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${month}-${day}`;
    }
  }

  return '';
}

export function isValidImportDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    isValidCalendarDate(
      value.slice(0, 4),
      value.slice(5, 7),
      value.slice(8, 10),
    )
  );
}

function normalizeType(value: string): ImportMappedRow['type'] {
  const normalized = value.trim().toLowerCase().replace(/\./g, '');
  if (
    normalized === 'debit' ||
    normalized === 'dr' ||
    normalized === 'd' ||
    normalized === 'expense' ||
    normalized === 'withdrawal'
  ) {
    return 'debit';
  }
  return /^(credit|cr|c|income|deposit)$/.test(normalized) ? 'credit' : '';
}

function normalizeRecurring(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized === 'yes' ||
    normalized === 'y' ||
    normalized === 'true' ||
    normalized === '1' ||
    normalized === 'recurring'
  );
}

function normalizeAmountDisplay(value: string): string {
  const cleaned = value.replace(/[,₹$]/g, '').trim();
  if (!cleaned) {
    return '';
  }
  const parsed = Number(cleaned);
  if (Number.isNaN(parsed)) {
    return value.trim();
  }
  return String(Math.abs(parsed));
}

function getColumnIndex(columns: string[], columnName: string): number {
  return columns.indexOf(columnName);
}

export function buildMappedRows(
  parsed: ParsedImportData,
  mapping: ColumnMapping,
  defaultAccountId: string,
): ImportMappedRow[] {
  const indexByField = Object.fromEntries(
    CANONICAL_FIELDS.map(field => [
      field.key,
      mapping[field.key]
        ? getColumnIndex(parsed.columns, mapping[field.key])
        : -1,
    ]),
  ) as Record<CanonicalFieldKey, number>;

  return parsed.rows.map(row => {
    const read = (key: CanonicalFieldKey) => {
      const index = indexByField[key];
      return index >= 0 ? row[index] ?? '' : '';
    };

    let typeValue = read('type');
    let amountValue = read('amount');
    if (mapping.debit && mapping.credit) {
      const dr = Number(normalizeAmountDisplay(read('debit')));
      const cr = Number(normalizeAmountDisplay(read('credit')));
      typeValue =
        dr > 0 && cr === 0 ? 'debit' : cr > 0 && dr === 0 ? 'credit' : '';
      amountValue = typeValue
        ? read(typeValue === 'debit' ? 'debit' : 'credit')
        : '';
    }
    const recurringValue = read('recurring');

    return {
      accountId: defaultAccountId,
      date: normalizeImportDate(read('date')),
      description: read('transaction').trim(),
      type: normalizeType(typeValue),
      frequency: read('frequency').trim().toLowerCase() || 'monthly',
      start: normalizeImportDate(read('start') || read('date')),
      amount: normalizeAmountDisplay(amountValue),
      category: read('category').trim(),
      isRecurring: recurringValue ? normalizeRecurring(recurringValue) : false,
      ignored: false,
    };
  });
}

export const frequencies = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
];

export function restoreMapping(columns: string[], stored: string | null) {
  if (!stored) {
    return null;
  }
  const indices = JSON.parse(stored);
  if (!Array.isArray(indices) || indices.length !== CANONICAL_FIELDS.length) {
    return null;
  }
  const mapping = createEmptyMapping();
  CANONICAL_FIELDS.forEach(({key}, i) => {
    if (Number.isInteger(indices[i])) {
      mapping[key] = columns[indices[i]] ?? '';
    }
  });
  return mappingIsValid(mapping) ? mapping : null;
}

function paise(raw: string) {
  const value = raw.trim().replace(/[,₹ ]/g, '');
  const numeric = value.replace(/(dr|cr)$/i, '');
  const parts = numeric.split('.');
  if (parts.length > 2 || !/^[+-]?\d+$/.test(parts[0])) {
    return NaN;
  }
  if (parts.length === 2 && !/^\d{1,2}$/.test(parts[1])) {
    return NaN;
  }
  const amount = Math.round(Number(numeric) * 100);
  return /dr$/i.test(value) ? -Math.abs(amount) : amount;
}

export function reconcile(
  data: ParsedImportData | null,
  mapping: ColumnMapping,
  rows: ImportMappedRow[],
) {
  const index = data?.columns.indexOf(mapping.balance) ?? -1;
  const issues = new Map<number, string>();
  const unavailable = {issues, summary: 'No adjacent balances to check'};
  if (!data || index < 0 || rows.length < 2) {
    return unavailable;
  }
  const balances = data.rows.map(r => paise(r[index]));
  const check = (step: number) => {
    const errors = new Map<number, string>();
    rows.forEach((row, i) => {
      const previous = i - step;
      if (previous < 0 || previous >= rows.length) {
        return;
      }
      const change = balances[i] - balances[previous];
      const signed = row.type
        ? paise(row.amount) * (row.type === 'debit' ? -1 : 1)
        : NaN;
      if (change !== signed || !Number.isSafeInteger(change)) {
        errors.set(
          i,
          Number.isSafeInteger(change)
            ? 'Expected change ' + (change / 100).toFixed(2)
            : 'Unreadable balance',
        );
      }
    });
    return errors;
  };
  const forward = check(1),
    backward = check(-1);
  const descending =
    rows[0].date > rows[rows.length - 1].date ||
    (rows[0].date === rows[rows.length - 1].date &&
      backward.size < forward.size);
  const errors = descending ? backward : forward;
  const total = rows.length - 1;
  return {
    issues: errors,
    summary: total - errors.size + '/' + total + ' balance changes match',
  };
}
type Word = {x: number; y: number; text: string};
type Column = {x: number; name: string};

function headings(line: Word[]): Column[] {
  const columns: Column[] = [];
  for (const word of line) {
    const name = word.text.trim();
    const pair = (columns[columns.length - 1]?.name + ' ' + name).toLowerCase();
    if (
      /^(transaction|txn|tran|value) date$/.test(pair) ||
      /^(debit|credit|withdrawal|deposit) (amt\.?|amount)$/.test(pair) ||
      /^(closing balance|chq no\.?|ref no\.?|dr\s*\/\s*cr|transaction particulars)$/.test(
        pair,
      )
    ) {
      columns[columns.length - 1].name += ' ' + name;
    } else {
      columns.push({x: word.x, name});
    }
  }
  return columns;
}

// Group text by baseline and assign it to the heading above it. Preserve
// empty withdrawal/deposit cells, which disappear in plain PDF text.
export function statementLines(pages: Word[][]): string[][] {
  const matrix: string[][] = [];
  let columns: Column[] = [];
  let description = -1;
  let date = -1;
  for (const page of pages) {
    const lines: Word[][] = [];
    for (const word of page.sort((a, b) => b.y - a.y)) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last[0].y - word.y) < 3) {
        last.push(word);
      } else {
        lines.push([word]);
      }
    }
    let active = false;
    for (const line of lines) {
      line.sort((a, b) => a.x - b.x);
      const text = line.map(w => w.text).join(' ');
      if (
        /date/i.test(text) &&
        /narration|description|particulars|remarks|details/i.test(text)
      ) {
        columns = headings(line);
        description = columns.findIndex(c =>
          /narration|description|particulars|remarks|details/i.test(c.name),
        );
        date = columns.findIndex(
          c => /date/i.test(c.name) && !/value/i.test(c.name),
        );
        if (date < 0 || columns.length < 4) {
          throw new Error(
            'Cannot align PDF columns. Try a CSV or Excel export.',
          );
        }
        const names = columns.map(c => c.name);
        if (matrix.length && matrix[0].join() !== names.join()) {
          throw new Error('PDF columns changed between pages.');
        }
        if (!matrix.length) {
          matrix.push(names);
        }
        active = true;
        continue;
      }
      if (!columns.length) {
        continue;
      }
      if (
        /^(statement summary|closing balance|grand total|page \d|end of statement)/i.test(
          text,
        )
      ) {
        active = false;
        continue;
      }
      const row = columns.map(() => '');
      for (const word of line) {
        let i = columns.length - 1;
        while (i > 0 && columns[i].x > word.x + 5) {
          i--;
        }
        row[i] = (row[i] + ' ' + word.text).trim();
      }
      if (/^\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}/.test(row[date])) {
        active = true;
        matrix.push(row);
      } else if (
        active &&
        matrix.length > 1 &&
        row[description] &&
        row.filter(Boolean).length === 1
      ) {
        matrix[matrix.length - 1][description] += ' ' + row[description];
      } else if (
        active &&
        /\d+[.,]\d{2}\b/.test(text) &&
        !/opening balance/i.test(text)
      ) {
        throw new Error(
          'Cannot align a PDF transaction. Use CSV or Excel to avoid missing entries.',
        );
      }
    }
  }
  if (matrix.length < 2) {
    throw new Error(
      'No readable transaction table. Use a text PDF, CSV or Excel file.',
    );
  }
  return matrix;
}

export function parseDocument(doc: {
  format: ImportFileType;
  content: string;
  pages: Word[][];
}) {
  if (doc.format === 'csv') {
    return parseCsv(doc.content);
  }
  if (doc.format === 'pdf') {
    return matrixToImportData(
      statementLines(doc.pages),
      'statement.pdf',
      'pdf',
    );
  }
  const XLSX: typeof Excel = require('xlsx');
  const workbook = XLSX.read(doc.content, {
    type: 'base64',
    cellDates: true,
    sheets: 0,
    sheetRows: 2002,
  });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet || sheet['!fullref']) {
    throw new Error('Choose a smaller worksheet.');
  }
  const bounds = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
  if (bounds.e.c >= 100 || bounds.e.r >= 2001) {
    throw new Error('Choose a smaller worksheet.');
  }
  return matrixToImportData(
    XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      defval: '',
    }),
    'statement.' + doc.format,
    doc.format,
  );
}
