import { useState } from "react";
import { Activity } from "lucide-react";
import { Empty, Loading, Notice, Pagination, useApi, usePageBounds } from "../components/ui";
import { TrashAction } from "../components/TrashAction";
import { useAuth } from "../auth";
import { actionLabel, date, localPhone } from "../format";
import type { Audit as Event, PageData } from "../types";

export function Audit({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useApi<PageData<Event>>(
    `/v1/admin/audit?page=${page}&pageSize=20`,
    refresh,
  );
  usePageBounds(data, page, setPage);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>رویدادها</h1>
          <p>سابقهٔ تغییرات ادمین‌ها و تنظیمات برنامه</p>
        </div>
      </div>
      <section className="panel">
        {loading ? (
          <Loading />
        ) : error ? (
          <div className="panel-error">
            <Notice>{error}</Notice>
            <button className="button button-outline" onClick={reload}>
              تلاش دوباره
            </button>
          </div>
        ) : (
          data && (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>رویداد</th>
                      <th>انجام‌دهنده</th>
                      <th>تاریخ و ساعت</th>
                      {admin?.role === "owner" && <th><span className="sr-only">عملیات</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((event) => (
                      <tr key={event.id}>
                        <td>
                          <span className="audit-action">
                            <Activity size={16} />
                            {actionLabel[event.action] || "رویداد مدیریتی"}
                          </span>
                        </td>
                        <td>
                          {event.actorName ||
                            (event.actorPhone
                              ? localPhone(event.actorPhone)
                              : "راه‌اندازی پنل")}
                        </td>
                        <td className="muted">{date(event.createdAt, true)}</td>
                        {admin?.role === "owner" && <td><TrashAction type="audit" id={event.id} label={actionLabel[event.action] || "رویداد مدیریتی"} /></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!data.items.length && (
                  <Empty title="هنوز رویدادی ثبت نشده است" />
                )}
              </div>
              <Pagination
                page={page}
                total={data.total}
                pageSize={data.pageSize}
                onChange={setPage}
              />
            </>
          )
        )}
      </section>
    </>
  );
}
