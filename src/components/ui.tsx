import { Platform, Pressable, StyleSheet, Text as NativeText, View, type TextProps } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colors, fonts, glass, radius } from '../theme';

type Variant = 'body' | 'title' | 'heading' | 'caption' | 'label';

export function Text({
  variant = 'body',
  color = colors.ink,
  style,
  ...props
}: TextProps & { variant?: Variant; color?: string }) {
  return <NativeText {...props} style={[styles.text, styles[variant], { color }, style]} />;
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  icon?: LucideIcon;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
};

export function Button({ title, onPress, icon: Icon, variant = 'primary', disabled }: ButtonProps) {
  const color = variant === 'primary' ? '#FFFFFF' : colors.accentDark;
  return (
    <Pressable
      {...(Platform.OS === 'web' ? { dir: 'ltr' } : {})}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[variant], (pressed || disabled) && styles.dimmed]}
    >
      {Icon && <Icon size={20} color={color} strokeWidth={1.8} />}
      <Text variant="label" color={color} style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
}

export function SectionHeading({ title, description }: { title: string; description?: string }) {
  return (
    <View style={styles.section}>
      <Text variant="heading" accessibilityRole="header">{title}</Text>
      {description && <Text variant="caption" color={colors.muted}>{description}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: fonts.regular, textAlign: 'right', writingDirection: 'rtl' },
  body: { fontSize: 14, lineHeight: 22 },
  title: { fontFamily: fonts.bold, fontSize: 25, lineHeight: 36 },
  heading: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 27 },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 22 },
  caption: { fontSize: 12, lineHeight: 19 },
  section: { gap: 3 },
  button: {
    // Keep the icon physically on the left while the label keeps its own RTL text direction.
    minHeight: 50, ...Platform.select({ native: { direction: 'ltr' } }), flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 15, paddingVertical: 10, borderRadius: radius.md, gap: 10,
  },
  primary: { backgroundColor: colors.accent },
  secondary: { ...glass.panel, borderColor: colors.border },
  ghost: {},
  dimmed: { opacity: 0.55 },
  buttonText: { textAlign: 'center', flexShrink: 1 },
});

