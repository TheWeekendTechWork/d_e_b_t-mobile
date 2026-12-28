import React from 'react';
import {Pressable, RefreshControl, Text} from 'react-native';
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
const buttons = () => app.root.findAllByType(Pressable);
beforeEach(() => {
  global.fetch = request;
});
afterEach(() => {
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
  expect(labels()).toMatch(/Fruit.*Coffee.*Rent.*1 Jan.*Rent.*15 Jan/);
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
  await act(async () => buttons()[0].props.onPress());
  expect(labels()).toContain('123.45');
  expect(labels()).not.toMatch(/Closed|Refund/);
  await act(async () => buttons()[2].props.onPress());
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
