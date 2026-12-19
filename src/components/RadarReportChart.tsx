import { StyleSheet, View, type DimensionValue } from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';
import { LEVEL_LABELS, formatNumber, type IssueRadarDatum, type Observation } from '../data';
import { colors } from '../theme';
import { Text } from './ui';

const chartWidth = 320;
const chartHeight = 260;
const centerX = chartWidth / 2;
const centerY = chartHeight / 2;
const outerRadius = 70;
const labelWidth = 84;
const unknown = 'ارزیابی نشد';
const percentageGrid = [1, .75, .5, .25];
const legacyGrid = [1, 2 / 3, 1 / 3];

function scalePoint(angle: number, radius: number) {
  return {
    x: centerX + Math.cos(angle) * radius,
    y: centerY + Math.sin(angle) * radius,
  };
}

function percent(value: number, total: number): DimensionValue {
  return `${100 * value / total}%`;
}

type Props = {
  issueData?: IssueRadarDatum[];
  issueLabel?: string;
  observations?: Observation[];
  progress?: number;
};

export function RadarReportChart({ issueData, issueLabel, observations = [], progress = 1 }: Props) {
  const hasIssue = issueData !== undefined;
  const readings = issueData !== undefined
    ? issueData.map(({ area, areaId, percentage }) => ({
      area, areaId, criterion: null,
      fraction: percentage === null ? null : percentage / 100,
      readout: percentage === null ? unknown : formatNumber(percentage).replace('.', '٫') + '٪',
    }))
    : observations.map(({ area, areaId, label, level }) => ({
      area, areaId, criterion: label,
      fraction: level === null ? null : level / 3,
      readout: level === null ? unknown : LEVEL_LABELS[level],
    }));
  if (readings.length === 0) return null;

  const fill = Math.max(0, Math.min(1, progress));
  const grid = hasIssue ? percentageGrid : legacyGrid;
  const axes = readings.map((reading, index) => {
    const angle = -Math.PI / 2 - index * 2 * Math.PI / readings.length;
    return {
      reading,
      end: scalePoint(angle, outerRadius),
      labelX: scalePoint(angle, outerRadius + 45).x,
      labelY: scalePoint(angle, outerRadius + 32).y,
      point: reading.fraction === null ? null : scalePoint(angle, outerRadius * reading.fraction * fill),
    };
  });

  const pointList = axes.flatMap(({ point }) => point ? [point] : []);
  const hasMissing = pointList.length < axes.length;
  const complete = pointList.length > 2 && !hasMissing;
  const description = readings.map(({ area, criterion, readout }) =>
    criterion ? `${area}، ${criterion}، ${readout}` : `${area}، ${readout}`).join('؛ ');
  const metric = hasIssue ? issueLabel || 'شاخص منتخب' : null;
  const chartLabel = metric ? `نمودار راداری ${metric}` : 'نمودار راداری مشاهده‌ها';

  return (
    <View style={styles.section} testID="report-radar-chart">
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${chartLabel}. ${description}`}
        style={styles.plot}
      >
        <Svg width="100%" height="100%" viewBox={`0 0 ${chartWidth} ${chartHeight}`} aria-hidden>
          {grid.map((fraction) => (
            <Circle
              key={fraction}
              cx={centerX} cy={centerY} r={outerRadius * fraction}
              fill={fraction === 1 ? colors.background : 'none'}
              stroke={fraction === 1 ? colors.pink : colors.border}
              strokeWidth={1}
            />
          ))}
          {axes.map(({ reading, end }) => (
            <Line
              key={reading.areaId}
              x1={centerX} y1={centerY} x2={end.x} y2={end.y}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}
          {fill > 0 && (complete ? (
            <Polygon
              points={pointList.map(({ x, y }) => `${x},${y}`).join(' ')}
              fill={colors.pink}
              fillOpacity={0.55}
              stroke={colors.accent}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ) : axes.map(({ reading, point }, index) => {
            const next = axes[(index + 1) % axes.length].point;
            if (!point || !next || axes.length < 2 || (axes.length === 2 && index === 1)) return null;
            return (
              <Line
                key={reading.areaId}
                x1={point.x} y1={point.y} x2={next.x} y2={next.y}
                stroke={colors.accent}
                strokeWidth={2}
                strokeLinecap="round"
              />
            );
          }))}
          {fill > 0 && axes.map(({ reading, point }) => point && (
            <Circle
              key={reading.areaId}
              cx={point.x} cy={point.y} r={3.5}
              fill={colors.accent}
              stroke={colors.surface}
              strokeWidth={1.5}
            />
          ))}
        </Svg>
        {axes.map(({ reading, labelX, labelY }) => (
          <View
            key={reading.areaId}
            pointerEvents="none"
            style={[
              styles.axisLabel,
              {
                width: percent(labelWidth, chartWidth),
                left: percent(labelX - labelWidth / 2, chartWidth),
                top: percent(labelY - (hasIssue ? 15 : 8), chartHeight),
              },
            ]}
          >
            <Text variant="caption" numberOfLines={1} color={colors.muted} style={styles.axisText}>{reading.area}</Text>
            {hasIssue && (
              <Text
                variant="label"
                color={reading.fraction === null ? colors.muted : colors.accentDark}
                style={styles.axisValue}
                testID={'radar-value-' + reading.areaId}
              >
                {reading.readout}
              </Text>
            )}
          </View>
        ))}
      </View>
      {hasIssue ? (
        <Text variant="caption" color={colors.muted} style={styles.centered}>مقیاس ۰ تا ۱۰۰٪</Text>
      ) : (
        <View style={styles.readings}>
          {readings.map(({ areaId, area, criterion, fraction, readout }) => (
            <View key={areaId} style={styles.readingRow}>
              <Text variant="caption" color={colors.muted} style={styles.readingName}>
                {area} · {criterion}
              </Text>
              <Text variant="label" color={fraction === null ? colors.muted : colors.accentDark}>{readout}</Text>
            </View>
          ))}
        </View>
      )}
      {hasMissing && (
        <Text variant="caption" color={colors.muted} style={styles.centered}>
          وقفهٔ نمودار نشان‌دهندهٔ ناحیه‌های ارزیابی‌نشده است.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { alignItems: 'center', gap: 5, width: '100%' },
  plot: { position: 'relative', width: '100%', maxWidth: 350, aspectRatio: chartWidth / chartHeight },
  axisLabel: { position: 'absolute' },
  axisText: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
  axisValue: { fontSize: 11, lineHeight: 16, textAlign: 'center', fontVariant: ['tabular-nums'] },
  readings: { gap: 7, width: '100%', paddingHorizontal: 2 },
  readingRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  readingName: { flex: 1, minWidth: 0 },
  centered: { textAlign: 'center' },
});
