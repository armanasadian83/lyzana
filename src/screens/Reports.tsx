import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import {
  ArrowLeftRight,
  ChartNoAxesColumnIncreasing,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  Clock3,
  ScanFace,
  Sparkles,
} from 'lucide-react-native';

import {
  AreaProgressChart,
  comparisonColors,
  ConcentricReportChart,
  formatPercentage,
  observationPercentage,
  RadarReportChart,
} from '../components/ReportCharts';
import { Button, SectionHeading, Text } from '../components/ui';
import { formatNumber, KIND_LABELS, LEVEL_LABELS, type Observation, type Report } from '../data';
import { colors, radius, shadows } from '../theme';

const levels = [1, 2, 3] as const;
const filters = ['all', 'skin', 'hair'] as const;

type Filter = (typeof filters)[number];
type DateMenu = 'second' | 'first';

function sortReports(reports: Report[]) {
  return [...reports].sort((a, b) => b.createdAt - a.createdAt);
}

function reportTitle(report: Report) {
  return `گزارش ${KIND_LABELS[report.kind]}`;
}

function levelLabel(observation?: Observation) {
  return observation?.level == null ? 'قابل ارزیابی نبود' : LEVEL_LABELS[observation.level];
}

function LevelTrack({ observation }: { observation?: Observation }) {
  const level = observation?.level;

  return (
    <View style={styles.levelTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {levels.map((segment) => (
        <View
          key={segment}
          style={[
            styles.segment,
            level != null && segment <= level && styles.filledSegment,
          ]}
        />
      ))}
    </View>
  );
}

function DateLabel({ date }: { date: string }) {
  return (
    <View style={styles.inline}>
      <CalendarDays color={colors.muted} size={15} strokeWidth={1.7} />
      <Text variant="caption" color={colors.muted}>{date}</Text>
    </View>
  );
}

export function ReportScreen({
  report,
  onCompare,
  onHistory,
}: {
  report: Report;
  onCompare: (firstId: string) => void;
  onHistory: () => void;
}) {
  return (
    <View style={styles.page}>
      <View style={styles.screenHeading}>
        <Text accessibilityRole="header" variant="title">{reportTitle(report)}</Text>
        <DateLabel date={report.date} />
      </View>

      <View style={styles.summary}>
        <View style={styles.summaryHeading}>
          <View style={styles.summaryIcon}>
            <Sparkles color={colors.accentDark} size={22} strokeWidth={1.55} />
          </View>
          <Text variant="heading" style={styles.grow}>خلاصه آنالیز</Text>
        </View>
        <Text style={styles.readingText}>{report.summary}</Text>
        <Text variant="caption" color={colors.muted}>نتایج نمونه برای پیش‌نمایش گزارش</Text>
      </View>

      <View style={styles.section}>
        <SectionHeading title="نمودارهای گزارش" />
        <View style={styles.chartCard}>
          <SectionHeading
            title="درصد هر ناحیه"
            description="قوس بیرونی از صفر در بالای دایره، ساعت‌گرد تا درصدِ مقیاس نمونه پیش می‌رود."
          />
          <ConcentricReportChart observations={report.observations} />
        </View>
        <View style={styles.chartCard}>
          <SectionHeading
            title="نمودار راداری"
            description="هر محور یک ناحیه است. فاصله از مرکز، شدت مشاهده را نشان می‌دهد."
          />
          <RadarReportChart observations={report.observations} />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title="نتیجه به تفکیک ناحیه" />
        <View style={styles.observations}>
          {report.observations.map((observation) => (
            <View key={observation.areaId} style={styles.observationCard}>
              <View style={styles.cardHeading}>
                <View style={styles.grow}>
                  <Text variant="caption" color={colors.muted}>{observation.area}</Text>
                  <Text variant="label">{observation.label}</Text>
                </View>
                <View style={observation.level == null ? styles.neutralBadge : styles.levelBadge}>
                  <Text variant="caption" color={observation.level == null ? colors.muted : colors.accentDark}>
                    {levelLabel(observation)}
                  </Text>
                </View>
              </View>
              <LevelTrack observation={observation} />
              <Text variant="caption" color={colors.muted} style={styles.readingText}>{observation.detail}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.actions}>
        <Button title="مقایسه با گزارش قبلی" variant="secondary" icon={ArrowLeftRight} onPress={() => onCompare(report.id)} />
        <Button title="مشاهده تاریخچه" variant="ghost" onPress={onHistory} />
      </View>
    </View>
  );
}

export function HistoryScreen({
  reports,
  onOpen,
  onCompare,
  onStart,
}: {
  reports: Report[];
  onOpen: (reportId: string) => void;
  onCompare: (firstId?: string) => void;
  onStart: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const sorted = sortReports(reports);
  const filtered = sorted.filter((report) => filter === 'all' || report.kind === filter);
  const pair = filtered.find((report) => filtered.some((candidate) => (
    candidate.id !== report.id && candidate.kind === report.kind
  )));

  return (
    <View style={styles.page}>
      <View style={styles.screenHeading}>
        <Text accessibilityRole="header" variant="title">تاریخچه آنالیزها</Text>
        <Text color={colors.muted}>گزارش‌های قبلی و تغییرات پوست و موی شما</Text>
      </View>

      {reports.length > 0 && (
        <View style={styles.filterGroup} accessibilityLabel="نوع گزارش">
          {filters.map((item) => {
            const selected = filter === item;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setFilter(item)}
                style={({ pressed }) => [styles.filter, selected && styles.selectedFilter, pressed && styles.pressed]}
              >
                <Text variant="label" color={selected ? colors.accentDark : colors.muted}>
                  {item === 'all' ? 'همه' : KIND_LABELS[item]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {pair && <Button title="مقایسه گزارش‌ها" icon={ArrowLeftRight} variant="secondary" onPress={() => onCompare(pair.id)} />}

      {filtered.length > 0 ? (
        <View style={styles.historyList}>
          {filtered.map((report) => (
            <Pressable
              key={report.id}
              accessibilityRole="button"
              accessibilityLabel={`${reportTitle(report)}، ${report.date}`}
              onPress={() => onOpen(report.id)}
              style={({ pressed }) => [styles.historyRow, pressed && styles.pressed]}
            >
              <View style={[styles.historyIcon, report.kind === 'hair' && styles.hairIcon]}>
                {report.kind === 'skin'
                  ? <ScanFace size={23} strokeWidth={1.65} color={colors.accentDark} />
                  : <Sparkles size={22} strokeWidth={1.65} color={colors.accentDark} />}
              </View>
              <View style={styles.grow}>
                <Text variant="label">{reportTitle(report)}</Text>
                <Text variant="caption" color={colors.muted}>{report.date}</Text>
              </View>
              <ChevronLeft size={18} strokeWidth={1.7} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Clock3 size={28} color={colors.accentDark} strokeWidth={1.5} />
          </View>
          <Text variant="heading" style={styles.centered}>هنوز گزارشی ثبت نشده است</Text>
          <Text color={colors.muted} style={styles.centered}>
            {filter === 'all' ? 'گزارش اولین آنالیز شما اینجا ذخیره می‌شود.' : 'پس از تکمیل آنالیز، گزارش اینجا نمایش داده می‌شود.'}
          </Text>
          {reports.length === 0 && <Button title="شروع آنالیز" onPress={onStart} />}
        </View>
      )}
    </View>
  );
}

function DateControl({
  label,
  report,
  expanded,
  onPress,
}: {
  label: string;
  report?: Report;
  expanded: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}، ${report?.date ?? 'انتخاب تاریخ'}`}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [styles.dateControl, expanded && styles.dateControlOpen, pressed && styles.pressed]}
    >
      <Text variant="caption" color={colors.muted}>{label}</Text>
      <View style={styles.dateContent}>
        <Text variant="label" style={styles.grow}>{report?.date ?? 'انتخاب تاریخ'}</Text>
        <ChevronDown size={16} color={colors.accentDark} strokeWidth={1.7} />
      </View>
    </Pressable>
  );
}

function CompareValue({ date, item, photo, percentage, slot, showChart, showMetric }: {
  date: string;
  item?: Observation;
  photo?: string;
  percentage: number | null;
  slot: keyof typeof comparisonColors;
  showChart: boolean;
  showMetric: boolean;
}) {
  const color = comparisonColors[slot];
  const observationLabel = item ? levelLabel(item) : 'ثبت نشده';
  const value = percentage == null ? observationLabel : formatPercentage(percentage);

  return (
    <View style={styles.compareValue}>
      <View style={styles.compareDate}>
        <View style={[styles.compareSwatch, { backgroundColor: color }]} />
        <Text variant="caption" color={color} style={styles.grow}>{date}</Text>
      </View>
      {showChart && item && <AreaProgressChart observation={item} palette={slot === 'first' ? 'blue' : 'rose'} compact />}
      <Text variant="label" color={percentage == null ? colors.muted : color} style={percentage != null && styles.comparePercentage}>
        {value}
      </Text>
      {showMetric && item && <Text variant="label">{item.label}</Text>}
      {photo && (
        <Image
          source={{ uri: photo }}
          style={styles.photo}
          resizeMode="cover"
          accessible
          accessibilityLabel={'عکس ' + (item?.area ?? 'ناحیه') + '، ' + date}
        />
      )}
      {percentage != null && <Text variant="caption" color={colors.muted}>{observationLabel}</Text>}
      {item?.detail && <Text variant="caption" color={colors.muted} style={styles.readingText}>{item.detail}</Text>}
    </View>
  );
}

function percentageChangeLabel(change: number | null) {
  if (change == null) return 'قابل مقایسه نیست';
  if (change === 0) return 'بدون تغییر';
  const direction = change < 0 ? 'کاهش' : 'افزایش';
  return direction + ' ' + formatNumber(Math.abs(change)) + ' واحد درصد';
}

export function CompareScreen({
  reports,
  firstId,
  onOpen,
  onHistory,
}: {
  reports: Report[];
  firstId?: string;
  onOpen: (reportId: string) => void;
  onHistory: () => void;
}) {
  const sorted = sortReports(reports);
  const initial = sorted.find((report) => report.id === firstId)
    ?? sorted.find((report) => sorted.some((other) => other.id !== report.id && other.kind === report.kind))
    ?? sorted[0];
  const [first, setFirst] = useState(initial?.id);
  const [second, setSecond] = useState<string>();
  const [menu, setMenu] = useState<DateMenu>();

  const firstReport = sorted.find((report) => report.id === first) ?? initial;
  const secondChoices = sorted.filter((report) => report.kind === firstReport?.kind && report.id !== firstReport?.id);
  const secondReport = secondChoices.find((report) => report.id === second) ?? secondChoices[0];

  const firstIsNewer = (firstReport?.createdAt ?? 0) >= (secondReport?.createdAt ?? 0);
  const options = menu === 'second' ? secondChoices : sorted;
  const selected = menu === 'second' ? secondReport?.id : firstReport?.id;
  const areaIds = new Set([...(firstReport?.observations ?? []), ...(secondReport?.observations ?? [])].map((item) => item.areaId));

  function selectReport(id: string) {
    if (menu === 'second') {
      setSecond(id);
    } else {
      setFirst(id);
      if (id === secondReport?.id) setSecond(firstReport?.id);
    }
    setMenu(undefined);
  }

  return (
    <View style={styles.page}>
      <View style={styles.screenHeading}>
        <Text accessibilityRole="header" variant="title">مقایسه گزارش‌ها</Text>
        <Text color={colors.muted}>دو گزارش از یک نوع را انتخاب کنید.</Text>
      </View>

      <View style={styles.dateCards}>
        <DateControl label="گزارش اول" report={firstReport} expanded={menu === 'first'} onPress={() => setMenu(menu === 'first' ? undefined : 'first')} />
        <DateControl label="گزارش دوم" report={secondReport} expanded={menu === 'second'} onPress={() => setMenu(menu === 'second' ? undefined : 'second')} />
      </View>

      {menu && (
        <View style={styles.optionList} accessibilityLabel="تاریخ‌های قابل انتخاب">
          {options.length === 0 && (
            <Text variant="caption" color={colors.muted} style={styles.optionText}>گزارش دیگری از این نوع وجود ندارد.</Text>
          )}
          {options.map((report) => (
            <Pressable
              key={report.id}
              accessibilityRole="button"
              accessibilityState={{ selected: report.id === selected }}
              onPress={() => selectReport(report.id)}
              style={({ pressed }) => [styles.option, report.id === selected && styles.selectedOption, pressed && styles.pressed]}
            >
              <Text variant="label" style={styles.grow}>{report.date}</Text>
              <Text variant="caption" color={colors.muted}>{KIND_LABELS[report.kind]}</Text>
              {report.id === selected && <Check size={16} color={colors.accentDark} strokeWidth={2} />}
            </Pressable>
          ))}
        </View>
      )}

      {firstReport && secondReport ? (
        <View style={styles.section}>
          <SectionHeading
            title={`مقایسه ${KIND_LABELS[firstReport.kind]}`}
            description="درصدهای نمونه از مقیاس سه‌درجه‌ای به دست آمده‌اند. تغییر از تاریخ قدیمی‌تر به جدیدتر محاسبه می‌شود."
          />
          <View style={styles.observations}>
            {[...areaIds].map((areaId) => {
              const firstItem = firstReport.observations.find((item) => item.areaId === areaId);
              const secondItem = secondReport.observations.find((item) => item.areaId === areaId);
              const firstPhoto = firstReport.photos?.[areaId];
              const secondPhoto = secondReport.photos?.[areaId];
              const hasBothPhotos = Boolean(firstPhoto && secondPhoto);
              const firstPercentage = observationPercentage(firstItem);
              const secondPercentage = observationPercentage(secondItem);
              const matchedMetric = firstItem != null && secondItem != null && firstItem.label === secondItem.label;
              const change = matchedMetric && firstPercentage != null && secondPercentage != null
                ? (firstIsNewer ? firstPercentage - secondPercentage : secondPercentage - firstPercentage)
                : null;
              const showChart = matchedMetric && (firstPercentage != null || secondPercentage != null);

              return (
                <View key={areaId} style={styles.comparisonCard} testID={'comparison-area-' + areaId}>
                  <View style={styles.cardHeading}>
                    <View style={styles.grow}>
                      <Text variant="heading" style={styles.comparisonTitle}>{firstItem?.area ?? secondItem?.area}</Text>
                      {matchedMetric && <Text variant="caption" color={colors.muted}>{firstItem.label}</Text>}
                    </View>
                    <View style={change == null ? styles.neutralBadge : styles.levelBadge}>
                      <Text variant="caption" color={change == null ? colors.muted : colors.accentDark}>
                        {percentageChangeLabel(change)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.compareColumns} testID={showChart ? 'comparison-area-chart' : undefined}>
                    <CompareValue
                      date={firstReport.date}
                      item={firstItem}
                      photo={hasBothPhotos ? firstPhoto : undefined}
                      percentage={firstPercentage}
                      slot="first"
                      showChart={showChart}
                      showMetric={!matchedMetric}
                    />
                    <View style={styles.divider} />
                    <CompareValue
                      date={secondReport.date}
                      item={secondItem}
                      photo={hasBothPhotos ? secondPhoto : undefined}
                      percentage={secondPercentage}
                      slot="second"
                      showChart={showChart}
                      showMetric={!matchedMetric}
                    />
                  </View>
                </View>
              );
            })}
          </View>
          <View style={styles.reportLinks}>
            <View style={styles.grow}>
              <Button title="نمایش گزارش اول" variant="secondary" onPress={() => onOpen(firstReport.id)} />
            </View>
            <View style={styles.grow}>
              <Button title="نمایش گزارش دوم" variant="secondary" onPress={() => onOpen(secondReport.id)} />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <ChartNoAxesColumnIncreasing size={28} color={colors.accentDark} strokeWidth={1.5} />
          </View>
          <Text variant="heading" style={styles.centered}>برای مقایسه دو گزارش لازم است</Text>
          <Text color={colors.muted} style={styles.centered}>پس از ثبت دو آنالیز پوست یا دو آنالیز مو، می‌توانید آن‌ها را کنار هم ببینید.</Text>
          <Button title="بازگشت به تاریخچه" variant="secondary" onPress={onHistory} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 24, paddingBottom: 8 },
  screenHeading: { gap: 8 },
  section: { gap: 13 },
  actions: { gap: 8 },
  readingText: { lineHeight: 24 },
  grow: { flex: 1, minWidth: 0 },
  centered: { textAlign: 'center' },
  inline: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  summary: {
    backgroundColor: colors.blush,
    borderRadius: 24,
    padding: 18,
    gap: 12,
    borderColor: colors.border,
    borderWidth: 1,
  },
  summaryHeading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  summaryIcon: {
    width: 42, height: 42, borderRadius: 15, backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  chartCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderColor: colors.border,
    borderWidth: 1,
    minWidth: 0,
    padding: 14,
    gap: 12,
  },
  observations: { gap: 10 },
  observationCard: {
    backgroundColor: colors.surface, borderRadius: 18, borderColor: colors.border,
    borderWidth: 1, padding: 14, gap: 9,
  },
  cardHeading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  levelBadge: { backgroundColor: colors.blush, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  neutralBadge: { backgroundColor: colors.background, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  levelTrack: { flexDirection: 'row-reverse', gap: 4, paddingVertical: 2 },
  segment: { flex: 1, height: 6, borderRadius: 4, backgroundColor: colors.blush },
  filledSegment: { backgroundColor: colors.accent },
  filterGroup: {
    flexDirection: 'row-reverse', gap: 5, padding: 4,
    backgroundColor: colors.blush, borderRadius: 16,
  },
  filter: { flex: 1, minHeight: 42, justifyContent: 'center', alignItems: 'center', borderRadius: 12 },
  selectedFilter: { backgroundColor: colors.surface, ...shadows.card },
  historyList: { gap: 10 },
  historyRow: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
    minHeight: 76, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
    borderRadius: 19, paddingHorizontal: 13, paddingVertical: 11,
  },
  historyIcon: {
    width: 44, height: 44, borderRadius: 15, backgroundColor: colors.blush,
    alignItems: 'center', justifyContent: 'center',
  },
  hairIcon: { backgroundColor: colors.background },
  pressed: { opacity: 0.72 },
  empty: {
    backgroundColor: colors.surface, borderRadius: 22, borderColor: colors.border, borderWidth: 1,
    paddingHorizontal: 18, paddingVertical: 26, alignItems: 'center', gap: 10,
  },
  emptyIcon: {
    width: 58, height: 58, borderRadius: 22, backgroundColor: colors.blush,
    alignItems: 'center', justifyContent: 'center', marginBottom: 3,
  },
  dateCards: { flexDirection: 'row-reverse', gap: 8 },
  dateControl: {
    flex: 1, minWidth: 0, borderColor: colors.border, borderWidth: 1, borderRadius: 16,
    backgroundColor: colors.surface, padding: 10, gap: 4, minHeight: 69,
  },
  dateControlOpen: { borderColor: colors.accent },
  dateContent: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  optionList: {
    backgroundColor: colors.surface, borderRadius: 18, borderColor: colors.border, borderWidth: 1,
    padding: 6, marginTop: -15,
  },
  option: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 8,
    minHeight: 44, paddingHorizontal: 9, borderRadius: 12,
  },
  selectedOption: { backgroundColor: colors.blush },
  optionText: { padding: 8 },
  comparisonCard: {
    borderRadius: 20, borderColor: colors.border, borderWidth: 1, backgroundColor: colors.surface,
    padding: 14, gap: 13,
  },
  comparisonTitle: { fontSize: 17, lineHeight: 27 },
  compareColumns: {
    flexDirection: 'row-reverse', gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border,
  },
  compareValue: { flex: 1, minWidth: 0, gap: 4 },
  compareDate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  compareSwatch: { width: 7, height: 7, borderRadius: 4 },
  comparePercentage: { fontSize: 24, lineHeight: 32, fontVariant: ['tabular-nums'] },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  photo: { width: '100%', aspectRatio: 1.25, borderRadius: 12, marginVertical: 3 },
  reportLinks: { flexDirection: 'row-reverse', gap: 8, marginTop: 4 },
});
