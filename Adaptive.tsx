import React, {useEffect, useState, useRef, useContext} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  TextProps,
  View,
  Modal,
  ModalProps,
  useWindowDimensions,
} from 'react-native';

export function layoutFor(width: number, height: number, fontScale: number) {
  const rail =
    (width >= 720 && height >= 285) ||
    (width >= 520 && height >= 285 && height < 450);
  const available = width - (rail ? 112 : 0);
  const compact =
    available < 360 || height < 450 || available / fontScale < 330;
  return {
    available,
    rail,
    compact,
    short: height < 450,
    columns: available >= 680 && available / fontScale >= 590,
    padding: compact ? 12 : available >= 680 ? 28 : 18,
  };
}
const Bounds = React.createContext<{width: number; height: number} | undefined>(
  undefined,
);
export function WindowBounds({children}: React.PropsWithChildren) {
  const [size, resize] = useState<{width: number; height: number}>();
  return (
    <View
      style={s.window}
      onLayout={({
        nativeEvent: {
          layout: {width, height},
        },
      }) =>
        resize(prev =>
          prev?.width === width && prev.height === height
            ? prev
            : {width, height},
        )
      }>
      <Bounds.Provider value={size}>{children}</Bounds.Provider>
    </View>
  );
}
export function useLayout() {
  const {width, height, fontScale} = useWindowDimensions();
  const bounds = useContext(Bounds);
  return layoutFor(bounds?.width ?? width, bounds?.height ?? height, fontScale);
}
// Android can reuse the previous single-line text measurement after a
// fold or rotation. Remeasure just the label, retaining form and scroll state.
export function FitText(props: TextProps) {
  const {available, compact} = useLayout();
  const {fontScale} = useWindowDimensions();
  return (
    <Text
      key={[available, compact, fontScale].join('-')}
      {...props}
      adjustsFontSizeToFit
      numberOfLines={1}
    />
  );
}
const Reduce = React.createContext(true);
export function MotionSettings({children}: React.PropsWithChildren) {
  const [reduced, set] = useState(true);
  useEffect(() => {
    let current = true;
    const listener = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      v => {
        current = false;
        set(v);
      },
    );
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        if (current) {
          set(v);
        }
      })
      .catch(() => {});
    return () => {
      current = false;
      listener.remove();
    };
  }, []);
  return <Reduce.Provider value={reduced}>{children}</Reduce.Provider>;
}
export function Sheet(props: ModalProps) {
  const reduce = useContext(Reduce);
  return (
    <Modal {...props} animationType={reduce ? 'none' : props.animationType} />
  );
}
// Keep the previous page visible during the exit. A second tab tap cancels
// the first destination before any expensive new screen is mounted.
export function usePage<T>(requested: T) {
  const reduced = useContext(Reduce);
  const [shown, show] = useState(requested);
  const opacity = useRef(new Animated.Value(1)).current;
  React.useLayoutEffect(() => {
    if (reduced || requested === shown) {
      opacity.setValue(1);
      if (requested !== shown) {
        show(() => requested);
      }
      return;
    }
    const exit = Animated.timing(opacity, {
      toValue: 0,
      duration: 120,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    });
    exit.start(({finished}) => {
      if (finished) {
        show(() => requested);
      }
    });
    return () => exit.stop();
  }, [requested, shown, reduced, opacity]);
  return {shown, opacity};
}
export function Reveal({children}: React.PropsWithChildren) {
  const reduce = useContext(Reduce);
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduce]);
  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [16, 0],
            }),
          },
        ],
      }}>
      {children}
    </Animated.View>
  );
}
export function Loading({name}: {name: string}) {
  const reduce = useContext(Reduce);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce) {
      fade.setValue(1);
      return;
    }
    const step = (toValue: number) =>
      Animated.timing(fade, {
        toValue,
        duration: 650,
        useNativeDriver: true,
        isInteraction: false,
      });
    const animation = Animated.loop(Animated.sequence([step(0.4), step(1)]));
    animation.start();
    return () => animation.stop();
  }, [fade, reduce]);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={'Loading ' + name}
      style={s.loader}>
      <Text style={s.label}>Loading {name}…</Text>
      <Animated.View style={[s.card, {opacity: fade}]}>
        <View style={s.line} />
        <View style={s.amount} />
      </Animated.View>
    </View>
  );
}
const s = StyleSheet.create({
  window: {flex: 1, backgroundColor: '#F5F7F2'},
  loader: {gap: 14, paddingVertical: 12},
  label: {color: '#146B32', fontWeight: '600'},
  card: {backgroundColor: '#DFEDE3', padding: 20, gap: 18, borderRadius: 18},
  line: {width: '36%', height: 14, borderRadius: 7, backgroundColor: '#B5D3BE'},
  amount: {
    width: '70%',
    height: 32,
    borderRadius: 10,
    backgroundColor: '#B5D3BE',
  },
});
