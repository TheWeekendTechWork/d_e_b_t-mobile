export interface Day {
  date: string;
  incoming: number;
  outgoing: number;
  expense?: number;
  count: number;
}

export interface Overview {
  days: Day[];
  categories: {
    name: string | null;
    purpose: string;
    amount: number;
    count: number;
  }[];
  latest: string | null;
}

export const presets = ['7d', '30d', '90d', '6m', '1y', 'max', 'custom'];
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const shift = (date: string, n: number) =>
  iso(new Date(Date.parse(date) + n * 86400000));
export const span = (a: string, b: string) =>
  1 + (Date.parse(b) - Date.parse(a)) / 86400000;
export const label = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export function startFor(period: string, end: string) {
  if (period.endsWith('d')) {
    return shift(end, 1 - parseInt(period, 10));
  }
  const date = new Date(end);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() - (period === '6m' ? 6 : 12), 1);
  const last = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  );
  date.setUTCDate(Math.min(day, last.getUTCDate()) + 1);
  return iso(date);
}

export function series(days: Day[], from: string, to: string) {
  const length = span(from, to);
  const unit =
    length <= 31
      ? 'Daily'
      : length <= 184
      ? 'Weekly'
      : length <= 1096
      ? 'Monthly'
      : 'Yearly';
  const buckets = [];
  let index = 0;
  let net = 0;
  for (let start = from; start <= to; ) {
    let end = start;
    if (unit === 'Weekly') {
      end = shift(start, 6);
    }
    if (unit === 'Monthly') {
      const d = new Date(start);
      d.setUTCMonth(d.getUTCMonth() + 1, 0);
      end = iso(d);
    }
    if (unit === 'Yearly') {
      end = start.slice(0, 4) + '-12-31';
    }
    if (end > to) {
      end = to;
    }
    let incoming = 0,
      outgoing = 0,
      count = 0;
    while (index < days.length && days[index].date <= end) {
      const day = days[index++];
      incoming += day.incoming;
      outgoing += day.outgoing;
      count += day.count;
    }
    net += incoming - outgoing;
    buckets.push({start, end, incoming, outgoing, count, net});
    if (end === to) {
      break;
    }
    start = shift(end, 1);
  }
  return {unit, buckets};
}
