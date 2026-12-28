import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {Dashboard, Snapshot, loadSnapshot} from './Dashboard';
import {Ledger, loadLedger, money} from './ledger';

export default function App() {
  const [selected, select] = useState<number>();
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
  initial?: number;
  navigate: (id?: number) => void;
}) {
  const [ledger, setLedger] = useState<Ledger>();
  const [selected, select] = useState(initial);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refresh();
      }
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const timer = setTimeout(() => controller.abort(), 12000);
    setLoading(true);
    setFailed(false);
    const task =
      initial === undefined
        ? loadSnapshot(controller.signal)
        : loadLedger(controller.signal);
    task
      .then(data => {
        if (current) {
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
          setLedger(undefined);
          setSnapshot(undefined);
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
      <StatusBar backgroundColor="#f5f6f1" barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={
          <RefreshControl
            refreshing={loading && !!(ledger || snapshot)}
            onRefresh={refresh}
          />
        }>
        <View style={s.row}>
          <Text style={s.brand}>D.E.B.T.</Text>
          <Text style={s.meta}>USB / READ ONLY</Text>
        </View>
        {initial !== undefined && (
          <Pressable
            accessibilityRole="button"
            style={s.back}
            onPress={() => navigate()}>
            <Text style={s.credit}>‹ Dashboard</Text>
          </Pressable>
        )}
        <Text style={s.title}>
          {initial === undefined ? 'Dashboard' : 'Accounts'}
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
              Start D.E.B.T. on your computer and check the USB connection and
              port forwarding.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={refresh}
              style={s.retry}>
              <Text style={s.name}>Try again</Text>
            </Pressable>
          </View>
        )}
        {ledger && !account && (
          <Text style={s.meta}>
            No active accounts. Add one on desktop, then pull down to refresh.
          </Text>
        )}
        {account && (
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
    </View>
  );
}
const s = StyleSheet.create({
  back: {paddingTop: 18, paddingBottom: 6},
  page: {flex: 1, backgroundColor: '#f5f6f1'},
  body: {padding: 20, paddingTop: 32, paddingBottom: 60},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {fontWeight: '900', letterSpacing: 2, color: '#146052'},
  title: {
    fontWeight: '700',
    fontSize: 34,
    color: '#172f2c',
    marginVertical: 22,
  },
  meta: {color: '#566964', fontSize: 12, lineHeight: 20},
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 24,
    backgroundColor: '#e5eae4',
    marginRight: 8,
  },
  active: {backgroundColor: '#b6edca'},
  card: {
    backgroundColor: '#113e38',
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
    color: '#172f2c',
    marginVertical: 10,
  },
  entry: {paddingVertical: 16, borderBottomWidth: 1, borderColor: '#dce2dd'},
  details: {flex: 1, marginRight: 10},
  name: {fontSize: 15, fontWeight: '600', color: '#172f2c'},
  credit: {color: '#087252'},
});
