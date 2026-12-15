import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { createMockReport, sampleReports, type AnalysisKind, type Report } from './data';

const storageKey = 'lyzana.mock-reports.v2';
const legacyStorageKey = 'lyzana.mock-reports.v1';
type Photos = NonNullable<Report['photos']>;

type SavedAnalysis = {
  reports: Report[];
  freeAnalysisUsed: boolean;
};

const emptyAnalysis: SavedAnalysis = { reports: [], freeAnalysisUsed: false };

async function loadSavedAnalysis(): Promise<SavedAnalysis> {
  const value = await AsyncStorage.getItem(storageKey);
  const raw = value ?? await AsyncStorage.getItem(legacyStorageKey);
  const parsed: unknown = JSON.parse(raw ?? 'null');
  if (Array.isArray(parsed)) return { reports: parsed, freeAnalysisUsed: parsed.length > 0 };
  if (parsed && typeof parsed === 'object' && 'reports' in parsed && Array.isArray(parsed.reports)) {
    const freeAnalysisUsed = ('freeAnalysisUsed' in parsed && parsed.freeAnalysisUsed === true) || parsed.reports.length > 0;
    return { reports: parsed.reports, freeAnalysisUsed };
  }
  return emptyAnalysis;
}

type ReportsContextValue = {
  ready: boolean;
  reports: Report[];
  savedCount: number;
  freeAnalysisUsed: boolean;
  addReport: (kind: AnalysisKind, photos: Photos) => Promise<Report | null>;
  clearSavedReports: () => void;
};

const ReportsContext = createContext<ReportsContextValue | null>(null);

export function ReportsProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(emptyAnalysis);
  const [sessionPhotos, setSessionPhotos] = useState<Record<string, Photos>>({});
  const freeAnalysisClaimed = useRef(false);
  const pendingWrite = useRef(Promise.resolve());

  useEffect(() => {
    let mounted = true;
    loadSavedAnalysis().then((analysis) => {
      if (!mounted) return;
      freeAnalysisClaimed.current = analysis.freeAnalysisUsed;
      setSaved(analysis);
    }).catch(() => {
      // The demo can still create reports for the current session.
    }).finally(() => {
      if (mounted) setReady(true);
    });
    return () => { mounted = false; };
  }, []);

  const saveAnalysis = useCallback((analysis: SavedAnalysis) => {
    setSaved(analysis);
    pendingWrite.current = pendingWrite.current
      .then(async () => {
        await AsyncStorage.setItem(storageKey, JSON.stringify(analysis));
        if (analysis.reports.length === 0) await AsyncStorage.removeItem(legacyStorageKey);
      })
      .catch(() => {
        // Keep the report and its free-analysis status in memory for this session.
      });
    return pendingWrite.current;
  }, []);

  const addReport = useCallback(async (kind: AnalysisKind, photos: Photos) => {
    if (freeAnalysisClaimed.current) return null;
    const report = createMockReport(kind);
    freeAnalysisClaimed.current = true;
    setSessionPhotos((previous) => ({ ...previous, [report.id]: photos }));
    await saveAnalysis({ reports: [report], freeAnalysisUsed: true });
    return report;
  }, [saveAnalysis]);

  const clearSavedReports = useCallback(() => {
    setSessionPhotos({});
    void saveAnalysis({ reports: [], freeAnalysisUsed: freeAnalysisClaimed.current });
  }, [saveAnalysis]);

  const value = useMemo(() => ({
    ready,
    reports: [...saved.reports.map((report) => ({ ...report, photos: sessionPhotos[report.id] })), ...sampleReports],
    savedCount: saved.reports.length,
    freeAnalysisUsed: saved.freeAnalysisUsed,
    addReport,
    clearSavedReports,
  }), [ready, saved, sessionPhotos, addReport, clearSavedReports]);

  return <ReportsContext.Provider value={value}>{children}</ReportsContext.Provider>;
}

export function useReports() {
  const value = useContext(ReportsContext);
  if (!value) throw new Error('ReportsProvider is required.');
  return value;
}

