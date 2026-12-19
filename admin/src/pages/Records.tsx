import { Download, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { RecordDetail, UserDetail } from "../components/Details";
import { AnalysisTable, ReportTable, UserTable } from "../components/Tables";
import {
  Loading,
  Notice,
  Pagination,
  SearchBox,
  useApi,
  usePageBounds,
  useSearch,
} from "../components/ui";
import { date, digits, kindLabel, statusLabel } from "../format";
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
      ? ["تعداد آنالیز", "تعداد گزارش"]
      : ["نوع", entity === "analyses" ? "وضعیت" : "خلاصه"]),
  ];
  const body = rows.map((row) => [
    row.displayName || "کاربر لیزانا",
    row.phone,
    date(row.createdAt),
    ...("analysisCount" in row
      ? [row.analysisCount, row.reportCount]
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
  const { search, setSearch, query } = useSearch();
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  useEffect(() => {
    setPage(1);
  }, [query, kind, status]);
  const params = new URLSearchParams({ page: String(page), pageSize: "15" });
  if (query) params.set("q", digits(query).replace(/^09/, "+989"));
  if (kind) params.set("type", kind);
  if (status) params.set("status", status);
  const { data, error, loading, reload } = useApi<
    PageData<User | Analysis | Report>
  >("/v1/admin/" + entity + "?" + params, refresh);
  usePageBounds(data, page, setPage);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{titles[entity]}</h1>
          <p>{descriptions[entity]}</p>
        </div>
        <button
          className="button button-outline"
          disabled={!data?.items.length || loading}
          onClick={() => data && saveCsv(entity, data.items)}
        >
          <Download size={16} />
          خروجی این صفحه
        </button>
      </div>
      <section className="panel records-panel">
        <div className="table-toolbar">
          <SearchBox value={search} onChange={setSearch} />
          <div className="filter-controls">
            {entity !== "users" && (
              <>
                <SlidersHorizontal size={16} />
                <select
                  aria-label="نوع آنالیز"
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  <option value="">همهٔ آنالیزها</option>
                  <option value="skin">پوست</option>
                  <option value="hair">مو و پوست سر</option>
                </select>
              </>
            )}
            {entity === "analyses" && (
              <select
                aria-label="وضعیت درخواست"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">همهٔ وضعیت‌ها</option>
                <option value="uploading">در انتظار عکس</option>
                <option value="completed">تکمیل‌شده</option>
              </select>
            )}
          </div>
        </div>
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
              {entity === "users" ? (
                <UserTable
                  items={data.items as User[]}
                  onDetail={setSelected}
                />
              ) : entity === "analyses" ? (
                <AnalysisTable
                  items={data.items as Analysis[]}
                  onDetail={setSelected}
                />
              ) : (
                <ReportTable
                  items={data.items as Report[]}
                  onDetail={setSelected}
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
      {selected &&
        (entity === "users" ? (
          <UserDetail id={selected} onClose={() => setSelected("")} />
        ) : (
          <RecordDetail
            entity={entity}
            id={selected}
            onClose={() => setSelected("")}
          />
        ))}
    </>
  );
}
