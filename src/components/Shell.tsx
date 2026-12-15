import { useRouter } from 'expo-router';
import { ArrowRight, Clock3, House, UserRound } from 'lucide-react-native';
import type { PropsWithChildren, ReactNode } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { Text } from './ui';

type Tab = 'home' | 'history' | 'profile';
const tabs = [
  { id: 'home', title: 'خانه', path: '/', Icon: House },
  { id: 'history', title: 'تاریخچه', path: '/history', Icon: Clock3 },
  { id: 'profile', title: 'حساب کاربری', path: '/profile', Icon: UserRound },
] as const;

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
            accessibilityState={{ selected }}
            accessibilityLabel={title}
            onPress={() => { if (!selected) router.replace(path); }}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <Icon size={22} strokeWidth={selected ? 2 : 1.65} color={color} />
            <Text variant="caption" color={color} style={[styles.tabLabel, selected && styles.activeTab]}>{title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Shell({ children, tab, back, wizard, homeHeaderAccessory }: PropsWithChildren<{
  tab?: Tab;
  back?: () => void;
  wizard?: boolean;
  homeHeaderAccessory?: ReactNode;
}>) {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width > 620;
  return (
    <View {...(Platform.OS === 'web' ? { dir: 'ltr' } : {})} style={[styles.stage, wide && styles.wideStage]}>
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.frame, wide && styles.wideFrame]}
      >
        {tab === 'home' && (
          <View style={styles.brandBar}>
            <Brand />
            {homeHeaderAccessory}
          </View>
        )}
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
  wideFrame: { maxWidth: 444, borderRadius: 28, borderColor: '#E8D0D6', borderWidth: 1, overflow: 'hidden' },
  brandBar: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between',
    gap: 10, paddingHorizontal: 19, paddingVertical: 11,
  },
  wordmark: { width: 118, height: 38 },
  content: { flex: 1 },
  scroll: { paddingHorizontal: 19, paddingTop: 10, paddingBottom: 23, flexGrow: 1 },
  homeScroll: { paddingTop: 0 },
  topBar: { paddingHorizontal: 17, paddingTop: 6, alignItems: 'flex-end' },
  back: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', minHeight: 42, paddingHorizontal: 8, gap: 6 },
  tabs: {
    backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1,
    flexDirection: 'row-reverse', paddingHorizontal: 13, paddingTop: 9, paddingBottom: 7,
  },
  tab: { flex: 1, minHeight: 47, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { textAlign: 'center', fontSize: 12, lineHeight: 19 },
  activeTab: { fontFamily: fonts.bold },
  pressed: { opacity: 0.6 },
});

