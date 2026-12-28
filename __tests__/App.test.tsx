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

test('switches active accounts, shows server balances and refreshes', async () => {
  request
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
  request.mockResolvedValue(response([]));
  await act(async () => buttons()[0].props.onPress());
  expect(labels()).toContain('No active accounts');
});
