import { Stack, useRouter } from 'expo-router';
import { ChevronLeft, LogOut, Pencil, Settings, Smartphone, UserRound } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useAuth } from '../src/auth-context';
import { Shell } from '../src/components/Shell';
import { Button, SectionHeading, Text } from '../src/components/ui';
import { formatNumber } from '../src/data';
import { useReports } from '../src/reports-context';
import { colors, fonts, glass, radius } from '../src/theme';

const accountActions = {
  saveName: {
    pending: 'در حال ذخیرهٔ نام…',
    failure: 'ذخیرهٔ نام انجام نشد. دوباره تلاش کنید.',
  },
  signOut: {
    pending: 'در حال خروج از حساب…',
    failure: 'خروج از حساب انجام نشد. دوباره تلاش کنید.',
  },
} as const;

type AccountAction = keyof typeof accountActions;
type ActionFeedback = { action: AccountAction; status: 'pending' | 'error'; message: string };

function ProfileFeedback({ feedback }: { feedback: ActionFeedback }) {
  const failed = feedback.status === 'error';

  return (
    <View style={styles.feedback}>
      {!failed && <ActivityIndicator size="small" color={colors.accentDark} />}
      <Text
        variant="caption"
        color={failed ? colors.accentDark : colors.muted}
        accessibilityRole={failed ? 'alert' : undefined}
        accessibilityLiveRegion={failed ? 'assertive' : 'polite'}
        style={styles.grow}
      >
        {feedback.message}
      </Text>
    </View>
  );
}

export default function Profile() {
  const router = useRouter();
  const { account, setDisplayName, signOut } = useAuth();
  const { savedCount } = useReports();
  const [draft, setDraft] = useState<{ accountId: string; name: string } | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const operationInProgress = useRef(false);
  const nameDraft = draft?.accountId === account?.id ? draft?.name ?? null : null;
  const trimmedName = nameDraft?.trim() ?? '';
  const phone = account?.phone
    .replace(/^\+98(9\d{2})(\d{3})(\d{4})$/, '+98 $1 $2 $3')
    .replace(/[0-9]/g, (digit) => formatNumber(Number(digit)));
  const busy = feedback?.status === 'pending';

  async function runAction(action: AccountAction, operation: () => Promise<string | null>) {
    if (!account || operationInProgress.current) return;
    operationInProgress.current = true;
    const messages = accountActions[action];
    setFeedback({ action, status: 'pending', message: messages.pending });

    try {
      const error = await operation();
      if (error !== null) {
        setFeedback({ action, status: 'error', message: error });
      } else {
        setDraft(null);
        setFeedback(null);
      }
    } catch {
      setFeedback({ action, status: 'error', message: messages.failure });
    } finally {
      operationInProgress.current = false;
    }
  }

  function saveName() {
    if (!trimmedName) return;
    void runAction('saveName', () => setDisplayName(trimmedName));
  }

  function cancelEdit() {
    if (operationInProgress.current) return;
    setDraft(null);
    if (feedback?.action === 'saveName') setFeedback(null);
  }

  return (
    <Shell tab="profile">
      <Stack.Screen options={{ title: 'حساب کاربری | لیزانا' }} />
      <View style={styles.page}>
        <Text variant="title" accessibilityRole="header">حساب کاربری</Text>
        <View style={styles.profileCard}>
          <View style={styles.identity}>
            <View style={[styles.icon, styles.profileIcon]}>
              <UserRound size={23} color={colors.accentDark} strokeWidth={1.6} />
            </View>
            <View style={styles.grow}>
              <SectionHeading title={account ? account.displayName || 'کاربر لیزانا' : 'حساب مهمان'} />
              {phone && (
                <Text variant="label" accessibilityLabel={'شماره موبایل ' + phone} style={styles.phone}>
                  {phone}
                </Text>
              )}
              <Text variant="caption" color={colors.muted}>
                {formatNumber(savedCount) + ' گزارش ثبت‌شده در حساب شما'}
              </Text>
            </View>
          </View>
          {!account ? (
            <Button
              title="ورود با شماره موبایل"
              icon={Smartphone}
              disabled={busy}
              onPress={() => router.push({ pathname: '/sign-in', params: { from: 'profile' } })}
            />
          ) : nameDraft == null ? (
            <Button
              title="ویرایش نام"
              variant="secondary"
              icon={Pencil}
              disabled={busy}
              onPress={() => {
                if (operationInProgress.current) return;
                setFeedback(null);
                setDraft({ accountId: account.id, name: account.displayName ?? '' });
              }}
            />
          ) : (
            <View style={styles.nameEditor}>
              <Text variant="label">نام نمایشی</Text>
              <TextInput
                accessibilityLabel="نام نمایشی"
                testID="profile-display-name"
                autoFocus
                autoComplete="name"
                autoCorrect={false}
                editable={!busy}
                maxLength={60}
                onChangeText={(name) => {
                  if (operationInProgress.current) return;
                  setDraft({ accountId: account.id, name });
                  if (feedback?.action === 'saveName') setFeedback(null);
                }}
                onSubmitEditing={saveName}
                placeholder="نام خود را وارد کنید"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                selectionColor={colors.pink}
                style={styles.input}
                value={nameDraft}
              />
              <View style={styles.editorActions}>
                <View style={styles.grow}>
                  <Button title="ذخیرهٔ نام" onPress={saveName} disabled={busy || !trimmedName} />
                </View>
                <View style={styles.grow}>
                  <Button title="انصراف" variant="secondary" onPress={cancelEdit} disabled={busy} />
                </View>
              </View>
              {feedback?.action === 'saveName' && <ProfileFeedback feedback={feedback} />}
            </View>
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => router.replace('/settings')}
          style={({ pressed }) => [styles.settingsRow, (pressed || busy) && styles.pressed]}
        >
          <View style={styles.icon}>
            <Settings size={20} color={colors.accentDark} strokeWidth={1.7} />
          </View>
          <Text variant="label" style={styles.grow}>تنظیمات و داده‌های حساب</Text>
          <ChevronLeft size={17} color={colors.muted} strokeWidth={1.7} />
        </Pressable>

        {(account || (busy && feedback?.action === 'signOut')) && (
          <View style={styles.signOut}>
            <Button
              title="خروج از حساب"
              variant="ghost"
              icon={LogOut}
              disabled={busy}
              onPress={() => void runAction('signOut', signOut)}
            />
            {feedback?.action === 'signOut' && <ProfileFeedback feedback={feedback} />}
          </View>
        )}
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14, paddingTop: 14, paddingBottom: 8 },
  profileCard: {
    ...glass.tint,
    gap: 14, padding: 16, borderRadius: radius.lg,
  },
  identity: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  phone: { fontSize: 13, lineHeight: 21, textAlign: 'right', writingDirection: 'ltr', fontVariant: ['tabular-nums'] },
  nameEditor: { gap: 8 },
  input: {
    minHeight: 50, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: 'rgba(255, 253, 252, 0.76)', borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border, borderTopColor: 'rgba(255, 255, 255, 0.94)',
    color: colors.ink, fontFamily: fonts.regular, fontSize: 14,
    textAlign: 'right', writingDirection: 'rtl',
  },
  editorActions: { flexDirection: 'row-reverse', gap: 8 },
  signOut: { gap: 4 },
  feedback: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  settingsRow: {
    ...glass.panel,
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12, padding: 12,
    borderRadius: radius.lg,
  },
  icon: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(249, 231, 230, 0.74)',
  },
  profileIcon: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: 'rgba(255, 253, 252, 0.72)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.88)',
  },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.72 },
});
