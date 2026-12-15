import { StyleSheet, View, type DimensionValue } from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';
import { LEVEL_LABELS, formatNumber, type Observation } from '../data';
import { colors } from '../theme';
import { Text } from './ui';

const levels = [1, 2, 3] as const;
const chartWidth = 320;
const chartHeight = 238;
const centerX = chartWidth / 2;
const centerY = 118;
const outerRadius = 76;
const labelWidth = 80;
const legendColors = [colors.pink, colors.accent, colors.accentDark];

function scalePoint(angle: number, radius: number) {
  return {
    x: centerX + Math.cos(angle) * radius,
    y: centerY + Math.sin(angle) * radius,
  };
}

function percent(value: number, total: number): DimensionValue {
  return `${100 * value / total}%`;
}

export function RadarReportChart({ observations }: { observations: Observation[] }) {
  if (observations.length === 0) return null;

  const axes = observations.map((observation, index) => {
    const angle = -Math.PI / 2 - index * 2 * Math.PI / observations.length;
    return {
      observation,
      end: scalePoint(angle, outerRadius),
      labelX: scalePoint(angle, outerRadius + 40).x,
      labelY: scalePoint(angle, outerRadius + 21).y,
      point: observation.level === null ? null : scalePoint(angle, outerRadius * observation.level / 3),
    };
  });
  const pointList = axes.flatMap(({ point }) => point ? [point] : []);
  const hasMissing = pointList.length < axes.length;
  const complete = pointList.length > 2 && !hasMissing;
  const description = observations.map(({ area, level }) =>
    `${area}، ${level === null ? 'قابل ارزیابی نیست' : LEVEL_LABELS[level]}`).join('، ');

  return (
    <View style={styles.section}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`نمودار راداری. ${description}`}
        style={styles.plot}
      >
        <Svg width="100%" height="100%" viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
          {levels.map((level) => (
            <Circle
              key={level}
              cx={centerX}
              cy={centerY}
              r={outerRadius * level / 3}
              fill={level === 3 ? colors.background : 'none'}
              stroke={level === 3 ? colors.pink : colors.border}
              strokeWidth={1}
            />
          )).reverse()}
          {axes.map(({ observation, end }) => (
            <Line
              key={observation.areaId}
              x1={centerX} y1={centerY} x2={end.x} y2={end.y}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}
          {complete ? (
            <Polygon
              points={pointList.map(({ x, y }) => `${x},${y}`).join(' ')}
              fill={colors.pink}
              fillOpacity={0.55}
              stroke={colors.accent}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ) : axes.map(({ observation, point }, index) => {
            const next = axes[(index + 1) % axes.length].point;
            if (!point || !next || (axes.length < 2 || (axes.length === 2 && index === 1))) return null;
            return (
              <Line
                key={observation.areaId}
                x1={point.x} y1={point.y} x2={next.x} y2={next.y}
                stroke={colors.accent}
                strokeWidth={2}
                strokeLinecap="round"
              />
            );
          })}
          {axes.map(({ observation, point }) => point && (
            <Circle
              key={observation.areaId}
              cx={point.x}
              cy={point.y}
              r={3.5}
              fill={colors.accent}
              stroke={colors.surface}
              strokeWidth={1.5}
            />
          ))}
        </Svg>
        {axes.map(({ observation, labelX, labelY }) => (
          <View
            key={observation.areaId}
            pointerEvents="none"
            style={[
              styles.axisLabel,
              {
                width: percent(labelWidth, chartWidth),
                left: percent(labelX - labelWidth / 2, chartWidth),
                top: percent(labelY - 9, chartHeight),
              },
            ]}
          >
            <Text variant="caption" color={colors.muted} style={styles.axisText}>{observation.area}</Text>
          </View>
        ))}
      </View>
      <View style={styles.legend}>
        {levels.map((level, index) => (
          <View key={level} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: legendColors[index] }]} />
            <Text variant="caption" color={colors.muted} style={styles.legendText}>
              {formatNumber(level)} {LEVEL_LABELS[level]}
            </Text>
          </View>
        ))}
      </View>
      {hasMissing && (
        <Text variant="caption" color={colors.muted} style={styles.centered}>وقفهٔ نمودار نشان‌دهندهٔ ناحیه‌های غیرقابل ارزیابی است.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { alignItems: 'center', gap: 5, width: '100%' },
  plot: { position: 'relative', width: '100%', maxWidth: 350, aspectRatio: chartWidth / chartHeight },
  axisLabel: { position: 'absolute' },
  axisText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  legend: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  legendItem: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20,
    backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, gap: 6,
  },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { fontSize: 12, lineHeight: 19, textAlign: 'center' },
  centered: { textAlign: 'center' },
});
