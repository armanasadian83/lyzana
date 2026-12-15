import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowRight, Camera, Check, ChevronLeft, CircleAlert, Focus, Images, KeyRound,
  LockKeyhole, ScanFace, Smartphone, Sparkles, Sun, WandSparkles,
} from 'lucide-react-native';
import { Button, Text } from '../components/ui';
import { CAPTURE_STEPS, formatNumber, KIND_LABELS, type AnalysisKind } from '../data';
import { colors, fonts, shadows } from '../theme';

type Stage = 'phone' | 'otp' | 'type' | 'photo' | 'review' | 'processing' | 'retake';
type Photo = { uri: string; canAssess: boolean };

type Props = {
  onComplete: (kind: AnalysisKind, photos: Partial<Record<string, string>>) => void;
  onExit: () => void;
};

const pickerOptions: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  exif: false,
  quality: 0.8,
};
const kinds: AnalysisKind[] = ['skin', 'hair'];
const choiceLabels = { skin: 'پوست', hair: 'مو' };
const demoCode = '123456';
const stageTitles: Record<Stage, string> = {
  phone: 'ورود',
  otp: 'تأیید شماره',
  type: 'نوع آنالیز',
  photo: 'ثبت تصاویر',
  review: 'مرور تصاویر',
  processing: 'پردازش تصاویر',
  retake: 'پردازش تصاویر',
};

