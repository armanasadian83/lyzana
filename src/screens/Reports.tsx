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
  FileText,
  ScanFace,
  Waves,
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
import {
  formatNumber, getIssueRadarData, getReportIssues, ISSUE_CATALOG, KIND_LABELS, LEVEL_LABELS,
  type IssueId, type Observation, type Report,
} from '../data';
import { colors, glass, radius } from '../theme';
import { useReportReveal } from '../use-report-reveal';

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
  onCompare?: () => void;
  onHistory: () => void;
}) {
  const reveal = useReportReveal(report.id, report.summary);
  const issues = getReportIssues(report);
  const [selectedIssue, setSelectedIssue] = useState<IssueId>('acne');
  const issue = issues.find((item) => item.id === selectedIssue) ?? issues[0];
  const chartIssues = issues.length ? issues : ISSUE_CATALOG[report.kind].map((item) => ({ ...item, percentage: null }));
  const radarData = issue ? getIssueRadarData(report, issue.id) : undefined;
  const chartsVisible = reveal.phase !== 'text';

  return (
    <View style={styles.page}>
      <View style={styles.screenHeading}>
        <Text accessibilityRole="header" variant="title">{reportTitle(report)}</Text>
        <DateLabel date={report.date} />
      </View>

      <View style={styles.summary}>
        <View style={styles.summaryHeading}>
          <View style={styles.summaryIcon}>
            <FileText color={colors.accentDark} size={21} strokeWidth={1.65} />
          </View>
          <Text variant="heading" style={styles.grow}>خلاصه آنالیز</Text>
        </View>
        <View testID="report-narrative" accessible accessibilityLabel={report.summary} accessibilityLiveRegion="none" style={styles.narrative}>
          {reveal.text.split(/\n\s*\n/).map((paragraph, index) => (
            <Text key={index} style={styles.readingText}>{paragraph}</Text>
          ))}
        </View>
        <Text variant="caption" color={colors.muted} style={styles.summaryNote}>گزارش آزمایشی · داده‌های نمونه، بدون تحلیل واقعی عکس‌ها</Text>
        {reveal.phase === 'text' && (
          <View style={styles.revealStatus}>
            <Text variant="caption" color={colors.accentDark} style={styles.grow}>در حال نمایش توضیحات…</Text>
            <Pressable accessibilityRole="button" onPress={reveal.finish} style={styles.skipButton}>
              <Text variant="caption" color={colors.accentDark}>نمایش کامل گزارش</Text>
            </Pressable>
          </View>
        )}
      </View>

      {chartsVisible && <View style={styles.chartStack} testID="report-charts">
        <View style={[styles.panel, styles.chartCard]}>
          <SectionHeading
            title={report.kind === 'skin' ? 'شاخص‌های پوست' : 'شاخص‌های مو و پوست سر'}
            description="هر حلقه یک شاخص مستقل است؛ از صفر در بالای دایره، ساعت‌گرد پر می‌شود. عدد بالاتر یعنی شدت بیشتر همان شاخص."
          />
          <ConcentricReportChart issues={chartIssues} progress={reveal.progress} />
          {!issues.length && <Text variant="caption" color={colors.muted}>در این گزارش قدیمی، درصد این سه شاخص ثبت نشده است. برای دریافت قالب جدید، یک آنالیز تازه ثبت کنید.</Text>}
          {issues.map((item) => <Text key={item.id} variant="caption" color={colors.muted}>{item.label}: {item.description}</Text>)}
        </View>
        <View style={[styles.panel, styles.chartCard]}>
          <SectionHeading
            title={issue ? `پراکندگی ${issue.label}` : 'مشاهدات هر ناحیه'}
            description={issue ? `این نمودار فقط ${issue.label} را در ناحیه‌های مختلف نشان می‌دهد؛ مرکز صفر و لبهٔ بیرونی ۱۰۰ است.` : 'نام شاخص کنار هر ناحیه مشخص شده است؛ کم، متوسط و زیاد به همان شاخص اشاره دارند.'}
          />
          {issues.length > 0 && <View style={styles.issueFilters} accessibilityLabel="شاخص نمودار راداری">
            {issues.map((item) => <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: item.id === issue?.id }}
              onPress={() => setSelectedIssue(item.id)}
              style={[styles.issueFilter, item.id === issue?.id && styles.selectedFilter]}
            ><Text variant="caption" color={item.id === issue?.id ? colors.accentDark : colors.muted}>{item.label}</Text></Pressable>)}
          </View>}
          <RadarReportChart issueData={radarData} issueLabel={issue?.label} observations={issues.length ? undefined : report.observations} progress={reveal.progress} />
        </View>
      </View>}

      {reveal.phase === 'complete' && <View style={styles.section} testID="report-area-details">
        <SectionHeading title="نتیجه به تفکیک ناحیه" />
        <View style={styles.panel}>
          {report.observations.map((observation, index) => (
            <View key={observation.areaId} style={[styles.observationRow, index > 0 && styles.rowDivider]}>
              <View style={styles.cardHeading}>
                <View style={styles.grow}>
                  <Text variant="caption" color={colors.muted}>{observation.area}</Text>
                  {!issues.length && <Text variant="label">{observation.label}</Text>}
                </View>
                {!issues.length && <View style={observation.level == null ? styles.neutralBadge : styles.levelBadge}>
                  <Text variant="caption" color={observation.level == null ? colors.muted : colors.accentDark}>
                    {levelLabel(observation)}
                  </Text>
                </View>}
              </View>
              {issues.length ? issues.map((item) => {
                const percentage = observation.issueScores?.[item.id];
                return <View key={item.id} style={styles.areaMetric}>
                  <Text variant="caption" style={styles.grow}>{item.label}</Text>
                  <Text variant="label" color={percentage == null ? colors.muted : colors.accentDark}>{percentage == null ? 'ارزیابی نشد' : formatPercentage(percentage)}</Text>
                </View>;
              }) : <LevelTrack observation={observation} />}
              <Text variant="caption" color={colors.muted} style={styles.readingText}>{observation.detail}</Text>
            </View>
          ))}
        </View>
      </View>}

      {reveal.phase === 'complete' && <View style={styles.actions}>
        {onCompare && <Button title="مقایسه با گزارش قبلی" variant="secondary" icon={ArrowLeftRight} onPress={onCompare} />}
        <Button title="مشاهده تاریخچه" variant="ghost" onPress={onHistory} />
      </View>}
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
        <Text accessibilityRole="header" variant="title">سابقه گزارش</Text>
        {reports.length > 0 && <Text color={colors.muted}>گزارش‌های قبلی و تغییرات پوست و موی شما</Text>}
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
        <View style={styles.panel}>
          {filtered.map((report, index) => (
            <Pressable
              key={report.id}
              accessibilityRole="button"
              accessibilityLabel={`${reportTitle(report)}، ${report.date}`}
              onPress={() => onOpen(report.id)}
              style={({ pressed }) => [styles.historyRow, index > 0 && styles.rowDivider, pressed && styles.pressed]}
            >
              <View style={[styles.historyIcon, report.kind === 'hair' && styles.hairIcon]}>
                {report.kind === 'skin'
                  ? <ScanFace size={23} strokeWidth={1.65} color={colors.accentDark} />
                  : <Waves size={22} strokeWidth={1.65} color={colors.accentDark} />}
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
        <View style={[styles.panel, styles.empty]}>
          <View style={styles.emptyIcon}>
            <Clock3 size={28} color={colors.accentDark} strokeWidth={1.5} />
          </View>
          <Text variant="heading" style={styles.centered}>هنوز گزارشی ثبت نشده است</Text>
          <Text color={colors.muted} style={styles.centered}>
            پس از تکمیل آنالیز، گزارش اینجا نمایش داده می‌شود.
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
  slot,
  expanded,
  onPress,
}: {
  label: string;
  report?: Report;
  slot: keyof typeof comparisonColors;
  expanded: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}، ${report?.date ?? 'انتخاب تاریخ'}`}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [styles.panel, styles.dateControl, expanded && styles.dateControlOpen, pressed && styles.pressed]}
    >
      <View style={styles.compareDate}>
        <View style={[styles.compareSwatch, { backgroundColor: comparisonColors[slot] }]} />
        <Text variant="caption" color={colors.muted} style={styles.grow}>{label}</Text>
      </View>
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
        <DateControl label="گزارش اول" slot="first" report={firstReport} expanded={menu === 'first'} onPress={() => setMenu(menu === 'first' ? undefined : 'first')} />
        <DateControl label="گزارش دوم" slot="second" report={secondReport} expanded={menu === 'second'} onPress={() => setMenu(menu === 'second' ? undefined : 'second')} />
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
                <View key={areaId} style={[styles.panel, styles.comparisonCard]} testID={'comparison-area-' + areaId}>
                  <View style={styles.cardHeading}>
                    <View style={styles.grow}>
                      <Text variant="heading" style={styles.comparisonTitle}>{firstItem?.area ?? secondItem?.area}</Text>
                      {matchedMetric && <Text variant="caption" color={colors.muted}>{firstItem.label}</Text>}
                    </View>
                    <View style={[styles.changeBadge, change == null ? styles.neutralBadge : styles.levelBadge]}>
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
        <View style={[styles.panel, styles.empty]}>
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
  page: { gap: 20, paddingTop: 2, paddingBottom: 8 },
  screenHeading: { gap: 3, paddingHorizontal: 2 },
  section: { gap: 10 },
  chartStack: { gap: 12 },
  actions: { gap: 4 },
  readingText: { lineHeight: 22 },
  grow: { flex: 1, minWidth: 0 },
  centered: { textAlign: 'center' },
  inline: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  panel: { ...glass.panel, borderRadius: radius.lg },
  summary: { ...glass.tint, borderRadius: radius.lg, padding: 16, gap: 6 },
  summaryHeading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  summaryIcon: { width: 28, height: 30, alignItems: 'center', justifyContent: 'center' },
  summaryNote: { marginTop: 2 },
  narrative: { gap: 12, minHeight: 44 },
  revealStatus: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  skipButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  issueFilters: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  issueFilter: { ...glass.panel, minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.md },
  areaMetric: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 2 },
  chartCard: { minWidth: 0, padding: 16, gap: 14 },
  observationRow: { paddingHorizontal: 16, paddingVertical: 13, gap: 7 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  observations: { gap: 12 },
  cardHeading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  levelBadge: { backgroundColor: colors.blush, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4 },
  neutralBadge: { backgroundColor: colors.background, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4 },
  changeBadge: { maxWidth: '47%' },
  levelTrack: { flexDirection: 'row-reverse', gap: 4, paddingVertical: 1 },
  segment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.blush },
  filledSegment: { backgroundColor: colors.accent },
  filterGroup: {
    ...glass.panel, flexDirection: 'row-reverse', gap: 4, padding: 4, borderRadius: radius.md,
  },
  filter: {
    flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4, borderRadius: radius.sm,
  },
  selectedFilter: { backgroundColor: glass.tint.backgroundColor },
  historyRow: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
    minHeight: 72, paddingHorizontal: 13, paddingVertical: 10,
  },
  historyIcon: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: colors.blush,
    alignItems: 'center', justifyContent: 'center',
  },
  hairIcon: { backgroundColor: colors.background },
  pressed: { opacity: 0.72 },
  empty: { paddingHorizontal: 18, paddingVertical: 24, alignItems: 'center', gap: 8 },
  emptyIcon: {
    width: 54, height: 54, borderRadius: 27, backgroundColor: colors.blush,
    alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  dateCards: { flexDirection: 'row-reverse', gap: 8 },
  dateControl: { flex: 1, minWidth: 0, borderRadius: radius.md, padding: 11, gap: 4, minHeight: 70 },
  dateControlOpen: { borderColor: colors.accent, backgroundColor: glass.tint.backgroundColor },
  dateContent: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  optionList: { ...glass.panel, borderRadius: radius.md, padding: 5, marginTop: -12 },
  option: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 8,
    minHeight: 44, paddingHorizontal: 9, borderRadius: radius.sm,
  },
  selectedOption: { backgroundColor: glass.tint.backgroundColor },
  optionText: { padding: 8 },
  comparisonCard: { padding: 14, gap: 12 },
  comparisonTitle: { fontSize: 16, lineHeight: 24 },
  compareColumns: {
    flexDirection: 'row-reverse', gap: 10, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  compareValue: { flex: 1, minWidth: 0, gap: 4 },
  compareDate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  compareSwatch: { width: 7, height: 7, borderRadius: 4 },
  comparePercentage: { fontSize: 21, lineHeight: 28, fontVariant: ['tabular-nums'] },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  photo: { width: '100%', aspectRatio: 1.25, borderRadius: radius.sm, marginVertical: 3 },
  reportLinks: { flexDirection: 'row-reverse', gap: 8, marginTop: 4 },
});
