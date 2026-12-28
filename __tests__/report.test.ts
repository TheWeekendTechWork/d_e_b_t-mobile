import {report, range} from '../report';
import {renewal} from '../renewal';
import type {Account} from '../Dashboard';
test('alerts at seven days and resets against the renewed timestamp', () => {
  const day = 86400000;
  const first = Date.parse('2026-12-29T00:00:00+05:30');
  expect(renewal(0, first + 83 * day - 1).due).toBe(false);
  expect(renewal(0, first + 83 * day).due).toBe(true);
  expect(renewal(0, first + 90 * day).message).toBe('Token expired');
  expect(renewal(first + 175 * day, first + 90 * day).due).toBe(false);
});
test('matches web periods and separates prior spending, future postings and reviewed credits', () => {
  expect(range('6M', '2026-12-29', '', '').start).toBe('2026-06-30');
  expect(
    range('Custom', '2026-12-29', '2026-02-30', '2026-03-04').invalid,
  ).toBe(true);
  const a: Account = {
    id: 1,
    name: 'Test',
    balance: 1500,
    incoming: 0,
    outgoing: 0,
    entries: 0,
    recent: [],
    schedules: [],
    activity: [
      [1, '2026-12-01', '2026-12-01', 'Coffee', -500, 1, 'Food', 'Expenditure'],
      [2, '2026-12-09', '2026-12-09', 'Tea', -200, 1, 'Food', 'Expenditure'],
      [
        3,
        '2026-12-11',
        '2026-12-11',
        'Refund',
        1000,
        null,
        null,
        'Other credit',
      ],
      [
        4,
        '2027-03-01',
        '2027-03-01',
        'Future',
        -100,
        null,
        null,
        'Needs review',
      ],
    ],
  };
  const r = report([a], '2026-12-08', '2026-12-14', '2026-12-14');
  expect(r.metrics[1]).toMatchObject({total: 200, prior: 500});
  expect(r.metrics[0].total).toBe(0);
  expect(r.base).toBe(1600);
  expect(r.opening).toBe(800);
  expect(r.points[6].balance).toBe(1600);
  expect(r.month).toEqual([['Food', 700]]);
});
