import {Sheet} from './Adaptive';
import React, {useState} from 'react';
import {View, Text, Pressable, ScrollView, StyleSheet} from 'react-native';
import {money} from './ledger';
import {Report, measures} from './report';
import {shift} from './analytics';
const cash = (n: number) => money(String(n / 100));
export function Choices({
  values,
  selected,
  choose,
}: {
  values: string[];
  selected: string;
  choose: (v: string) => void;
}) {
  const strip = React.useRef<ScrollView>(null);
  const [width, measure] = useState(0);
  const positions = React.useRef(new Map<number, {x: number; width: number}>());
  const index = values.indexOf(selected);
  const center = React.useCallback(() => {
    const item = positions.current.get(index);
    if (item && width) {
      strip.current?.scrollTo({
        x: Math.max(0, item.x + (item.width - width) / 2),
        animated: false,
      });
    }
  }, [index, width]);
  React.useEffect(center, [center]);
  return (
    <ScrollView
      ref={strip}
      onLayout={event => measure(event.nativeEvent.layout.width)}
      horizontal
      showsHorizontalScrollIndicator={true}
      contentContainerStyle={s.options}>
      {values.map((v, i) => (
        <Pressable
          accessibilityRole="button"
          onLayout={event => {
            positions.current.set(i, event.nativeEvent.layout);
            if (i === index) {
              center();
            }
          }}
          accessibilityLabel={v}
          accessibilityState={{selected: v === selected}}
          key={i}
          onPress={() => choose(v)}
          style={[s.pill, v === selected && s.black]}>
          <Text style={[s.bold, v === selected && s.white]}>{v}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function Insights({
  stats,
  end,
  net,
}: {
  stats: Report;
  end: string;
  net: number;
}) {
  const [tab, select] = useState('Expenditure');
  const [expanded, expand] = useState(false);
  const [month, showMonth] = useState(false);
  const [page, turn] = useState(0);
  const [dialog, setDialog] = useState<{
    title: string;
    items: Report['rows'];
  }>();
  const open = (title: string, items: Report['rows']) => {
    turn(0);
    setDialog({title, items});
  };
  const metric = stats.metrics.find(m => m.kind === tab)!;
  const max = Math.max(1, ...stats.metrics.flatMap(m => [m.total, m.prior]));
  const balances = [stats.opening, ...stats.points.map(p => p.balance)];
  const low = Math.min(...balances),
    high = Math.max(...balances);
  const bar = (n: number, total: number, color: string) => (
    <View style={s.track}>
      <View
        style={{
          width: ((100 * n) / Math.max(1, total) + '%') as `${number}%`,
          backgroundColor: color,
          ...s.fill,
        }}
      />
    </View>
  );
  return (
    <>
      <View style={s.card}>
        <Text style={s.title}>Balance history</Text>
        <Text style={s.muted}>
          {stats.unit} closes · Tap a bar for transactions
        </Text>
        <View style={s.row}>
          <Text style={s.muted}>{cash(low)} low</Text>
          <Text style={s.muted}>{cash(high)} high</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.chart}>
          {stats.points.map(p => (
            <Pressable
              key={p.start}
              accessibilityRole="button"
              accessibilityLabel={p.end + ' balance ' + cash(p.balance)}
              onPress={() =>
                open(
                  p.start + ' – ' + p.end + ' · ' + cash(p.balance),
                  stats.rows.filter(t => t.date >= p.start && t.date <= p.end),
                )
              }
              style={s.column}>
              <View
                style={[
                  s.bar,
                  {
                    height:
                      8 + (88 * (p.balance - low)) / Math.max(1, high - low),
                  },
                  p.net < 0 && s.red,
                ]}
              />
              <Text style={s.date}>
                {stats.unit === 'Yearly'
                  ? p.end.slice(0, 4)
                  : stats.unit === 'Monthly'
                  ? p.end.slice(2, 7)
                  : p.end.slice(5)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View transactions"
          onPress={() => open('Transactions', stats.rows)}>
          <Text style={s.link}>View transactions ({stats.rows.length}) →</Text>
        </Pressable>
        <View style={s.projection}>
          <Text style={s.bold}>Projected available balance</Text>
          <Text style={s.title}>{cash(stats.base + net)}</Text>
          <Text style={s.muted}>
            Through {stats.until} · Posted {cash(stats.base)} plus scheduled net{' '}
            {cash(net)}
          </Text>
        </View>
      </View>
      <View style={s.card}>
        <Text style={s.title}>Income vs expenditure</Text>
        <Text style={s.muted}>
          {stats.prior
            ? 'Previous period · ' +
              stats.prior +
              ' – ' +
              shift(stats.points[0].start, -1)
            : 'No preceding period'}
        </Text>
        {stats.metrics.map((m, i) => (
          <View key={m.kind} style={s.metric}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'View ' + m.kind}
              onPress={() => open(m.kind, m.current)}>
              <View style={s.row}>
                <Text style={s.bold}>{m.kind}</Text>
                <Text style={s.bold}>{cash(m.total)} ↗</Text>
              </View>
              {bar(m.total, max, ['#167453', '#C65B36', '#5267A3'][i])}
            </Pressable>
            {!!stats.prior && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Previous ' + m.kind}
                onPress={() => open('Previous ' + m.kind, m.before)}>
                {bar(m.prior, max, '#AAB6B0')}
                <Text style={s.muted}>
                  Previous {cash(m.prior)} · Change {cash(m.total - m.prior)}
                </Text>
              </Pressable>
            )}
          </View>
        ))}
        <Text style={s.muted}>
          Other credits of{' '}
          {cash(
            stats.scoped.reduce((n, a) => n + a.incoming, 0) -
              stats.metrics[0].total,
          )}{' '}
          remain in cash flow.
        </Text>
      </View>
      <View style={s.card}>
        <Text style={s.title}>By category</Text>
        <Choices
          values={measures}
          selected={tab}
          choose={v => {
            select(v);
            expand(false);
          }}
        />
        {!metric.groups.length && (
          <Text style={s.muted}>No classified activity.</Text>
        )}
        {metric.groups.slice(0, expanded ? undefined : 5).map(g => (
          <Pressable
            key={g.items[0].id}
            accessibilityRole="button"
            accessibilityLabel={'Details for ' + g.name}
            style={s.metric}
            onPress={() => open(g.name, g.items)}>
            <Text style={s.bold}>
              {g.name} · {Math.round((g.total * 100) / metric.total)}%
            </Text>
            <Text style={s.muted}>{cash(g.total)} ↗</Text>
            {bar(g.total, metric.total, '#146B32')}
          </Pressable>
        ))}
        {metric.groups.length > 5 && (
          <Text onPress={() => expand(!expanded)} style={s.link}>
            {expanded ? 'Show less' : 'All categories'}
          </Text>
        )}
      </View>
      <View style={s.card}>
        <Text style={s.title}>Monthly spending · {end.slice(0, 7)}</Text>
        <Text style={s.muted}>
          Needs review {cash(stats.review)} · Budget limits stay in your desktop
          browser.
        </Text>
        {stats.month.slice(0, month ? undefined : 5).map(([name, total]) => (
          <View style={s.row} key={name}>
            <Text style={s.detail}>{name}</Text>
            <Text style={s.bold}>{cash(total)}</Text>
          </View>
        ))}
        {stats.month.length > 5 && (
          <Text style={s.link} onPress={() => showMonth(!month)}>
            {month ? 'Show less' : 'All spending'}
          </Text>
        )}
      </View>
      {dialog && (
        <Sheet
          visible
          animationType="slide"
          onRequestClose={() => setDialog(undefined)}>
          <View style={s.modal}>
            <View style={s.row}>
              <Text style={s.detail}>{dialog.title}</Text>
              <Text onPress={() => setDialog(undefined)} style={s.link}>
                Close
              </Text>
            </View>
            <ScrollView key={page}>
              {!dialog.items.length && (
                <Text style={s.muted}>No transactions.</Text>
              )}
              {dialog.items.slice(page * 20, page * 20 + 20).map(t => (
                <View key={t.id} style={s.metric}>
                  <View style={s.row}>
                    <Text style={s.detail}>{t.description}</Text>
                    <Text style={s.bold}>{cash(t.amount)}</Text>
                  </View>
                  <Text style={s.muted}>
                    {t.date} · {t.account} · {t.category}
                  </Text>
                </View>
              ))}
            </ScrollView>
            <View style={s.row}>
              <Text
                disabled={!page}
                style={page ? s.link : s.muted}
                onPress={() => turn(page - 1)}>
                Previous
              </Text>
              <Text>
                {page + 1} / {Math.max(1, Math.ceil(dialog.items.length / 20))}
              </Text>
              <Text
                disabled={(page + 1) * 20 >= dialog.items.length}
                style={(page + 1) * 20 < dialog.items.length ? s.link : s.muted}
                onPress={() => turn(page + 1)}>
                Next
              </Text>
            </View>
          </View>
        </Sheet>
      )}
    </>
  );
}
const s = StyleSheet.create({
  fill: {height: 6},
  card: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 16,
    marginTop: 16,
  },
  title: {fontSize: 18, fontWeight: '700', color: '#17231B', marginBottom: 6},
  muted: {fontSize: 12, color: '#59665D', lineHeight: 19},
  bold: {fontWeight: '600', color: '#17231B'},
  white: {color: 'white'},
  black: {backgroundColor: 'black'},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginVertical: 6,
    flexWrap: 'wrap',
  },
  detail: {color: '#17231B', fontWeight: '600', flex: 1},
  options: {gap: 6, paddingBottom: 6},
  pill: {
    backgroundColor: '#E6F0EA',
    borderRadius: 16,
    paddingHorizontal: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  metric: {borderTopWidth: 1, borderColor: '#E4E8E1', paddingVertical: 10},
  track: {
    height: 6,
    backgroundColor: '#EDF1ED',
    borderRadius: 4,
    overflow: 'hidden',
    marginVertical: 3,
  },
  link: {color: '#146B32', paddingVertical: 12, fontWeight: '700'},
  modal: {flex: 1, padding: 20, backgroundColor: 'white'},
  chart: {alignItems: 'flex-end', flexGrow: 1, justifyContent: 'space-around'},
  column: {alignItems: 'center', width: 38},
  bar: {backgroundColor: '#146B32', width: 24, borderRadius: 5},
  red: {backgroundColor: '#B23A3A'},
  date: {color: '#59665D', fontSize: 10, marginTop: 5},
  projection: {backgroundColor: '#E6F0EA', padding: 12, borderRadius: 12},
});
