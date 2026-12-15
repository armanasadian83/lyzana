import { Stack } from 'expo-router';
import { LockKeyhole, Trash2, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Shell } from '../src/components/Shell';
import { Button, SectionHeading, Text } from '../src/components/ui';
import { formatNumber } from '../src/data';
import { useReports } from '../src/reports-context';
import { colors, radius } from '../src/theme';

export default function Profile() {
  const { savedCount, clearSavedReports } = useReports();
  const [confirming, setConfirming] = useState(false);
  return (
    <Shell tab="profile">
      <Stack.Screen options={{ title: 'حساب کاربری | لیزانا' }} />
      <View style={styles.page}>
        <Text variant="title" accessibilityRole="header">حساب کاربری</Text>
        <View style={styles.card}>
          <View style={styles.heading}>
            <View style={styles.icon}><UserRound size={23} color={colors.accentDark} /></View>
            <View style={styles.grow}>
              <SectionHeading title="نمایهٔ آزمایشی" />
              <Text variant="caption" color={colors.muted}>{formatNumber(savedCount) + ' گزارش ثبت‌شده در این دستگاه'}</Text>
            </View>
          </View>
        </View>
        <View style={styles.card}>
          <View style={styles.heading}>
            <LockKeyhole size={21} color={colors.accentDark} />
            <SectionHeading title="داده‌های این دستگاه" />
          </View>
          <Text color={colors.muted}>
            متن گزارش‌های آزمایشی روی این دستگاه ذخیره می‌شود. عکس‌های انتخابی فقط در همین نشست نمایش داده می‌شوند.
          </Text>
          {savedCount > 0 && (confirming ? (
            <View style={styles.confirm}>
              <Text variant="label">گزارش‌هایی که در این دستگاه ساخته‌اید حذف شوند؟</Text>
              <Button title="حذف گزارش‌های ثبت‌شده" icon={Trash2} onPress={() => { clearSavedReports(); setConfirming(false); }} />
              <Button title="انصراف" variant="ghost" onPress={() => setConfirming(false)} />
            </View>
          ) : (
            <Button title="پاک کردن گزارش‌های این دستگاه" variant="secondary" icon={Trash2} onPress={() => setConfirming(true)} />
          ))}
        </View>
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  page: { gap: 18, paddingTop: 13 },
  card: { gap: 13, padding: 17, backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.border, borderWidth: 1 },
  heading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  icon: { width: 49, height: 49, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blush },
  grow: { flex: 1 },
  confirm: { gap: 8 },
});

