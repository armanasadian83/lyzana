import { Activity, CalendarDays, FileChartColumn, ScanFace, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { kindLabel, localPhone } from "../format";
import type { Analysis, Report, TrashEntityType } from "../types";
import { ListDate, SelectionCell, SelectionHeading, SortHeading, type useListControls, type usePageSelection } from "./ListControls";
import { TrashAction } from "./TrashAction";
import { DetailButton, Empty, Status } from "./ui";

export function Person({ name, phone }: { name: string | null | undefined; phone: string | undefined }) {
  return <div className="person">
    <span className="person-icon"><UserRound size={17} strokeWidth={1.6} aria-hidden="true" /></span>
    <div><strong>{name || "کاربر لیزانا"}</strong>{phone && <span className="phone-number" dir="ltr">{localPhone(phone)}</span>}</div>
  </div>;
}

type Entry = Analysis | Report;
type TableProps<T extends Entry> = {
  items: T[];
  onDetail: (id: string) => void;
  controls?: ReturnType<typeof useListControls>;
  selection?: ReturnType<typeof usePageSelection>;
};
type Column<T> = { title: string; key: string; icon: LucideIcon; render: (item: T) => ReactNode };

const typeBadge = (kind: Analysis["kind"]) => {
  const Icon = kind === "skin" ? ScanFace : Sparkles;
  return <span className="list-chip"><Icon size={15} strokeWidth={1.75} aria-hidden="true" />{kindLabel(kind)}</span>;
};

function RecordsTable<T extends Entry>({ items, onDetail, controls, selection, entity, caption, empty, columns }:
  TableProps<T> & { entity: TrashEntityType; caption: string; empty: string; columns: Column<T>[] }) {
  return <div className="table-scroll" role="region" aria-label={caption} tabIndex={0}>
    <table className="data-table">
      <caption className="sr-only">{caption}</caption>
      <thead><tr>
        {selection && <SelectionHeading selection={selection} />}
        <SortHeading title="کاربر" sortKey="name" icon={UserRound} controls={controls} />
        {columns.map(({ title, key, icon }) => <SortHeading key={key} title={title} sortKey={key} icon={icon} controls={controls} />)}
        <th scope="col">عملیات</th>
      </tr></thead>
      <tbody>{items.map((item) => {
        const label = item.displayName || localPhone(item.phone);
        return <tr key={item.id} data-selected={selection?.selected.has(item.id) || undefined}>
          {selection && <SelectionCell selection={selection} id={item.id} label={label} />}
          <th className="row-title" scope="row"><Person name={item.displayName} phone={item.phone} /></th>
          {columns.map(({ key, render }) => <td key={key}>{render(item)}</td>)}
          <td><div className="row-actions">
            <DetailButton onClick={() => onDetail(item.id)} label={`جزئیات ${label}`} />
            <TrashAction type={entity} id={item.id} label={label} />
          </div></td>
        </tr>;
      })}</tbody>
    </table>
    {!items.length && <Empty title={empty} description={controls ? "جستجو یا فیلترها را تغییر دهید." : undefined} />}
  </div>;
}

const analysisColumns: Column<Analysis>[] = [
  { title: "نوع آنالیز", key: "type", icon: ScanFace, render: (item) => typeBadge(item.kind) },
  { title: "تاریخ ثبت", key: "date", icon: CalendarDays, render: (item) => <ListDate value={item.createdAt} /> },
  { title: "وضعیت", key: "status", icon: Activity, render: (item) => <Status value={item.status} /> },
];

const reportColumns: Column<Report>[] = [
  { title: "نوع گزارش", key: "type", icon: ScanFace, render: (item) => typeBadge(item.kind) },
  { title: "تاریخ گزارش", key: "date", icon: CalendarDays, render: (item) => <ListDate value={item.createdAt} /> },
  { title: "محتوا", key: "source", icon: FileChartColumn, render: (item) => <span className="prototype-label">{item.source === "prototype" ? "گزارش آزمایشی" : item.source}</span> },
];

export function AnalysisTable(props: TableProps<Analysis>) {
  return <RecordsTable {...props} columns={analysisColumns} entity="analysis" caption="درخواست‌های آنالیز" empty="درخواستی پیدا نشد" />;
}

export function ReportTable(props: TableProps<Report>) {
  return <RecordsTable {...props} columns={reportColumns} entity="report" caption="گزارشات" empty="گزارشی پیدا نشد" />;
}
