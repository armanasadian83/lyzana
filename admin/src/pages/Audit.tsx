import { useState } from "react";
import { Activity, CalendarDays, UserRound } from "lucide-react";
import { Empty, Loading, Notice, Pagination, useApi, usePageBounds } from "../components/ui";
import { TrashAction } from "../components/TrashAction";
import { useAuth } from "../auth";
import { actionLabel, localPhone } from "../format";
import type { Audit as Event, PageData } from "../types";
import {
  BulkActions, ListDate, ListFilter, ListToolbar, SelectionCell, SelectionHeading,
  SortHeading, useListControls, usePageSelection,
} from "../components/ListControls";

export function Audit({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  const owner = admin?.role === "owner";
  const controls = useListControls(20);
  const [action, setAction] = useState("");
  const params = new URLSearchParams(controls.params);
  if (action) params.set("action", action);
  const { data, loading, error, reload } = useApi<PageData<Event>>(
    `/v1/admin/audit?${params}`,
    refresh,
  );
  usePageBounds(data, controls.page, controls.setPage);
  const selection = usePageSelection(data?.items ?? [], `${params}|${controls.search}|${controls.from}|${controls.to}`, () => owner);
  return (
    <>
      <div className="page-heading">
        <div className="page-title"><span className="page-title-icon"><Activity size={22} strokeWidth={1.7} aria-hidden="true" /></span>
          <div><h1>رویدادها</h1><p>سابقهٔ تغییرات ادمین‌ها و تنظیمات برنامه</p></div></div>
      </div>
      <section className="panel records-panel">
        <ListToolbar controls={controls} placeholder="جستجو بر اساس نام یا شماره انجام‌دهنده" onReset={() => setAction("")}>
          <ListFilter label="نوع رویداد" value={action} onChange={(value) => { setAction(value); controls.setPage(1); selection.clear(); }} options={[{ value: "", label: "همهٔ رویدادها" }, ...Object.entries(actionLabel).filter(([value]) => owner || !value.startsWith("bom.")).map(([value, label]) => ({ value, label }))]} />
        </ListToolbar>
        {owner && !controls.rangeError && <BulkActions selection={selection} type="audit" />}
        {!controls.rangeError && (loading ? (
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
              <div className="table-scroll" role="region" aria-label="فهرست رویدادها" tabIndex={0}>
                <table className="data-table">
                  <caption className="sr-only">فهرست رویدادها</caption>
                  <thead>
                    <tr>
                      {owner && <SelectionHeading selection={selection} />}
                      <SortHeading title="رویداد" sortKey="action" controls={controls} icon={Activity} />
                      <SortHeading title="انجام‌دهنده" sortKey="name" controls={controls} icon={UserRound} />
                      <SortHeading title="تاریخ و ساعت" sortKey="date" controls={controls} icon={CalendarDays} />
                      {admin?.role === "owner" && <th><span className="sr-only">عملیات</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((event) => (
                      <tr key={event.id} data-selected={owner && selection.selected.has(event.id) || undefined}>
                        {owner && <SelectionCell selection={selection} id={event.id} label={`${actionLabel[event.action] || "رویداد مدیریتی"}، ${event.actorName || (event.actorPhone ? localPhone(event.actorPhone) : "راه‌اندازی پنل")}`} />}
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
                        <td><ListDate value={event.createdAt} /></td>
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
                page={data.page}
                total={data.total}
                pageSize={data.pageSize}
                onChange={controls.setPage}
              />
            </>
          )
        ))}
      </section>
    </>
  );
}
