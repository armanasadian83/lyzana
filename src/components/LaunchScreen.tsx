import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';
import { fonts } from '../theme';

const status = 'در حال آماده‌سازی';

export function LaunchScreen({ onLayout, fontReady }: {
  onLayout?: (event: LayoutChangeEvent) => void;
  fontReady: boolean;
}) {
  const [reduceMotion, setReduceMotion] = useState(true);
  const [sweep] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let active = true;
    let receivedChange = false;
    const preference = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      receivedChange = true;
      setReduceMotion(enabled);
    });
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && !receivedChange) setReduceMotion(enabled);
    }).catch(() => undefined);

    return () => {
      active = false;
      preference?.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const rotation = Animated.loop(Animated.timing(sweep, {
      toValue: 1,
      duration: 1150,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    }));
    rotation.start();
    return () => {
      rotation.stop();
      sweep.setValue(0);
    };
  }, [reduceMotion, sweep]);

  const spin = sweep.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View onLayout={onLayout} style={styles.screen}>
      <LinearGradient
        aria-hidden
        pointerEvents="none"
        colors={['#FFF4F3', '#F7DCE5', '#ECC7D6']}
        locations={[0, 0.57, 1]}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.91, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg aria-hidden pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="launch-center-glow">
            <Stop offset="0%" stopColor="#FFFDF9" stopOpacity={0.88} />
            <Stop offset="48%" stopColor="#FFF6F4" stopOpacity={0.61} />
            <Stop offset="100%" stopColor="#FFF6F4" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="launch-rose-glow">
            <Stop offset="0%" stopColor="#E2A3B8" stopOpacity={0.52} />
            <Stop offset="100%" stopColor="#E2A3B8" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="48%" cy="43%" rx="68%" ry="39%" fill="url(#launch-center-glow)" />
        <Ellipse cx="82%" cy="73%" rx="57%" ry="31%" fill="url(#launch-rose-glow)" />
      </Svg>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`لیزانا، ${status}`}
        accessibilityState={{ busy: true }}
        style={styles.content}
      >
        <View aria-hidden style={styles.ringStage}>
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin }] }]}>
            <Svg width={118} height={118} viewBox="0 0 118 118">
              <Circle cx={59} cy={59} r={51} fill="none" stroke="#FFFFFFB3" strokeWidth={2.2} />
              <Path d="M59 8a51 51 0 0 1 51 51" fill="none" stroke="#A73C51" strokeWidth={2.2} strokeLinecap="round" />
              <Path d="M59 110a51 51 0 0 1-32.1-11.4" fill="none" stroke="#D77F96" strokeWidth={2.2} strokeLinecap="round" />
            </Svg>
          </Animated.View>
          <View style={styles.crestShadow}>
            <LinearGradient
              colors={['#FFFEFCED', '#FFF3F4B0']}
              start={{ x: 0.12, y: 0 }}
              end={{ x: 0.94, y: 1 }}
              style={styles.crest}
            >
              <Svg width={34} height={34} viewBox="0 0 34 34">
                <Circle cx={16.4} cy={18.2} r={12.1} fill="#F7E4EB" stroke="#A73C51" strokeWidth={2.1} />
                <Circle cx={16.4} cy={18.2} r={7.6} fill="none" stroke="#B4546F" strokeWidth={1.7} />
                <Path d="M28.7 2.8c.3 2 1.6 3.3 3.7 3.7-2.1.3-3.4 1.7-3.7 3.8-.4-2.1-1.7-3.5-3.8-3.8 2.1-.4 3.4-1.7 3.8-3.7Z" fill="#A73C51" />
              </Svg>
            </LinearGradient>
          </View>
        </View>
        <Image
          aria-hidden
          source={require('../../assets/brand/lyzana-wordmark.png')}
          resizeMode="contain"
          style={styles.wordmark}
        />
        <Text aria-hidden style={[styles.status, fontReady ? styles.brandFont : styles.fallbackFont]}>{status}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#FFF4F3',
  },
  content: { alignItems: 'center', paddingHorizontal: 12 },
  ringStage: { width: 118, height: 118, alignItems: 'center', justifyContent: 'center' },
  crestShadow: {
    borderRadius: 22,
    ...Platform.select({
      web: { boxShadow: '0px 8px 26px rgba(132, 49, 82, 0.18)' },
      default: { shadowColor: '#843152', shadowOpacity: 0.18, shadowRadius: 15, shadowOffset: { width: 0, height: 7 }, elevation: 5 },
    }),
  },
  crest: {
    width: 76,
    height: 76,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#FFFFFFEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: { width: 116, height: 34, marginTop: 8 },
  status: { marginTop: 10, color: '#77515E', fontSize: 14, lineHeight: 22, textAlign: 'center', writingDirection: 'rtl' },
  brandFont: { fontFamily: fonts.medium },
  fallbackFont: { fontWeight: '500' },
});
