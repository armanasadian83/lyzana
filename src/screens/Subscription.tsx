import { LinearGradient } from 'expo-linear-gradient';
import { ArrowLeft, Check, LockKeyhole } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SectionHeading, Text } from '../components/ui';
import { colors, glass, radius, shadows } from '../theme';

const plans = [
  { id: 'monthly', label: 'یک‌ماهه', duration: '۱', gradient: ['#EE886E', '#CD4E58', '#A03054'], accent: '#9B2F51' },
  { id: 'quarterly', label: 'سه‌ماهه', duration: '۳', gradient: ['#69B9E6', '#5D72CB', '#5441A2'], accent: '#514099' },
  { id: 'yearly', label: 'یک‌ساله', duration: '۱۲', gradient: ['#C25ACC', '#A942B2', '#7F2B89'], accent: '#762481' },
] as const;

type PlanId = (typeof plans)[number]['id'];

function SubscriptionPlanCard({ plan, selected, onSelect }: {
  plan: (typeof plans)[number];
  selected: boolean;
  onSelect: () => void;
}) {
  const ActionIcon = selected ? Check : ArrowLeft;
  const actionColor = selected ? plan.accent : '#FFFFFF';

  return (
    <Pressable
      testID={'subscription-plan-' + plan.id}
      accessibilityRole="radio"
      accessibilityLabel={plan.label}
      aria-checked={selected}
      onPress={onSelect}
      style={({ pressed }) => [
        styles.plan,
        selected && { borderColor: plan.accent },
        pressed && styles.pressed,
      ]}
    >
      <LinearGradient
        colors={plan.gradient}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0.14 }}
        end={{ x: 1, y: 0.77 }}
        style={styles.planSurface}
        testID={'subscription-gradient-' + plan.id}
      >
        <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.art}>
          <View style={styles.sweep} />
          <View style={styles.arc} />
          <Text variant="title" color="#FFFFFF30" allowFontScaling={false} style={styles.duration}>{plan.duration}</Text>
        </View>

        <Text variant="heading" color="#FFFFFF" style={styles.planLabel}>{plan.label}</Text>

        <View style={styles.planActions}>
          <View style={styles.divider} />
          <View style={[styles.choice, selected && styles.selectedChoice]}>
            <Text variant="caption" color={actionColor}>{selected ? 'انتخاب شد' : 'انتخاب طرح'}</Text>
            <ActionIcon size={14} color={actionColor} strokeWidth={1.9} />
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

export function SubscriptionScreen() {
  const [selectedId, setSelectedId] = useState<PlanId>('monthly');

  return (
    <View style={styles.page}>
      <View style={styles.intro}>
        <Text variant="title" accessibilityRole="header">اشتراک لیزانا</Text>
        <View style={styles.status}>
          <View style={styles.statusIcon}>
            <Check size={15} color={colors.accentDark} strokeWidth={2.2} />
          </View>
          <Text variant="caption" color={colors.muted}>آنالیز رایگان انجام شد</Text>
        </View>
      </View>

      <View style={styles.plans}>
        <SectionHeading title="مدت اشتراک" description="برای آنالیز بعدی، یک دوره اشتراک انتخاب کنید." />
        <View accessibilityRole="radiogroup" accessibilityLabel="مدت اشتراک" style={styles.planList}>
          {plans.map((plan) => (
            <SubscriptionPlanCard
              key={plan.id}
              plan={plan}
              selected={plan.id === selectedId}
              onSelect={() => setSelectedId(plan.id)}
            />
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }} style={styles.purchase}>
          <LockKeyhole size={17} color={colors.muted} strokeWidth={1.7} />
          <Text variant="label" color={colors.muted} style={styles.centered}>خرید اشتراک</Text>
        </Pressable>
        <Text variant="caption" color={colors.muted} style={styles.centered}>خرید اشتراک بعداً در دسترس خواهد بود.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 16, paddingBottom: 8 },
  intro: { gap: 4 },
  status: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
  },
  statusIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(249, 231, 230, 0.74)',
  },
  plans: { gap: 10 },
  planList: { gap: 9 },
  plan: {
    borderColor: 'transparent',
    borderWidth: 2,
    borderRadius: radius.lg + 4,
    padding: 2,
    ...shadows.card,
  },
  planSurface: {
    minHeight: 130,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
    borderTopColor: 'rgba(255, 255, 255, 0.63)',
    paddingHorizontal: 17,
    paddingVertical: 12,
    justifyContent: 'space-between',
    gap: 14,
    overflow: 'hidden',
  },
  art: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sweep: {
    position: 'absolute', top: -167, left: -88, width: 306, height: 306,
    borderRadius: 153, backgroundColor: 'rgba(255, 255, 255, 0.095)',
  },
  arc: {
    position: 'absolute', bottom: -174, left: -34, width: 298, height: 270,
    borderRadius: 149, borderWidth: 29, borderColor: 'rgba(255, 255, 255, 0.078)',
    transform: [{ rotate: '-22deg' }],
  },
  duration: {
    position: 'absolute', left: 17, top: -2, fontSize: 86, lineHeight: 118,
    textAlign: 'left', writingDirection: 'ltr',
  },
  pressed: { opacity: 0.84 },
  planLabel: { alignSelf: 'flex-end', fontSize: 21, lineHeight: 32, maxWidth: '75%' },
  planActions: { gap: 8 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255, 255, 255, 0.27)' },
  choice: {
    ...glass.panel,
    flexDirection: 'row-reverse',
    alignSelf: 'flex-end',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    borderRadius: 18,
    paddingVertical: 3,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.50)',
    backgroundColor: 'rgba(36, 11, 58, 0.23)',
  },
  selectedChoice: { backgroundColor: 'rgba(255, 248, 247, 0.88)', borderColor: 'rgba(255, 255, 255, 0.92)' },
  footer: { gap: 8 },
  purchase: {
    ...glass.tint,
    minHeight: 52,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
  },
  centered: { textAlign: 'center' },
});
