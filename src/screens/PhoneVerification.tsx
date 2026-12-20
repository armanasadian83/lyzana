import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ArrowRight, ChevronLeft, CircleAlert, KeyRound, Smartphone } from 'lucide-react-native';
import { useAuth } from '../auth-context';
import { Button, Text } from '../components/ui';
import { formatNumber } from '../data';
import { colors, fonts, glass, radius } from '../theme';

type Props = {
  onVerified: () => void;
  onExit: () => void;
  heading?: string;
  description?: string;
};

type Pending = 'send' | 'verify';
type SentCode = { phone: string; resendAt: number };

const codeLength = 6;
const resendWindowMs = 60_000;
const otpAutoComplete = Platform.OS === 'android' ? 'sms-otp' : 'one-time-code';

function normalizeDigits(value: string) {
  return value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function readOtpInput(value: string) {
  return value.replace(/[^0-9۰-۹٠-٩]/g, '').slice(0, codeLength);
}

function displayDigits(value: string) {
  return value.replace(/\d/g, (digit) => formatNumber(Number(digit)));
}

function normalizePhone(value: string) {
  const local = normalizeDigits(value).replace(/[\s()-]/g, '')
    .replace(/^(?:\+98|0098|98)(?=9)/, '0');
  return /^09\d{9}$/.test(local) ? '+98' + local.slice(1) : null;
}

function secondsUntil(timestamp: number) {
  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
}

export function PhoneVerification({
  onVerified,
  onExit,
  heading = 'شماره موبایل خود را وارد کنید',
  description = 'برای ورود به حساب کاربری، شماره موبایل خود را وارد کنید.',
}: Props) {
  const { configured, testMode, requestOtp, verifyOtp } = useAuth();
  const authAvailable = configured || testMode;
  const [stage, setStage] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [sent, setSent] = useState<SentCode | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState('');
  const activeRequest = useRef<symbol | null>(null);
  const needsPhone = stage === 'phone';

  useEffect(() => () => { activeRequest.current = null; }, []);

  useEffect(() => {
    if (needsPhone || !sent) return;
    const interval = setInterval(() => {
      const remaining = secondsUntil(sent.resendAt);
      setResendSeconds(remaining);
      if (remaining === 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [needsPhone, sent]);

  async function runRequest(action: Pending, perform: () => Promise<string | null>, onSuccess: () => void) {
    if (!authAvailable || activeRequest.current) return;
    const request = Symbol();
    activeRequest.current = request;
    setPending(action);
    setNotice('');

    let error: string | null;
    try {
      error = await perform();
    } catch {
      error = 'ارتباط با سرویس ورود برقرار نشد. دوباره تلاش کنید.';
    }
    if (activeRequest.current !== request) return;

    activeRequest.current = null;
    setPending(null);
    if (error !== null) {
      setNotice(error);
      return;
    }
    onSuccess();
  }

  function sendCode(normalized: string) {
    void runRequest('send', () => requestOtp(normalized), () => {
      const resendAt = Date.now() + resendWindowMs;
      setPhone(normalized);
      setOtp('');
      setSent({ phone: normalized, resendAt });
      setResendSeconds(secondsUntil(resendAt));
      setStage('otp');
    });
  }

  function submitPhone() {
    if (!authAvailable || activeRequest.current) return;
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setNotice('یک شماره موبایل معتبر ایران وارد کنید، مثل ۰۹۱۲۳۴۵۶۷۸۹.');
      return;
    }
    Keyboard.dismiss();
    if (sent?.phone === normalized && Date.now() < sent.resendAt) {
      setNotice('');
      setResendSeconds(secondsUntil(sent.resendAt));
      setStage('otp');
      return;
    }
    sendCode(normalized);
  }

  function submitOtp() {
    if (!authAvailable || activeRequest.current || !sent || otp.length !== codeLength) return;
    Keyboard.dismiss();
    void runRequest('verify', () => verifyOtp(sent.phone, normalizeDigits(otp)), onVerified);
  }

  function resendOtp() {
    if (!sent || Date.now() < sent.resendAt) return;
    sendCode(sent.phone);
  }

  function goBack() {
    if (activeRequest.current) return;
    Keyboard.dismiss();
    if (needsPhone) {
      onExit();
      return;
    }
    setNotice('');
    setStage('phone');
  }

  const busy = pending !== null;
  const requestTitle = testMode ? 'دریافت کد آزمایشی' : 'ارسال کد';
  const actionTitle = pending === 'send' ? (testMode ? 'در حال آماده‌سازی کد…' : 'در حال ارسال کد…')
    : pending === 'verify' ? 'در حال تأیید کد…'
    : needsPhone ? requestTitle
    : 'تأیید کد';
  const resendTitle = testMode ? 'دریافت دوبارهٔ کد آزمایشی' : 'ارسال دوبارهٔ کد';
  const resendWait = testMode ? 'دریافت دوباره تا ' : 'ارسال دوباره تا ';
  const unavailable = 'ورود با شماره موبایل در حال حاضر فعال نیست.';
  const displayedNotice = authAvailable ? notice : unavailable;

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Text variant="caption" color={colors.muted}>{needsPhone ? 'ورود' : 'تأیید شماره'}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={goBack}
          hitSlop={8}
          style={({ pressed }) => [styles.back, (pressed || busy) && styles.pressed]}
        >
          <ArrowRight size={21} color={colors.ink} strokeWidth={1.8} />
          <Text variant="caption">بازگشت</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {needsPhone && (
          <>
            <View style={styles.authBadge}><Smartphone size={30} color={colors.accentDark} strokeWidth={1.55} /></View>
            <View style={styles.intro}>
              <Text variant="title" accessibilityRole="header">{heading}</Text>
              <Text color={colors.muted}>{description}</Text>
            </View>
            <View style={styles.field}>
              <Text variant="label">شماره موبایل</Text>
              <TextInput
                accessibilityLabel="شماره موبایل"
                autoComplete="tel"
                editable={authAvailable && !busy}
                inputMode="tel"
                keyboardType="phone-pad"
                maxLength={24}
                returnKeyType="next"
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                placeholderTextColor={colors.muted}
                value={phone}
                onChangeText={(value) => { setPhone(value); setNotice(''); }}
                onSubmitEditing={submitPhone}
                style={styles.input}
              />
            </View>
          </>
        )}

        {!needsPhone && sent && (
          <>
            <View style={styles.authBadge}><KeyRound size={30} color={colors.accentDark} strokeWidth={1.55} /></View>
            <View style={styles.intro}>
              <Text variant="title" accessibilityRole="header">کد تأیید را وارد کنید</Text>
              <Text color={colors.muted}>
                {testMode ? 'تأیید آزمایشی شمارهٔ ' : 'کد پیامک‌شده به شمارهٔ '}
                {'\u2066' + displayDigits(sent.phone) + '\u2069'}
                {testMode ? ' با کد زیر انجام می‌شود.' : ' را وارد کنید.'}
              </Text>
            </View>
            <View style={styles.field}>
              <Text variant="label">کد تأیید شش‌رقمی</Text>
              <TextInput
                accessibilityLabel="کد تأیید شش‌رقمی"
                autoComplete={testMode ? 'off' : otpAutoComplete}
                autoFocus
                editable={authAvailable && !busy}
                inputMode="numeric"
                keyboardType="number-pad"
                returnKeyType="done"
                placeholder="۰۰۰۰۰۰"
                placeholderTextColor={colors.muted}
                value={otp}
                onChangeText={(value) => {
                  setOtp(readOtpInput(value));
                  setNotice('');
                }}
                onSubmitEditing={submitOtp}
                style={[styles.input, styles.otpInput]}
              />
            </View>
            {testMode && (
              <View style={styles.statusNote}>
                <KeyRound size={16} color={colors.accentDark} strokeWidth={1.65} />
                <Text variant="caption" color={colors.accentDark} style={styles.statusText}>
                  کد ورود آزمایشی ۱۲۳۴۵۶ است.
                </Text>
              </View>
            )}
            <Button
              title={resendSeconds > 0
                ? resendWait + formatNumber(resendSeconds) + ' ثانیهٔ دیگر'
                : resendTitle}
              variant="ghost"
              disabled={!authAvailable || busy || resendSeconds > 0}
              onPress={resendOtp}
            />
          </>
        )}

        {displayedNotice.length > 0 && (
          <View accessibilityLiveRegion="polite" style={styles.statusNote}>
            <CircleAlert color={colors.accentDark} size={18} />
            <Text variant="caption" color={colors.accentDark} style={styles.statusText}>{displayedNotice}</Text>
          </View>
        )}
      </ScrollView>

      {authAvailable && (
        <View style={styles.footer}>
          <Button
            title={actionTitle}
            icon={ChevronLeft}
            disabled={busy || (needsPhone ? !phone.trim() : otp.length !== codeLength)}
            onPress={needsPhone ? submitPhone : submitOtp}
          />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, width: '100%', maxWidth: 460, alignSelf: 'center' },
  header: {
    minHeight: 55, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  back: { minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  pressed: { opacity: 0.72 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 22, gap: 17 },
  intro: { gap: 6 },
  authBadge: {
    width: 52, height: 52, borderRadius: radius.md, alignSelf: 'flex-end',
    ...glass.tint, alignItems: 'center', justifyContent: 'center',
  },
  field: { gap: 7, marginTop: 6 },
  input: {
    ...glass.panel, minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, fontSize: 17, fontFamily: fonts.medium,
    borderRadius: radius.md, color: colors.ink, textAlign: 'left', writingDirection: 'ltr',
  },
  otpInput: { fontSize: 22, letterSpacing: 5.5, textAlign: 'center' },
  statusNote: {
    ...glass.tint, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.sm,
    flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8,
  },
  statusText: { flex: 1, minWidth: 0 },
  footer: { ...glass.panel, marginHorizontal: 10, marginBottom: 7, padding: 7, borderRadius: radius.lg },
});
