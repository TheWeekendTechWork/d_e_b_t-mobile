import {FitText, Sheet, useLayout, Reveal} from './Adaptive';
import React, {useMemo, useState} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Bank,
  Workspace,
  history,
  close,
  forecast,
  transfers,
} from './accountModel';
import {periodHistory, PeriodHistory} from './accountHistory';
import {shift, startFor} from './analytics';
import {range, periods} from './report';
import {money} from './ledger';
import {Choices} from './Insights';
import {accountCardColor} from './accountCardColor';

const cash = (n: number) => money(String(n / 100));
const kinds = ['BANK', 'CREDIT_CARD', 'INVESTMENT', 'CASH'];
const type = (a: Bank) =>
  ['Bank', 'Credit card', 'Investment', 'Cash'][kinds.indexOf(a.type)] ??
  a.type;
const total = (rows: Bank[]) => rows.reduce((n, a) => n + a.balance, 0);
function Line({label, value}: {label: string; value: number}) {
  return (
    <View style={s.row}>
      <Text style={s.flex}>{label}</Text>
      <Text style={[s.bold, value < 0 && s.red]}>{cash(value)}</Text>
    </View>
  );
}
function Trend({trend, mini = false}: {trend: PeriodHistory; mini?: boolean}) {
  const [point, pick] = useState<string>();
  const data = trend.points;
  const selected = data.find(p => p.date === point) ?? data[data.length - 1];
  const low = Math.min(...data.map(p => p.balance)),
    high = Math.max(...data.map(p => p.balance));
  const values = mini
    ? data.filter(
        (_, i) =>
          i % Math.ceil(data.length / 30) === 0 || i === data.length - 1,
      )
    : data;
  return (
    <>
      {!mini && (
        <View style={s.row}>
          <Text style={s.note}>
            {trend.unit} · {selected.date}
          </Text>
          <Text style={s.bold}>{cash(selected.balance)}</Text>
        </View>
      )}
      <View style={[s.chart, mini && s.mini]}>
        {values.map(p => {
          const bar = (
            <View
              style={[
                s.bar,
                p.balance < 0 && s.debt,
                !mini && selected.date === p.date && s.selected,
                {
                  height: (12 +
                    (88 * (p.balance - low)) / Math.max(1, high - low) +
                    '%') as `${number}%`,
                },
              ]}
            />
          );
          return mini ? (
            <View key={p.date} style={s.column}>
              {bar}
            </View>
          ) : (
            <Pressable
              key={p.date}
              accessibilityLabel={p.date + ' ' + cash(p.balance)}
              accessibilityRole="button"
              style={s.column}
              onPress={() => pick(p.date)}>
              {bar}
            </Pressable>
          );
        })}
      </View>
      {!mini && (
        <View style={s.row}>
          <Text style={s.note}>{data[0].date}</Text>
          <Text style={s.note}>{trend.end}</Text>
        </View>
      )}
    </>
  );
}
function Comparison({
  trend,
  compare,
}: {
  trend: PeriodHistory;
  compare: boolean;
}) {
  const [months, show] = useState(0);
  return (
    <>
      <Line label="Period close" value={trend.closing} />
      <Trend trend={trend} />
      <Line label="Opening balance" value={trend.opening} />
      <Line label="Change" value={trend.closing - trend.opening} />
      <View style={s.row}>
        {[trend.incoming, trend.outgoing].map((amount, i) => (
          <View key={i} style={s.cell}>
            <Text style={s.note}>{i ? 'Debit' : 'Credit'}</Text>
            <Text style={[s.bold, i === 1 && s.red]}>{cash(amount)}</Text>
            {compare && (
              <Text style={s.note}>
                Prior {cash(i ? trend.priorOut : trend.priorIn)}
              </Text>
            )}
          </View>
        ))}
      </View>
      <Text style={s.note}>
        {trend.count} transactions
        {compare
          ? ' · Previous ' + trend.priorStart + ' – ' + shift(trend.start, -1)
          : ''}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => show(months ? 0 : 6)}>
        <Text style={s.link}>
          {months ? 'Hide' : 'Show'} monthly closes {months ? '−' : '+'}
        </Text>
      </Pressable>
      {trend.months.slice(0, months).map(m => (
        <View style={s.divider} key={m.date}>
          <Line label={m.date} value={m.balance} />
          <Text style={s.note}>Change {cash(m.change)}</Text>
        </View>
      ))}
      {months > 0 && months < trend.months.length && (
        <Text style={s.link} onPress={() => show(months + 12)}>
          Earlier months
        </Text>
      )}
    </>
  );
}
function Details({
  account: a,
  trend,
  compare,
  dismiss,
}: {
  account: Bank;
  trend: PeriodHistory;
  compare: boolean;
  dismiss: () => void;
}) {
  const [limit, more] = useState(20);
  const items = a.activity
    .filter(t => t[1] >= trend.start && t[1] <= trend.end)
    .sort((x, y) => y[2].localeCompare(x[2]) || y[0] - x[0]);
  const flows = (effective: boolean) =>
    a.activity.reduce(
      ([credit, debit], t) =>
        effective && t[2] <= a.baselineAt
          ? [credit, debit]
          : [credit + Math.max(0, t[4]), debit + Math.max(0, -t[4])],
      [0, 0],
    );
  const lifetime = flows(false),
    after = flows(true);
  return (
    <Sheet visible animationType="slide" onRequestClose={dismiss}>
      <View style={s.modal}>
        <View style={s.row}>
          <Text style={[s.title, s.flex]}>{a.name}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close account"
            onPress={dismiss}>
            <Text style={s.link}>Close</Text>
          </Pressable>
        </View>
        <ScrollView>
          <Text style={s.note}>
            {type(a)} · {a.archived ? 'Archived' : 'Active'} · {trend.start} –{' '}
            {trend.end}
          </Text>
          <Line label="Current balance" value={a.balance} />
          <View style={s.panel}>
            <Comparison trend={trend} compare={compare} />
          </View>
          <View style={s.panel}>
            <Text style={s.title}>Verified balance</Text>
            <Line label={a.baselineAt.replace('T', ' ')} value={a.baseline} />
            <Text style={s.note}>
              Balances before this cutoff are estimates. Only later activity
              affects the verified balance.
            </Text>
            <Line label="Credit after cutoff" value={after[0]} />
            <Line label="Debit after cutoff" value={after[1]} />
            <Line label="Lifetime credit" value={lifetime[0]} />
            <Line label="Lifetime debit" value={lifetime[1]} />
          </View>
          <View style={s.panel}>
            <Text style={s.title}>Activity · {items.length}</Text>
            {!items.length && (
              <Text style={s.note}>No transactions in this period.</Text>
            )}
            {items.slice(0, limit).map(t => (
              <View style={s.divider} key={t[0]}>
                <Line label={t[3]} value={t[4]} />
                <Text style={s.note}>
                  {t[1]} · {t[6] || 'Uncategorized'}
                </Text>
              </View>
            ))}
            {limit < items.length && (
              <Text style={s.link} onPress={() => more(limit + 20)}>
                Show more
              </Text>
            )}
          </View>
        </ScrollView>
      </View>
    </Sheet>
  );
}
function Statement({data}: {data: Workspace}) {
  const [id, select] = useState(data.accounts[0]?.id);
  const [day, setDay] = useState(data.today);
  const [input, setInput] = useState('');
  const [count, more] = useState(5);
  const a = data.accounts.find(x => x.id === id) ?? data.accounts[0];
  if (!a) {
    return null;
  }
  const h = history(a);
  const valid = !range('Custom', data.today, day, day).invalid;
  const ledger = close(h, day);
  const amount = /^-?\d{1,12}(\.\d{1,2})?$/.test(input)
    ? Math.round(Number(input) * 100)
    : null;
  const names = data.accounts.map(
    x => x.name + (x.archived ? ' (archived)' : ''),
  );
  const events = data.events?.filter(e => e.account === a.id);
  return (
    <View style={s.panel}>
      <Text style={s.title}>Statement review</Text>
      <Choices
        values={names}
        selected={names[data.accounts.indexOf(a)]}
        choose={v => {
          select(data.accounts[names.indexOf(v)].id);
          setInput('');
          more(5);
        }}
      />
      <Text style={s.note}>Compare locally. Nothing is saved.</Text>
      <View style={s.row}>
        <TextInput
          accessibilityLabel="Statement date"
          style={s.input}
          value={day}
          maxLength={10}
          placeholder="YYYY-MM-DD"
          onChangeText={setDay}
        />
        <TextInput
          accessibilityLabel="Statement balance"
          style={s.input}
          placeholder="Balance (₹)"
          value={input}
          onChangeText={setInput}
        />
      </View>
      {valid ? (
        <>
          <Line label="Ledger close" value={ledger} />
          {amount !== null && (
            <Line
              label={amount === ledger ? 'Matched' : 'Statement minus ledger'}
              value={amount - ledger}
            />
          )}
        </>
      ) : (
        <Text style={s.red}>Enter a valid date through today.</Text>
      )}
      {input !== '' && amount === null && (
        <Text style={s.red}>Use a number with up to two decimal places.</Text>
      )}
      <Text style={s.heading}>Saved checks and imports</Text>
      {!events ? (
        <Text style={s.note}>History unavailable.</Text>
      ) : !events.length ? (
        <Text style={s.note}>No saved checks or imports.</Text>
      ) : (
        events.slice(0, count).map(e => (
          <View key={e.id} style={s.divider}>
            {e.kind === 'reconciliation' ? (
              <>
                <Line
                  label={e.details.date + ' · Difference'}
                  value={e.details.statement - e.details.ledger}
                />
                <Text style={s.note}>
                  Statement {cash(e.details.statement)} · Ledger{' '}
                  {cash(e.details.ledger)}
                </Text>
                {close(h, e.details.date) !== e.details.ledger && (
                  <Text style={s.red}>Ledger changed since this check</Text>
                )}
              </>
            ) : (
              <>
                <Text style={s.bold}>
                  {e.details.format.toUpperCase()} · {e.created.slice(0, 10)}
                </Text>
                <Text style={s.note}>
                  {e.details.start} – {e.details.end} · {e.details.inserted} of{' '}
                  {e.details.total} saved · {e.details.duplicates} duplicates ·{' '}
                  {e.details.discarded} dropped · {e.details.invalid} invalid
                </Text>
              </>
            )}
          </View>
        ))
      )}
      {events && events.length > count && (
        <Text style={s.link} onPress={() => more(count + 10)}>
          More history
        </Text>
      )}
    </View>
  );
}
function Health({data}: {data: Workspace}) {
  const [days, setDays] = useState('30 days'),
    [limit, more] = useState(5);
  const {today, accounts} = data;
  const active = accounts.filter(a => !a.archived);
  const rows = active.map(history);
  const year = periodHistory(rows, startFor('1y', today), today);
  const assets = rows.reduce((n, h) => n + Math.max(0, close(h, today)), 0);
  const through = shift(today, parseInt(days, 10));
  const forecasts = active.map((a, i) => forecast(a, rows[i], today, through));
  const pairs = useMemo(() => transfers(accounts), [accounts]);
  return (
    <>
      <View style={s.panel}>
        <Text style={s.title}>Net worth · 1 year</Text>
        <Line label="Through today" value={year.closing} />
        <Line label="Annual change" value={year.closing - year.opening} />
        <Trend trend={year} />
        <Text style={s.heading}>Assets and liabilities</Text>
        <Line label="Assets" value={assets} />
        <Line label="Debt" value={assets - year.closing} />
        {active.map((a, i) => (
          <Line key={a.id} label={a.name} value={close(rows[i], today)} />
        ))}
        <Text style={s.note}>
          Active accounts only. Excludes future entries.
        </Text>
      </View>
      <View style={s.panel}>
        <Text style={s.title}>Projected balances</Text>
        <Choices
          values={['7 days', '30 days', '90 days']}
          selected={days}
          choose={setDays}
        />
        <Line
          label={'Through ' + through}
          value={forecasts.reduce((n, f) => n + f.projected, 0)}
        />
        <Text style={s.note}>
          Includes posted future entries and unbooked recurring activity.
        </Text>
        {forecasts.map((f, i) => (
          <View key={active[i].id} style={s.divider}>
            <Line label={active[i].name} value={f.projected} />
            <Text style={s.note}>
              Today {cash(f.starting)} · In {cash(f.incoming)} · Out{' '}
              {cash(f.outgoing)}
            </Text>
          </View>
        ))}
      </View>
      <Statement data={data} />
      <View style={s.panel}>
        <Text style={s.title}>Possible internal transfers</Text>
        <Text style={s.note}>
          Across active and archived accounts. Confirm on desktop.
        </Text>
        {!pairs.length && <Text style={s.note}>No matching transfers.</Text>}
        {pairs.slice(0, limit).map(({debit, credit, reason}) => (
          <View key={debit.id} style={s.divider}>
            <Line
              label={debit.account.name + ' → ' + credit.account.name}
              value={credit.amount}
            />
            <Text style={s.note}>
              {debit.date} · {debit.description}
              {'\n'}
              {credit.date} · {credit.description}
            </Text>
            <Text style={s.bold}>{reason}</Text>
          </View>
        ))}
        {pairs.length > limit && (
          <Text style={s.link} onPress={() => more(limit + 10)}>
            More transfers
          </Text>
        )}
      </View>
    </>
  );
}

