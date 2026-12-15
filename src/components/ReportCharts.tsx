import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';

import { formatNumber, LEVEL_LABELS, type Observation } from '../data';
import { colors, fonts } from '../theme';
import { Text } from './ui';

export { RadarReportChart } from './RadarReportChart';

const progressPalettes = {
  rose: ['#A23450', '#BC677B', '#855267'],
  blue: ['#405A76', '#6B829C', '#46536D'],
} as const;

export const comparisonColors = { first: progressPalettes.blue[0], second: progressPalettes.rose[0] };

type ProgressPalette = keyof typeof progressPalettes;

const chartSize = 224;
const center = chartSize / 2;
const gapAngle = 11;
const trackSweep = 360 - gapAngle * 2;
const rings = [
  { radius: 93, width: 9 },
  { radius: 74, width: 7 },
  { radius: 55, width: 7 },
] as const;

export function observationPercentage(observation?: Observation) {
  return observation?.level == null ? null : Math.round((observation.level * 100) / 3);
}

export function formatPercentage(percentage: number) {
  return formatNumber(percentage) + '٪';
}

function pointOnRing(radius: number, degrees: number) {
  const radians = degrees * Math.PI / 180;
  return `${(center + radius * Math.sin(radians)).toFixed(3)} ${(center - radius * Math.cos(radians)).toFixed(3)}`;
}

function clockwiseArc(radius: number, fraction: number) {
  const sweep = trackSweep * fraction;
  return `M ${pointOnRing(radius, gapAngle)} A ${radius} ${radius} 0 ${sweep > 180 ? 1 : 0} 1 ${pointOnRing(radius, gapAngle + sweep)}`;
}

export function AreaProgressChart({ observation, palette = 'rose', compact = false }: {
  observation: Observation;
  palette?: ProgressPalette;
  compact?: boolean;
}) {
  const percentage = observationPercentage(observation);
  const progress = (percentage ?? 0) / 100;
  // The outer two arcs show the reading. The leading inner stroke echoes the original illustration.
  const ringProgress = [progress, progress, 1 - (1 - progress) ** 2.7];
  const ringColors = progressPalettes[palette];
  const level = observation.level == null ? 'ارزیابی نشد' : LEVEL_LABELS[observation.level];

  return (
    <View style={[styles.chart, compact && styles.compactChart]} testID="area-progress-chart">
      <View style={styles.diagram} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg viewBox={`0 0 ${chartSize} ${chartSize}`} width="100%" height="100%">
          <Circle cx={center} cy={center} r={104} fill="#FCF5F5" />
          <Path d={clockwiseArc(104, 1)} fill="none" stroke="#EBD5DA" strokeWidth={1} strokeDasharray="1 5" strokeLinecap="round" />
          {rings.map(({ radius, width }) => (
            <Path key={radius} d={clockwiseArc(radius, 1)} fill="none" stroke="#F0DEE1" strokeWidth={width} strokeLinecap="round" />
          ))}
          {progress > 0 && rings.map(({ radius, width }, index) => (
            <Path key={radius} d={clockwiseArc(radius, ringProgress[index])} fill="none" stroke={ringColors[index]} strokeWidth={width} strokeLinecap="round" />
          ))}
          <SvgText x={center} y={15} fill={colors.muted} fontFamily={fonts.medium} fontSize={12} textAnchor="middle">
            ۰
          </SvgText>
        </Svg>
      </View>
      <View pointerEvents="none" style={styles.chartContent}>
        <Text variant="caption" color={colors.muted} style={[styles.areaText, compact && styles.compactAreaText]}>{observation.area}</Text>
        <Text variant="label" color={percentage == null ? colors.muted : ringColors[0]} style={[styles.levelText, compact && styles.compactLevelText]}>{level}</Text>
      </View>
    </View>
  );
}

export function ConcentricReportChart({ observations }: { observations: Observation[] }) {
  if (observations.length === 0) {
    return <Text color={colors.muted}>هنوز ناحیه‌ای برای نمایش وجود ندارد.</Text>;
  }

  return (
    <View style={styles.collection} testID="report-concentric-chart">
      {observations.map((observation) => {
        const percentage = observationPercentage(observation);
        return (
          <View key={observation.areaId} style={styles.areaTile} testID={'report-progress-' + observation.areaId}>
            <AreaProgressChart observation={observation} />
            {percentage != null && (
              <Text variant="label" color={colors.accentDark} style={styles.percentText}>{formatPercentage(percentage)}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { width: '100%', maxWidth: chartSize, aspectRatio: 1, alignSelf: 'center' },
  compactChart: { maxWidth: 148 },
  diagram: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  chartContent: {
    position: 'absolute', top: 0, right: '28%', bottom: 0, left: '28%',
    alignItems: 'center', justifyContent: 'center',
  },
  collection: { gap: 16 },
  areaTile: { alignItems: 'center', gap: 3 },
  percentText: { textAlign: 'center', fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] },
  levelText: { textAlign: 'center', fontSize: 16, lineHeight: 24 },
  areaText: { textAlign: 'center', fontSize: 12, lineHeight: 18 },
  compactLevelText: { fontSize: 13, lineHeight: 18 },
  compactAreaText: { fontSize: 10, lineHeight: 15 },
});
