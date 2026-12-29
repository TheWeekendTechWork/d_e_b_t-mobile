import {Transactions} from './Transactions';
import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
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
import {VisualAction} from './VisualAction';
import {Accounts} from './Accounts';
import {Dashboard, Snapshot} from './Dashboard';
import {Ledger, money} from './ledger';

import {Dock, InfoPanel} from './Navigation';
import {renewal} from './renewal';
import {readView} from './cloud';

export default function App() {
  const [selected, select] = useState<
    number | 'VisualAction' | 'Transactions'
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
    <Screen key={selected ?? 'home'} initial={selected} navigate={select} />
  );
}
function Screen({
  initial,
  navigate,
}: {
  initial?: number | 'VisualAction' | 'Transactions';
  navigate: (id?: number | 'VisualAction' | 'Transactions') => void;
}) {
  const report = typeof initial === 'string';
  const scroll = React.useRef<ScrollView>(null);
  const [ledger, setLedger] = useState<Ledger>();
  const [selected, select] = useState(initial);
  const [snapshot, setSnapshot] = useState<Snapshot>();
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
  const [sync, setSync] = useState<{updated: number; stale: boolean}>();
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
    const controller = new AbortController();
    let current = true;
    NativeModules.DebtCloud?.expiry?.()
      .then((value: number | null) => {
        if (current) {
          setExpiry(value);
        }
      })
      .catch(() => {});
    const timer = setTimeout(() => controller.abort(), 12000);
    setLoading(true);
    setFailed(false);
    readView(initial !== undefined, revision.force, controller.signal)
      .then(({view: data, updated, stale}) => {
        if (current) {
          setSync({updated, stale});
          if ('today' in data) {
            setSnapshot(data);
          } else {
            setLedger(data);
          }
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
  }, [revision, initial]);
  const account =
    ledger?.accounts.find(a => a.id === selected) ?? ledger?.accounts[0];
  const entries =
    ledger?.entries.filter(e => e.account_id === account?.id) ?? [];
  return (
    <View style={s.page}>
      <StatusBar backgroundColor="#F5F7F2" barStyle="dark-content" />
      <View style={s.header}>
        <Text style={s.brand}>D.E.B.T.</Text>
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
          style={({pressed}) => [s.action, pressed && s.pressed]}>
          <Text style={s.actionText}>
            {loading ? 'Refreshing…' : '↻  Refresh'}
          </Text>
        </Pressable>
      </View>
      {reminder?.due && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Renew token"
          style={s.notice}
          onPress={() => setPanel(true)}>
          <Text style={s.warning}>{reminder.message} · Renewal guide →</Text>
        </Pressable>
      )}
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.body}
        refreshControl={
          <RefreshControl
            refreshing={loading && !!(ledger || snapshot)}
            onRefresh={refresh}
          />
        }>
        {sync && (
          <Text style={sync.stale ? s.warning : s.meta}>
            {sync.updated
              ? (sync.stale
                  ? 'Refresh failed · Saved '
                  : 'Read only · Updated ') +
                new Date(sync.updated).toLocaleString()
              : 'USB · Read only'}
          </Text>
        )}
        {initial !== undefined && (
          <Pressable
            accessibilityRole="button"
            style={s.back}
            onPress={() => navigate()}>
            <Text style={s.credit}>‹ Dashboard</Text>
          </Pressable>
        )}
        <Text style={s.title}>
          {initial === undefined ? 'Dashboard' : report ? initial : 'Accounts'}
        </Text>
        {snapshot && <Dashboard data={snapshot} open={navigate} />}
        {loading && !snapshot && !ledger && (
          <ActivityIndicator
            accessibilityLabel="Loading accounts"
            color="#126556"
          />
        )}
        {failed && (
          <View style={s.card}>
            <Text style={s.white}>Can’t reach your ledger</Text>
            <Text style={s.light}>
              Check your internet connection and cloud setup, or start the USB
              bridge if using desktop mode.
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
            initial === 'Transactions' ? (
              <Transactions
                data={ledger.workspace}
                top={() => scroll.current?.scrollTo({y: 0, animated: false})}
              />
            ) : (
              <VisualAction data={ledger.workspace} />
            )
          ) : (
            <Text style={s.meta}>
              {initial} needs a full Turso snapshot. Connect to Turso and tap
              Refresh.
            </Text>
          ))}
        {ledger?.workspace && !report && (
          <Accounts data={ledger.workspace} initial={initial ?? 0} />
        )}
        {!report && ledger && !ledger.workspace && !account && (
          <Text style={s.meta}>
            No active accounts. Add one on desktop, then pull down to refresh.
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
              <Text style={s.balance} adjustsFontSizeToFit numberOfLines={1}>
                {money(account.current_balance)}
              </Text>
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
                      {e.transaction_date} · {e.category || 'Uncategorized'}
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
      </ScrollView>
      <Dock
        active={
          initial === undefined ? 'Dashboard' : report ? initial : 'Accounts'
        }
        onSelect={name => {
          if (name === 'Dashboard') {
            if (initial !== undefined) {
              navigate();
            }
          } else if (name === 'Accounts') {
            if (initial === undefined || report) {
              navigate(0);
            }
          } else {
            navigate(name);
          }
        }}
      />
      {panel && <InfoPanel reminder={reminder} close={() => setPanel(false)} />}
    </View>
  );
}
const s = StyleSheet.create({
  notice: {paddingHorizontal: 20, paddingBottom: 10},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    gap: 10,
  },
  me: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(20,107,50,0.11)',
  },
  back: {paddingTop: 18, paddingBottom: 6},
  action: {
    backgroundColor: '#000000',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
  },
  pressed: {backgroundColor: '#FF4B00'},
  actionText: {color: 'white', fontWeight: '600'},
  warning: {color: '#B23A3A', marginTop: 8},
  page: {flex: 1, backgroundColor: '#F5F7F2'},
  body: {padding: 20, paddingTop: 0, paddingBottom: 24},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {flex: 1, fontWeight: '900', letterSpacing: 2, color: '#146B32'},
  title: {
    fontWeight: '700',
    fontSize: 34,
    color: '#17231B',
    marginVertical: 22,
  },
  meta: {color: '#59665D', fontSize: 12, lineHeight: 20},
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
