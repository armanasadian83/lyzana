import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  ArrowRight, Camera, Check, ChevronLeft, CircleAlert, Image as PhotoIcon, Images,
  LockKeyhole, ScanFace, Sparkles, Sun, WandSparkles,
} from 'lucide-react-native';
import { Button, Text } from '../components/ui';
import { CAPTURE_STEPS, formatNumber, KIND_LABELS, type AnalysisKind } from '../data';
import { colors, glass, radius } from '../theme';
import { PhoneVerification } from './PhoneVerification';

type Stage = 'type' | 'photo' | 'review' | 'processing' | 'retake';
type Photo = { uri: string; canAssess: boolean };

type Props = {
  verified: boolean;
  onComplete: (kind: AnalysisKind, photos: Partial<Record<string, string>>) => Promise<void>;
  onExit: () => void;
};

const pickerOptions: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  exif: false,
  quality: 0.8,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};
const kinds: AnalysisKind[] = ['skin', 'hair'];
const choiceLabels = { skin: 'پوست', hair: 'مو' };
const stageTitles: Record<Stage, string> = {
  type: 'نوع آنالیز',
  photo: 'ثبت تصاویر',
  review: 'مرور تصاویر',
  processing: 'پردازش تصاویر',
  retake: 'پردازش تصاویر',
};