export function Accounts({data, initial}: {data: Workspace; initial: number}) {
  const {columns} = useLayout();
  const {accounts, today} = data;
  const [tab, setTab] = useState(0),
    [selected, select] = useState(initial);
  const [period, setPeriod] = useState('All time');
  const [from, setFrom] = useState(startFor('30d', today)),
    [to, setTo] = useState(today);
  const active = accounts.filter(a => !a.archived);
  const tabs = [
    'Active (' + active.length + ')',
    'Archived (' + (accounts.length - active.length) + ')',
    'Financial health',
  ];
  const visible = accounts
    .filter(a => a.archived === (tab === 1))
    .sort(
      (a, b) =>
        kinds.indexOf(a.type) - kinds.indexOf(b.type) || b.balance - a.balance,
    );
  const {start, end, invalid} = range(period, today, from, to);
  const rows = visible.map(history);
  const first =
    start ||
    rows.reduce(
      (d, h) => (h.days.length && h.days[0].date < d ? h.days[0].date : d),
      today,
    );
  const valid = !invalid && first >= '1100-01-01';
  const combined =
    valid && tab !== 2 && rows.length ? periodHistory(rows, first, end) : null;
  const trends = combined ? rows.map(h => periodHistory([h], first, end)) : [];
  const distribution = trends
    .map((t, i) => ({account: visible[i], amount: t.closing}))
    .filter(d => d.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const positive = distribution.reduce((n, d) => n + d.amount, 0);
  const index = visible.findIndex(a => a.id === selected);
  const metrics: [string, number][] = [
    [
      'Liquid funds',
      total(active.filter(a => ['BANK', 'CASH'].includes(a.type))),
    ],
    ['Investments', total(active.filter(a => a.type === 'INVESTMENT'))],
    ['Outstanding debt', -total(active.filter(a => a.balance < 0))],
  ];
  return (
    <>
      <View style={s.hero}>
        <Text style={s.light}>Total balance · {active.length} active</Text>
        <FitText style={s.total}>{cash(total(active))}</FitText>
        {metrics.map(([name, n]) => (
          <View style={s.row} key={name}>
            <Text style={s.light}>{name}</Text>
            <Text style={s.white}>{cash(n)}</Text>
          </View>
        ))}
      </View>
      <Choices
        values={tabs}
        selected={tabs[tab]}
        choose={v => {
          setTab(tabs.indexOf(v));
          select(0);
        }}
      />
      <Reveal key={tab}>
        {tab === 2 ? (
          <Health data={data} />
        ) : !visible.length ? (
          <Text style={s.note}>No {tab ? 'archived' : 'active'} accounts.</Text>
        ) : (
          <>
            <Choices
              values={['All time', ...periods.filter(p => p !== 'All time')]}
              selected={period}
              choose={setPeriod}
            />
            {period === 'Custom' && (
              <View style={s.row}>
                <TextInput
                  accessibilityLabel="From"
                  style={s.input}
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                  value={from}
                  onChangeText={setFrom}
                />
                <TextInput
                  accessibilityLabel="To"
                  style={s.input}
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                  value={to}
                  onChangeText={setTo}
                />
              </View>
            )}
            {!combined ? (
              <Text style={s.red}>
                Enter valid YYYY-MM-DD dates through today.
              </Text>
            ) : (
              <>
                <Text style={s.note}>
                  {first} – {end} · {visible.length} accounts
                </Text>
                <View style={columns && s.grid}>
                  {visible.map((a, i) => {
                    const t = trends[i],
                      days = rows[i].days;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={'View ' + a.name + ' details'}
                        key={a.id}
                        onPress={() => select(a.id)}
                        style={[
                          s.panel,
                          columns && s.tile,
                          {backgroundColor: accountCardColor(String(a.id))},
                        ]}>
                        <View style={s.row}>
                          <Text style={[s.title, s.flex]}>{a.name}</Text>
                          <Text style={s.note}>{type(a)} ↗</Text>
                        </View>
                        <Text style={[s.amount, a.balance < 0 && s.red]}>
                          {cash(a.balance)}
                        </Text>
                        <Line
                          label="Period change"
                          value={t.closing - t.opening}
                        />
                        <Trend mini trend={t} />
                        <View style={s.row}>
                          <Text style={s.bold}>In {cash(t.incoming)}</Text>
                          <Text style={s.red}>Out {cash(t.outgoing)}</Text>
                        </View>
                        <Text style={s.note}>
                          Lifetime · {a.activity.length} transactions
                          {days.length
                            ? ' · Last ' + days[days.length - 1].date
                            : ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={s.panel}>
                  <Text style={s.title}>Consolidated trends</Text>
                  <Comparison
                    key={first + end + tab}
                    trend={combined}
                    compare={!!start}
                  />
                  {visible.some(a => first <= a.baselineAt.slice(0, 10)) && (
                    <Text style={s.note}>
                      Balances before the verified dates are estimates.
                    </Text>
                  )}
                </View>
                <View style={s.panel}>
                  <Text style={s.title}>Balance distribution</Text>
                  <Text style={s.note}>
                    Positive closing balances · {cash(positive)}
                  </Text>
                  {distribution.map(({account, amount}) => (
                    <Pressable
                      accessibilityRole="button"
                      key={account.id}
                      onPress={() => select(account.id)}
                      style={s.divider}>
                      <Line
                        label={
                          account.name +
                          ' · ' +
                          ((100 * amount) / positive).toFixed(1) +
                          '%'
                        }
                        value={amount}
                      />
                      <View style={s.track}>
                        <View
                          style={[
                            s.portion,
                            {
                              width: ((100 * amount) / positive +
                                '%') as `${number}%`,
                            },
                          ]}
                        />
                      </View>
                    </Pressable>
                  ))}
                </View>
                {index >= 0 && (
                  <Details
                    account={visible[index]}
                    trend={trends[index]}
                    compare={!!start}
                    dismiss={() => select(0)}
                  />
                )}
              </>
            )}
          </>
        )}
      </Reveal>
    </>
  );
}

const s = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  tile: {width: '49%'},
  modal: {flex: 1, backgroundColor: '#F5F7F2', padding: 18},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 5,
  },
  flex: {flex: 1, color: '#17231B', fontWeight: '500'},
  panel: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 18,
    marginVertical: 7,
  },
  hero: {
    backgroundColor: '#0F5526',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  light: {color: '#D4EADC'},
  white: {color: '#FFFFFF', fontWeight: '600'},
  total: {
    fontSize: 32,
    fontWeight: '700',
    marginVertical: 10,
    color: '#FFFFFF',
  },
  title: {fontSize: 18, fontWeight: '700', color: '#17231B', marginBottom: 6},
  heading: {
    color: '#17231B',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 16,
    marginBottom: 6,
  },
  amount: {fontSize: 24, fontWeight: '700', color: '#17231B'},
  bold: {color: '#17231B', fontWeight: '600'},
  red: {color: '#A32F30', fontWeight: '600'},
  link: {color: '#146B32', paddingVertical: 13, fontWeight: '700'},
  note: {color: '#526358', fontSize: 12, lineHeight: 19},
  divider: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: '#E4E8E1',
  },
  cell: {
    flexGrow: 1,
    flexBasis: 120,
    padding: 10,
    backgroundColor: '#F5F7F2',
    borderRadius: 12,
    gap: 4,
  },
  input: {
    flexGrow: 1,
    flexBasis: 125,
    padding: 10,
    backgroundColor: '#FAFBF8',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD6CC',
    color: '#17231B',
  },
  chart: {height: 92, flexDirection: 'row', gap: 2, marginVertical: 6},
  mini: {height: 32},
  column: {flex: 1, justifyContent: 'flex-end'},
  bar: {borderRadius: 3, backgroundColor: '#267855'},
  debt: {backgroundColor: '#B23A3A'},
  selected: {backgroundColor: '#F2A65A'},
  track: {height: 6, backgroundColor: '#E4E8E1', borderRadius: 6},
  portion: {height: 6, borderRadius: 6, backgroundColor: '#146B32'},
});
