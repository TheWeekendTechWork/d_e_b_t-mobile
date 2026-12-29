import React from 'react';
import {NativeModules, Text} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import {VisualAction} from '../VisualAction';
import {Bank, Workspace} from '../accountModel';
import {analyze, merchant, signals, transactions} from '../visualModel';
import {project, sankey} from '../advancedAnalytics';

const bank: Bank = {
  id: 1,
  name: 'Bank',
  type: 'BANK',
  baseline: 0,
  balance: 0,
  baselineAt: '2026-01-01',
  archived: false,
  scheduled: [],
  activity: [],
};
for (let i = 1; i <= 10; i++) {
  const date = '2026-12-' + String(i).padStart(2, '0');
  bank.activity.push([
    i,
    date,
    date,
    'UPI/DR/Cafe/123456789',
    -1000,
    2,
    'Food',
    'Expenditure',
  ]);
}
bank.activity.push(
  [
    11,
    '2026-12-11',
    '2026-12-11',
    'UPI/DR/Cafe/123456',
    -50000,
    null,
    null,
    'Needs review',
  ],
  [12, '2026-12-12', '2026-12-12', 'Salary', 100000, 4, 'Salary', 'Income'],
  [
    13,
    '2026-12-13',
    '2026-12-13',
    'Transfer',
    -2500,
    8,
    'Internal Transfer',
    'Internal transfer',
  ],
  [14, '2026-12-14', '2026-12-14', 'Swiggy', -2000, null, null, 'Needs review'],
);
const data: Workspace = {
  today: '2026-12-14',
  accounts: [bank],
  catalog: [
    [2, 'Food', 'Expenditure'],
    [3, 'Delivery', 'Expenditure'],
  ],
};
const entries = transactions([bank]);

test('cash flow conserves paise and separates classified spending', () => {
  const v = analyze(entries, '2026-12-01', data.today, true);
  expect(v.net).toBe(35500);
  expect(v.breakdown.map(g => g.amount)).toEqual([10000, 0, 2500, 0, 52000]);
  expect(v.peak?.date).toBe('2026-12-11');
  expect(v.buckets[13].net).toBe(v.net);
  const diagram = sankey(v.incoming, v.breakdown);
  for (const side of [diagram.left, diagram.right]) {
    expect(side.reduce((n, t) => n + t.amount, 0)).toBe(diagram.total);
  }
  expect(project(v.days, v.first, v.last, 14)?.final.net).toBe(v.net);
  expect(project(v.days, '2026-12-08', v.last, 7)).toBeNull();
});
test('merchant history, unambiguous suggestions, outliers and cadence', () => {
  const result = signals(
    entries,
    '2026-12-01',
    data.today,
    new Set(['Food', 'Delivery']),
  );
  expect(merchant('UPI/DR/Cafe/123456')).toBe('Cafe');
  expect(result.merchants[0].amount).toBe(60000);
  expect(result.suggestions.map(t => t.category)).toEqual(['Food', 'Delivery']);
  expect(result.anomalies[0].baseline).toBe(1000);
  const list = entries.slice(0, 3).map((t, i) => ({
    ...t,
    description: 'Rent',
    date: ['2026-10-01', '2026-11-01', '2026-12-01'][i],
    kind: 'Expenditure',
    amount: -50000,
  }));
  expect(
    signals(list, '2026-12-01', data.today, new Set()).recurring[0].interval,
  ).toBe('Monthly');
});
test('filters, transaction details, calendar and local budget operate without network writes', async () => {
  const limits = jest.fn(
    async (_scope: string, value: string | null) => value ?? '{}',
  );
  NativeModules.DebtCloud = {limits};
  let app!: ReactTestRenderer;
  try {
    await act(async () => {
      app = create(<VisualAction data={data} />);
    });
    const labels = () =>
      app.root
        .findAllByType(Text)
        .flatMap(t => t.props.children)
        .join('');
    const press = async (accessibilityLabel: string) => {
      await act(async () =>
        app.root.findByProps({accessibilityLabel}).props.onPress(),
      );
    };
    expect(labels()).toContain('Cash flow forecast');
    const close = async () =>
      act(async () =>
        app.root
          .findAllByType(Text)
          .find(x => x.props.children === 'Close')!
          .props.onPress(),
      );
    await press('Period ending 2026-12-11');
    expect(labels()).toContain('UPI/DR/Cafe/123456');
    await close();
    await press('Cumulative to 2026-12-11');
    expect(labels()).toContain('UPI/DR/Cafe/123456');
    await close();
    await press('Allocation');
    await press('Expenditure');
    expect(labels()).toContain('Expenditure by category');
    await press('Patterns');
    await press('Suggestions');
    expect(labels()).toContain('Merchant keyword');
    await press('Calendar');
    await press('2026-12-11 · ₹500.00');
    expect(labels()).toContain('UPI/DR/Cafe/123456');
    await close();
    await press('Budgets');
    await act(async () =>
      app.root
        .findByProps({accessibilityLabel: 'Monthly limit'})
        .props.onChangeText('250.25'),
    );
    await press('Save limit');
    expect(limits).toHaveBeenLastCalledWith('all-2026-12', '{"0":25025}');
    expect(labels()).toContain('40% of');
  } finally {
    await act(async () => app.unmount());
    delete NativeModules.DebtCloud;
  }
});