export function CaptureScreen({ verified, onComplete, onExit }: Props) {
  const [stage, setStage] = useState<Stage>('type');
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
      void onComplete(kind, submitted).catch((error: unknown) => {
        processing.current = false;
        setNotice(error instanceof Error ? error.message : 'ذخیرهٔ گزارش انجام نشد. دوباره تلاش کنید.');
        setStage('review');
      });
    }, 1400);
    return () => clearTimeout(timeout);
  }, [invalidStep, kind, onComplete, photos, stage, steps]);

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
    if (stage === 'processing') return;
    setNotice('');
    if (stage === 'type') {
      onExit();
      return;
    }
    if (stage === 'retake' || (stage === 'photo' && returnToReview)) {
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
    let selectedUri: string | undefined;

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
      selectedUri = result.assets[0].uri;
      setPicking(true);
      // Normalize iPhone HEIC and other picker formats, reduce upload size and omit EXIF.
      const context = ImageManipulator.manipulate(selectedUri, { maxWidth: 1600, maxHeight: 1600 });
      try {
        const rendered = await context.renderAsync();
        try {
          const normalized = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
          setPhotos((previous) => ({
            ...previous,
            [step.id]: {
              uri: normalized.uri,
              canAssess: Math.min(normalized.width, normalized.height) >= 320,
            },
          }));
        } finally { rendered.release(); }
      } finally { context.release(); }
    } catch {
      setNotice('باز کردن عکس ممکن نبود. دوباره تلاش کنید یا یک عکس دیگر انتخاب کنید.');
    } finally {
      if (Platform.OS === 'web' && selectedUri?.startsWith('blob:')) URL.revokeObjectURL(selectedUri);
      setPicking(false);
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

  if (!verified) {
    return (
      <PhoneVerification
        onVerified={() => {}}
        onExit={onExit}
        description="برای شروع آنالیز، شماره موبایل خود را وارد کنید."
      />
    );
  }

  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <Text variant="caption" color={colors.muted}>
          {showKind ? KIND_LABELS[kind] : stageTitles[stage]}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          accessibilityState={{ disabled: stage === 'processing' }}
          disabled={stage === 'processing'}
          onPress={goBack}
          hitSlop={8}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <ArrowRight size={21} color={colors.ink} strokeWidth={1.8} />
          <Text variant="caption">بازگشت</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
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
                عکس‌ها در حساب شما ذخیره می‌شوند و برای ادمین‌های مجاز قابل مشاهده‌اند. گزارش این نسخه با داده‌های آزمایشی ساخته می‌شود.
              </Text>
            </View>
          </>
        )}

        {stage === 'photo' && (
          <>
            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={`مرحلهٔ ${formatNumber(index + 1)} از ${formatNumber(steps.length)}`}
              accessibilityValue={{ min: 1, now: index + 1, max: steps.length }}
              style={styles.progressRow}
            >
              <View style={styles.progress}>
                {steps.map(({ id }, position) => (
                  <View
                    key={id}
                    style={[
                      styles.progressPart,
                      Boolean(photos[id]) && styles.progressDone,
                      position === index && styles.progressCurrent,
                    ]}
                  />
                ))}
              </View>
              <Text variant="caption" color={colors.muted}>
                مرحلهٔ {formatNumber(index + 1)} از {formatNumber(steps.length)}
              </Text>
            </View>
            <View style={[styles.intro, styles.photoIntro]}>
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
                  <View style={styles.reticle} pointerEvents="none">
                    <PhotoIcon size={38} color={colors.accentDark} strokeWidth={1.5} />
                  </View>
                  <Text color={colors.muted} style={styles.centered}>عکس بگیرید یا از گالری انتخاب کنید.</Text>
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
                  <View key={id} style={[styles.reviewRow, position > 0 && styles.reviewDivider]}>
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
          <View accessibilityLiveRegion="polite" style={[styles.footnote, styles.statusNote]}>
            <CircleAlert color={colors.accentDark} size={18} />
            <Text variant="caption" color={colors.accentDark} style={styles.expand}>{notice}</Text>
          </View>
        )}
      </ScrollView>

      {stage !== 'processing' && (
        <View style={styles.footer}>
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
    </View>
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
  selection: { gap: 10, marginTop: 3 },
  typeCard: {
    minHeight: 78, flexDirection: 'row-reverse', alignItems: 'center', gap: 12, padding: 13,
    ...glass.panel, borderRadius: radius.lg,
  },
  selectedType: { ...glass.tint, borderColor: colors.accent },
  typeIcon: {
    width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.blush,
    alignItems: 'center', justifyContent: 'center',
  },
  typeCopy: { flex: 1, gap: 1 },
  radio: {
    width: 23, height: 23, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.pink, backgroundColor: colors.surface,
  },
  selectedRadio: { backgroundColor: colors.accent, borderColor: colors.accent },
  expand: { flex: 1, minWidth: 0 },
  footnote: {
    flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8, paddingVertical: 3,
  },
  statusNote: { ...glass.tint, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.sm },
  progressRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 14 },
  progress: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  progressPart: { flex: 1, height: 8, borderRadius: 6, backgroundColor: colors.blush },
  progressDone: { backgroundColor: colors.pink },
  progressCurrent: { backgroundColor: colors.accent },
  photoIntro: { marginTop: 7 },
  preview: {
    width: '100%', aspectRatio: 1.42, maxHeight: 300, alignItems: 'center', justifyContent: 'center', gap: 13,
    ...glass.tint, overflow: 'hidden', borderRadius: radius.lg,
  },
  image: { width: '100%', height: '100%' },
  reticle: {
    width: 99, height: 100, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent,
    borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
  },
  imageLabel: {
    position: 'absolute', right: 12, bottom: 12, flexDirection: 'row-reverse', alignItems: 'center',
    ...glass.panel, gap: 6, paddingVertical: 4, paddingHorizontal: 9, borderRadius: 12,
  },
  photoActions: { flexDirection: 'row-reverse', gap: 10 },
  reviewList: {
    ...glass.panel,
    borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 4,
  },
  reviewRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10 },
  reviewDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  thumbnail: {
    width: 49, height: 49, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.blush, overflow: 'hidden', borderRadius: radius.sm,
  },
  replace: { minHeight: 44, paddingHorizontal: 9, justifyContent: 'center' },
  processing: { alignItems: 'center', gap: 14, paddingHorizontal: 10, paddingVertical: 54 },
  centered: { textAlign: 'center' },
  processingIcon: {
    alignItems: 'center', justifyContent: 'center', width: 67, height: 67,
    ...glass.tint, borderRadius: radius.lg, marginBottom: 5,
  },
  footer: { ...glass.panel, marginHorizontal: 10, marginBottom: 7, padding: 7, borderRadius: radius.lg },
});
