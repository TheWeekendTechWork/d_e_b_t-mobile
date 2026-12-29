import {FitText, useLayout} from './Adaptive';
import React from 'react';
import {TextInput, Pressable, StyleSheet, Text, View} from 'react-native';
import {accountCardColor} from './accountCardColor';
import {Choices, Insights} from './Insights';
import {Row, report, range, periods} from './report';
import {shift} from './analytics';
import {money} from './ledger';

type Item = {
  category?: string | null;
  id: number;
  amount: number;
  description: string;
};
export type Account = {
  activity?: Row[];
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
        t.dates.map(date => ({...t, date, account: a.name, accountId: a.id})),
      ),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const groups = new Map<string, typeof upcoming>();
  for (const item of upcoming) {
    const key = JSON.stringify([
      item.date,
      item.accountId,
      Math.sign(item.amount),
      item.description.trim().toLowerCase().replace(/\s+/g, ' '),
    ]);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  const commitments = [...groups.values()].map(parts => ({
    ...parts[0],
    parts,
    amount: parts.reduce((total, t) => total + t.amount, 0),
  }));
  return {
    balance: sum('balance'),
    incoming: sum('incoming'),
    outgoing: sum('outgoing'),
    entries: sum('entries'),
    recent,
    upcoming,
    commitments,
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
  today,
}: {
  title: string;
  period: string;
  items: (Item & {account: string; date: string; parts?: Item[]})[];
  today?: string;
  empty: string;
}) {
  const [detail, show] = React.useState<string>();
  const [expanded, expand] = React.useState(false);
  return (
    <View style={s.block}>
      <View style={s.row}>
        <Text style={s.heading}>{title}</Text>
        <Text style={s.meta}>{period}</Text>
      </View>
      {!items.length && <Text style={s.meta}>{empty}</Text>}
      {(expanded ? items : items.slice(0, 5)).map(t => {
        const key = t.id + '-' + t.date;
        const grouped = t.parts && t.parts.length > 1;
        const when = today
          ? t.date === shift(today, 1)
            ? 'Tomorrow'
            : t.date <= shift(today, 7)
            ? 'Next 7 days'
            : 'Later'
          : '';
        return (
          <View key={key}>
            <Pressable
              disabled={!grouped}
              accessibilityLabel={t.description}
              accessibilityRole={grouped ? 'button' : undefined}
              onPress={() => show(key === detail ? undefined : key)}
              style={s.line}>
              <View style={s.details}>
                <Text style={s.label}>{t.description}</Text>
                <Text style={s.meta}>
                  {when ? when + ' · ' : ''}
                  {t.date} · {t.account}
                  {grouped
                    ? ' · ' +
                      t.parts?.length +
                      ' entries ' +
                      (detail === key ? '▴' : '▾')
                    : t.category
                    ? ' · ' + t.category
                    : ''}
                </Text>
              </View>
              <Text style={[s.label, t.amount > 0 && s.green]}>
                {t.amount > 0 ? '+' : ''}
                {amount(t.amount)}
              </Text>
            </Pressable>
            {grouped &&
              detail === key &&
              t.parts?.map(part => (
                <Text key={part.id} style={s.meta}>
                  {part.category || 'Uncategorized'} · #{part.id} ·{' '}
                  {amount(part.amount)}
                </Text>
              ))}
          </View>
        );
      })}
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
  const [account, setAccount] = React.useState<number>();
  const [period, setPeriod] = React.useState('6M');
  const [from, setFrom] = React.useState(shift(data.today, -29));
  const [to, setTo] = React.useState(data.today);
  const full = data.accounts.every(a => Array.isArray(a.activity));
  const selected = data.accounts.find(a => a.id === account);
  const scoped = React.useMemo(
    () => (selected ? [selected] : data.accounts),
    [selected, data.accounts],
  );
  const {columns} = useLayout();
  const {start, end, invalid} = range(period, data.today, from, to);
  const stats = React.useMemo(
    () => (full && !invalid ? report(scoped, start, end, data.today) : null),
    [full, invalid, scoped, start, end, data.today],
  );
  if (!data.accounts.length) {
    return (
      <Text style={s.meta}>
        No active accounts. Add one on desktop, then pull down to refresh.
      </Text>
    );
  }
  const {balance, incoming, outgoing, entries, recent, upcoming, commitments} =
    summarize(stats?.scoped ?? scoped);
  const futureIn = upcoming.reduce((n, t) => n + Math.max(t.amount, 0), 0);
  const futureOut = upcoming.reduce((n, t) => n + Math.max(-t.amount, 0), 0);
  const options = ['All active accounts', ...data.accounts.map(a => a.name)];
  const filters = (
    <>
      <Choices
        values={options}
        selected={selected?.name ?? options[0]}
        choose={v => setAccount(data.accounts[options.indexOf(v) - 1]?.id)}
      />
      {full && (
        <>
          <Choices values={periods} selected={period} choose={setPeriod} />
          {period === 'Custom' && (
            <View style={s.row}>
              {[from, to].map((v, i) => (
                <TextInput
                  key={i}
                  accessibilityLabel={i ? 'To' : 'From'}
                  value={v}
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                  style={s.input}
                  onChangeText={i ? setTo : setFrom}
                />
              ))}
            </View>
          )}
        </>
      )}
    </>
  );
  if (full && invalid) {
    return (
      <>
        {filters}
        <Text style={s.meta}>
          Choose valid YYYY-MM-DD dates ending on or before today.
        </Text>
      </>
    );
  }
  const net = incoming - outgoing;
  const total = incoming + outgoing;
  return (
    <>
      {filters}
      {stats && (
        <Text style={s.meta}>
          {start || 'All activity'} – {end} · Current balance
        </Text>
      )}
      <View style={columns && s.split}>
        <View style={[s.hero, columns && s.column]}>
          <View style={s.row}>
            <Text style={s.muted}>Total balance</Text>
            <Text style={s.muted}>
              {day(data.today)} {data.today.slice(0, 4)}
            </Text>
          </View>
          <FitText style={s.total}>{amount(balance)}</FitText>
          <View style={s.row}>
            <Text style={s.muted}>{stats ? period : 'This month'}</Text>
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
                <FitText style={s.value}>{amount(value)}</FitText>
              </View>
            ))}
          </View>
          {stats && (
            <View style={s.net}>
              {stats.metrics.slice(1).map(m => (
                <View key={m.kind} style={s.half}>
                  <Text style={s.muted}>{m.kind}</Text>
                  <FitText style={s.value}>{amount(m.total)}</FitText>
                </View>
              ))}
            </View>
          )}
          <View style={s.net}>
            <Text style={s.muted}>Net cash flow</Text>
            <Text style={s.white}>
              {net > 0 ? '+' : ''}
              {amount(net)}
            </Text>
          </View>
        </View>
        <View style={[s.block, columns && s.side]}>
          <Text style={s.heading}>Accounts</Text>
          {(stats?.scoped ?? scoped).map(a => (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              onPress={() => open(a.id)}
              style={[
                s.line,
                s.account,
                {backgroundColor: accountCardColor(String(a.id))},
              ]}>
              <View style={s.badge}>
                <Text style={s.green}>{a.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={s.details}>
                <Text style={s.label}>{a.name}</Text>
                <Text style={s.meta}>
                  In {amount(a.incoming)}
                  {'\n'}Out {amount(a.outgoing)}
                </Text>
              </View>
              <Text style={s.label}>{amount(a.balance)} ›</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {stats && <Insights stats={stats} end={end} net={futureIn - futureOut} />}
      <Activity
        title="Recent activity"
        period={stats ? period : 'This month'}
        items={recent}
        empty="No transactions in this period."
      />
      <View style={s.block}>
        <Text style={s.heading}>
          {upcoming.length} scheduled · Next 30 days
        </Text>
        <Text style={s.meta}>
          In {amount(futureIn)} · Out {amount(futureOut)} · Net{' '}
          {amount(futureIn - futureOut)}
        </Text>
      </View>
      <Activity
        title="Upcoming"
        period="Next 30 days"
        items={commitments}
        today={data.today}
        empty="No scheduled transactions."
      />
    </>
  );
}

const row = {
  flexDirection: 'row',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
} as const;
const s = StyleSheet.create({
  split: {flexDirection: 'row', gap: 14, alignItems: 'flex-start'},
  column: {flex: 1},
  side: {flex: 1, marginTop: 0},
  row,
  input: {
    width: '48%',
    backgroundColor: 'white',
    padding: 10,
    borderRadius: 12,
    marginBottom: 10,
    color: '#17231B',
  },
  account: {borderRadius: 12, padding: 10, marginBottom: 10},
  hero: {padding: 20, borderRadius: 16, backgroundColor: '#0F5526'},
  muted: {color: '#c3ded7', fontSize: 13},
  total: {
    fontSize: 36,
    fontWeight: '700',
    color: 'white',
    marginTop: 6,
    marginBottom: 16,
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
  details: {flexGrow: 1, flexBasis: 100, marginRight: 8},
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
