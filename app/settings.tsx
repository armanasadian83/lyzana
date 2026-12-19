import { Stack } from 'expo-router';
import { LockKeyhole, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Shell } from '../src/components/Shell';
import { Button, SectionHeading, Text } from '../src/components/ui';
import { useReports } from '../src/reports-context';
import { colors, glass, radius } from '../src/theme';

export default function Settings() {
  const { savedCount, clearSavedReports } = useReports();
  const [confirming, setConfirming] = useState(false);

  return (
    <Shell tab="settings">
      <Stack.Screen options={{ title: 'تنظیمات | لیزانا' }} />
      <View style={styles.page}>
        <Text variant="title" accessibilityRole="header">تنظیمات</Text>
        <View style={styles.card}>
          <View style={styles.heading}>
            <View style={styles.icon}>
              <LockKeyhole size={20} color={colors.accentDark} strokeWidth={1.7} />
            </View>
            <View style={styles.grow}>
              <SectionHeading title="گزارش‌ها و عکس‌های حساب" />
            </View>
          </View>
          <Text color={colors.muted}>
            گزارش‌ها و عکس‌های ارسالی در حساب شما ذخیره می‌شوند و برای ادمین‌های مجاز قابل مشاهده‌اند. نتیجهٔ آنالیز در این نسخه آزمایشی است.
          </Text>
          <View style={styles.controls}>
            {savedCount === 0 ? (
              <Text variant="caption" color={colors.muted}>هنوز گزارشی در حساب شما ثبت نشده است.</Text>
            ) : confirming ? (
              <View style={styles.confirm}>
                <Text variant="label">پیش‌نمایش عکس‌ها از حافظهٔ این نشست پاک شود؟ گزارش‌ها و عکس‌های حساب شما حفظ می‌شوند.</Text>
                <Button
                  title="پاک کردن پیش‌نمایش عکس‌ها"
                  icon={Trash2}
                  onPress={() => {
                    clearSavedReports();
                    setConfirming(false);
                  }}
                />
                <Button title="انصراف" variant="ghost" onPress={() => setConfirming(false)} />
              </View>
            ) : (
              <Button
                title="پاک کردن پیش‌نمایش عکس‌ها"
                variant="secondary"
                icon={Trash2}
                onPress={() => setConfirming(true)}
              />
            )}
          </View>
        </View>
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14, paddingTop: 14 },
  card: {
    ...glass.panel,
    gap: 13, padding: 16, borderRadius: radius.lg,
  },
  heading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  icon: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(249, 231, 230, 0.74)',
  },
  grow: { flex: 1, minWidth: 0 },
  controls: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14 },
  confirm: { gap: 8 },
});
