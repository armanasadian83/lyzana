import { LinearGradient } from 'expo-linear-gradient';
import { Link, Stack, useRouter } from 'expo-router';
import { ChartNoAxesColumn, ChevronLeft, FileText, History, Scan, Settings, Sparkles, UserRound, type LucideIcon } from 'lucide-react-native';
import { Image, Pressable, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { useAuth } from '../src/auth-context';
import { Brand, Shell } from '../src/components/Shell';
import { Button, Text } from '../src/components/ui';
import { formatNumber } from '../src/data';
import { useReports } from '../src/reports-context';
import { colors, glass, radius, shadows } from '../src/theme';

const remainingAnalysesLabel = 'آنالیز های باقی مانده';
const signInLabel = 'ورود / ثبت‌نام';

function AccountHeader({ remainingAnalyses }: { remainingAnalyses: string }) {
  const router = useRouter();
  const { account } = useAuth();
  const name = account?.displayName || 'کاربر لیزانا';
  const initials = name.split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('');

  return (
    <View style={styles.accountBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={account ? `خوش برگشتید، ${name}، حساب کاربری` : signInLabel}
        onPress={() => account ? router.replace('/profile') : router.push('/sign-in')}
        style={({ pressed }) => [styles.accountButton, pressed && styles.pressed]}
      >
        <View style={[styles.avatar, account && styles.signedInAvatar]}>
          {account ? (
            <Text variant="label" color={colors.accentDark} style={styles.avatarInitials}>{initials}</Text>
          ) : (
            <UserRound size={20} color={colors.accentDark} strokeWidth={1.7} />
          )}
        </View>
        <View style={styles.accountCopy}>
          {account && <Text variant="caption" color={colors.muted}>خوش برگشتید،</Text>}
          <Text variant="label" numberOfLines={1}>{account ? name : signInLabel}</Text>
        </View>
      </Pressable>
      <View style={styles.accountActions}>
        {account && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="سابقه گزارش"
              onPress={() => router.replace('/history')}
              style={({ pressed }) => [styles.accountAction, pressed && styles.pressed]}
            >
              <History size={17} color={colors.accentDark} strokeWidth={1.7} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تنظیمات"
              onPress={() => router.replace('/settings')}
              style={({ pressed }) => [styles.accountAction, pressed && styles.pressed]}
            >
              <Settings size={17} color={colors.accentDark} strokeWidth={1.7} />
            </Pressable>
          </>
        )}
        <View
          accessible
          accessibilityLabel={`${remainingAnalysesLabel}، ${remainingAnalyses}`}
          testID="remaining-analyses-badge"
          style={styles.counterBadge}
        >
          <Text variant="label" color={colors.accentDark} style={styles.counterNumber}>{remainingAnalyses}</Text>
        </View>
      </View>
    </View>
  );
}

function Shortcut({ title, Icon, href, image }: {
  title: string;
  Icon: LucideIcon;
  href: '/history' | '/compare';
  image: ImageSourcePropType;
}) {
  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={title}
        style={styles.shortcut}
      >
        <View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, styles.shortcutArt]}
        >
          <Image source={image} resizeMode="contain" blurRadius={1} style={styles.shortcutImage} />
          <LinearGradient
            colors={['#FFF8F61A', '#FFF8F666', '#FFF8F6E6', '#FFF8F6']}
            locations={[0, 0.34, 0.68, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View style={styles.shortcutCopy}>
          <View style={styles.shortcutIcon}>
            <Icon size={18} color={colors.accentDark} strokeWidth={2} />
          </View>
          <Text variant="label" style={styles.shortcutTitle}>{title}</Text>
        </View>
        <View style={styles.shortcutChevron}>
          <ChevronLeft size={16} color={colors.muted} strokeWidth={1.7} />
        </View>
      </Pressable>
    </Link>
  );
}

