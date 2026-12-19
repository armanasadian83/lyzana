import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Text as SvgText } from 'react-native-svg';

import { formatNumber, LEVEL_LABELS, type IssueMetric, type Observation } from '../data';
import { colors, fonts } from '../theme';
import { Text } from './ui';

export { RadarReportChart } from './RadarReportChart';

const issueColors = ['#A23450', '#855267', '#376D6D'] as const;
const progressColors = { rose: issueColors[0], blue: '#405A76' } as const;

export const comparisonColors = { first: progressColors.blue, second: progressColors.rose };

type ProgressPalette = keyof typeof progressColors;
const chartSize = 224;
const center = chartSize / 2;
const rings = [
  { radius: 90, width: 10, color: issueColors[0] },
  { radius: 70, width: 10, color: issueColors[1] },
  { radius: 50, width: 10, color: issueColors[2] },
] as const;
const unknown = 'ارزیابی نشد';

export function observationPercentage(observation?: Observation) {
  return observation?.level == null ? null : Math.round((observation.level * 100) / 3);
}

export function formatPercentage(percentage: number) {
  return formatNumber(percentage).replace('.', '٫') + '٪';
}

function Ring({ radius, width, color, fraction }: {
  radius: number;
  width: number;
  color: string;
  fraction: number | null;
}) {
  const circumference = 2 * Math.PI * radius;
  return (
    <G transform={`rotate(-90 ${center} ${center})`}>
      <Circle
        cx={center} cy={center} r={radius}
        fill="none" stroke={color} strokeOpacity={0.19} strokeWidth={width}
        strokeDasharray={fraction === null ? [2, 6] : undefined}
        strokeLinecap="round"
      />
      {fraction !== null && fraction > 0 && (
        <Circle
          cx={center} cy={center} r={radius}
          fill="none" stroke={color} strokeWidth={width}
          strokeDasharray={fraction < 1 ? [circumference * fraction, circumference] : undefined}
          strokeLinecap="round"
        />
      )}
    </G>
  );
}

export function AreaProgressChart({ observation, palette = 'rose', compact = false }: {
  observation: Observation;
  palette?: ProgressPalette;
  compact?: boolean;
}) {
  const fraction = observation.level === null ? null : observation.level / 3;
  const color = progressColors[palette];
  const level = observation.level === null ? unknown : LEVEL_LABELS[observation.level];

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${observation.area}، ${observation.label}، ${level}`}
      style={[styles.chart, compact && styles.compactChart]}
      testID="area-progress-chart"
    >
      <View style={styles.diagram} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg viewBox={`0 0 ${chartSize} ${chartSize}`} width="100%" height="100%">
          <Ring radius={84} width={11} color={color} fraction={fraction} />
        </Svg>
      </View>
      <View pointerEvents="none" style={styles.chartContent}>
        <Text variant="caption" color={colors.muted} style={[styles.areaText, compact && styles.compactAreaText]}>{observation.area}</Text>
        <Text variant="label" color={fraction === null ? colors.muted : color} style={[styles.levelText, compact && styles.compactLevelText]}>{level}</Text>
      </View>
    </View>
  );
}

export function ConcentricReportChart({ issues, progress = 1 }: { issues: IssueMetric[]; progress?: number }) {
  if (issues.length === 0) {
    return <Text color={colors.muted}>شاخص‌های این گزارش ثبت نشده‌اند.</Text>;
  }

  const fill = Math.max(0, Math.min(1, progress));
  const measurements = issues.slice(0, rings.length).map((issue, index) => ({
    ...issue,
    ...rings[index],
    fraction: issue.percentage === null ? null : issue.percentage * fill / 100,
    readout: issue.percentage === null ? unknown : formatPercentage(issue.percentage),
  }));
  const description = measurements.map(({ label, readout }) => `${label}، ${readout}`).join('؛ ');

  return (
    <View style={styles.collection} testID="report-concentric-chart">
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`نمودار حلقه‌ای شاخص‌ها. ${description}`}
        style={styles.chart}
      >
        <Svg
          viewBox={`0 0 ${chartSize} ${chartSize}`}
          width="100%"
          height="100%"
          aria-hidden
        >
          {measurements.map(({ id, radius, width, color, fraction }) => (
            <Ring key={id} radius={radius} width={width} color={color} fraction={fraction} />
          ))}
          <SvgText x={center} y={14} fill={colors.muted} fontFamily={fonts.medium} fontSize={12} textAnchor="middle">
            ۰
          </SvgText>
        </Svg>
      </View>
      <View style={styles.legend}>
        {measurements.map(({ id, color, label, readout, percentage }) => (
          <View key={id} style={styles.legendRow} testID={'report-issue-' + id}>
            <View style={[styles.legendDot, { backgroundColor: color }]} />
            <Text variant="label" style={styles.legendLabel}>{label}</Text>
            <Text variant="label" color={percentage === null ? colors.muted : color} style={styles.legendValue}>
              {readout}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { width: '100%', maxWidth: chartSize, aspectRatio: 1, alignSelf: 'center' },
  compactChart: { maxWidth: 148 },
  diagram: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  chartContent: {
    position: 'absolute', top: 0, right: '22%', bottom: 0, left: '22%',
    alignItems: 'center', justifyContent: 'center',
  },
  collection: { gap: 5 },
  legend: { gap: 9, paddingHorizontal: 2 },
  legendRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendLabel: { flex: 1, minWidth: 0 },
  legendValue: { textAlign: 'left', fontVariant: ['tabular-nums'] },
  levelText: { textAlign: 'center', fontSize: 14, lineHeight: 20 },
  areaText: { textAlign: 'center', fontSize: 11, lineHeight: 17 },
  compactLevelText: { fontSize: 12, lineHeight: 17 },
  compactAreaText: { fontSize: 10, lineHeight: 15 },
});
