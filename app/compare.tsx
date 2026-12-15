import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Shell } from '../src/components/Shell';
import { useReports } from '../src/reports-context';
import { CompareScreen } from '../src/screens/Reports';

export default function Compare() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const { reports } = useReports();
  const history = () => router.replace('/history');

  return (
    <Shell back={() => router.canGoBack() ? router.back() : history()}>
      <Stack.Screen options={{ title: 'مقایسه گزارش‌ها | لیزانا' }} />
      <CompareScreen
        reports={reports}
        firstId={first}
        onOpen={(id) => router.push({ pathname: '/report/[id]', params: { id } })}
        onHistory={history}
      />
    </Shell>
  );
}

