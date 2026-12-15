import { useFonts, Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ReportsProvider, useReports } from '../src/reports-context';
import { colors } from '../src/theme';

function AppNavigator() {
  const [loaded, fontError] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold });
  const { ready } = useReports();

  if ((!loaded && !fontError) || !ready) {
    return <View style={styles.loading}><ActivityIndicator color={colors.accent} accessibilityLabel="در حال بارگذاری" /></View>;
  }

  return <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.background } }} />;
}

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS === 'web') {
      document.documentElement.lang = 'fa';
      document.documentElement.dir = 'rtl';
    }
  }, []);
  return (
    <SafeAreaProvider>
      <ReportsProvider>
        <StatusBar style="dark" />
        <AppNavigator />
      </ReportsProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' },
});

