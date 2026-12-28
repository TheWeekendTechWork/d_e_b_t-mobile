import React from 'react';
import {Modal, Pressable, StyleSheet, Text, View} from 'react-native';

const tabs = ['Dashboard', 'Accounts', 'VisualAction', 'Transactions'] as const;
type Tab = (typeof tabs)[number];
export type Panel = Exclude<Tab, 'Dashboard'> | 'Me?';

function Icon({tab}: {tab: Tab}) {
  if (tab === 'Dashboard') {
    return (
      <View style={s.grid}>
        {[1, 2, 3, 4].map(n => (
          <View key={n} style={s.tile} />
        ))}
      </View>
    );
  }
  if (tab === 'Accounts') {
    return (
      <View style={s.card}>
        <View style={s.stripe} />
      </View>
    );
  }
  if (tab === 'VisualAction') {
    return (
      <View style={s.bars}>
        {[9, 19, 14].map(height => (
          <View key={height} style={[s.bar, {height}]} />
        ))}
      </View>
    );
  }
  return <Text style={s.arrows}>⇄</Text>;
}

export function Dock({onSelect}: {onSelect: (name: Tab) => void}) {
  return (
    <View style={s.dock}>
      {tabs.map(tab => {
        const home = tab === 'Dashboard';
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityLabel={tab}
            accessibilityState={{selected: home}}
            onPress={() => onSelect(tab)}
            style={({pressed}) => [
              s.tab,
              home && s.active,
              pressed && s.pressed,
            ]}>
            <View style={s.icon}>
              <Icon tab={tab} />
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.label, home && s.white]}>
              {tab}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InfoPanel({panel, close}: {panel: Panel; close: () => void}) {
  const about = panel === 'Me?';
  return (
    <Modal transparent animationType="fade" onRequestClose={close} visible>
      <View style={s.overlay}>
        <Pressable
          accessibilityLabel="Dismiss"
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View style={s.sheet}>
          <Text style={s.eyebrow}>{about ? 'DEVELOPER' : 'D.E.B.T.'}</Text>
          <Text style={s.title}>{about ? 'Jairam@JAVV a.k.a JRM' : panel}</Text>
          {about ? (
            <>
              <Text style={s.copy}>Made in partnership with AI 🤖</Text>
              <Text style={s.copy}>Inception: 29 December 2026</Text>
            </>
          ) : (
            <Text style={s.copy}>Coming soon</Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            style={({pressed}) => [s.close, pressed && s.pressed]}>
            <Text style={s.white}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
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
