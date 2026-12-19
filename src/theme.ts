import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  background: '#FFF8F6',
  surface: '#FFFDFC',
  blush: '#F9E7E6',
  pink: '#E8B4BA',
  accent: '#A73C51',
  accentDark: '#8E2E43',
  ink: '#39212A',
  muted: '#735B63',
  border: '#EFDBDE',
  success: '#396454',
  successBg: '#E9F3EC',
};

export const fonts = {
  regular: 'Vazirmatn_400Regular',
  medium: 'Vazirmatn_500Medium',
  bold: 'Vazirmatn_700Bold',
};

export const radius = { sm: 12, md: 17, lg: 24, xl: 29 };

const glassEdge: ViewStyle = {
  borderColor: 'rgba(255, 255, 255, 0.78)',
  borderWidth: 1,
  ...(Platform.OS === 'web' ? { backdropFilter: 'blur(16px) saturate(115%)' } as ViewStyle : {}),
};

export const glass: Record<'panel' | 'tint', ViewStyle> = {
  panel: { ...glassEdge, backgroundColor: 'rgba(255, 253, 252, 0.61)' },
  tint: { ...glassEdge, backgroundColor: 'rgba(255, 233, 239, 0.61)' },
};

export const shadows: { card: ViewStyle } = {
  card: Platform.select({
    web: { boxShadow: '0px 5px 16px rgba(104, 49, 62, 0.06)' },
    default: {
      shadowColor: '#68313E',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.07,
      shadowRadius: 8,
    },
  }) ?? {},
};

