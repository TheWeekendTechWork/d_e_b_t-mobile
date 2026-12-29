import type {Row} from './report';
import type {History} from './accountHistory';
import {shift} from './analytics';

export type Bank = {
  id: number;
  name: string;
  type: string;
  archived: boolean;
  baseline: number;
  baselineAt: string;
  balance: number;
  activity: Row[];
  templates?: [number, string, number, string, string, string, string?][];
  scheduled: {date: string; amount: number}[];
};
export type Audit = {id: number; account: number; created: string} & (
  | {
      kind: 'reconciliation';
      details: {date: string; ledger: number; statement: number};
    }
  | {
      kind: 'import';
      details: {
        format: string;
        start: string | null;
        end: string | null;
        inserted: number;
        total: number;
        duplicates: number;
        discarded: number;
        invalid: number;
      };
    }
);
export type Workspace = {
  catalog?: [number, string, string][];
  today: string;
  manage?: boolean;
  version?: number;
  accounts: Bank[];
  events?: Audit[];
};
export function history(a: Bank): History {
  const daily = new Map<string, History['days'][number]>();
  let opening = a.balance;
  for (const [, date, , , amount] of a.activity) {
    opening -= amount;
    const d = daily.get(date) ?? {
      date,
      incoming: 0,
      outgoing: 0,
      count: 0,
      closing: 0,
    };
    d.incoming += Math.max(0, amount);
    d.outgoing += Math.max(0, -amount);
    d.count++;
    daily.set(date, d);
  }
  const days = [...daily.values()].sort((x, y) => x.date.localeCompare(y.date));
  let balance = opening;
  for (const d of days) {
    balance += d.incoming - d.outgoing;
    d.closing = balance;
  }
  return {id: a.id, opening, days};
}
export function close(h: History, date: string) {
  let value = h.opening;
  for (const d of h.days) {
    if (d.date > date) {
      break;
    }
    value = d.closing;
  }
  return value;
}
export function forecast(a: Bank, h: History, today: string, end: string) {
  const starting = close(h, today);
  let incoming = 0,
    outgoing = 0;
  for (const d of h.days) {
    if (d.date > today && d.date <= end) {
      incoming += d.incoming;
      outgoing += d.outgoing;
    }
  }
  for (const t of a.scheduled) {
    if (t.date > today && t.date <= end) {
      incoming += Math.max(t.amount, 0);
      outgoing += Math.max(-t.amount, 0);
    }
  }
  return {
    starting,
    incoming,
    outgoing,
    projected: starting + incoming - outgoing,
  };
}
export function transfers(accounts: Bank[]) {
  const items = accounts.flatMap(a =>
    a.activity
      .filter(t => !t[8] && t[6]?.toLowerCase() !== 'internal transfer')
      .map(([id, date, , description, amount, , ,]) => ({
        id,
        date,
        description,
        amount,
        account: a,
      })),
  );
  type Item = (typeof items)[number];
  const groups = new Map<string, Item[]>();
  for (const t of items) {
    const key = t.date + '/' + t.amount;
    const group = groups.get(key) ?? [];
    group.push(t);
    groups.set(key, group);
  }
  function match(t: Item) {
    let candidate: Item | undefined;
    for (const delta of [0, -1, 1]) {
      for (const other of groups.get(shift(t.date, delta) + '/' + -t.amount) ??
        []) {
        if (t.account.id === other.account.id) {
          continue;
        }
        if (candidate) {
          return;
        }
        candidate = other;
      }
    }
    return candidate;
  }
  return items
    .flatMap(debit => {
      if (debit.amount >= 0) {
        return [];
      }
      const credit = match(debit);
      if (!credit || match(credit) !== debit) {
        return [];
      }
      const refs = new Set(debit.description.match(/\d{8,}/g));
      const shared = credit.description
        .match(/\d{8,}/g)
        ?.some(r => refs.has(r));
      const own = /\b(self|own|internal)\b/i.test(
        debit.description + ' ' + credit.description,
      );
      if (!shared && !own && debit.date !== credit.date) {
        return [];
      }
      return [
        {
          debit,
          credit,
          reason: shared
            ? 'Shared reference'
            : own
            ? 'Self-transfer wording'
            : 'Same date and amount',
        },
      ];
    })
    .sort(
      (a, b) =>
        b.debit.date.localeCompare(a.debit.date) || b.debit.id - a.debit.id,
    );
}
