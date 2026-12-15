import { Stack, useRouter } from 'expo-router';
import { Shell } from '../src/components/Shell';
import { useReports } from '../src/reports-context';
import { HistoryScreen } from '../src/screens/Reports';

export default function History() {
  const router = useRouter();
  const { reports, freeAnalysisUsed } = useReports();
  return (
    <Shell tab="history">
      <Stack.Screen options={{ title: 'تاریخچه | لیزانا' }} />
      <HistoryScreen
        reports={reports}
        onOpen={(id) => router.push({ pathname: '/report/[id]', params: { id } })}
        onCompare={() => router.push('/compare')}
        onStart={() => router.push(freeAnalysisUsed ? '/subscription' : '/capture')}
      />
    </Shell>
  );
}

