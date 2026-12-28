import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {money} from './ledger';

type Item = {id: number; amount: number; description: string};
type Account = {
  id: number;
  name: string;
  balance: number;
  incoming: number;
  outgoing: number;
  entries: number;
  recent: (Item & {date: string; at: string})[];
  schedules: (Item & {dates: string[]})[];
};
export type Snapshot = {today: string; accounts: Account[]};

export async function loadSnapshot(signal: AbortSignal): Promise<Snapshot> {
  const response = await fetch('http://127.0.0.1:8000/api/dashboard/overview', {
    signal,
  });
  if (!response.ok) {
    throw new Error('Dashboard unavailable');
  }
  const data = await response.json();
  if (typeof data.today !== 'string' || !Array.isArray(data.accounts)) {
    throw new Error('Unexpected dashboard response');
  }
  return data;
}

export function summarize(accounts: Account[]) {
  const sum = (key: 'balance' | 'incoming' | 'outgoing' | 'entries') =>
    accounts.reduce((n, a) => n + a[key], 0);
  const recent = accounts
    .flatMap(a => a.recent.map(t => ({...t, account: a.name})))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)
    .slice(0, 5);
  const upcoming = accounts
    .flatMap(a =>
      a.schedules.flatMap(t =>
        t.dates.map(date => ({...t, date, account: a.name})),
      ),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    balance: sum('balance'),
    incoming: sum('incoming'),
    outgoing: sum('outgoing'),
    entries: sum('entries'),
    recent,
    upcoming,
  };
}
const amount = (paise: number) => money(String(paise / 100));
const months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
function day(value: string) {
  const [, m, d] = value.split('-');
  return Number(d) + ' ' + months[Number(m) - 1];
}
function Activity({
  title,
  period,
  items,
  empty,
}: {
  title: string;
  period: string;
  items: (Item & {account: string; date: string})[];
  empty: string;
}) {
  const [expanded, expand] = React.useState(false);
  return (
    <View style={s.block}>
      <View style={s.row}>
        <Text style={s.heading}>{title}</Text>
        <Text style={s.meta}>{period}</Text>
      </View>
      {!items.length && <Text style={s.meta}>{empty}</Text>}
      {(expanded ? items : items.slice(0, 5)).map(t => (
        <View key={t.id + '-' + t.date} style={s.line}>
          <View style={s.details}>
            <Text style={s.label}>{t.description}</Text>
            <Text style={s.meta}>
              {day(t.date)} · {t.account}
            </Text>
          </View>
          <Text style={[s.label, t.amount > 0 && s.green]}>
            {t.amount > 0 ? '+' : ''}
            {amount(t.amount)}
          </Text>
        </View>
      ))}
      {items.length > 5 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => expand(!expanded)}
          style={s.line}>
          <Text style={s.green}>
            {expanded ? 'Show less' : 'Show all (' + items.length + ')'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function Dashboard({
  data,
  open,
}: {
  data: Snapshot;
  open: (id: number) => void;
}) {
  if (!data.accounts.length) {
    return (
      <Text style={s.meta}>
        No active accounts. Add one on desktop, then pull down to refresh.
      </Text>
    );
  }
  const {balance, incoming, outgoing, entries, recent, upcoming} = summarize(
    data.accounts,
  );
  const net = incoming - outgoing;
  const total = incoming + outgoing;
  return (
    <>
      <View style={s.hero}>
        <View style={s.row}>
          <Text style={s.muted}>Total balance</Text>
          <Text style={s.muted}>
            {day(data.today)} {data.today.slice(0, 4)}
          </Text>
        </View>
        <Text style={s.total} adjustsFontSizeToFit numberOfLines={1}>
          {amount(balance)}
        </Text>
        <View style={s.row}>
          <Text style={s.muted}>This month</Text>
          <Text style={s.muted}>
            {entries} {entries === 1 ? 'transaction' : 'transactions'}
          </Text>
        </View>
        <View style={s.track}>
          {total > 0 && (
            <>
              <View style={[s.inBar, {flex: incoming / total}]} />
              <View style={[s.outBar, {flex: outgoing / total}]} />
            </>
          )}
        </View>
        <View style={s.row}>
          {[incoming, outgoing].map((value, i) => (
            <View key={i} style={s.half}>
              <Text style={i ? s.peach : s.mint}>
                {i ? '↗  Money out' : '↙  Money in'}
              </Text>
              <Text style={s.value} adjustsFontSizeToFit numberOfLines={1}>
                {amount(value)}
              </Text>
            </View>
          ))}
        </View>
        <View style={s.net}>
          <Text style={s.muted}>Net cash flow</Text>
          <Text style={s.white}>
            {net > 0 ? '+' : ''}
            {amount(net)}
          </Text>
        </View>
      </View>
      <View style={s.block}>
        <Text style={s.heading}>Accounts</Text>
        {data.accounts.map(a => (
          <Pressable
            key={a.id}
            accessibilityRole="button"
            onPress={() => open(a.id)}
            style={s.line}>
            <View style={s.badge}>
              <Text style={s.green}>{a.name.charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={[s.label, s.details]}>{a.name}</Text>
            <Text style={s.label}>{amount(a.balance)} ›</Text>
          </Pressable>
        ))}
      </View>
      <Activity
        title="Recent activity"
        period="This month"
        items={recent}
        empty="No transactions this month."
      />
      <Activity
        title="Upcoming"
        period="Next 30 days"
        items={upcoming}
        empty="No scheduled transactions."
      />
    </>
  );
}

const row = {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
} as const;
const s = StyleSheet.create({
  row,
  hero: {padding: 20, borderRadius: 16, backgroundColor: '#0F5526'},
  muted: {color: '#c3ded7', fontSize: 13},
  total: {
    fontSize: 36,
    fontWeight: '700',
    color: 'white',
    marginTop: 6,
    marginBottom: 26,
  },
  track: {
    height: 7,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#42645e',
    flexDirection: 'row',
    marginVertical: 14,
  },
  inBar: {backgroundColor: '#96efc3'},
  outBar: {backgroundColor: '#F2A65A'},
  mint: {color: '#96efc3'},
  peach: {color: '#F2A65A'},
  half: {width: '48%'},
  value: {color: 'white', fontWeight: '600', fontSize: 18, marginTop: 4},
  net: {
    ...row,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderColor: '#39625b',
  },
  white: {color: 'white', fontWeight: '600'},
  block: {
    marginTop: 18,
    backgroundColor: 'white',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  heading: {
    fontSize: 18,
    fontWeight: '700',
    color: '#17231B',
    marginBottom: 10,
  },
  label: {fontWeight: '600', fontSize: 15, color: '#17231B'},
  meta: {color: '#59665D', fontSize: 12, lineHeight: 22, marginBottom: 6},
  line: {
    ...row,
    borderTopColor: '#E4E8E1',
    borderTopWidth: 1,
    paddingVertical: 13,
  },
  details: {flex: 1, marginRight: 8},
  green: {color: '#146B32', fontWeight: '600'},
  badge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    marginRight: 10,
    backgroundColor: '#E6F0EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
