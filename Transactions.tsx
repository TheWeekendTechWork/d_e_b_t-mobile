import {FitText, Reveal, useLayout} from './Adaptive';
import React, {useMemo, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet} from 'react-native';
import type {Workspace} from './accountModel';
import {Choices} from './Insights';
import {periods, range} from './report';
import {shift} from './analytics';
import {rupees, parseLimit} from './advancedAnalytics';

const kinds: Record<string, string> = {
  Expenses: 'Expenditure',
  Investments: 'Investment',
  'Internal transfers': 'Internal transfer',
  'Debt repayments': 'Debt repayment',
  'Needs review': 'Needs review',
};
const quick = [
  'All',
  'Credits',
  'Debits',
  ...Object.keys(kinds),
  'Historical',
  'Balance affecting',
  'Recurring',
  'Uncategorized',
];
const sorts = [
  'Newest',
  'Oldest',
  'Highest amount',
  'Lowest amount',
  'A–Z',
  'Z–A',
];
const defaults = {
  account: 'All accounts',
  category: 'All categories',
  type: 'All',
  repeat: 'Any frequency',
  period: 'All time',
  from: '',
  to: '',
  min: '',
  max: '',
  search: '',
  sort: sorts[0],
  mode: 'Ledger',
};
const limit = (v: string, fallback: number) =>
  !v.trim() ? fallback : /^0+(\.00?)?$/.test(v.trim()) ? 0 : parseLimit(v);
