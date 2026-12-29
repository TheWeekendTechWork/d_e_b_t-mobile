import type {Audit} from './accountModel';
import {NativeModules} from 'react-native';
import type {Snapshot} from './Dashboard';
import type {Ledger} from './ledger';

type CloudAccount = Omit<Snapshot['accounts'][number], 'schedules'> & {
  account_type: string;
  catalog?: [number, string, string][];
  archived?: number;
  baseline?: number;
  baselineAt?: string;
  templates: [number, string, number, string, string, string, string?][];
  booked: [number, string][];
  history: (Omit<
    Ledger['entries'][number],
    'amount' | 'transaction_type' | 'account_id'
  > & {delta: number})[];
};
type CloudData = {
  accounts: CloudAccount[];
  events?: Audit[];
  today: string;
  updated: number;
  stale?: boolean;
  manage?: boolean;
};
const iso = (d: Date) => d.toISOString().slice(0, 10);
function advance(d: Date, frequency: string) {
  if (frequency === 'daily' || frequency === 'weekly') {
    d.setUTCDate(d.getUTCDate() + (frequency === 'daily' ? 1 : 7));
    return;
  }
  const step = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + step, 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  d.setUTCDate(Math.min(day, last.getUTCDate()));
}
function schedules(a: CloudAccount, today: string, horizon = 30) {
  const end = new Date(today);
  end.setUTCDate(end.getUTCDate() + horizon);
  const booked = new Set(a.booked.map(([id, date]) => id + ':' + date));
  return a.templates.map(
    ([id, description, amount, start, frequency, posted, category]) => {
      const dates: string[] = [];
      const d = new Date(start);
      if (frequency === 'daily' || frequency === 'weekly') {
        const step = frequency === 'daily' ? 1 : 7;
        const days = (Date.parse(today) - d.getTime()) / 86400000;
        if (days >= 0) {
          d.setUTCDate(d.getUTCDate() + (Math.floor(days / step) + 1) * step);
        }
      }
      for (; d <= end; advance(d, frequency)) {
        const date = iso(d);
        if (date > today && date !== posted && !booked.has(id + ':' + date)) {
          dates.push(date);
        }
      }
      return {id, description, amount, dates, category};
    },
  );
}
export function convert(data: CloudData, details: true): Ledger;
export function convert(data: CloudData, details: false): Snapshot;
export function convert(data: CloudData, details: boolean): Ledger | Snapshot {
  const accounts = data.accounts.sort(
    (a, b) => b.balance - a.balance || a.id - b.id,
  );
  if (!details) {
    return {
      today: data.today,
      accounts: accounts
        .filter(a => !a.archived)
        .map(a => ({
          ...a,
          schedules: schedules(a, data.today),
        })),
    };
  }
  return {
    workspace: accounts.every(
      a => a.baseline !== undefined && a.baselineAt && a.activity,
    )
      ? {
          today: data.today,
          events: data.events,
          manage: !!data.manage,
          version: data.updated,
          catalog: accounts.find(a => a.catalog)?.catalog,
          accounts: accounts.map(a => ({
            id: a.id,
            name: a.name,
            type: a.account_type,
            archived: !!a.archived,
            baseline: a.baseline!,
            baselineAt: a.baselineAt!,
            balance: a.balance,
            activity: a.activity!,
            templates: a.templates,
            scheduled: schedules(a, data.today, 90).flatMap(t =>
              t.dates.map(date => ({date, amount: t.amount})),
            ),
          })),
        }
      : undefined,
    accounts: accounts
      .filter(a => !a.archived)
      .map(a => ({
        ...a,
        archived: false,
        current_balance: String(a.balance / 100),
      })),
    entries: accounts.flatMap(a =>
      a.history.map(t => ({
        ...t,
        account_id: a.id,
        transaction_type:
          t.delta < 0 ? ('DEBIT' as const) : ('CREDIT' as const),
        amount: String(Math.abs(t.delta) / 100),
      })),
    ),
  };
}
// Parse the encrypted snapshot once per refresh. Both views share the same
// transaction arrays and are released with the unlocked React tree.
export async function readCloud(force: boolean) {
  const raw = await NativeModules.DebtCloud?.snapshot(force);
  if (!raw) {
    return null;
  }
  const data: CloudData = JSON.parse(raw);
  return {
    snapshot: convert(data, false),
    ledger: convert(data, true),
    updated: data.updated,
    stale: !!data.stale,
  };
}
