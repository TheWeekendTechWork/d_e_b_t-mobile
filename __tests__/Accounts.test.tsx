import React from 'react';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import {Text} from 'react-native';
import {Accounts} from '../Accounts';
import {Bank, history, close, forecast, transfers} from '../accountModel';
import {periodHistory} from '../accountHistory';
import {convert} from '../cloud';

const today = '2026-12-29';
const bank: Bank = {
  id: 1,
  name: 'Savings',
  type: 'BANK',
  archived: false,
  baseline: 10000,
  baselineAt: '2026-12-20T23:59:59',
  balance: 8800,
  activity: [
    [
      1,
      '2026-12-19',
      '2026-12-19',
      'Historical',
      500,
      null,
      null,
      'Other credit',
    ],
    [
      2,
      '2026-12-25',
      '2026-12-25',
      'Own transfer',
      -1000,
      null,
      null,
      'Needs review',
    ],
    [3, '2027-01-01', '2027-01-01', 'Bill', -200, null, null, 'Expenditure', 1],
  ],
  scheduled: [{date: '2027-01-07', amount: 400}],
};
const old: Bank = {
  ...bank,
  id: 2,
  name: 'Old',
  archived: true,
  activity: [
    [
      4,
      '2026-12-26',
      '2026-12-26',
      'Deposit',
      1000,
      null,
      null,
      'Other credit',
    ],
  ],
};

test('reconstructs the cutoff, compares periods and separates future entries from current worth', () => {
  const h = history(bank);
  expect(h.opening).toBe(9500);
  expect(close(h, '2026-12-20')).toBe(10000);
  expect(close(h, today)).toBe(9000);
  expect(periodHistory([h], '2026-12-23', today)).toMatchObject({
    priorIn: 500,
    opening: 10000,
    outgoing: 1000,
    closing: 9000,
    count: 1,
  });
  expect(forecast(bank, h, today, '2027-01-05').projected).toBe(8800);
  expect(forecast(bank, h, today, '2027-01-28').projected).toBe(9200);
});
test('matches only unique non-recurring transfer pairs', () => {
  expect(transfers([bank, old])).toHaveLength(1);
  expect(transfers([bank, old, {...old, id: 3}])).toHaveLength(0);
  expect(
    transfers([
      bank,
      {
        ...old,
        activity: [
          [
            5,
            '2026-12-25',
            '2026-12-25',
            'Recurring',
            1000,
            null,
            null,
            'Other credit',
            1,
          ],
        ],
      },
    ]),
  ).toHaveLength(0);
});
test('keeps archived accounts off Dashboard and excludes booked slots from 90-day forecasts', () => {
  const a = {
    ...bank,
    account_type: 'BANK',
    archived: 0,
    incoming: 0,
    outgoing: 0,
    entries: 0,
    recent: [],
    history: [],
    booked: [[12, '2027-01-01'] as [number, string]],
    templates: [
      [12, 'Rent', -200, '2026-12-01', 'monthly', '2026-12-01'] as [
        number,
        string,
        number,
        string,
        string,
        string,
      ],
    ],
  };
  const data = {today, updated: 1, accounts: [a, {...a, id: 2, archived: 1}]};
  expect(convert(data, false).accounts).toHaveLength(1);
  const details = convert(data, true);
  if (!('workspace' in details)) {
    throw Error('Missing accounts');
  }
  expect(details.workspace?.accounts).toHaveLength(2);
  expect(details.workspace?.accounts[0].scheduled.map(t => t.date)).toEqual([
    '2027-02-01',
    '2027-03-01',
  ]);
});
test('opens detail, archived and financial health screens without writes', async () => {
  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(
      <Accounts
        initial={0}
        data={{
          today,
          accounts: [bank, old],
          events: [
            {
              id: 1,
              account: 1,
              kind: 'reconciliation',
              created: today,
              details: {date: today, ledger: 9100, statement: 9000},
            },
          ],
        }}
      />,
    );
  });
  const labels = () =>
    app.root
      .findAllByType(Text)
      .flatMap(t => t.props.children)
      .join('');
  const tap = async (accessibilityLabel: string) => {
    await act(async () =>
      app.root.findByProps({accessibilityLabel}).props.onPress(),
    );
  };
  expect(labels()).toContain('Liquid funds');
  expect(labels()).not.toContain('Old');
  await tap('View Savings details');
  expect(labels()).toContain('Verified balance');
  await tap('Close account');
  await tap('Archived (1)');
  expect(labels()).toContain('Old');
  await tap('Financial health');
  await tap('90 days');
  expect(labels()).toContain('2027-03-29');
  expect(labels()).toContain('Ledger changed since this check');
  expect(labels()).toContain('Self-transfer wording');
  await act(async () => app.unmount());
});
