import {FitText, Sheet, useLayout} from './Adaptive';
import React from 'react';
import {ScrollView, Pressable, StyleSheet, Text, View} from 'react-native';

const tabs = [
  'Dashboard',
  'Accounts',
  'VisualAction',
  'Transactions',
  'Manage',
] as const;
type Tab = (typeof tabs)[number];

function Icon({tab, active}: {tab: Tab; active: boolean}) {
  if (tab === 'Dashboard') {
    return (
      <View style={s.grid}>
        {[1, 2, 3, 4].map(n => (
          <View key={n} style={[s.tile, !active && s.dark]} />
        ))}
      </View>
    );
  }
  if (tab === 'Accounts') {
    return (
      <View style={[s.card, active && s.whiteBorder]}>
        <View style={[s.stripe, active && s.tileWhite]} />
      </View>
    );
  }
  if (tab === 'VisualAction') {
    return (
      <View style={s.bars}>
        {[9, 19, 14].map(height => (
          <View key={height} style={[s.bar, {height}, active && s.tileWhite]} />
        ))}
      </View>
    );
  }
  if (tab === 'Manage') {
    return <Text style={[s.arrows, active && s.white]}>＋</Text>;
  }
  return <Text style={[s.arrows, active && s.white]}>⇄</Text>;
}

export function Dock({
  active,
  onSelect,
}: {
  active: Tab;
  onSelect: (name: Tab) => void;
}) {
  const {available, rail, short, compact} = useLayout();
  return (
    <View style={[s.dock, rail && s.rail, !rail && compact && s.tight]}>
      {tabs.map(tab => {
        const home = tab === active;
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityLabel={tab}
            accessibilityState={{selected: home}}
            onPress={() => onSelect(tab)}
            style={({pressed}) => [
              s.tab,
              short && s.short,
              home && s.active,
              pressed && s.pressed,
            ]}>
            {!short && (
              <View style={s.icon}>
                <Icon active={home} tab={tab} />
              </View>
            )}
            <FitText style={[s.label, home && s.white]}>
              {!rail && (compact || available < 385)
                ? {
                    Dashboard: 'Home',
                    Accounts: 'Accounts',
                    VisualAction: 'Visuals',
                    Transactions: 'Ledger',
                    Manage: 'Manage',
                  }[tab]
                : tab}
            </FitText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InfoPanel({
  manage,
  reminder,

  close,
}: {
  manage?: boolean;
  reminder: {deadline: number; message: string} | null;

  close: () => void;
}) {
  return (
    <Sheet transparent animationType="fade" onRequestClose={close} visible>
      <View style={s.overlay}>
        <Pressable
          accessibilityLabel="Dismiss"
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View style={s.sheet}>
          <ScrollView>
            <Text style={s.eyebrow}>DEVELOPER</Text>
            <Text style={s.title}>Jairam@JAVV a.k.a JRM</Text>

            <Text style={s.copy}>Made in partnership with AI 🤖</Text>
            <Text style={s.copy}>Inception: 29 December 2026</Text>
            <Text style={s.guide}>
              {manage ? 'Manage · Inserts enabled' : 'Read-only access'} · 90
              days
            </Text>
            {reminder ? (
              <Text style={s.copy}>
                {reminder.message} ·{' '}
                {new Date(reminder.deadline).toLocaleDateString()}
              </Text>
            ) : (
              <Text style={s.copy}>USB mode or token status unavailable</Text>
            )}
            <Text style={s.guide}>Renew with your Mac</Text>
            <Text style={s.copy}>
              1. Connect the phone by USB and approve debugging on this trusted
              Mac. Keep the phone online.
            </Text>
            <Text style={s.copy}>
              2. In Terminal, sign in to the correct Turso organization with
              turso auth login if needed. Run these commands on your Mac.
            </Text>
            <Text selectable style={s.code}>
              {'cd ~/Desktop/personal_works/d_e_b_t-mobile\npython3 provision.py' +
                (manage ? ' --manage' : '')}
            </Text>
            <Text style={s.copy}>
              3. Wait a few seconds, tap Refresh, then reopen Me? and check the
              new expiry. If unchanged, check adb devices and the desktop Turso
              profile. Never paste a token into chat.
            </Text>
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            style={({pressed}) => [s.close, pressed && s.pressed]}>
            <Text style={s.white}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  dark: {backgroundColor: '#17231B'},
  whiteBorder: {borderColor: 'white'},
  tileWhite: {backgroundColor: 'white'},
  guide: {fontSize: 15, lineHeight: 23, color: '#17231B', marginTop: 12},
  code: {
    fontFamily: 'monospace',
    backgroundColor: '#E6F0EA',
    padding: 10,
    marginVertical: 8,
    color: '#0F5526',
  },
  rail: {
    width: 100,
    marginHorizontal: 6,
    flexDirection: 'column',
    alignSelf: 'center',
    height: '96%',
    maxHeight: 460,
  },
  short: {justifyContent: 'center', paddingVertical: 2},
  tight: {marginHorizontal: 3, marginBottom: 4, padding: 2},
  dock: {
    marginHorizontal: 10,
    marginBottom: 12,
    marginTop: 4,
    flexDirection: 'row',
    padding: 5,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderWidth: 1,
    borderColor: '#E4E8E1',
    elevation: 5,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 18,
    paddingVertical: 8,
    gap: 4,
  },
  active: {backgroundColor: '#17231B'},
  pressed: {backgroundColor: '#FF4B00'},
  label: {fontSize: 11, fontWeight: '600', color: '#17231B'},
  white: {color: '#FFFFFF', fontWeight: '600'},
  icon: {height: 24, justifyContent: 'center', alignItems: 'center'},
  grid: {flexDirection: 'row', flexWrap: 'wrap', width: 19, gap: 3},
  tile: {width: 8, height: 8, borderRadius: 2, backgroundColor: 'white'},
  card: {
    width: 23,
    height: 17,
    borderWidth: 2,
    borderRadius: 4,
    borderColor: '#17231B',
  },
  stripe: {marginTop: 3, height: 3, backgroundColor: '#17231B'},
  bars: {flexDirection: 'row', gap: 3, alignItems: 'flex-end'},
  bar: {width: 4, borderRadius: 2, backgroundColor: '#17231B'},
  arrows: {
    fontSize: 25,
    lineHeight: 26,
    color: '#17231B',
    includeFontPadding: false,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(12,24,17,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  sheet: {
    maxHeight: '90%',
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 24,
    backgroundColor: '#FFFFFF',
    elevation: 10,
  },
  eyebrow: {
    color: '#146B32',
    letterSpacing: 2,
    fontWeight: '700',
    fontSize: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#17231B',
    marginVertical: 12,
  },
  copy: {fontSize: 15, color: '#59665D', lineHeight: 25},
  close: {
    backgroundColor: 'black',
    borderRadius: 12,
    marginTop: 22,
    padding: 14,
    alignItems: 'center',
  },
});
