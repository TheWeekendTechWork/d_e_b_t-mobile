import React from 'react';
import {
  AppState,
  AccessibilityInfo,
  StyleSheet,
  NativeModules,
  Pressable,
  RefreshControl,
  Text,
} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import App from '../App';

const request = jest.fn();
const original = global.fetch;
let app: ReactTestRenderer;
const response = (items: unknown[]) => ({
  ok: true,
  json: async () => ({items}),
});
const labels = () =>
  app.root
    .findAllByType(Text)
    .map(t => t.props.children)
    .flat()
    .join('');
const buttons = () =>
  app.root.findAllByType(Pressable).filter(b => !b.props.accessibilityLabel);
beforeEach(() => {
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  global.fetch = request;
});
afterEach(() => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  global.fetch = original;
  request.mockReset();
  act(() => app.unmount());
});

const account = {
  id: 1,
  name: 'Wallet',
  balance: 12345,
  incoming: 2500,
  outgoing: 100,
  entries: 1,
  recent: [],
  schedules: [],
};
const snapshot = (accounts: unknown[]) => ({
  ok: true,
  json: async () => ({today: '2026-12-28', accounts}),
});

test('aggregates paise, orders activity and shows recurring dates using only a dashboard GET', async () => {
  request.mockResolvedValue(
    snapshot([
      {
        ...account,
        recent: [
          {
            id: 2,
            description: 'Coffee',
            amount: -100,
            at: '2026-12-20',
            date: '2026-12-20',
          },
        ],
      },
      {
        ...account,
        id: 2,
        name: 'Savings',
        balance: -100,
        incoming: 0,
        outgoing: 3000,
        recent: [
          {
            id: 3,
            description: 'Fruit',
            amount: -3000,
            at: '2026-12-27',
            date: '2026-12-27',
          },
        ],
        schedules: [
          {
            id: 4,
            description: 'Rent',
            amount: -50000,
            dates: ['2027-01-01', '2027-01-15'],
          },
        ],
      },
    ]),
  );
  await act(async () => {
    app = create(<App />);
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    'http://127.0.0.1:8000/api/dashboard/overview',
    {signal: expect.anything()},
  );
  expect(labels()).toContain('122.45');
  expect(labels()).toContain('-₹6.00');
  expect(labels()).toMatch(/Fruit.*Coffee.*Rent.*2027-01-01.*Rent.*2027-01-15/);
  request.mockResolvedValue(snapshot([]));
  await act(async () => app.root.findByType(RefreshControl).props.onRefresh());
  expect(labels()).toContain('No active accounts');
});

test('switches active accounts, shows server balances and refreshes', async () => {
  request
    .mockResolvedValueOnce(snapshot([account]))
    .mockResolvedValueOnce(
      response([
        {
          id: 1,
          name: 'Wallet',
          account_type: 'CASH',
          current_balance: '123.45',
        },
        {id: 2, name: 'Savings', account_type: 'BANK', current_balance: '400'},
        {id: 3, name: 'Closed', archived: true},
      ]),
    )
    .mockResolvedValueOnce(
      response([
        {
          id: 1,
          account_id: 2,
          transaction_type: 'CREDIT',
          amount: '20',
          description: 'Refund',
        },
      ]),
    );
  await act(async () => {
    app = create(<App />);
  });
  await act(async () =>
    app.root.findByProps({accessibilityLabel: 'Accounts'}).props.onPress(),
  );
  expect(labels()).toContain('123.45');
  expect(labels()).not.toMatch(/Closed|Refund/);
  await act(async () => buttons()[1].props.onPress());
  expect(labels()).toContain('Refund');
  expect(labels()).toContain('400.00');
  request.mockResolvedValue(response([]));
  await act(async () => app.root.findByType(RefreshControl).props.onRefresh());
  expect(labels()).toContain('No active accounts');
});
test('offers retry after connection failure', async () => {
  request.mockRejectedValue(new Error('Disconnected'));
  await act(async () => {
    app = create(<App />);
  });
  expect(labels()).toContain('Try again');
  request.mockResolvedValue(snapshot([]));
  await act(async () => buttons()[0].props.onPress());
  expect(labels()).toContain('No active accounts');
});

test('cloud mode handles scheduled checks, manual refresh and cached results without USB', async () => {
  jest.useFakeTimers({
    doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'],
  });
  const changes = jest.mocked(AppState.addEventListener);
  changes.mockClear();
  const data = {
    accounts: [
      {
        ...account,
        templates: [
          [7, 'Rent', -100, '2026-01-31', 'monthly', '2026-01-31'],
          [9, 'Booked', -400, '2026-02-02', 'monthly', '2026-02-02'],
        ],
        booked: [[9, '2026-03-02']],
        history: [],
      },
    ],
    today: '2026-02-01',
    updated: 1770000000000,
  };
  const read = jest.fn().mockResolvedValue(JSON.stringify(data));
  NativeModules.DebtCloud = {snapshot: read};
  try {
    await act(async () => {
      app = create(<App />);
    });
    expect(labels()).toContain('2026-02-28');
    expect(labels()).not.toContain('Booked');
    expect(read).toHaveBeenCalledWith(true);
    await act(async () => {
      jest.advanceTimersByTime(21600000);
    });
    expect(read).toHaveBeenCalledTimes(2);
    const listener = changes.mock.calls.find(
      ([event]) => event === 'change',
    )![1];
    await act(async () => {
      listener('background');
    });
    await act(async () => {
      jest.advanceTimersByTime(12 * 3600000);
    });
    expect(read).toHaveBeenCalledTimes(2);
    await act(async () => {
      listener('active');
    });
    expect(read).toHaveBeenCalledTimes(3);
    read.mockResolvedValue(JSON.stringify({...data, stale: true}));
    await act(async () =>
      app.root.findByProps({accessibilityLabel: 'Refresh'}).props.onPress(),
    );
    expect(read).toHaveBeenLastCalledWith(true);
    expect(labels()).toContain('Refresh failed');
    expect(labels()).toContain('123.45');
    expect(request).not.toHaveBeenCalled();
  } finally {
    delete NativeModules.DebtCloud;
    jest.useRealTimers();
  }
});

test('dock and developer panels keep the dashboard loaded', async () => {
  request.mockResolvedValue(snapshot([account]));
  await act(async () => {
    app = create(<App />);
  });
  const tap = (accessibilityLabel: string) =>
    act(async () => {
      app.root.findByProps({accessibilityLabel}).props.onPress();
    });
  await tap('Me?');
  expect(labels()).toContain('Jairam@JAVV a.k.a JRM');
  expect(labels()).toContain('29 December 2026');
  await tap('Close');
  await tap('Dashboard');
  expect(request).toHaveBeenCalledTimes(1);
});

test('cloud drill-down and expiring token guide are read only', async () => {
  const data = {
    today: '2026-12-29',
    updated: Date.now(),
    accounts: [
      {
        ...account,
        activity: [
          [
            1,
            '2026-12-29',
            '2026-12-29',
            'Espresso',
            -12500,
            2,
            'Coffee',
            'Expenditure',
          ],
        ],
        templates: [],
        booked: [],
        history: [],
      },
    ],
  };
  NativeModules.DebtCloud = {
    snapshot: async () => JSON.stringify(data),
    expiry: async () => Date.now() + 3 * 86400000,
  };
  try {
    await act(async () => {
      app = create(<App />);
    });
    expect(labels()).toContain('Renewal guide');
    const tap = async (accessibilityLabel: string) => {
      await act(async () =>
        app.root.findByProps({accessibilityLabel}).props.onPress(),
      );
    };
    await tap('Renew token');
    expect(labels()).toContain('python3 provision.py');
    await tap('Close');
    await tap('7D');
    await tap('View Expenditure');
    expect(labels()).toContain('2026-12-29 · Wallet · Coffee');
    expect(request).not.toHaveBeenCalled();
  } finally {
    delete NativeModules.DebtCloud;
  }
});

test('Transactions pages the full snapshot and filters archived recurring entries', async () => {
  const base = {
    ...account,
    baseline: 0,
    baselineAt: '2026-12-01',
    templates: [],
    booked: [],
    history: [],
  };
  const data = {
    today: '2026-12-29',
    updated: Date.now(),
    accounts: [
      {
        ...base,
        activity: Array.from({length: 25}, (_, i) => [
          i + 1,
          '2026-12-20',
          '2026-12-20',
          'Coffee ' + i,
          -100,
          1,
          'Food',
          'Expenditure',
          0,
        ]),
      },
      {
        ...base,
        id: 2,
        name: 'Savings',
        archived: true,
        activity: [
          [
            26,
            '2026-11-15',
            '2026-11-15',
            'Payroll',
            5000,
            2,
            'Salary',
            'Income',
            1,
          ],
        ],
      },
    ],
  };
  NativeModules.DebtCloud = {
    snapshot: async () => JSON.stringify(data),
    expiry: async () => null,
  };
  try {
    await act(async () => {
      app = create(<App />);
    });
    const tap = async (accessibilityLabel: string) => {
      await act(async () => {
        app.root.findAllByProps({accessibilityLabel})[0].props.onPress();
      });
    };
    await tap('Transactions');
    expect(labels()).toContain('26 transactions');
    expect(labels()).toContain('₹50.00');
    expect(labels()).not.toContain('Payroll');
    await tap('Next ›');
    expect(labels()).toContain('Savings (archived)');
    await tap('Transaction 26 Payroll');
    expect(labels()).toContain('Historical');
    await tap('Grouped');
    await tap('Recurring');
    expect(labels()).toContain('1 transaction ·');
    await tap('Filters');
    await tap('This month');
    expect(labels()).toContain('No transactions found');
    await tap('Last month');
    expect(labels()).toContain('Payroll');
    await tap('Reset');
    await act(async () => {
      app.root
        .findByProps({accessibilityLabel: 'Search transactions'})
        .props.onChangeText('payroll');
    });
    expect(labels()).toContain('Payroll');
    expect(labels()).not.toContain('Coffee');
    expect(request).not.toHaveBeenCalled();
  } finally {
    delete NativeModules.DebtCloud;
  }
});

test('shows a loading placeholder until the dashboard is available', async () => {
  let finish!: (value: ReturnType<typeof snapshot>) => void;
  request.mockReturnValue(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  await act(async () => {
    app = create(<App />);
  });
  expect(labels()).toContain('Loading Dashboard');
  await act(async () => {
    finish(snapshot([account]));
  });
  expect(labels()).not.toContain('Loading Dashboard');
  expect(labels()).toContain('Total balance');
});

test('account pickers search by ID, keep archived accounts out of Dashboard and reuse the snapshot', async () => {
  const base = {
    ...account,
    baseline: 0,
    baselineAt: '2026-01-01',
    templates: [],
    booked: [],
    history: [],
    activity: [],
  };
  const read = jest.fn().mockResolvedValue(
    JSON.stringify({
      today: '2026-12-29',
      updated: Date.now(),
      accounts: [
        base,
        {...base, id: 2, balance: 77700},
        {...base, id: 3, archived: true, name: 'Old bank'},
      ],
    }),
  );
  NativeModules.DebtCloud = {snapshot: read};
  try {
    await act(async () => {
      app = create(<App />);
    });
    const find = (accessibilityLabel: string) =>
      app.root.findByProps({accessibilityLabel});
    const tap = async (label: string) => {
      await act(async () => {
        find(label).props.onPress();
      });
    };
    await tap('Select account');
    expect(labels()).not.toContain('Old bank');
    await act(async () => {
      find('Search accounts').props.onChangeText('#2');
    });
    expect(labels()).not.toContain('Wallet · #1');
    await tap('Wallet · #2');
    expect(labels()).toContain('777.00');
    expect(labels()).not.toContain('123.45');
    await tap('Select account');
    await tap('All active accounts');
    expect(labels()).toContain('123.45');
    await tap('VisualAction');
    await tap('Select account');
    await tap('Old bank (archived) · #3');
    expect(labels()).toContain('Archived account');
    await tap('Transactions');
    const arrow = app.root
      .findAllByType(Text)
      .find(t => t.props.children === '⇄')!;
    expect(StyleSheet.flatten(arrow.props.style).color).toBe('#FFFFFF');
    await tap('Dashboard');
    expect(read).toHaveBeenCalledTimes(1);
    await tap('Refresh');
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    delete NativeModules.DebtCloud;
  }
});

test('with motion enabled the last tab wins during a transition', async () => {
  jest.useFakeTimers({
    doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
  });
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  NativeModules.DebtCloud = {
    snapshot: async () =>
      JSON.stringify({updated: Date.now(), today: '2026-12-29', accounts: []}),
  };
  try {
    await act(async () => {
      app = create(<App />);
    });
    const tap = (accessibilityLabel: string) =>
      act(() => {
        app.root.findByProps({accessibilityLabel}).props.onPress();
      });
    tap('VisualAction');
    act(() => {
      jest.advanceTimersByTime(40);
    });
    tap('Transactions');
    act(() => {
      jest.advanceTimersByTime(800);
    });
    expect(labels()).toContain('Grouped');
    expect(labels()).not.toContain('Budgets');
  } finally {
    delete NativeModules.DebtCloud;
    jest.useRealTimers();
  }
});