function normalizeDigits(value: string) {
  return value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function displayDigits(value: string) {
  return value.replace(/\d/g, (digit) => formatNumber(Number(digit)));
}

function normalizePhone(value: string) {
  const local = normalizeDigits(value).replace(/[\s()-]/g, '')
    .replace(/^(?:\+98|0098|98)(?=9)/, '0');
  return /^09\d{9}$/.test(local) ? local : null;
}

export function CaptureScreen({ onComplete, onExit }: Props) {
  const [stage, setStage] = useState<Stage>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [kind, setKind] = useState<AnalysisKind>('skin');
  const [selectedKind, setSelectedKind] = useState<AnalysisKind>();
  const [index, setIndex] = useState(0);
  const [returnToReview, setReturnToReview] = useState(false);
  const [photos, setPhotos] = useState<Partial<Record<string, Photo>>>({});
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const processing = useRef(false);
  const steps = CAPTURE_STEPS[kind];
  const step = steps[index];
  const chosen = photos[step.id];
  const invalidStep = steps.findIndex(({ id }) => photos[id]?.canAssess === false);
  const count = steps.filter(({ id }) => Boolean(photos[id])).length;
  const showKind = stage === 'photo' || stage === 'review' || stage === 'processing' || stage === 'retake';

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [stage, index]);

  useEffect(() => {
    if (stage !== 'processing') return;
    const timeout = setTimeout(() => {
      if (!processing.current) return;
      if (invalidStep >= 0) {
        setStage('retake');
        return;
      }

      const submitted: Partial<Record<string, string>> = {};
      steps.forEach(({ id }) => {
        const photo = photos[id];
        if (photo) submitted[id] = photo.uri;
      });
      onComplete(kind, submitted);
    }, 1400);
    return () => clearTimeout(timeout);
  }, [invalidStep, kind, onComplete, photos, stage, steps]);

  function submitPhone() {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setNotice('یک شماره موبایل معتبر ایران وارد کنید، مثل ۰۹۱۲۳۴۵۶۷۸۹.');
      return;
    }
    Keyboard.dismiss();
    setPhone(normalized);
    setOtp('');
    setNotice('');
    setStage('otp');
  }

  function submitOtp() {
    if (otp !== demoCode) {
      setNotice('کد درست نیست. برای این نسخه از کد آزمایشی ۱۲۳۴۵۶ استفاده کنید.');
      return;
    }
    Keyboard.dismiss();
    setNotice('');
    setStage('type');
  }

  function begin() {
    if (!selectedKind) return;
    if (selectedKind !== kind) setPhotos({});
    setKind(selectedKind);
    setIndex(0);
    setReturnToReview(false);
    setNotice('');
    setStage('photo');
  }

  function goBack() {
    setNotice('');
    if (stage === 'phone') {
      Keyboard.dismiss();
      onExit();
      return;
    }
    if (stage === 'otp' || stage === 'type') {
      Keyboard.dismiss();
      setStage(stage === 'otp' ? 'phone' : 'otp');
      return;
    }
    if (stage === 'processing' || stage === 'retake' || (stage === 'photo' && returnToReview)) {
      processing.current = false;
      setStage('review');
      return;
    }
    if (stage === 'review') {
      setReturnToReview(false);
      setIndex(steps.length - 1);
      setStage('photo');
      return;
    }
    if (index > 0) {
      setIndex(index - 1);
      return;
    }
    setStage('type');
  }

  async function pickPhoto(input: 'camera' | 'gallery') {
    if (picking) return;
    setNotice('');
    if (Platform.OS !== 'web') setPicking(true);

    try {
      if (input === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setNotice('برای عکس گرفتن، دسترسی دوربین را در تنظیمات فعال کنید یا از گالری عکس انتخاب کنید.');
          return;
        }
      }

      const result = await (input === 'camera'
        ? ImagePicker.launchCameraAsync({
          ...pickerOptions,
          cameraType: step.id === 'crown' || step.id === 'part'
            ? ImagePicker.CameraType.back
            : ImagePicker.CameraType.front,
        })
        : ImagePicker.launchImageLibraryAsync(pickerOptions));
      if (result.canceled || !result.assets[0]) return;
      const image = result.assets[0];
      setPhotos((previous) => ({
        ...previous,
        [step.id]: {
          uri: image.uri,
          canAssess: Math.min(image.width || 320, image.height || 320) >= 320,
        },
      }));
    } catch {
      setNotice('باز کردن عکس ممکن نبود. دوباره تلاش کنید یا یک عکس دیگر انتخاب کنید.');
    } finally {
      if (Platform.OS !== 'web') setPicking(false);
    }
  }

  function changePhoto(position: number) {
    setIndex(position);
    setNotice('');
    setReturnToReview(true);
    setStage('photo');
  }

  function nextPhoto() {
    if (!chosen) return;
    setNotice('');
    if (returnToReview || index === steps.length - 1) {
      setStage('review');
      return;
    }
    setIndex(index + 1);
  }

  function startProcessing() {
    if (count < steps.length || stage !== 'review') return;
    processing.current = true;
    setStage('processing');
  }

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <View style={styles.headerEnd}>
          {showKind && <Text variant="caption" color={colors.accentDark}>{KIND_LABELS[kind]}</Text>}
        </View>
        <Text variant="label" style={styles.centered}>{stageTitles[stage]}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          onPress={goBack}
          hitSlop={8}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <ArrowRight size={21} color={colors.ink} strokeWidth={1.8} />
        </Pressable>
      </View>

      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {stage === 'phone' && (
          <>
            <View style={styles.authBadge}><Smartphone size={30} color={colors.accentDark} strokeWidth={1.55} /></View>
            <View style={styles.intro}>
              <Text variant="title" accessibilityRole="header">شماره موبایل خود را وارد کنید</Text>
              <Text color={colors.muted}>برای شروع آنالیز، شماره موبایل خود را وارد کنید.</Text>
            </View>
            <View style={styles.field}>
              <Text variant="label">شماره موبایل</Text>
              <TextInput
                accessibilityLabel="شماره موبایل"
                autoComplete="tel"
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

        {stage === 'otp' && (
          <>
            <View style={styles.authBadge}><KeyRound size={30} color={colors.accentDark} strokeWidth={1.55} /></View>
            <View style={styles.intro}>
              <Text variant="title" accessibilityRole="header">کد تأیید را وارد کنید</Text>
              <Text color={colors.muted}>مرحلهٔ تأیید شمارهٔ {displayDigits(phone)}</Text>
            </View>
            <View style={styles.field}>
              <Text variant="label">کد تأیید شش‌رقمی</Text>
              <TextInput
                accessibilityLabel="کد تأیید شش‌رقمی"
                autoComplete="off"
                inputMode="numeric"
                keyboardType="number-pad"
                maxLength={6}
                returnKeyType="next"
                placeholder="۰۰۰۰۰۰"
                placeholderTextColor={colors.muted}
                value={displayDigits(otp)}
                onChangeText={(value) => {
                  setOtp(normalizeDigits(value).replace(/\D/g, '').slice(0, 6));
                  setNotice('');
                }}
                onSubmitEditing={submitOtp}
                style={[styles.input, styles.otpInput]}
              />
            </View>
            <View style={styles.footnote}>
              <KeyRound size={17} strokeWidth={1.7} color={colors.accentDark} />
              <Text variant="caption" color={colors.accentDark} style={styles.expand}>کد این نسخهٔ آزمایشی ۱۲۳۴۵۶ است.</Text>
            </View>
          </>
        )}

        {stage === 'type' && (
          <>
            <View style={styles.intro}>
              <Text variant="title" accessibilityRole="header">چه چیزی را بررسی کنیم؟</Text>
              <Text color={colors.muted}>نوع آنالیز را انتخاب کنید تا عکس‌ها را قدم‌به‌قدم ثبت کنید.</Text>
            </View>
            <View style={styles.selection}>
              {kinds.map((item) => {
                const Icon = item === 'skin' ? ScanFace : WandSparkles;
                const selected = selectedKind === item;
                return (
                  <Pressable
                    key={item}
                    accessibilityRole="radio"
                    accessibilityLabel={choiceLabels[item]}
                    accessibilityState={{ checked: selected }}
                    onPress={() => setSelectedKind(item)}
                    style={({ pressed }) => [
                      styles.typeCard, selected && styles.selectedType, pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.typeIcon}><Icon size={28} color={colors.accentDark} strokeWidth={1.55} /></View>
                    <View style={styles.typeCopy}>
                      <Text variant="heading">{choiceLabels[item]}</Text>
                      <Text variant="caption" color={colors.muted}>
                        {item === 'skin' ? 'صورت، گونه‌ها و پیشانی' : 'خط رویش، فرق و بالای سر'}
                      </Text>
                    </View>
                    <View style={[styles.radio, selected && styles.selectedRadio]}>
                      {selected && <Check size={15} strokeWidth={2.2} color={colors.surface} />}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.footnote}>
              <LockKeyhole size={17} strokeWidth={1.7} color={colors.accentDark} />
              <Text variant="caption" color={colors.muted} style={styles.expand}>
                عکس‌ها روی همین دستگاه می‌مانند. گزارش این نسخه با داده‌های آزمایشی ساخته می‌شود.
              </Text>
            </View>
          </>
        )}

        {stage === 'photo' && (
          <>
            <View
              accessible
              accessibilityLabel={`مرحلهٔ ${formatNumber(index + 1)} از ${formatNumber(steps.length)}`}
              style={styles.progress}
            >
              {steps.map(({ id }, position) => (
                <View
                  key={id}
                  style={[styles.progressPart, (position <= index || Boolean(photos[id])) && styles.progressFilled]}
                />
              ))}
            </View>
            <View style={styles.intro}>
              <Text variant="caption" color={colors.accentDark}>
                مرحلهٔ {formatNumber(index + 1)} از {formatNumber(steps.length)}
              </Text>
              <Text variant="title" accessibilityRole="header">{step.title}</Text>
              <Text color={colors.muted}>{step.guide}</Text>
            </View>

            <View style={styles.preview}>
              {chosen ? (
                <>
                  <Image
                    accessibilityIgnoresInvertColors
                    accessibilityLabel={`عکس انتخاب‌شدهٔ ${step.title}`}
                    source={{ uri: chosen.uri }}
                    resizeMode="cover"
                    style={styles.image}
                  />
                  <View style={styles.imageLabel}>
                    <Check color={colors.accentDark} size={15} strokeWidth={2} />
                    <Text variant="caption" color={colors.accentDark}>عکس انتخاب شد</Text>
                  </View>
                </>
              ) : (
                <>
                  <View pointerEvents="none" style={styles.frame} />
                  <View style={styles.reticleBadge}><Focus size={36} color={colors.accentDark} strokeWidth={1.45} /></View>
                  <Text variant="caption" color={colors.accentDark}>کادر ثبت {step.title}</Text>
                </>
              )}
            </View>

            <View style={styles.photoActions}>
              <View style={styles.expand}>
                <Button title="دوربین" icon={Camera} variant="secondary" disabled={picking} onPress={() => void pickPhoto('camera')} />
              </View>
              <View style={styles.expand}>
                <Button title="گالری" icon={Images} variant="secondary" disabled={picking} onPress={() => void pickPhoto('gallery')} />
              </View>
            </View>
            <View style={styles.footnote}>
              <Sun size={18} strokeWidth={1.7} color={colors.accentDark} />
              <Text variant="caption" color={colors.muted} style={styles.expand}>لنز را تمیز کنید و رو‌به‌روی نور ملایم بایستید تا جزئیات بهتر دیده شوند.</Text>
            </View>
          </>
        )}

        {stage === 'review' && (
          <>
            <View style={styles.intro}>
              <Text variant="title" accessibilityRole="header">عکس‌ها آماده‌اند</Text>
              <Text color={colors.muted}>پیش از شروع، عکس هر ناحیه را بررسی کنید. می‌توانید هر عکس را جداگانه عوض کنید.</Text>
            </View>
            <View style={styles.reviewList}>
              {steps.map(({ id, title: area }, position) => {
                const photo = photos[id];
                return (
                  <View key={id} style={styles.reviewRow}>
                    <View style={styles.thumbnail}>
                      {photo ? (
                        <Image
                          accessibilityIgnoresInvertColors
                          source={{ uri: photo.uri }}
                          resizeMode="cover"
                          style={styles.image}
                        />
                      ) : <Images size={18} color={colors.accentDark} />}
                    </View>
                    <View style={styles.expand}>
                      <Text variant="label">{area}</Text>
                      <Text variant="caption" color={colors.muted}>{photo ? 'از دستگاه' : 'عکس انتخاب نشده'}</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`تغییر عکس ${area}`}
                      onPress={() => changePhoto(position)}
                      hitSlop={7}
                      style={({ pressed }) => [styles.replace, pressed && styles.pressed]}
                    >
                      <Text variant="caption" color={colors.accentDark}>تغییر عکس</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </>
        )}

        {stage === 'processing' && (
          <View style={styles.processing}>
            <View style={styles.processingIcon}><Sparkles size={35} color={colors.accentDark} strokeWidth={1.5} /></View>
            <Text variant="title" style={styles.centered}>گزارش در حال آماده‌شدن است</Text>
            <Text color={colors.muted} style={styles.centered}>لطفاً چند لحظه صبر کنید تا گزارش آزمایشی نمایش داده شود.</Text>
            <ActivityIndicator accessibilityLabel="در حال پردازش" color={colors.accent} size="small" />
          </View>
        )}

        {stage === 'retake' && (
          <View style={styles.processing}>
            <View style={styles.processingIcon}><CircleAlert size={36} color={colors.accentDark} strokeWidth={1.5} /></View>
            <Text variant="title" style={styles.centered}>یک عکس را دوباره بگیرید</Text>
            <Text color={colors.muted} style={styles.centered}>
              عکس «{steps[invalidStep]?.title}» ابعاد کافی ندارد. عکس‌های دیگر آماده‌اند.
            </Text>
          </View>
        )}

        {notice.length > 0 && (
          <View accessibilityLiveRegion="polite" style={styles.footnote}>
            <CircleAlert color={colors.accentDark} size={18} />
            <Text variant="caption" color={colors.accentDark} style={styles.expand}>{notice}</Text>
          </View>
        )}
      </ScrollView>

      {stage !== 'processing' && (
        <View style={styles.footer}>
          {stage === 'phone' && (
            <Button title="بعدی" icon={ChevronLeft} disabled={!phone.trim()} onPress={submitPhone} />
          )}
          {stage === 'otp' && (
            <Button title="بعدی" icon={ChevronLeft} disabled={otp.length !== 6} onPress={submitOtp} />
          )}
          {stage === 'type' && (
            <Button title="بعدی" icon={ChevronLeft} disabled={!selectedKind} onPress={begin} />
          )}
          {stage === 'photo' && (
            <Button
              title={returnToReview || index === steps.length - 1 ? 'مرور تصاویر' : 'بعدی'}
              icon={ChevronLeft}
              disabled={!chosen || picking}
              onPress={nextPhoto}
            />
          )}
          {stage === 'review' && (
            <Button title="شروع آنالیز" icon={Sparkles} disabled={count < steps.length} onPress={startProcessing} />
          )}
          {stage === 'retake' && (
            <Button title="جایگزینی عکس" icon={Camera} onPress={() => changePhoto(invalidStep)} />
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, width: '100%', maxWidth: 460, alignSelf: 'center' },
  header: {
    minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 22, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerEnd: { width: 82, alignItems: 'flex-start' },
  back: {
    width: 40, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface,
    borderRadius: 16, borderWidth: 1, borderColor: colors.border, marginLeft: 42,
  },
  pressed: { opacity: 0.72 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 22, gap: 16 },
  intro: { gap: 4 },
  authBadge: {
    width: 61, height: 61, borderRadius: 21, alignSelf: 'flex-end',
    backgroundColor: colors.blush, alignItems: 'center', justifyContent: 'center',
  },
  field: { gap: 8, marginTop: 7 },
  input: {
    minHeight: 58, paddingHorizontal: 14, paddingVertical: 8, fontSize: 20, fontFamily: fonts.medium,
    backgroundColor: colors.surface, borderRadius: 17, color: colors.ink, borderWidth: 1,
    borderColor: colors.pink, textAlign: 'left', writingDirection: 'ltr',
  },
  otpInput: { fontSize: 26, letterSpacing: 7, textAlign: 'center' },
  selection: { gap: 12, marginTop: 4 },
  typeCard: {
    minHeight: 87, flexDirection: 'row-reverse', alignItems: 'center', gap: 13, padding: 14,
    borderRadius: 23, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    ...shadows.card,
  },
  selectedType: { backgroundColor: colors.blush, borderColor: colors.accent },
  typeIcon: {
    width: 50, height: 50, borderRadius: 16, backgroundColor: colors.blush,
    alignItems: 'center', justifyContent: 'center',
  },
  typeCopy: { flex: 1, gap: 1 },
  radio: {
    width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.pink, backgroundColor: colors.surface,
  },
  selectedRadio: { backgroundColor: colors.accent, borderColor: colors.accent },
  expand: { flex: 1, minWidth: 0 },
  footnote: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 9, paddingHorizontal: 12,
    paddingVertical: 10, borderRadius: 14, backgroundColor: colors.blush,
  },
  progress: { flexDirection: 'row-reverse', gap: 7 },
  progressPart: { flex: 1, height: 4, borderRadius: 8, backgroundColor: colors.border },
  progressFilled: { backgroundColor: colors.accent },
  preview: {
    width: '100%', height: 235, alignItems: 'center', justifyContent: 'center', gap: 10,
    overflow: 'hidden', borderRadius: 23, backgroundColor: colors.blush, ...shadows.card,
  },
  image: { width: '100%', height: '100%' },
  frame: {
    position: 'absolute', top: 20, bottom: 20, left: 28, right: 28,
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.pink, borderRadius: 19,
  },
  reticleBadge: {
    width: 65, height: 65, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  imageLabel: {
    position: 'absolute', right: 12, bottom: 12, flexDirection: 'row-reverse', alignItems: 'center',
    gap: 6, paddingVertical: 4, paddingHorizontal: 9, borderRadius: 12, backgroundColor: colors.surface,
  },
  photoActions: { flexDirection: 'row-reverse', gap: 10 },
  reviewList: {
    backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4,
  },
  reviewRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10 },
  thumbnail: {
    width: 53, height: 54, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.blush, overflow: 'hidden', borderRadius: 12,
  },
  replace: { minHeight: 44, backgroundColor: colors.blush, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center' },
  processing: { alignItems: 'center', gap: 14, paddingHorizontal: 10, paddingVertical: 60 },
  centered: { textAlign: 'center' },
  processingIcon: {
    alignItems: 'center', justifyContent: 'center', width: 75, height: 75,
    borderRadius: 27, backgroundColor: colors.blush, marginBottom: 7,
  },
  footer: {
    paddingHorizontal: 22, paddingTop: 12, paddingBottom: 13,
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background,
  },
});
