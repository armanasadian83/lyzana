import { ChartNoAxesCombined, CircleCheck, Plus, X } from "lucide-react";
import { useState } from "react";
import { kindLabel, number } from "../format";
import type { AnalysisDetail, PageData, Report } from "../types";
import { ListDate } from "./ListControls";
import { Empty, Loading, Notice, Pagination, useApi, usePageBounds } from "./ui";
import "./UserReportComparison.css";

type ReportContent = NonNullable<AnalysisDetail["report"]>;
type ComparisonPoint = { key: string; label: string; earlier: number | null; later: number | null; type: "issue" | "area" };

function comparablePoints(earlier: ReportContent, later: ReportContent): ComparisonPoint[] {
  const laterIssues = new Map(later.issues?.map((issue) => [issue.id, issue]));
  const issues: ComparisonPoint[] = [];
  for (const issue of earlier.issues ?? []) {
    const match = laterIssues.get(issue.id);
    if (match) issues.push({ key: `issue-${issue.id}`, label: issue.label, earlier: issue.percentage, later: match.percentage, type: "issue" });
  }
  if (issues.length) return issues;

  const laterAreas = new Map(later.observations.map((observation) => [observation.areaId, observation]));
  const areas: ComparisonPoint[] = [];
  for (const observation of earlier.observations) {
    const match = laterAreas.get(observation.areaId);
    if (match?.label === observation.label) areas.push({
      key: `area-${observation.areaId}`, label: `${observation.area} · ${observation.label}`,
      earlier: observation.level, later: match.level, type: "area",
    });
  }
  return areas;
}

const levels: Record<number, string> = { 1: "کم", 2: "متوسط", 3: "زیاد" };
function Score({ value, type, later = false }: { value: number | null; type: ComparisonPoint["type"]; later?: boolean }) {
  const label = value === null ? "نامشخص" : type === "issue" ? `${number(value)}٪` : levels[value] || number(value);
  return <div className={`comparison-score${later ? " comparison-score-later" : ""}`}>
    <span>{label}</span>
    {value !== null && <span className="comparison-track" aria-hidden="true"><i style={{ width: `${type === "issue" ? value : value * 100 / 3}%` }} /></span>}
  </div>;
}

function ComparisonResult({ earlier, later, refresh }: { earlier: Report; later: Report; refresh: number }) {
  const previous = useApi<AnalysisDetail>(`/v1/admin/reports/${encodeURIComponent(earlier.id)}`, refresh);
  const current = useApi<AnalysisDetail>(`/v1/admin/reports/${encodeURIComponent(later.id)}`, refresh);
  if (previous.loading || current.loading) return <Loading label="در حال دریافت دو گزارش…" />;
  if (previous.error || current.error) return <Notice>{previous.error || current.error}</Notice>;
  if (!previous.data?.report || !current.data?.report) return <Empty title="متن یکی از گزارش‌ها در دسترس نیست" />;

  const points = comparablePoints(previous.data.report, current.data.report);
  return <div className="comparison-results">
    <div className="comparison-summaries">
      <article><h4>گزارش قدیمی‌تر</h4><ListDate value={earlier.createdAt} /><p>{previous.data.report.summary}</p></article>
      <article><h4>گزارش جدیدتر</h4><ListDate value={later.createdAt} /><p>{current.data.report.summary}</p></article>
    </div>
    {points.length ? <div className="table-scroll" role="region" aria-label="مقایسهٔ شاخص‌های دو گزارش" tabIndex={0}>
      <table className="data-table comparison-table">
        <caption className="sr-only">مقایسهٔ شاخص‌های دو گزارش</caption>
        <thead><tr><th scope="col">شاخص</th><th scope="col">گزارش قدیمی‌تر</th><th scope="col">گزارش جدیدتر</th></tr></thead>
        <tbody>{points.map((point) => <tr key={point.key}>
          <th className="row-title" scope="row">{point.label}</th>
          <td><Score value={point.earlier} type={point.type} /></td>
          <td><Score value={point.later} type={point.type} later /></td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title="شاخص مشترکی برای مقایسهٔ عددی وجود ندارد" />}
  </div>;
}

export function UserReportComparison({ userId, refresh }: { userId: string; refresh: number }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Report[]>([]);
  const { data, error, loading, reload } = useApi<PageData<Report>>(
    `/v1/admin/users/${encodeURIComponent(userId)}/profile/reports?page=${page}&pageSize=8`, refresh,
  );
  usePageBounds(data, page, setPage);
  const [earlier, later] = [...selected].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  function choose(report: Report) {
    setSelected((previous) => {
      if (previous.some((item) => item.id === report.id)) return previous.filter((item) => item.id !== report.id);
      if (previous.length === 2 || (previous.length && previous[0].kind !== report.kind)) return previous;
      return [...previous, report];
    });
  }

  return <section className="panel user-report-comparison" aria-labelledby="user-comparison-title">
    <header className="comparison-heading"><ChartNoAxesCombined size={20} aria-hidden="true" /><div>
      <h3 id="user-comparison-title">مقایسهٔ گزارش‌ها</h3>
      <p>دو گزارش پوست یا دو گزارش مو را انتخاب کنید.</p>
    </div></header>
    <div className="comparison-selection">
      <span role="status">{number(selected.length)} از ۲ گزارش انتخاب شد</span>
      {selected.map((report) => <button key={report.id} type="button" className="button button-outline" onClick={() => choose(report)}>
        <X size={14} aria-hidden="true" /><span>حذف انتخاب {kindLabel(report.kind)}</span><ListDate value={report.createdAt} />
      </button>)}
    </div>
    {loading ? <Loading /> : error ? <div className="panel-error"><Notice>{error}</Notice><button type="button" className="button button-outline" onClick={reload}>تلاش دوباره</button></div> : data && (
      data.items.length ? <>
        <ul className="comparison-candidates">
          {data.items.map((report) => {
            const checked = selected.some((item) => item.id === report.id);
            const disabled = !checked && (selected.length >= 2 || Boolean(selected[0] && selected[0].kind !== report.kind));
            const Icon = checked ? CircleCheck : Plus;
            return <li key={report.id}><button type="button" disabled={disabled} aria-pressed={checked} onClick={() => choose(report)}>
              <Icon size={16} aria-hidden="true" /><strong>{kindLabel(report.kind)}</strong><ListDate value={report.createdAt} />
            </button></li>;
          })}
        </ul>
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
      </> : <Empty title="گزارشی برای انتخاب وجود ندارد" />
    )}
    {earlier && later && <ComparisonResult earlier={earlier} later={later} refresh={refresh} />}
  </section>;
}
