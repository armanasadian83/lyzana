import { Stack, useRouter } from 'expo-router';
import { ChevronLeft, ScanFace, Sparkles, Waves } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { Shell } from '../src/components/Shell';
import { Button, SectionHeading, Text } from '../src/components/ui';
import { formatNumber, KIND_LABELS } from '../src/data';
import { useReports } from '../src/reports-context';
import { colors, radius } from '../src/theme';

const remainingAnalysesLabel = 'آنالیز های باقی مانده';

export default function Home() {
  const router = useRouter();
  const { reports, savedCount, freeAnalysisUsed } = useReports();
  const remainingAnalyses = formatNumber(freeAnalysisUsed ? 0 : 1);
  const recent = reports[0];
  const ReportIcon = recent?.kind === 'hair' ? Waves : ScanFace;

  return (
    <Shell
      tab="home"
      homeHeaderAccessory={(
        <View
          accessible
          accessibilityLabel={`${remainingAnalysesLabel}، ${remainingAnalyses}`}
          testID="remaining-analyses-badge"
          style={styles.counterBadge}
        >
          <Text variant="caption" color={colors.accentDark} style={styles.counterLabel}>{remainingAnalysesLabel}</Text>
          <View style={styles.counterValue}>
            <Text variant="label" color={colors.surface} style={styles.counterNumber}>{remainingAnalyses}</Text>
          </View>
        </View>
      )}
    >
      <Stack.Screen options={{ title: 'لیزانا | Lyzana' }} />
      <View style={styles.page} testID="home-overview">
        <View style={styles.intro}>
          <Text variant="title" accessibilityRole="header" style={styles.title}>آنالیز پوست و مو</Text>
          <Text color={colors.muted}>با چند عکس، گزارش پوست یا موی خود را ببینید.</Text>
        </View>
        <View style={styles.start}>
          <Button
            title="آنالیز هوشمند با هوش مصنوعی"
            icon={Sparkles}
            onPress={() => router.push(freeAnalysisUsed ? '/subscription' : '/capture')}
          />
          {freeAnalysisUsed && (
            <Text variant="caption" color={colors.muted} style={styles.allowance}>برای آنالیز بعدی، اشتراک لازم است.</Text>
          )}
        </View>
        {recent && (
          <View style={styles.recent}>
            <View style={styles.recentHeading}>
              <SectionHeading title={savedCount > 0 ? 'آخرین گزارش' : 'نمونهٔ گزارش'} />
              <Pressable
                accessibilityRole="link"
                onPress={() => router.replace('/history')}
                hitSlop={8}
                style={styles.historyLink}
              >
                <Text variant="caption" color={colors.accentDark}>همه گزارش‌ها</Text>
                <ChevronLeft size={14} color={colors.accentDark} />
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'باز کردن گزارش ' + KIND_LABELS[recent.kind]}
              style={({ pressed }) => [styles.report, pressed && styles.pressed]}
              onPress={() => router.push({ pathname: '/report/[id]', params: { id: recent.id } })}
            >
              <View style={styles.reportIcon}>
                <ReportIcon color={colors.accentDark} size={23} strokeWidth={1.6} />
              </View>
              <View style={styles.reportText}>
                <Text variant="label">{'گزارش ' + KIND_LABELS[recent.kind]}</Text>
                <Text variant="caption" color={colors.muted}>{recent.date}</Text>
              </View>
              <ChevronLeft size={18} color={colors.accentDark} />
            </Pressable>
          </View>
        )}
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  counterBadge: {
    flexDirection: 'row-reverse', alignItems: 'center', flexShrink: 1, gap: 7,
    borderRadius: 18, backgroundColor: colors.blush, paddingHorizontal: 7, paddingVertical: 4,
  },
  counterLabel: { flexShrink: 1 },
  counterValue: {
    minWidth: 24, minHeight: 24, paddingHorizontal: 5, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentDark,
  },
  counterNumber: { lineHeight: 22 },
  page: { gap: 24, paddingTop: 24 },
  intro: { gap: 5, paddingHorizontal: 2 },
  title: { fontSize: 33, lineHeight: 50 },
  start: { gap: 7 },
  allowance: { textAlign: 'center' },
  recent: { gap: 8, paddingTop: 17, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  recentHeading: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  historyLink: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3, minHeight: 32 },
  report: {
    alignItems: 'center', flexDirection: 'row-reverse', gap: 11, minHeight: 65,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.border, paddingVertical: 8, paddingLeft: 9, paddingRight: 13,
  },
  reportText: { flex: 1, minWidth: 0 },
  reportIcon: {
    width: 43, height: 43, borderRadius: radius.sm, backgroundColor: colors.blush,
    alignItems: 'center', justifyContent: 'center',
  },
  pressed: { opacity: 0.66 },
});
