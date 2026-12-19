import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowRight, History, House, Settings, UserRound } from 'lucide-react-native';
import type { PropsWithChildren } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, glass, radius, shadows } from '../theme';
import { Text } from './ui';

const tabs = [
  { id: 'home', title: 'خانه', path: '/', Icon: House },
  { id: 'history', title: 'تاریخچه', path: '/history', Icon: History },
  { id: 'profile', title: 'حساب کاربری', path: '/profile', Icon: UserRound },
  { id: 'settings', title: 'تنظیمات', path: '/settings', Icon: Settings },
] as const;

type Tab = (typeof tabs)[number]['id'];
const sideInset = 24;

export function Brand() {
  return (
    <Image
      source={require('../../assets/brand/lyzana-wordmark-optics.png')}
      style={styles.wordmark}
      resizeMode="contain"
      accessible
      accessibilityRole="image"
      accessibilityLabel="لیزانا"
      testID="lyzana-wordmark"
    />
  );
}

function BottomNav({ active }: { active: Tab }) {
  const router = useRouter();
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(({ id, title, path, Icon }) => {
        const selected = id === active;
        const color = selected ? colors.accentDark : colors.muted;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            aria-selected={selected}
            accessibilityLabel={title}
            onPress={() => { if (!selected) router.replace(path); }}
            style={({ pressed }) => [styles.tab, selected && styles.selectedTab, pressed && styles.pressed]}
          >
            <Icon size={19} strokeWidth={selected ? 2 : 1.65} color={color} />
            <Text variant="caption" color={color} style={[styles.tabLabel, selected && styles.activeTab]}>{title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Shell({ children, tab, back, wizard }: PropsWithChildren<{
  tab?: Tab;
  back?: () => void;
  wizard?: boolean;
}>) {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width > 620;
  return (
    <View {...(Platform.OS === 'web' ? { dir: 'ltr' } : {})} style={[styles.stage, wide && styles.wideStage]}>
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.frame, wide && styles.wideFrame]}
      >
        <LinearGradient
          pointerEvents="none"
          aria-hidden
          colors={['#FFF8F7', '#F3D0DC', '#FCF1EE', '#F2D8E2']}
          locations={[0, 0.34, 0.7, 1]}
          start={{ x: 0.03, y: 0 }}
          end={{ x: 0.98, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {back && (
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="بازگشت"
              hitSlop={6}
              onPress={back}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            >
              <ArrowRight size={20} color={colors.ink} strokeWidth={1.8} />
              <Text variant="caption">بازگشت</Text>
            </Pressable>
          </View>
        )}
        {wizard ? (
          <View style={styles.content}>{children}</View>
        ) : (
          <ScrollView
            style={styles.content}
            contentContainerStyle={[styles.scroll, tab === 'home' && styles.homeScroll]}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        )}
        {tab && <BottomNav active={tab} />}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: colors.background, alignItems: 'center', ...Platform.select({ native: { direction: 'ltr' } }) },
  wideStage: { backgroundColor: '#F3E4E6', padding: 18 },
  frame: { flex: 1, width: '100%', maxWidth: 500, backgroundColor: colors.background },
  wideFrame: { maxWidth: 444, borderRadius: 33, borderColor: '#E8D0D6', borderWidth: 1, overflow: 'hidden' },
  wordmark: { width: 101, height: 33 },
  content: { flex: 1 },
  scroll: { paddingHorizontal: sideInset, paddingTop: 10, paddingBottom: 23, flexGrow: 1 },
  homeScroll: { paddingTop: 0 },
  topBar: { paddingHorizontal: sideInset, paddingTop: 9, alignItems: 'flex-end' },
  back: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center',
    minHeight: 44, paddingHorizontal: 9, borderRadius: radius.md, gap: 6,
  },
  tabs: {
    ...glass.panel, borderRadius: radius.lg,
    flexDirection: 'row-reverse', marginHorizontal: sideInset, marginTop: 4, marginBottom: 9,
    padding: 5, gap: 3, ...shadows.card,
  },
  tab: {
    flex: 1, minWidth: 0, minHeight: 49, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 4, gap: 3, borderRadius: radius.md,
  },
  selectedTab: { backgroundColor: 'rgba(167, 60, 81, 0.10)' },
  tabLabel: { textAlign: 'center', fontSize: 11, lineHeight: 17 },
  activeTab: { fontFamily: fonts.bold },
  pressed: { opacity: 0.6 },
});

