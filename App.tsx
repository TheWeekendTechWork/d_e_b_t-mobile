import {Manage} from './Manage';
import {
  FitText,
  Loading,
  MotionSettings,
  Reveal,
  useLayout,
  usePage,
  WindowBounds,
} from './Adaptive';
import {Transactions as TransactionsView} from './Transactions';
import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  NativeModules,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {VisualAction as VisualActionView} from './VisualAction';
import {Accounts as AccountsView} from './Accounts';
import {Dashboard as DashboardView, Snapshot, loadSnapshot} from './Dashboard';
import {Ledger, money, loadLedger} from './ledger';

import {Dock, InfoPanel} from './Navigation';
import {renewal} from './renewal';
import {readCloud} from './cloud';

// The dock updates immediately while the current screen fades out. Keep
// unchanged reports and transaction rows out of that render.
const Dashboard = React.memo(DashboardView);
const Accounts = React.memo(AccountsView);
const VisualAction = React.memo(VisualActionView);
const Transactions = React.memo(TransactionsView);

export default function App() {
  const [selected, select] = useState<
    number | 'VisualAction' | 'Transactions' | 'Manage'
  >();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selected === undefined) {
        return false;
      }
      select(undefined);
      return true;
    });
    return () => sub.remove();
  }, [selected]);
  return (
    <MotionSettings>
      <WindowBounds>
        <Screen initial={selected} navigate={select} />
      </WindowBounds>
    </MotionSettings>
  );
}
function Screen({
  initial: requested,
  navigate,
}: {
  initial?: number | 'VisualAction' | 'Transactions' | 'Manage';
  navigate: (id?: number | 'VisualAction' | 'Transactions' | 'Manage') => void;
}) {
  const {shown: initial, opacity} = usePage(requested);
  const report = typeof initial === 'string';
  const {rail, compact, padding, short} = useLayout();
  const title =
    initial === undefined ? 'Dashboard' : report ? initial : 'Accounts';
  const scroll = React.useRef<ScrollView>(null);
  const scrollToTop = React.useCallback(
    () => scroll.current?.scrollTo({y: 0, animated: false}),
    [],
  );
  const [views, setViews] = useState<{
    snapshot?: Snapshot;
    ledger?: Ledger;
    updated: number;
    stale: boolean;
  }>();
  const details = initial !== undefined;
  const ledger = details ? views?.ledger : undefined;
  const snapshot = details ? undefined : views?.snapshot;
  const [selected, select] = useState<number>();
  useEffect(
    () => select(typeof initial === 'number' ? initial : undefined),
    [initial],
  );
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [expiry, setExpiry] = useState<number | null>(null);
  const reminder = expiry === null ? null : renewal(expiry);
  const [panel, setPanel] = useState(false);
  const [revision, setRevision] = useState<{force: boolean} | null>(() =>
    AppState.currentState === 'background'
      ? null
      : {force: initial === undefined},
  );
  const sync = views;
  const [usb, setUsb] = useState<typeof revision>(null);
  const refresh = () => setRevision({force: true});
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setRevision(state === 'active' ? {force: true} : null);
    });
    return () => subscription.remove();
  }, []);
  const active = revision !== null;
  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = setInterval(
      () => setRevision(prev => prev && {force: true}),
      6 * 3600000,
    );
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => {
    if (!revision) {
      return;
    }

    let current = true;
    NativeModules.DebtCloud?.expiry?.()
      .then((value: number | null) => {
        if (current) {
          setExpiry(value);
        }
      })
      .catch(() => {});
    setLoading(true);
    setFailed(false);
    readCloud(revision.force)
      .then(data => {
        if (!current) {
          return;
        }
        if (!data) {
          setUsb(revision);
          return;
        }
        setViews(data);
        setLoading(false);
      })
      .catch(() => {
        if (current) {
          setFailed(true);
          setLoading(false);
        }
      });
    return () => {
      current = false;
    };
  }, [revision]);
  // Only USB mode has separate endpoints for dashboard and detail views.
  useEffect(() => {
    if (!revision || usb !== revision) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let current = true;
    setLoading(true);
    setFailed(false);
    const request = details
      ? loadLedger(controller.signal)
      : loadSnapshot(controller.signal);
    request
      .then(data => {
        if (current) {
          setViews({
            updated: 0,
            stale: false,
            ...('today' in data ? {snapshot: data} : {ledger: data}),
          });
        }
      })
      .catch(() => {
        if (current) {
          setFailed(true);
        }
      })
      .finally(() => {
        clearTimeout(timer);
        if (current) {
          setLoading(false);
        }
      });
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [details, revision, usb]);
  const account =
    ledger?.accounts.find(a => a.id === selected) ?? ledger?.accounts[0];
  const entries =
    ledger && !ledger.workspace && !report
      ? ledger.entries.filter(e => e.account_id === account?.id)
      : [];
  return (
    <View style={[s.page, rail && s.rail]}>
      <View style={[s.main, !rail && s.center]}>
        <StatusBar backgroundColor="#F5F7F2" barStyle="dark-content" />
        <View
          style={[s.header, {paddingHorizontal: padding}, short && s.short]}>
          <FitText
            accessibilityRole="header"
            style={[s.brand, compact && s.small]}>
            {title}
          </FitText>
          <Pressable
            accessibilityLabel="Me?"
            accessibilityRole="button"
            style={s.me}
            onPress={() => setPanel(true)}>
            <Text style={s.name}>Me?</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh"
            disabled={loading}
            onPress={refresh}
            style={({pressed}) => [
              s.action,
              compact && s.square,
              pressed && s.pressed,
            ]}>
            {loading ? (
              <ActivityIndicator
                color="white"
                accessibilityLabel="Refreshing"
              />
            ) : (
              <Text style={[s.actionText, compact && s.symbol]}>
                {compact ? '↻' : '↻  Refresh'}
              </Text>
            )}
          </Pressable>
        </View>
        <Animated.View
          pointerEvents={requested === initial ? 'auto' : 'none'}
          style={[s.content, {opacity}]}>
          <ScrollView
            key={title}
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[s.body, {paddingHorizontal: padding}]}
            refreshControl={
              <RefreshControl
                refreshing={loading && !!(ledger || snapshot)}
                onRefresh={refresh}
              />
            }>
            {reminder?.due && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Renew token"
                style={s.notice}
                onPress={() => setPanel(true)}>
                <Text style={s.warning}>
                  {reminder.message} · Renewal guide →
                </Text>
              </Pressable>
            )}
            {sync && (
              <Text style={sync.stale ? s.warning : s.meta}>
                {sync.updated
                  ? (sync.stale
                      ? 'Refresh failed · Saved '
                      : initial === 'Manage' && ledger?.workspace?.manage
                      ? 'Inserts enabled · Updated '
                      : 'Read only · Updated ') +
                    new Date(sync.updated).toLocaleString()
                  : 'USB · Read only'}
              </Text>
            )}
            {loading && !snapshot && !ledger && <Loading name={title} />}
            <Reveal key={ledger || snapshot ? 'ready' : 'pending'}>
              {snapshot && <Dashboard data={snapshot} open={navigate} />}
              {failed && (
                <View style={s.card}>
                  <Text style={s.white}>Can’t reach your ledger</Text>
                  <Text style={s.light}>
                    Check your internet connection and cloud setup, or start the
                    USB bridge if using desktop mode.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={refresh}
                    style={s.retry}>
                    <Text style={s.name}>Try again</Text>
                  </Pressable>
                </View>
              )}
              {ledger &&
                report &&
                (ledger.workspace ? (
                  initial === 'Manage' ? (
                    <Manage
                      data={ledger.workspace}
                      refresh={refresh}
                      loading={loading || failed || !!sync?.stale}
                      top={scrollToTop}
                    />
                  ) : initial === 'Transactions' ? (
                    <Transactions data={ledger.workspace} top={scrollToTop} />
                  ) : (
                    <VisualAction data={ledger.workspace} />
                  )
                ) : (
                  <Text style={s.meta}>
                    {initial} needs a full Turso snapshot. Connect to Turso and
                    tap Refresh.
                  </Text>
                ))}
              {ledger?.workspace && !report && (
                <Accounts data={ledger.workspace} initial={initial ?? 0} />
              )}
              {!report && ledger && !ledger.workspace && !account && (
                <Text style={s.meta}>
                  No active accounts. Add one on desktop, then pull down to
                  refresh.
                </Text>
              )}
              {!report && account && !ledger?.workspace && (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {ledger?.accounts.map(a => (
                      <Pressable
                        key={a.id}
                        accessibilityRole="button"
                        accessibilityState={{selected: a.id === account.id}}
                        onPress={() => select(a.id)}
                        style={[s.chip, a.id === account.id && s.active]}>
                        <Text style={s.name}>{a.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <View style={s.card}>
                    <Text style={s.light}>
                      {account.account_type.replace('_', ' ')} / {account.name}
                    </Text>
                    <FitText style={s.balance}>
                      {money(account.current_balance)}
                    </FitText>
                    <Text style={s.light}>Current balance</Text>
                  </View>
                  <View style={s.row}>
                    <Text style={s.heading}>Recent activity</Text>
                    <Text style={s.meta}>Latest 20</Text>
                  </View>
                  {!entries.length && (
                    <Text style={s.meta}>No transactions yet.</Text>
                  )}
                  {entries.map(e => {
                    const credit = e.transaction_type === 'CREDIT';
                    return (
                      <View key={e.id} style={[s.row, s.entry]}>
                        <View style={s.details}>
                          <Text style={s.name}>{e.description}</Text>
                          <Text style={s.meta}>
                            {e.transaction_date} ·{' '}
                            {e.category || 'Uncategorized'}
                          </Text>
                        </View>
                        <Text style={[s.name, credit && s.credit]}>
                          {credit ? '+' : '−'}
                          {money(e.amount)}
                        </Text>
                      </View>
                    );
                  })}
                </>
              )}
            </Reveal>
          </ScrollView>
        </Animated.View>
      </View>
      <Dock
        active={
          requested === undefined
            ? 'Dashboard'
            : typeof requested === 'number'
            ? 'Accounts'
            : requested
        }
        onSelect={name => {
          if (name === 'Accounts' && typeof requested === 'number') {
            return;
          }
          navigate(
            name === 'Dashboard' ? undefined : name === 'Accounts' ? 0 : name,
          );
        }}
      />
      {panel && (
        <InfoPanel
          manage={views?.ledger?.workspace?.manage}
          reminder={reminder}
          close={() => setPanel(false)}
        />
      )}
    </View>
  );
}
const s = StyleSheet.create({
  content: {flex: 1},
  center: {alignSelf: 'center'},
  notice: {paddingBottom: 8},
  rail: {flexDirection: 'row-reverse'},
  main: {width: '100%', flex: 1, maxWidth: 1024},
  short: {paddingVertical: 2},
  symbol: {fontSize: 18},
  square: {width: 48, paddingHorizontal: 0, paddingVertical: 0},
  small: {fontSize: 18},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 10,
  },
  me: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(20,107,50,0.11)',
  },

  action: {
    backgroundColor: '#000000',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
  },
  pressed: {backgroundColor: '#FF4B00'},
  actionText: {color: 'white', fontWeight: '600'},
  warning: {color: '#B23A3A', marginTop: 8},
  page: {flex: 1, justifyContent: 'center', backgroundColor: '#F5F7F2'},
  body: {paddingBottom: 24},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {flex: 1, fontWeight: '800', fontSize: 25, color: '#146B32'},
  meta: {marginBottom: 8, color: '#59665D', fontSize: 12, lineHeight: 20},
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: '#e5eae4',
    marginRight: 8,
  },
  active: {backgroundColor: '#b6edca'},
  card: {
    backgroundColor: '#0F5526',
    padding: 22,
    borderRadius: 22,
    marginTop: 18,
    marginBottom: 28,
  },
  light: {color: '#c2e2da', lineHeight: 21},
  balance: {
    color: '#fff',
    fontSize: 35,
    fontWeight: '700',
    marginTop: 24,
    marginBottom: 4,
  },
  white: {color: 'white', fontSize: 20, fontWeight: '600', marginBottom: 12},
  retry: {
    alignSelf: 'flex-start',
    padding: 14,
    backgroundColor: '#b6edca',
    borderRadius: 16,
    marginTop: 18,
  },
  heading: {
    fontWeight: '700',
    fontSize: 20,
    color: '#17231B',
    marginVertical: 10,
  },
  entry: {paddingVertical: 16, borderBottomWidth: 1, borderColor: '#dce2dd'},
  details: {flex: 1, marginRight: 10},
  name: {fontSize: 15, fontWeight: '600', color: '#17231B'},
  credit: {color: '#146B32'},
});
