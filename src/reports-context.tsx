import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { analysesApi, ApiError, type SavedReport } from './api';
import { useAuth } from './auth-context';
import { createMockReport, type AnalysisKind, type Report } from './data';

type Photos = NonNullable<Report['photos']>;
type SavedAnalysis = { accountId: string | null; reports: Report[]; freeAnalysisUsed: boolean; ready: boolean; error: string | null };
const emptyAnalysis: SavedAnalysis = { accountId: null, reports: [], freeAnalysisUsed: false, ready: true, error: null };
type ReportsContextValue = {
  ready: boolean;
  reports: Report[];
  savedCount: number;
  freeAnalysisUsed: boolean;
  error: string | null;
  refreshReports: () => Promise<void>;
  addReport: (kind: AnalysisKind, photos: Photos) => Promise<Report | null>;
  clearSavedReports: () => void;
};
const ReportsContext = createContext<ReportsContextValue | null>(null);

async function loadReportPhotos(token: string, sources: SavedReport[], signal: AbortSignal, onReport: (report: Report) => void) {
  // The API orders reports newest first. Process one report at a time to bound private downloads.
  for (const source of sources) {
    if (signal.aborted) return;
    if (!source.photos.length) continue;
    try { onReport(await analysesApi.hydratePhotos(token, source, signal)); }
    catch { /* Leave the report text and charts available if its previews cannot load. */ }
  }
}

export function ReportsProvider({ children }: PropsWithChildren) {
  const { account, ready: authReady, getAccessToken } = useAuth();
  const [saved, setSaved] = useState(emptyAnalysis);
  const currentAccount = useRef(account?.id ?? null);
  currentAccount.current = account?.id ?? null;
  const operation = useRef(false);
  const clientId = useRef<{ id: string; kind: AnalysisKind } | null>(null);
  const historyRequest = useRef<AbortController | null>(null);

  const cancelHistory = useCallback(() => {
    historyRequest.current?.abort();
    historyRequest.current = null;
  }, []);

  const refreshReports = useCallback(async () => {
    const accountId = account?.id ?? null;
    if (currentAccount.current !== accountId) return;
    cancelHistory();
    const token = getAccessToken();
    if (!accountId || !token) { setSaved(emptyAnalysis); return; }
    const request = new AbortController();
    historyRequest.current = request;
    const { signal } = request;
    const active = () => !signal.aborted && currentAccount.current === accountId;
    setSaved((previous) => previous.accountId === accountId ? { ...previous, error: null } : { ...emptyAnalysis, accountId, ready: false });
    try {
      const { photoSources, ...result } = await analysesApi.list(token, signal);
      if (!active()) return;
      setSaved((previous) => active() ? { ...result, accountId, ready: true, error: null } : previous);
      void loadReportPhotos(token, photoSources, signal, (report) => {
        if (!active()) return;
        setSaved((previous) => active() && previous.accountId === accountId
          ? { ...previous, reports: previous.reports.map((item) => item.id === report.id ? report : item) }
          : previous);
      });
    } catch (error) {
      if (active()) setSaved((previous) => active()
        ? { ...previous, accountId, ready: true, error: error instanceof ApiError ? error.message : 'دریافت گزارش‌ها انجام نشد.' }
        : previous);
    }
  }, [account?.id, cancelHistory, getAccessToken]);

  useEffect(() => {
    currentAccount.current = account?.id ?? null;
    clientId.current = null;
    if (authReady) void refreshReports();
    return () => { currentAccount.current = null; cancelHistory(); };
  }, [account?.id, authReady, cancelHistory, refreshReports]);

  const addReport = useCallback(async (kind: AnalysisKind, photos: Photos) => {
    const accountId = account?.id;
    const token = getAccessToken();
    if (!accountId || !token) throw new ApiError(401, 'unauthorized', 'برای ذخیرهٔ گزارش ابتدا وارد شوید.');
    if (operation.current) throw new ApiError(409, 'busy', 'در حال ذخیرهٔ گزارش هستیم.');
    operation.current = true;
    try {
      if (clientId.current?.kind !== kind) clientId.current = { id: Crypto.randomUUID(), kind };
      const { id: analysisId, status } = await analysesApi.create(token, clientId.current.id, kind);
      if (status !== 'completed') {
        for (const [areaId, uri] of Object.entries(photos)) if (uri) await analysesApi.upload(token, analysisId, areaId, uri);
      }
      const report = await analysesApi.complete(token, analysisId, createMockReport(kind), status === 'completed' ? undefined : photos);
      if (currentAccount.current !== accountId) throw new ApiError(401, 'account_changed', 'حساب کاربری تغییر کرده است.');
      cancelHistory();
      setSaved({ accountId, reports: [report], freeAnalysisUsed: true, ready: true, error: null });
      clientId.current = null;
      return report;
    } catch (error) {
      if (error instanceof ApiError && error.status === 402) {
        if (currentAccount.current === accountId) setSaved((previous) => ({ ...previous, freeAnalysisUsed: true }));
        return null;
      }
      throw error;
    } finally { operation.current = false; }
  }, [account?.id, cancelHistory, getAccessToken]);

  const visible = saved.accountId === (account?.id ?? null) ? saved : { ...emptyAnalysis, ready: !account };
  // This action clears the in-memory previews only. Server reports remain owned by the account.
  const clearSavedReports = useCallback(() => {
    cancelHistory();
    setSaved((previous) => ({ ...previous, reports: previous.reports.map((report) => ({ ...report, photos: undefined })) }));
  }, [cancelHistory]);
  const value = useMemo(() => ({
    ready: authReady && visible.ready, reports: visible.reports, savedCount: visible.reports.length,
    freeAnalysisUsed: visible.freeAnalysisUsed, error: visible.error, refreshReports, addReport, clearSavedReports,
  }), [authReady, visible, refreshReports, addReport, clearSavedReports]);
  return <ReportsContext.Provider value={value}>{children}</ReportsContext.Provider>;
}

export function useReports() {
  const value = useContext(ReportsContext);
  if (!value) throw new Error('ReportsProvider is required.');
  return value;
}
