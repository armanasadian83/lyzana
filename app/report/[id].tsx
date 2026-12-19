import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Shell } from '../../src/components/Shell';
import { Button, SectionHeading } from '../../src/components/ui';
import { useReports } from '../../src/reports-context';
import { ReportScreen } from '../../src/screens/Reports';
import { View } from 'react-native';

export default function ReportDetails() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { reports } = useReports();
  const report = reports.find((item) => item.id === id);
  const canCompare = report && reports.some((item) => item.kind === report.kind && item.id !== report.id);
  const history = () => router.replace('/history');
  const back = () => router.canGoBack() ? router.back() : history();

  return (
    <Shell back={back}>
      <Stack.Screen options={{ title: 'گزارش آنالیز | لیزانا' }} />
      {report ? (
        <ReportScreen
          report={report}
          onCompare={canCompare ? () => router.push({ pathname: '/compare', params: { first: report.id } }) : undefined}
          onHistory={history}
        />
      ) : (
        <View style={{ gap: 18 }}>
          <SectionHeading title="گزارش در دسترس نیست" description="گزارش‌های موجود را از تاریخچه باز کنید." />
          <Button title="مشاهدهٔ تاریخچه" onPress={history} />
        </View>
      )}
    </Shell>
  );
}

