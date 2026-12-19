import { Stack, useRouter } from 'expo-router';
import { Shell } from '../src/components/Shell';
import { useReports } from '../src/reports-context';
import { HistoryScreen } from '../src/screens/Reports';
import { View } from 'react-native';
import { Button, Text } from '../src/components/ui';
import { colors } from '../src/theme';

export default function History() {
  const router = useRouter();
  const { reports, freeAnalysisUsed, error, refreshReports } = useReports();
  return (
    <Shell tab="history">
      <Stack.Screen options={{ title: 'سابقه گزارش | لیزانا' }} />
      {error && <View style={{ gap: 8, paddingVertical: 12 }}>
        <Text color={colors.accentDark} accessibilityRole="alert">{error}</Text>
        <Button title="دریافت دوبارهٔ گزارش‌ها" variant="secondary" onPress={() => void refreshReports()} />
      </View>}
      <HistoryScreen
        reports={reports}
        onOpen={(id) => router.push({ pathname: '/report/[id]', params: { id } })}
        onCompare={() => router.push('/compare')}
        onStart={() => router.push(freeAnalysisUsed ? '/subscription' : '/capture')}
      />
    </Shell>
  );
}

