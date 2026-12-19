import { ClipboardList, Download, FileChartColumn, ScanFace, Users } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../auth";
import { RecordDetail } from "../components/Details";
import { BulkActions, ListFilter, ListSort, ListToolbar, useListControls, usePageSelection } from "../components/ListControls";
import { AnalysisTable, ReportTable } from "../components/Tables";
import { UserGrid } from "../components/UserGrid";
import {
  Loading,
  Notice,
  Pagination,
  useApi,
  usePageBounds,
} from "../components/ui";
import { date, kindLabel, number, statusLabel } from "../format";
import type { Analysis, PageData, Report, User } from "../types";

type Entity = "users" | "analyses" | "reports";
const titles: Record<Entity, string> = {
  users: "کاربران",
  analyses: "درخواست‌های آنالیز",
  reports: "گزارشات",
};
const descriptions: Record<Entity, string> = {
  users: "حساب‌های ثبت‌شده و سابقهٔ فعالیت کاربران",
  analyses: "پیگیری درخواست‌ها و مراحل ثبت عکس",
  reports: "گزارش‌های ثبت‌شدهٔ پوست و مو",
};
const icons = { users: Users, analyses: ClipboardList, reports: FileChartColumn };
const trashTypes = { users: "user", analyses: "analysis", reports: "report" } as const;
const kindOptions = [
  { value: "", label: "همهٔ آنالیزها" }, { value: "skin", label: "پوست" }, { value: "hair", label: "مو و پوست سر" },
];
const statusOptions = [
  { value: "", label: "همهٔ وضعیت‌ها" },
  { value: "uploading", label: "در انتظار عکس" },
  { value: "completed", label: statusLabel.completed },
];
const userSortOptions = [
  { value: "firstSignIn", label: "اولین ورود ثبت‌شده" },
  { value: "name", label: "نام و نام خانوادگی" },
  { value: "date", label: "تاریخ عضویت" },
  { value: "analyses", label: "تعداد آنالیز" },
  { value: "reports", label: "تعداد گزارش" },
];

function saveCsv(entity: Entity, rows: (User | Analysis | Report)[]) {
  const cell = (value: unknown) =>
    '"' +
    String(value ?? "")
      .replace(/^[\s]*[=+@-]/, "'$&")
      .replace(/"/g, '""') +
    '"';
  const header = [
    "نام",
    "شماره موبایل",
    "تاریخ ثبت",
    ...(entity === "users"
      ? ["اولین ورود ثبت‌شده", "تعداد آنالیز", "تعداد گزارش"]
      : ["نوع", entity === "analyses" ? "وضعیت" : "خلاصه"]),
  ];
  const body = rows.map((row) => [
    row.displayName || "کاربر لیزانا",
    row.phone,
    date(row.createdAt, true),
    ...("analysisCount" in row
      ? [row.firstSignedInAt ? date(row.firstSignedInAt, true) : "", row.analysisCount, row.reportCount]
      : [
          kindLabel(row.kind),
          "status" in row ? statusLabel[row.status] || row.status : row.summary,
        ]),
  ]);
  const blob = new Blob(
    [
      "\uFEFF" +
        [header, ...body].map((line) => line.map(cell).join(",")).join("\r\n"),
    ],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `lyzana-${entity}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Records({
  entity,
  refresh,
}: {
  entity: Entity;
  refresh: number;
}) {
  const { admin } = useAuth();
  const users = entity === "users";
  const controls = useListControls(users ? 16 : 15, users ? "firstSignIn" : "date");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState("");
  const { params, page, setPage } = controls;
  if (users) params.set("dateField", "firstSignIn");
  if (kind) params.set("type", kind);
  if (status) params.set("status", status);
  const path = "/v1/admin/" + entity + "?" + params;
  const { data, error, loading, reload } = useApi<
    PageData<User | Analysis | Report>
  >(path, refresh);
  usePageBounds(data, page, setPage);
  const selection = usePageSelection(data?.items ?? [], path, (item) => entity !== "users" || item.id !== admin?.id);
  const owner = admin?.role === "owner";
  const HeadingIcon = icons[entity];
  const exportRows = data?.items.filter((item) => !selection.ids.length || selection.selected.has(item.id)) ?? [];
  const canExport = !controls.rangeError && !loading && exportRows.length > 0;
  const tableProps = { onDetail: setSelected, controls, selection: owner ? selection : undefined };
  return (
    <>
      <div className="page-heading">
        <div className="page-title">
          <span className="page-title-icon"><HeadingIcon size={22} strokeWidth={1.7} aria-hidden="true" /></span>
          <div><h1>{titles[entity]}</h1><p>{descriptions[entity]}</p></div>
        </div>
        <button
          type="button"
          className="button button-outline"
          disabled={!canExport}
          onClick={() => saveCsv(entity, exportRows)}
        >
          <Download size={16} aria-hidden="true" />
          {selection.ids.length ? `خروجی ${number(selection.ids.length)} مورد` : "خروجی این صفحه"}
        </button>
      </div>
      <section className="panel records-panel" aria-label={titles[entity]}>
        <ListToolbar controls={controls} dateLabel={users ? "اولین ورود" : undefined} placeholder={entity === "reports" ? "جستجو بر اساس کاربر، شماره، شناسه یا متن گزارش" : undefined} onReset={() => { setKind(""); setStatus(""); }}>
          {users && <ListSort controls={controls} options={userSortOptions} />}
          {entity !== "users" && <ListFilter label="نوع آنالیز" icon={ScanFace} options={kindOptions} value={kind} onChange={(value) => { setKind(value); setPage(1); }} />}
          {entity === "analyses" && <ListFilter label="وضعیت درخواست" options={statusOptions} value={status} onChange={(value) => { setStatus(value); setPage(1); }} />}
        </ListToolbar>
        {owner && !controls.rangeError && <BulkActions selection={selection} type={trashTypes[entity]} />}
        {controls.rangeError ? null : loading ? (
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
              {users ? (
                <UserGrid
                  items={data.items as User[]}
                  selection={tableProps.selection}
                />
              ) : entity === "analyses" ? (
                <AnalysisTable
                  items={data.items as Analysis[]}
                  {...tableProps}
                />
              ) : (
                <ReportTable
                  items={data.items as Report[]}
                  {...tableProps}
                />
              )}
              <Pagination
                page={data.page}
                total={data.total}
                pageSize={data.pageSize}
                onChange={setPage}
              />
            </>
          )
        )}
      </section>
      {selected && entity !== "users" && <RecordDetail entity={entity} id={selected} onClose={() => setSelected("")} />}
    </>
  );
}
