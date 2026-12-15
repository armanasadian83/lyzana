import { Pressable, StyleSheet, Text as NativeText, View, type TextProps } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colors, fonts, radius } from '../theme';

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
  body: { fontSize: 15, lineHeight: 27 },
  title: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 45 },
  heading: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 32 },
  label: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 25 },
  caption: { fontSize: 13, lineHeight: 22 },
  section: { gap: 3 },
  button: {
    minHeight: 54, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 15, paddingVertical: 10, borderRadius: radius.md, gap: 10,
  },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.blush, borderColor: colors.border, borderWidth: 1 },
  ghost: {},
  dimmed: { opacity: 0.55 },
  buttonText: { textAlign: 'center', flexShrink: 1 },
});