const pageSize = 25;
export function Transactions({data, top}: {data: Workspace; top: () => void}) {
  const {compact, columns} = useLayout();
  const [f, set] = useState(defaults);
  const [more, toggle] = useState(false);
  const [page, go] = useState(0);
  const [detail, expand] = useState<number>();
  function change(key: keyof typeof defaults, value: string) {
    set(old => ({...old, [key]: value}));
    go(0);
    expand(undefined);
  }
  const rows = useMemo(
    () =>
      data.accounts.flatMap(a =>
        a.activity.map(
          ([id, date, at, description, amount, , category, kind, repeat]) => ({
            id,
            date,
            at,
            description,
            amount,
            category: category || 'Uncategorized',
            kind,
            repeat: !!repeat,
            historical: at <= a.baselineAt,
            account: a.name + (a.archived ? ' (archived)' : '') + ' · #' + a.id,
          }),
        ),
      ),
    [data.accounts],
  );
  const categories = useMemo(
    () => [
      'All categories',
      ...Array.from(new Set(rows.map(t => t.category))).sort(),
    ],
    [rows],
  );
  const accounts = useMemo(
    () => [
      'All accounts',
      ...Array.from(new Set(rows.map(t => t.account))).sort(),
    ],
    [rows],
  );
  const {today} = data;
  const first = today.slice(0, 7) + '-01';
  const previous = shift(first, -1);
  const dates =
    f.period === 'Today'
      ? {start: today, end: today, invalid: false}
      : f.period === 'Last month'
      ? {start: previous.slice(0, 7) + '-01', end: previous, invalid: false}
      : f.period === 'This year'
      ? {start: today.slice(0, 4) + '-01-01', end: today, invalid: false}
      : range(f.period, today, f.from, f.to);
  const min = limit(f.min, 0),
    max = limit(f.max, Infinity);
  const error = dates.invalid
    ? 'Enter valid dates in YYYY-MM-DD order through today.'
    : min === null || max === null || min > max
    ? 'Check the amount range. Use up to two decimal places.'
    : '';
  const {items, incoming, outgoing} = useMemo(() => {
    const query = f.search.trim().toLowerCase();
    let credit = 0,
      debit = 0;
    const filtered = rows.filter(t => {
      if (
        error ||
        min === null ||
        max === null ||
        Math.abs(t.amount) < min ||
        Math.abs(t.amount) > max ||
        (f.account !== defaults.account && f.account !== t.account) ||
        (f.category !== defaults.category && f.category !== t.category) ||
        (f.period !== 'All time' &&
          (t.date < dates.start || t.date > dates.end)) ||
        (f.repeat !== defaults.repeat &&
          t.repeat !== (f.repeat === 'Recurring only')) ||
        (query &&
          ![t.description, t.category, t.account, t.date, String(t.id)].some(
            v => v.toLowerCase().includes(query),
          ))
      ) {
        return false;
      }
      switch (f.type) {
        case 'Credits':
          return t.amount > 0;
        case 'Debits':
          return t.amount < 0;
        case 'Recurring':
          return t.repeat;
        case 'Historical':
          return t.historical;
        case 'Balance affecting':
          return !t.historical;
        case 'Uncategorized':
          return t.category === 'Uncategorized';
        case 'All':
          return true;
        default:
          return t.kind === kinds[f.type];
      }
    });
    for (const t of filtered) {
      credit += Math.max(t.amount, 0);
      debit += Math.max(-t.amount, 0);
    }
    filtered.sort((a, b) => {
      const group =
        f.mode === 'Grouped' ? a.account.localeCompare(b.account) : 0;
      if (group) {
        return group;
      }
      const date = b.at.localeCompare(a.at) || b.id - a.id;
      const amount = Math.abs(b.amount) - Math.abs(a.amount);
      switch (f.sort) {
        case 'Oldest':
          return -date;
        case 'Highest amount':
          return amount || date;
        case 'Lowest amount':
          return -amount || date;
        case 'A–Z':
          return a.description.localeCompare(b.description) || date;
        case 'Z–A':
          return b.description.localeCompare(a.description) || date;
        default:
          return date;
      }
    });
    return {items: filtered, incoming: credit, outgoing: debit};
  }, [rows, f, error, min, max, dates.start, dates.end]);
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  const current = Math.min(page, last);
  const visible = items.slice(current * pageSize, (current + 1) * pageSize);
  const choices = (key: keyof typeof defaults, values: string[]) => (
    <Choices values={values} selected={f[key]} choose={v => change(key, v)} />
  );
  const field = (key: keyof typeof defaults, placeholder: string) => (
    <TextInput
      style={s.input}
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor="#637569"
      value={f[key]}
      onChangeText={v => change(key, v)}
      keyboardType={key === 'min' || key === 'max' ? 'decimal-pad' : 'default'}
    />
  );
  const action = (label: string, press: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={press}
      style={s.button}>
      <Text style={disabled ? s.meta : s.bold}>{label}</Text>
    </Pressable>
  );
  function move(n: number) {
    go(n);
    expand(undefined);
    top();
  }
  const pager = last > 0 && (
    <View style={s.row}>
      {action('‹ Previous', () => move(current - 1), current === 0)}
      <Text style={s.meta}>
        {current + 1} / {last + 1}
      </Text>
      {action('Next ›', () => move(current + 1), current === last)}
    </View>
  );
  const filters = action(more ? 'Hide filters' : 'Filters', () =>
    toggle(!more),
  );
  return (
    <>
      <View style={columns && s.toolbar}>
        <View style={[s.modes, columns && s.tools]}>
          {choices('mode', ['Ledger', 'Grouped'])}
          {!compact && filters}
        </View>
        <View style={[s.modes, columns && s.flex]}>
          <View style={s.flex}>{field('search', 'Search transactions')}</View>
          {compact && filters}
        </View>
      </View>
      {choices('type', quick)}
      {more && (
        <View style={s.card}>
          {choices('account', accounts)}
          {choices('category', categories)}
          {choices('period', [
            'All time',
            'Today',
            ...periods.filter(v => v !== 'All time'),
            'Last month',
            'This year',
          ])}
          {f.period === 'Custom' && (
            <View style={s.row}>
              {field('from', 'From YYYY-MM-DD')}
              {field('to', 'To YYYY-MM-DD')}
            </View>
          )}
          <View style={s.row}>
            {field('min', 'Min ₹')}
            {field('max', 'Max ₹')}
          </View>
          {choices('repeat', [
            'Any frequency',
            'Recurring only',
            'Non-recurring',
          ])}
          {choices('sort', sorts)}
        </View>
      )}
      <View style={s.modes}>
        <Text style={[s.meta, s.flex]}>
          {items.length} {items.length === 1 ? 'transaction' : 'transactions'} ·{' '}
          {f.period}
        </Text>
        {action('Reset', () => {
          set(defaults);
          go(0);
          expand(undefined);
        })}
      </View>
      {error ? (
        <Text style={s.red}>{error}</Text>
      ) : !items.length ? (
        <Text style={s.meta}>
          No transactions found. Try resetting filters.
        </Text>
      ) : (
        <>
          <View style={s.hero}>
            <Text style={s.light}>Net movement · All matching entries</Text>
            <FitText style={s.total}>{rupees(incoming - outgoing)}</FitText>
            <Text style={s.light}>
              In {rupees(incoming)} · Out {rupees(outgoing)}
            </Text>
          </View>
          {pager}
          <Reveal key={f.mode + current}>
            {visible.map((t, i) => (
              <React.Fragment key={t.id}>
                {f.mode === 'Grouped' &&
                  visible[i - 1]?.account !== t.account && (
                    <Text style={s.group}>{t.account}</Text>
                  )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    'Transaction ' + t.id + ' ' + t.description
                  }
                  accessibilityState={{expanded: detail === t.id}}
                  onPress={() => expand(detail === t.id ? undefined : t.id)}
                  style={s.card}>
                  <View style={compact ? s.stack : s.row}>
                    <Text
                      style={[s.bold, !compact && s.flex]}
                      numberOfLines={detail === t.id ? undefined : 2}>
                      {t.description}
                    </Text>
                    <Text style={t.amount < 0 ? s.red : s.bold}>
                      {t.amount > 0 ? '+' : ''}
                      {rupees(t.amount)}
                    </Text>
                  </View>
                  <Text style={s.meta}>
                    {t.date} · {t.category}
                    {t.repeat ? ' · Recurring' : ''}
                  </Text>
                  {f.mode === 'Ledger' && (
                    <Text style={s.meta}>{t.account}</Text>
                  )}
                  {detail === t.id && (
                    <>
                      <Text style={s.bold}>
                        {t.amount > 0 ? 'Credit' : 'Debit'} · {t.kind}
                      </Text>
                      <Text style={s.meta}>
                        {t.historical ? 'Historical' : 'Balance affecting'} ·{' '}
                        {t.repeat ? 'Recurring' : 'Non-recurring'}
                      </Text>
                      <Text style={s.meta}>
                        #{t.id} · {t.at.replace('T', ' ')}
                      </Text>
                    </>
                  )}
                </Pressable>
              </React.Fragment>
            ))}
          </Reveal>
          {pager}
        </>
      )}
    </>
  );
}
const s = StyleSheet.create({
  tools: {width: '49%'},
  toolbar: {flexDirection: 'row', alignItems: 'center', gap: 18},
  modes: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stack: {gap: 4},
  row: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex: {flex: 1},
  input: {
    flexGrow: 1,
    flexBasis: 140,
    backgroundColor: 'white',
    color: '#173A27',
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    marginVertical: 6,
    borderWidth: 1,
    borderColor: '#DAE6DF',
  },
  button: {minHeight: 48, justifyContent: 'center', paddingHorizontal: 8},
  card: {
    backgroundColor: 'white',
    padding: 14,
    borderRadius: 14,
    marginVertical: 4,
    gap: 5,
  },
  hero: {
    backgroundColor: '#10572C',
    borderRadius: 18,
    padding: 16,
    marginBottom: 8,
  },
  light: {color: '#E2F5E6'},
  total: {color: 'white', fontWeight: '700', fontSize: 26, marginVertical: 6},
  bold: {fontWeight: '700', color: '#106433'},
  meta: {color: '#52665A', fontSize: 13},
  red: {color: '#AB3825', fontWeight: '700'},
  group: {
    fontWeight: '700',
    color: '#16372B',
    marginVertical: 12,
    fontSize: 17,
  },
});
