import {AccountPicker} from './AccountPicker';
import {FitText, Sheet, useLayout, Reveal} from './Adaptive';
import React, {useEffect, useMemo, useState} from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  NativeModules,
  TextInput,
  requireNativeComponent,
  ViewProps,
} from 'react-native';
import {Workspace} from './accountModel';
import {Choices} from './Insights';
import {range, periods} from './report';
import {iso, shift, startFor} from './analytics';
import {project, sankey, rupees, parseLimit} from './advancedAnalytics';
import {
  analyze,
  Entries,
  grouped,
  merchant,
  signals,
  Summary,
  totals,
  transactions,
} from './visualModel';

type Open = (title: string, items: Entries) => void;
type Section = {stats: Summary; open: Open};
const Chart = requireNativeComponent<
  ViewProps & {values?: number[]; ribbons?: ReturnType<typeof sankey>['left']}
>('DebtFlowChart');
const sections = ['Cash flow', 'Allocation', 'Patterns', 'Calendar', 'Budgets'];
const pct = (amount: number, total: number) =>
  total ? (amount * 100) / total : 0;
function Card({title, children}: {title: string; children: React.ReactNode}) {
  return (
    <View style={s.card}>
      <Text style={s.title}>{title}</Text>
      {children}
    </View>
  );
}
function Metric({
  name,
  value,
  onPress,
  note,
  color,
  share,
}: {
  name: string;
  value: number;
  onPress?: () => void;
  note?: string;
  color?: string;
  share?: number;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={name}
      disabled={!onPress}
      onPress={onPress}
      style={s.metric}>
      <View style={s.row}>
        <Text style={[s.strong, s.flex]}>{name}</Text>
        <Text style={[s.strong, value < 0 && s.red]}>
          {rupees(value)}
          {onPress ? ' ↗' : ''}
        </Text>
      </View>
      {!!note && <Text style={s.note}>{note}</Text>}
      {share !== undefined && (
        <View style={s.track}>
          <View
            style={[
              s.fill,
              {
                width: (Math.min(share, 100) + '%') as `${number}%`,
                backgroundColor: color ?? '#146B32',
              },
            ]}
          />
        </View>
      )}
    </Pressable>
  );
}
function Details({
  title,
  items,
  close,
}: {
  title: string;
  items: Entries;
  close: () => void;
}) {
  const [page, setPage] = useState(0);
  const count = Math.max(1, Math.ceil(items.length / 20));
  return (
    <Sheet visible animationType="slide" onRequestClose={close}>
      <View style={s.modal}>
        <View style={s.row}>
          <Text style={[s.title, s.flex]}>{title}</Text>
          <Text accessibilityRole="button" onPress={close} style={s.link}>
            Close
          </Text>
        </View>
        <Text style={s.note}>
          {items.length} transactions · Net {rupees(totals(items).net)}
        </Text>
        <ScrollView key={page}>
          {items.slice(page * 20, page * 20 + 20).map(t => (
            <Metric
              key={t.id}
              name={t.description}
              value={t.amount}
              note={t.date + ' · ' + t.account + ' · ' + t.category}
            />
          ))}
        </ScrollView>
        {count > 1 && (
          <View style={s.row}>
            <Text
              disabled={!page}
              onPress={() => setPage(page - 1)}
              style={page ? s.link : s.note}>
              Previous
            </Text>
            <Text>
              {page + 1} / {count}
            </Text>
            <Text
              disabled={page + 1 === count}
              style={page + 1 < count ? s.link : s.note}
              onPress={() => setPage(page + 1)}>
              Next
            </Text>
          </View>
        )}
      </View>
    </Sheet>
  );
}
const bucketWidth = 38;
function Flow({stats: v, open}: Section) {
  const [index, focus] = useState(-1);
  const [horizon, setHorizon] = useState('30 days');
  const forecast = project(v.days, v.first, v.last, parseInt(horizon, 10));
  const high = Math.max(1, ...v.buckets.flatMap(b => [b.incoming, b.outgoing]));
  const latest = v.days[v.days.length - 1]?.date ?? v.last;
  const active = index >= 0 ? index : v.buckets.findIndex(b => b.end >= latest);
  const chosen = v.buckets[active] ?? v.buckets[v.buckets.length - 1];
  const plot = React.useRef<ScrollView>(null);
  const [width, measure] = useState(0);
  useEffect(() => {
    if (width) {
      plot.current?.scrollTo({
        x: Math.max(0, (active + 0.5) * bucketWidth - width / 2),
        animated: false,
      });
    }
  }, [active, width]);
  const label =
    chosen.start === chosen.end
      ? chosen.end
      : chosen.start + ' – ' + chosen.end;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Net cash flow"
        style={s.hero}
        onPress={() => open('Net cash flow', v.rows)}>
        <Text style={s.light}>Net cash flow ↗</Text>
        <FitText style={s.total}>{rupees(v.net)}</FitText>
        <Text style={s.light}>
          {v.rows.length} transactions · {v.length} days
        </Text>
      </Pressable>
      <Card title={v.unit + ' cash flow'}>
        <Metric
          name="Money in"
          value={v.incoming}
          onPress={() =>
            open(
              'Money in',
              v.rows.filter(t => t.amount > 0),
            )
          }
        />
        <Metric
          name="Money out"
          value={v.outgoing}
          onPress={() => open('Money out', v.debits)}
        />
        <Metric
          name="Daily average out"
          value={Math.round(v.outgoing / v.length)}
        />
        <Text style={s.note}>Green above · Credits Orange below · Debits</Text>
        <ScrollView
          horizontal
          ref={plot}
          onLayout={event => measure(event.nativeEvent.layout.width)}
          contentContainerStyle={s.plot}>
          {v.buckets.map((b, i) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Period ending ' + b.end}
              key={b.end}
              onPress={() => {
                focus(i);
                open(
                  b.start === b.end ? b.end : b.start + ' – ' + b.end,
                  v.rows.filter(t => t.date >= b.start && t.date <= b.end),
                );
              }}
              style={[s.bucket, b === chosen && s.focus]}>
              <View style={s.above}>
                <View style={[s.credit, {height: (72 * b.incoming) / high}]} />
              </View>
              <View style={s.below}>
                <View style={[s.debit, {height: (72 * b.outgoing) / high}]} />
              </View>
              <Text style={s.tick}>
                {v.unit === 'Yearly'
                  ? b.end.slice(0, 4)
                  : v.unit === 'Monthly'
                  ? b.end.slice(2, 7)
                  : b.end.slice(5)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={s.strong}>{label}</Text>
        <Text style={s.note}>
          In {rupees(chosen.incoming)} · Out {rupees(chosen.outgoing)}
        </Text>
        <Text
          style={s.link}
          onPress={() =>
            open(
              label,
              v.rows.filter(
                t => t.date >= chosen.start && t.date <= chosen.end,
              ),
            )
          }>
          View period transactions →
        </Text>
        {!!v.peak?.outgoing && (
          <Metric
            name="Largest debit day"
            value={v.peak.outgoing}
            note={v.peak.date}
            onPress={() =>
              open(
                'Largest debit day',
                v.debits.filter(t => t.date === v.peak?.date),
              )
            }
          />
        )}
      </Card>
      <Card title="Cumulative cash flow">
        <Text style={s.note}>
          Net movement from zero · {v.first} – {v.last}
        </Text>
        <View>
          <Chart values={v.buckets.map(b => b.net)} style={s.chart} />
          <View style={[StyleSheet.absoluteFill, s.rowChart]}>
            {v.buckets.map((b, i) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Cumulative to ' + b.end}
                key={b.end}
                style={[s.flex, chosen === b && s.focus]}
                onPress={() => {
                  focus(i);
                  open(
                    'Through ' + b.end,
                    v.rows.filter(t => t.date <= b.end),
                  );
                }}
              />
            ))}
          </View>
        </View>
        <Metric
          name={'Through ' + chosen.end}
          value={chosen.net}
          onPress={() =>
            open(
              'Through ' + chosen.end,
              v.rows.filter(t => t.date <= chosen.end),
            )
          }
        />
      </Card>
      <Card title="Period summary">
        <Text style={s.body}>{v.brief}</Text>
        <Text style={s.note}>Calculated on device · TextRank</Text>
      </Card>
      <Card title="Cash flow forecast">
        <Choices
          values={['7 days', '14 days', '30 days']}
          selected={horizon}
          choose={setHorizon}
        />
        {forecast ? (
          <>
            <Text style={s.note}>
              {forecast.weeks} trailing weeks · Weekday averages, not a balance
              prediction
            </Text>
            <Chart values={forecast.points.map(p => p.net)} style={s.chart} />
            <Metric
              name={'Net through ' + forecast.final.date}
              value={forecast.final.net}
              note={
                'In ' +
                rupees(forecast.final.incoming) +
                ' · Out ' +
                rupees(forecast.final.outgoing)
              }
            />
          </>
        ) : (
          <Text style={s.note}>
            Choose at least two complete weeks with four active days across
            weeks and activity in the last seven days.
          </Text>
        )}
      </Card>
    </>
  );
}
function Allocation({stats: v, open}: Section) {
  const [purpose, select] = useState('All debits');
  const diagram = sankey(v.incoming, v.breakdown);
  const filtered = v.debits.filter(
    t => purpose === 'All debits' || purpose === t.kind,
  );
  const ranked = grouped(filtered, t => t.category);
  const sum = totals(filtered).outgoing;
  return (
    <>
      <Card title="Where the money went">
        <Text style={s.note}>
          Sources on the left · Uses on the right. Ribbon widths show the share
          of {rupees(diagram.total)}.
        </Text>
        {diagram.left.map(n => (
          <Metric
            key={n.name}
            name={n.name}
            value={n.amount}
            share={pct(n.amount, diagram.total)}
            color={n.color}
          />
        ))}
        <Chart
          accessibilityLabel="Cash flow Sankey diagram"
          style={s.ribbons}
          ribbons={[
            ...diagram.left.map(n => ({...n, left: true})),
            ...diagram.right.map(n => ({...n, left: false})),
          ]}
        />
        {diagram.right
          .filter(n => n.name === 'Net inflow')
          .map(n => (
            <Metric
              key={n.name}
              name={n.name}
              value={n.amount}
              share={pct(n.amount, diagram.total)}
              color={n.color}
            />
          ))}
        <Text style={s.note}>Tap a purpose to filter the ranking below.</Text>
        {v.breakdown.map(g => (
          <Metric
            key={g.name}
            name={(purpose === g.name ? '✓ ' : '') + g.name}
            value={g.amount}
            share={pct(g.amount, v.outgoing)}
            color={g.color}
            note={pct(g.amount, v.outgoing).toFixed(1) + '% of debits'}
            onPress={() => select(g.name === purpose ? 'All debits' : g.name)}
          />
        ))}
      </Card>
      <Card title={purpose + ' by category'}>
        <Text style={s.note}>
          {rupees(sum)} across {filtered.length} debits
        </Text>
        {purpose !== 'All debits' && (
          <Text style={s.link} onPress={() => select('All debits')}>
            Show all debits
          </Text>
        )}
        {!ranked.length && <Text style={s.note}>No matching debits.</Text>}
        {ranked.map(g => (
          <Metric
            key={g.name}
            name={g.name}
            value={g.amount}
            share={pct(g.amount, sum)}
            note={
              g.rows.length +
              ' transactions · ' +
              pct(g.amount, sum).toFixed(1) +
              '%'
            }
            onPress={() => open(g.name, g.rows)}
          />
        ))}
      </Card>
    </>
  );
}
function Patterns({
  stats: v,
  open,
  all,
  catalog,
}: {all: Entries; catalog: Workspace['catalog']} & Section) {
  const data = useMemo(
    () => signals(all, v.first, v.last, new Set(catalog?.map(c => c[1]))),
    [all, catalog, v.first, v.last],
  );
  const [tab, choose] = useState('Merchants');
  const previous = totals(v.previous);
  const labels = ['Merchants', 'Suggestions', 'Recurring', 'Unusual'];
  const groups = [
    data.merchants,
    data.suggestions,
    data.recurring,
    data.anomalies,
  ];
  return (
    <>
      <Card title="Period comparison">
        {previous.count ? (
          <>
            <Text style={s.note}>
              {v.prior} – {shift(v.first, -1)} · {previous.count} prior
              transactions
            </Text>
            {(['incoming', 'outgoing', 'net'] as const).map((key, i) => (
              <Metric
                key={key}
                name={['Money in change', 'Money out change', 'Net change'][i]}
                value={v[key] - previous[key]}
                note={
                  'Previous ' +
                  rupees(previous[key]) +
                  (previous[key] && i < 2
                    ? ' · ' +
                      pct(v[key] - previous[key], previous[key]).toFixed(1) +
                      '%'
                    : '')
                }
              />
            ))}
            <Text
              onPress={() => open('Previous period', v.previous)}
              style={s.link}>
              Previous transactions →
            </Text>
          </>
        ) : (
          <Text style={s.note}>
            {v.prior
              ? 'No activity in the previous period.'
              : 'Select a shorter range to compare periods.'}
          </Text>
        )}
      </Card>
      <Card title="Spending intelligence">
        <Text style={s.note}>
          Excludes investment, debt repayment and internal transfer debits.
        </Text>
        <Choices values={labels} selected={tab} choose={choose} />
        <Text style={s.note}>
          {groups[labels.indexOf(tab)].length} results · {data.uncategorized}{' '}
          uncategorized payments
        </Text>
        {tab === 'Merchants' &&
          data.merchants.map(g => (
            <Metric
              key={g.name}
              name={g.name}
              value={g.amount}
              note={g.rows.length + ' payments'}
              share={pct(g.amount, data.merchants[0].amount)}
              onPress={() => open(g.name, [...g.rows].reverse())}
            />
          ))}
        {tab === 'Suggestions' && (
          <>
            <Text style={s.note}>
              Suggestions only. Apply categories on desktop.
            </Text>
            {data.suggestions.map(({item, category, reason}) => (
              <Metric
                key={item.id}
                name={merchant(item.description) + ' → ' + category}
                value={-item.amount}
                note={item.date + ' · ' + reason}
                onPress={() => open(category, [item])}
              />
            ))}
          </>
        )}
        {tab === 'Recurring' &&
          data.recurring.map(({item, items, interval}) => (
            <Metric
              key={item.id}
              name={merchant(item.description)}
              value={-item.amount}
              note={interval + ' · ' + item.account + ' · ' + item.date}
              onPress={() =>
                open(interval + ' · Matching history', [...items].reverse())
              }
            />
          ))}
        {tab === 'Unusual' &&
          data.anomalies.map(({item, baseline}) => (
            <Metric
              key={item.id}
              name={item.description}
              value={-item.amount}
              note={item.date + ' · Usual median ' + rupees(baseline)}
              onPress={() => open('Unusual debit', [item])}
            />
          ))}
      </Card>
    </>
  );
}
function Month({
  month,
  change,
  min,
  max,
}: {
  month: string;
  change: (value: string) => void;
  min?: string;
  max?: string;
}) {
  function move(delta: number) {
    const d = new Date(month + '-01');
    d.setUTCMonth(d.getUTCMonth() + delta);
    change(iso(d).slice(0, 7));
  }
  return (
    <View style={s.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        disabled={month <= (min ?? '0001-01')}
        onPress={() => move(-1)}>
        <Text style={s.link}>‹ Prev</Text>
      </Pressable>
      <Text style={s.strong}>{month}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next month"
        disabled={month >= (max ?? '9999-12')}
        onPress={() => move(1)}>
        <Text style={s.link}>Next ›</Text>
      </Pressable>
    </View>
  );
}
function Calendar({stats: v, open}: Section) {
  const [month, change] = useState(v.days[v.days.length - 1].date.slice(0, 7));
  const [filter, set] = useState('All debits');
  const amount = (d: string) => {
    const day = v.map.get(d);
    return (filter === 'All debits' ? day?.outgoing : day?.expense) ?? 0;
  };
  const peak = v.days.reduce((n, d) => Math.max(n, amount(d.date)), 1);
  const first = new Date(month + '-01'),
    offset = (first.getUTCDay() + 6) % 7;
  first.setUTCMonth(first.getUTCMonth() + 1, 0);
  const colors = ['#F1F4EE', '#CEEAD6', '#93D1A7', '#438862', '#0F5526'];
  return (
    <Card title="Spending calendar">
      <Choices
        values={['All debits', 'Expenditure only']}
        selected={filter}
        choose={set}
      />
      <Month
        month={month}
        change={change}
        min={v.first.slice(0, 7)}
        max={v.last.slice(0, 7)}
      />
      <View style={s.grid}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, i) => (
          <Text key={i} style={s.dayName}>
            {letter}
          </Text>
        ))}
        {Array.from({length: offset + first.getUTCDate()}, (_, i) => {
          const date = month + '-' + String(i - offset + 1).padStart(2, '0');
          if (i < offset || date < v.first || date > v.last) {
            return <View key={i} style={s.cell} />;
          }
          const value = amount(date),
            level = Math.ceil(4 * Math.sqrt(value / peak));
          return (
            <Pressable
              accessibilityLabel={date + ' · ' + rupees(value)}
              accessibilityRole="button"
              disabled={!v.map.has(date)}
              key={i}
              style={[s.cell, {backgroundColor: colors[level]}]}
              onPress={() =>
                open(
                  date,
                  v.rows.filter(t => t.date === date),
                )
              }>
              <Text style={[s.strong, level > 2 && s.white]}>
                {i - offset + 1}
              </Text>
              <FitText style={[s.tick, level > 2 && s.white]}>
                {v.map.has(date) ? '₹' + Math.round(value / 100) : '–'}
              </FitText>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.note}>
        Darker days show higher spending. Day totals are rounded to rupees. Tap
        a day for all entries.
      </Text>
    </Card>
  );
}
type Limits = Record<string, number>;
function BudgetEditor({
  scope,
  month,
  all,
  catalog,
  open,
}: {
  scope: string;
  month: string;
  all: Entries;
  catalog: Workspace['catalog'];
  open: Open;
}) {
  const [limits, update] = useState<Limits>({});
  const [busy, wait] = useState(true);
  const [error, fail] = useState(false);
  const [target, select] = useState('Overall');
  const [text, write] = useState('');
  useEffect(() => {
    let current = true;
    NativeModules.DebtCloud.limits(scope, null)
      .then((raw: string) => {
        if (current) {
          update(JSON.parse(raw));
          wait(false);
        }
      })
      .catch(() => {
        if (current) {
          fail(true);
        }
      });
    return () => {
      current = false;
    };
  }, [scope]);
  async function save(key: string, n: number | null) {
    const next = {...limits};
    if (n === null) {
      delete next[key];
    } else {
      next[key] = n;
    }
    wait(true);
    try {
      update(
        JSON.parse(
          await NativeModules.DebtCloud.limits(scope, JSON.stringify(next)),
        ),
      );
      write('');
      fail(false);
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  const items = all.filter(t => t.date.startsWith(month) && t.amount < 0);
  const spend = items.filter(t => t.kind === 'Expenditure');
  const categories = new Map<string, string>([['0', 'Overall']]);
  catalog?.forEach(([id, name, purpose]) => {
    if (purpose === 'Expenditure') {
      categories.set(String(id), name);
    }
  });
  spend.forEach(t => categories.set(String(t.categoryId), t.category));
  const options = [...categories];
  const selected = options.find(([, name]) => name === target)?.[0] ?? '0';
  const limit = parseLimit(text);
  return (
    <>
      <Metric
        value={totals(spend).outgoing}
        name="Classified expenditure"
        onPress={() => open(month, spend)}
        note={
          rupees(
            totals(items.filter(t => t.kind === 'Needs review')).outgoing,
          ) + ' awaiting review excluded'
        }
      />
      <Choices
        values={options.map(o => o[1])}
        selected={target}
        choose={v => {
          select(v);
          write('');
        }}
      />
      <View style={s.row}>
        <TextInput
          style={s.input}
          placeholder="₹ monthly limit"
          accessibilityLabel="Monthly limit"
          keyboardType="decimal-pad"
          value={text}
          onChangeText={write}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save limit"
          disabled={busy || !limit}
          onPress={() => save(selected, limit)}
          style={[s.button, (busy || !limit) && s.disabled]}>
          <Text style={s.white}>
            {limits[selected] ? 'Update' : 'Set limit'}
          </Text>
        </Pressable>
      </View>
      {text !== '' && !limit && (
        <Text style={s.red}>
          Enter a positive amount with up to two decimal places.
        </Text>
      )}
      {error && (
        <Text style={s.red}>Budget storage unavailable. No changes saved.</Text>
      )}
      {Object.entries(limits).map(([key, value]) => {
        const rows =
          key === '0' ? spend : spend.filter(t => String(t.categoryId) === key);
        const used = totals(rows).outgoing;
        return (
          <View key={key}>
            <Metric
              name={categories.get(key) ?? 'Category ' + key}
              value={used}
              onPress={() => open(month, rows)}
              share={pct(used, value)}
              color={used > value ? '#B23A3A' : '#146B32'}
              note={
                Math.round(pct(used, value)) +
                '% of ' +
                rupees(value) +
                ' · ' +
                rupees(Math.abs(value - used)) +
                (used > value ? ' over' : ' left')
              }
            />
            <Text
              style={s.link}
              disabled={busy}
              onPress={() => save(key, null)}>
              Remove limit
            </Text>
          </View>
        );
      })}
    </>
  );
}
function Budgets({
  id,
  all,
  catalog,
  initial,
  open,
}: {
  id: string;
  all: Entries;
  catalog: Workspace['catalog'];
  initial: string;
  open: Open;
}) {
  const [month, change] = useState(initial);
  const scope = id + '-' + month;
  return (
    <Card title="Monthly budgets">
      <Text style={s.note}>
        Full calendar month · Limits are encrypted on this phone and separate
        from desktop budgets.
      </Text>
      <Month month={month} change={change} />
      <BudgetEditor key={scope} {...{month, scope, all, catalog, open}} />
    </Card>
  );
}
export function VisualAction({data}: {data: Workspace}) {
  const {columns} = useLayout();
  const [account, pick] = useState(0);
  const [period, choose] = useState('30D');
  const [from, start] = useState(startFor('30d', data.today)),
    [to, end] = useState(data.today);
  const [tab, select] = useState(sections[0]);
  const [dialog, show] = useState<{title: string; items: Entries}>();
  const idx = data.accounts.findIndex(a => a.id === account);
  const all = useMemo(
    () => transactions(idx < 0 ? data.accounts : [data.accounts[idx]]),
    [data.accounts, idx],
  );
  const latest = all.reduce((n, t) => (t.date > n ? t.date : n), '');
  const earliest = all.reduce((n, t) => (t.date < n ? t.date : n), latest);
  const dates = range(
    period,
    period === 'Custom' ? '9999-12-31' : data.today,
    from,
    to,
  );
  const first = dates.start || earliest || data.today;
  const last = period === 'All time' && latest ? latest : dates.end;
  const invalid = dates.invalid || first < '0001-01-01';
  const stats = useMemo(
    () => (invalid ? null : analyze(all, first, last, period !== 'All time')),
    [all, first, last, period, invalid],
  );
  const open: Open = (title, items) => show({title, items});
  const key = account + '-' + first + '-' + last;
  return (
    <>
      <AccountPicker
        accounts={data.accounts}
        selected={account}
        all="All accounts"
        choose={id => pick(id ?? 0)}
      />
      <Choices values={periods} selected={period} choose={choose} />
      {period === 'Custom' && (
        <View style={s.row}>
          <TextInput
            accessibilityLabel="From"
            style={s.input}
            value={from}
            onChangeText={start}
            maxLength={10}
            placeholder="YYYY-MM-DD"
          />
          <TextInput
            accessibilityLabel="To"
            style={s.input}
            value={to}
            onChangeText={end}
            maxLength={10}
            placeholder="YYYY-MM-DD"
          />
        </View>
      )}
      {!stats ? (
        <Text style={s.red}>
          Choose a valid date range in YYYY-MM-DD format.
        </Text>
      ) : (
        <>
          <Text style={s.note}>
            {first} – {last} ·{' '}
            {idx < 0
              ? 'Includes archived accounts'
              : data.accounts[idx].archived
              ? 'Archived account'
              : 'Active account'}
          </Text>
          <View style={s.tabs}>
            {sections.map(name => (
              <Pressable
                key={name}
                accessibilityLabel={name}
                accessibilityRole="tab"
                accessibilityState={{selected: tab === name}}
                onPress={() => select(name)}
                style={[
                  s.tab,
                  columns && s.wideTab,
                  tab === name && s.activeTab,
                ]}>
                <Text style={[s.tabLabel, tab === name && s.light]}>
                  {name}
                </Text>
              </Pressable>
            ))}
          </View>
          <Reveal key={tab}>
            {tab === 'Budgets' ? (
              <Budgets
                key={key}
                id={idx < 0 ? 'all' : String(account)}
                initial={last.slice(0, 7)}
                {...{all, open, catalog: data.catalog}}
              />
            ) : !stats.rows.length ? (
              <Card title="No transactions in this range">
                {latest ? (
                  <Text
                    style={s.link}
                    onPress={() => {
                      start(startFor('30d', latest));
                      end(latest);
                      choose('Custom');
                    }}>
                    View latest 30 days through {latest} →
                  </Text>
                ) : (
                  <Text style={s.note}>
                    No recorded activity for this account.
                  </Text>
                )}
              </Card>
            ) : (
              <>
                {tab === 'Cash flow' && <Flow key={key} {...{stats, open}} />}
                {tab === 'Allocation' && (
                  <Allocation key={key} {...{stats, open}} />
                )}
                {tab === 'Patterns' && (
                  <Patterns
                    key={key}
                    {...{stats, open, all, catalog: data.catalog}}
                  />
                )}
                {tab === 'Calendar' && (
                  <Calendar key={key} {...{stats, open}} />
                )}
              </>
            )}
          </Reveal>
        </>
      )}
      {dialog && <Details {...dialog} close={() => show(undefined)} />}
    </>
  );
}
const s = StyleSheet.create({
  flex: {flex: 1},
  card: {
    backgroundColor: 'white',
    padding: 16,
    marginVertical: 8,
    borderRadius: 18,
  },
  title: {fontSize: 18, fontWeight: '700', color: '#17231B', marginBottom: 8},
  row: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginVertical: 4,
  },
  strong: {fontWeight: '600', color: '#17231B', fontSize: 14},
  body: {color: '#17231B', lineHeight: 22},
  note: {fontSize: 12, color: '#526358', lineHeight: 19, marginVertical: 5},
  red: {color: '#B23A3A'},
  white: {color: 'white', fontWeight: '600'},
  metric: {borderTopWidth: 1, borderColor: '#E4E8E1', paddingVertical: 10},
  track: {
    height: 7,
    borderRadius: 5,
    backgroundColor: '#EDF1ED',
    overflow: 'hidden',
  },
  fill: {height: 7},
  link: {color: '#146B32', fontWeight: '700', paddingVertical: 12},
  hero: {
    backgroundColor: '#0F5526',
    padding: 18,
    borderRadius: 18,
    marginVertical: 6,
  },
  light: {color: '#D6F0DF'},
  total: {fontSize: 32, fontWeight: '700', color: 'white', marginVertical: 10},
  modal: {backgroundColor: 'white', flex: 1, padding: 20},
  wideTab: {flexBasis: '18%'},
  tabs: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 10},
  tab: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 92,
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#EAF4EB',
    borderRadius: 12,
  },
  activeTab: {backgroundColor: '#0F5526'},
  tabLabel: {textAlign: 'center', color: '#146B32', fontWeight: '700'},
  plot: {flexGrow: 1, justifyContent: 'space-around', paddingVertical: 10},
  bucket: {width: bucketWidth, paddingHorizontal: 3, borderRadius: 8},
  focus: {backgroundColor: 'rgba(20,107,50,0.12)'},
  above: {height: 75, justifyContent: 'flex-end'},
  below: {height: 75, borderTopWidth: 1, borderColor: '#819189'},
  credit: {backgroundColor: '#146B44', borderRadius: 4},
  debit: {backgroundColor: '#C65B36', borderRadius: 4},
  tick: {fontSize: 10, color: '#526358', textAlign: 'center'},
  chart: {height: 140},
  rowChart: {flexDirection: 'row'},
  ribbons: {height: 180},
  grid: {flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8},
  cell: {
    width: '14.285%',
    height: 48,
    borderColor: '#FFF',
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayName: {
    width: '14.285%',
    textAlign: 'center',
    fontWeight: '700',
    marginBottom: 6,
    color: '#526358',
  },
  input: {
    backgroundColor: 'white',
    color: '#17231B',
    borderWidth: 1,
    borderColor: '#CFD6CC',
    padding: 12,
    borderRadius: 12,
    flexGrow: 1,
    flexBasis: 125,
  },
  button: {backgroundColor: 'black', padding: 14, borderRadius: 12},
  disabled: {opacity: 0.45},
});
