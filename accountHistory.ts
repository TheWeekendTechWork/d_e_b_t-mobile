import {iso, series, shift, span, type Day} from './analytics';

export interface History {
  id: number;
  opening: number;
  days: (Day & {closing: number})[];
}

export interface Closing {
  date: string;
  balance: number;
}

export function periodHistory(rows: History[], start: string, end: string) {
  const days = new Map<string, Day>();
  // Compare flows to the immediately preceding interval of the same length.
  const priorStart = shift(start, -span(start, end));
  let priorIn = 0,
    priorOut = 0;
  let opening = 0;
  let previousMonth = 0;
  const firstOfMonth = start.slice(0, 7) + '-01';
  for (const row of rows) {
    let before = row.opening;
    let previous = row.opening;
    for (const day of row.days) {
      if (day.date > end) {
        break;
      }
      if (day.date < firstOfMonth) {
        previous = day.closing;
      }
      if (day.date < start) {
        if (day.date >= priorStart) {
          priorIn += day.incoming;
          priorOut += day.outgoing;
        }
        before = day.closing;
        continue;
      }
      const item = days.get(day.date) ?? {
        date: day.date,
        incoming: 0,
        outgoing: 0,
        count: 0,
      };
      item.incoming += day.incoming;
      item.outgoing += day.outgoing;
      item.count += day.count;
      days.set(day.date, item);
    }
    opening += before;
    previousMonth += previous;
  }
  const movements = [...days.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const {unit, buckets} = series(movements, start, end);
  let points = [
    {date: shift(start, -1), balance: opening},
    ...buckets.map(b => ({
      date: b.end,
      balance: opening + b.net,
    })),
  ];
  const months = [];
  let cursor = 0;
  let closing = opening;
  let incoming = 0,
    outgoing = 0,
    count = 0;
  for (let month = firstOfMonth; month <= end; ) {
    const next = new Date(month);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const through = end < iso(next) ? end : shift(iso(next), -1);
    while (cursor < movements.length && movements[cursor].date <= through) {
      const day = movements[cursor++];
      incoming += day.incoming;
      outgoing += day.outgoing;
      count += day.count;
    }
    closing = opening + incoming - outgoing;
    months.push({
      date: through,
      balance: closing,
      change: closing - previousMonth,
    });
    previousMonth = closing;
    month = iso(next);
  }
  // Preserve monthly detail on multi-year charts while bounding long timelines.
  const monthly = unit === 'Yearly' && months.length <= 240;
  if (monthly) {
    points = [points[0], ...months.map(({date, balance}) => ({date, balance}))];
  }
  return {
    start,
    end,
    unit: monthly ? 'Monthly' : unit,
    points,
    months: months.reverse(),
    opening,
    closing,
    incoming,
    outgoing,
    count,
    priorStart,
    priorIn,
    priorOut,
  };
}

export type PeriodHistory = ReturnType<typeof periodHistory>;
