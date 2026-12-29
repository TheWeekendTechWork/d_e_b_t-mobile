import {suggestMore} from '../headerSuggestions';
import React from 'react';
import {NativeModules} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import * as XLSX from 'xlsx';
import {Manage} from '../Manage';
import {
  parseCsv,
  parseDocument,
  suggestMapping,
  buildMappedRows,
  reconcile,
} from '../statement';
import {preview, fresh, reviewedCsv} from '../manageModel';
import {Workspace} from '../accountModel';

const data: Workspace = {
  today: '2026-12-30',
  manage: true,
  version: 12345,
  catalog: [
    [2, 'Food', 'Expenditure'],
    [3, 'Uncategorized', 'Needs review'],
  ],
  accounts: [
    {
      id: 1,
      name: 'Wallet',
      type: 'CASH',
      archived: false,
      baseline: 0,
      baselineAt: '2026-01-01',
      balance: 5000,
      scheduled: [],
      activity: [
        [
          1,
          '2026-12-20',
          '2026-12-20',
          'Lunch',
          -2100,
          2,
          'Food',
          'Expenditure',
        ],
      ],
    },
  ],
};
const csv =
  'Date,Narration,Withdrawal,Deposit,Balance,Category\n20/12/2026,Lunch,21,,200,Food\n21/12/2026,Refund,,52.10,252.10,Food';
test('bank columns, paise and duplicate decisions', () => {
  const parsed = parseCsv(csv);
  const mapping = suggestMapping(parsed.columns);
  const rows = buildMappedRows(parsed, mapping, '1');
  expect(reconcile(parsed, mapping, rows).issues.size).toBe(0);
  const result = preview(data.accounts[0], [...rows, rows[1]], data.catalog!);
  expect(result.duplicates).toBe(2);
  expect(result.net).toBe(5210);
  expect(result.selected).toHaveLength(1);
  expect(reviewedCsv(result)).toContain('Refund');
  const kept = preview(
    data.accounts[0],
    [
      {...rows[0], keep: true},
      {...rows[1], date: '2025-01-01'},
      {...fresh(data.today), description: 'wrong', amount: '1.234'},
    ],
    data.catalog!,
  );
  expect(kept.net).toBe(-2100);
  expect(kept.historical).toBe(1);
  expect(kept.blocked).toBe(1);
});
test.each(['xls', 'xlsx'] as const)('reads %s locally', format => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['Date', 'Transaction', 'Type', 'Amount'],
      ['2026-12-29', 'Coffee', 'Debit', 99.5],
    ]),
    'Ledger',
  );
  const parsed = parseDocument({
    format,
    content: XLSX.write(book, {type: 'base64', bookType: format}),
    pages: [],
  });
  expect(
    buildMappedRows(parsed, suggestMapping(parsed.columns), '1')[0].amount,
  ).toBe('99.5');
});
test('aligns extracted PDF text by position', () => {
  const pages = [
    [
      ['Date', 'Narration', 'Debit', 'Credit'],
      ['2026-12-29', 'Tea', '25'],
    ].flatMap((line, i) =>
      line.map((text, j) => ({text, x: j * 100, y: -i * 40})),
    ),
  ];
  const parsed = parseDocument({format: 'pdf', content: '', pages});
  expect(
    buildMappedRows(parsed, suggestMapping(parsed.columns), '1')[0],
  ).toMatchObject({type: 'debit', amount: '25', description: 'Tea'});
});
test('a manual save requires review and confirmation', async () => {
  const insert = jest.fn().mockResolvedValue(1);
  NativeModules.DebtCloud = {insert};
  const refresh = jest.fn();
  let app!: ReactTestRenderer;
  try {
    await act(async () => {
      app = create(
        <Manage
          data={data}
          refresh={refresh}
          top={jest.fn()}
          loading={false}
        />,
      );
    });
    const find = (accessibilityLabel: string) =>
      app.root.findByProps({accessibilityLabel});
    const tap = async (label: string) => {
      await act(async () => {
        find(label).props.onPress();
      });
    };
    await tap('Select account');
    await tap('Wallet · #1');
    await tap('New transaction');
    act(() => {
      find('Description').props.onChangeText('Coffee');
    });
    act(() => {
      find('Amount · ₹').props.onChangeText('10.05');
    });
    await tap('Review changes');
    expect(insert).not.toHaveBeenCalled();
    expect(find('Confirm and save').props.disabled).toBe(false);
    await tap('Confirm and save');
    expect(JSON.parse(insert.mock.calls[0][0])).toMatchObject({
      account: 1,
      version: 12345,
      rows: [{paise: 1005, type: 'DEBIT', categoryId: 3}],
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    act(() => app.unmount());
    delete NativeModules.DebtCloud;
  }
});

test('offline column suggestions preserve manual choices', () => {
  const mapping = suggestMapping([
    'Date',
    'Memo',
    'Money in',
    'Money out',
    'Reference Number',
  ]);
  const {next} = suggestMore(
    ['Date', 'Memo', 'Money in', 'Money out', 'Reference Number'],
    mapping,
  );
  expect(next).toMatchObject({
    date: 'Date',
    transaction: 'Memo',
    credit: 'Money in',
    debit: 'Money out',
  });
});
