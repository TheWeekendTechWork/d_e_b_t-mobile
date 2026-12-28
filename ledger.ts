import type {Workspace} from './accountModel';
type Account = {
  id: number;
  name: string;
  archived: boolean;
  account_type: string;
  current_balance: string;
};
type Entry = {
  id: number;
  account_id: number;
  transaction_date: string;
  description: string;
  category: string | null;
  transaction_type: 'CREDIT' | 'DEBIT';
  amount: string;
};
export type Ledger = {
  workspace?: Workspace;
  accounts: Account[];
  entries: Entry[];
};

async function items<T>(path: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch('http://127.0.0.1:8000/api/' + path, {signal});
  if (!response.ok) {
    throw new Error('Ledger unavailable');
  }
  const data = await response.json();
  if (!Array.isArray(data.items)) {
    throw new Error('Unexpected ledger response');
  }
  return data.items;
}

export async function loadLedger(signal: AbortSignal): Promise<Ledger> {
  const [accounts, entries] = await Promise.all([
    items<Account>('accounts', signal),
    items<Entry>('transactions/grouped-preview?per_account_limit=20', signal),
  ]);
  return {accounts: accounts.filter(a => !a.archived), entries};
}

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});
export const money = (amount: string) => currency.format(Number(amount));
