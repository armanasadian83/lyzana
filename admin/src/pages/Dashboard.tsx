import { ArrowLeft, CheckCircle2, ClipboardList, Clock3, FileChartColumn, Image, Users } from "lucide-react";
import { useState } from "react";
import { ActivityChart } from "../components/ActivityChart";
import { RecordDetail } from "../components/Details";
import { RequestChart } from "../components/RequestChart";
import { navigate } from "../components/Shell";
import { AnalysisTable } from "../components/Tables";
import { Empty, Loading, Notice, Panel, useApi } from "../components/ui";
import { actionLabel, date, number } from "../format";
import type { Overview } from "../types";
import { useAuth } from "../auth";

export function Dashboard({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  const { data, loading, error, reload } = useApi<Overview>(
    "/v1/admin/overview",
    refresh,
  );
  const [selected, setSelected] = useState("");
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>داشبورد</h1>
          <p>نمای کلی فعالیت‌های لیزانا</p>
        </div>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <>
          <Notice>{error}</Notice>
          <button className="button button-outline" onClick={reload}>
            تلاش دوباره
          </button>
        </>
      ) : (
        data && (
          <>
            <div className="dashboard-overview">
              <section className="welcome-card">
                <h2>{admin?.displayName || 'مدیر لیزانا'}، خوش آمدید</h2>
                <p>کاربران، درخواست‌های آنالیز و گزارش‌های ثبت‌شده را از اینجا مدیریت کنید.</p>
                <a className="text-button" href="#analyses">مشاهده درخواست‌ها <ArrowLeft size={15} /></a>
              </section>
              {([
                { id: 'users', title: 'کاربران', icon: Users },
                { id: 'analyses', title: 'درخواست‌های آنالیز', icon: ClipboardList },
              ] as const).map(({ id, title, icon: Icon }) => <button key={id} className="metric-card" onClick={() => navigate(id)}>
                <span className="metric-heading"><span>{title}</span><Icon size={20} strokeWidth={1.6} /></span>
                <strong>{number(data.counts[id])}</strong>
              </button>)}
            </div>
            <div className="metric-grid">
              {(
                [
                  { id: "reports", title: "گزارشات", path: 'reports', icon: FileChartColumn },
                  { id: "photos", title: "عکس‌ها", path: 'photos', icon: Image },
                  { id: "completedAnalyses", title: "تکمیل‌شده", path: 'analyses', icon: CheckCircle2 },
                  { id: "pendingAnalyses", title: "در انتظار عکس", path: 'analyses', icon: Clock3 },
                ] as const
              ).map((stat) => (
                <button key={stat.id} className="metric-card" onClick={() => navigate(stat.path)}>
                  <span className="metric-heading"><span>{stat.title}</span><span className="metric-icon"><stat.icon size={18} strokeWidth={1.6} /></span></span>
                  <strong>{number(data.counts[stat.id])}</strong>
                </button>
              ))}
            </div>
            <div className="charts-row">
              <RequestChart counts={data.counts} />
              <ActivityChart series={data.series} />
            </div>
            <Panel
              title="آخرین درخواست‌های آنالیز"
              action={
                <a className="text-button" href="#analyses">
                  مشاهده همه
                  <ArrowLeft size={16} />
                </a>
              }
              className="requests-panel"
            >
              <AnalysisTable
                items={data.recentAnalyses}
                onDetail={setSelected}
              />
            </Panel>
            <Panel
              title="آخرین رویدادها"
              action={
                <a className="text-button" href="#audit">
                  مشاهده همه
                  <ArrowLeft size={16} />
                </a>
              }
              className="recent-events"
            >
              {data.recentActivity.length ? (
                data.recentActivity.slice(0, 3).map((event) => (
                  <div className="event-row" key={event.id}>
                    <i />
                    <strong>{actionLabel[event.action] || event.action}</strong>
                    <time>{date(event.createdAt, true)}</time>
                  </div>
                ))
              ) : (
                <Empty title="هنوز رویدادی ثبت نشده است" />
              )}
            </Panel>
          </>
        )
      )}
      {selected && (
        <RecordDetail
          entity="analyses"
          id={selected}
          onClose={() => setSelected("")}
        />
      )}
    </>
  );
}