export default function Home() {
  const router = useRouter();
  const { account } = useAuth();
  const { freeAnalysisUsed } = useReports();
  const remainingAnalyses = formatNumber(freeAnalysisUsed ? 0 : 1);

  return (
    <Shell tab="home">
      <Stack.Screen options={{ title: 'لیزانا | Lyzana' }} />
      <View style={styles.page} testID="home-overview">
        <View style={styles.brandBar}>
          <Brand />
        </View>
        {account && <AccountHeader remainingAnalyses={remainingAnalyses} />}
        <View style={styles.analysisCard} testID="home-analysis-card">
          <LinearGradient
            colors={['#FFFFFFA6', '#FFFFFF00']}
            start={{ x: 0.1, y: 0.05 }}
            end={{ x: 0.85, y: 0.95 }}
            pointerEvents="none"
            aria-hidden
            style={[StyleSheet.absoluteFill, styles.sheen]}
          />
          <View style={styles.analysisIntro}>
            <View style={styles.introCopy}>
              <Text variant="title" accessibilityRole="header">آنالیز پوست و مو</Text>
              <Text color={colors.muted}>با چند عکس، گزارش پوست یا موی خود را ببینید.</Text>
            </View>
            <View style={styles.analysisIcon} accessible={false} aria-hidden>
              <Scan size={29} color={colors.accentDark} strokeWidth={1.65} />
              <View style={styles.scanCenter}>
                <Sparkles size={13} color={colors.accentDark} strokeWidth={1.7} />
              </View>
            </View>
          </View>
          <Button
            title="آنالیز هوشمند با هوش مصنوعی"
            onPress={() => router.push(freeAnalysisUsed ? '/subscription' : '/capture')}
          />
          {freeAnalysisUsed && (
            <Text variant="caption" color={colors.muted} style={styles.allowance}>برای آنالیز بعدی، اشتراک لازم است.</Text>
          )}
        </View>
        <View style={styles.shortcuts}>
          <Shortcut
            title="سابقه گزارش"
            href="/history"
            Icon={FileText}
            image={require('../assets/shortcuts/skin-analysis-3d.jpg')}
          />
          <Shortcut
            title="مقایسه گزارش‌ها"
            href="/compare"
            Icon={ChartNoAxesColumn}
            image={require('../assets/shortcuts/bar-chart-3d.jpg')}
          />
        </View>
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  accountBar: {
    ...glass.panel, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, borderRadius: radius.lg, paddingHorizontal: 6, paddingVertical: 3,
  },
  accountButton: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0, minHeight: 44 },
  avatar: {
    width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(167, 60, 81, 0.085)',
  },
  signedInAvatar: { backgroundColor: 'rgba(167, 60, 81, 0.15)' },
  avatarInitials: { fontSize: 15, textAlign: 'center' },
  accountCopy: { flexShrink: 1, minWidth: 0 },
  accountActions: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  accountAction: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.43)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.82)',
  },
  brandBar: { alignItems: 'flex-end' },
  pressed: { opacity: 0.65 },
  counterBadge: {
    minWidth: 32, minHeight: 32, paddingHorizontal: 7, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(167, 60, 81, 0.13)',
  },
  counterNumber: { lineHeight: 19, textAlign: 'center', fontVariant: ['tabular-nums'] },
  page: { gap: 12, paddingTop: 14 },
  analysisCard: {
    ...glass.tint, ...shadows.card, gap: 24, borderRadius: radius.xl,
    marginTop: 24, minHeight: 200, justifyContent: 'space-between',
    paddingHorizontal: 13, paddingTop: 22, paddingBottom: 20,
  },
  sheen: { borderRadius: radius.xl },
  analysisIntro: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 11, paddingHorizontal: 3 },
  introCopy: { flex: 1, minWidth: 0, gap: 4 },
  analysisIcon: {
    width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(167, 60, 81, 0.105)',
    alignItems: 'center', justifyContent: 'center',
  },
  scanCenter: { position: 'absolute' },
  allowance: { textAlign: 'center' },
  shortcuts: { flexDirection: 'row-reverse', gap: 11 },
  shortcut: {
    ...glass.panel,
    flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 4,
    minHeight: 86, borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 11,
    overflow: 'hidden',
  },
  shortcutArt: { backgroundColor: '#FCEDF0' },
  shortcutImage: { width: '86%', height: '100%', opacity: 0.88 },
  shortcutCopy: { flex: 1, minWidth: 0, alignItems: 'flex-end', gap: 5 },
  shortcutTitle: { fontSize: 16, lineHeight: 24 },
  shortcutIcon: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(167, 60, 81, 0.085)',
    alignItems: 'center', justifyContent: 'center',
  },
  shortcutChevron: { width: 16, height: 16, borderRadius: 8, backgroundColor: 'rgba(255, 248, 246, 0.76)' },
});
