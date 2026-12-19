import { ArrowDown, ArrowDownUp, ArrowUp, CalendarDays, RotateCcw, SlidersHorizontal, Trash2, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, notifyAdminDataChanged, trashApi } from "../api";
import { useAuth } from "../auth";
import { date, number } from "../format";
import type { TrashEntityType } from "../types";
import { Modal, Notice, SearchBox, useSearch } from "./ui";

type Direction = "asc" | "desc";
type Option = { value: string; label: string };

export function dateBounds(from: string, to: string) {
  const start = from ? new Date(`${from}T00:00:00`) : null;
  const end = to ? new Date(`${to}T00:00:00`) : null;
  if ((start && !Number.isFinite(+start)) || (end && !Number.isFinite(+end)) || (start && end && start > end)) {
    return { from: undefined, to: undefined, invalid: true };
  }
  if (end) end.setDate(end.getDate() + 1);
  return { from: start?.toISOString(), to: end?.toISOString(), invalid: false };
}

export function useListControls(pageSize = 15, defaultSortKey = "date") {
  const { search, setSearch, query } = useSearch();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, updateSort] = useState<{ key: string; direction: Direction }>({ key: defaultSortKey, direction: "desc" });
  const sortFocus = useRef<string | null>(null);
  const bounds = dateBounds(from, to);
  const key = JSON.stringify([query, from, to, sort]);
  const [pagination, setPagination] = useState({ key, page: 1 });
  const page = pagination.key === key ? pagination.page : 1;
  const setPage = useCallback((page: number) => setPagination({ key, page }), [key]);
  useEffect(() => {
    setPagination((previous) => previous.key === key ? previous : { key, page: 1 });
  }, [key]);
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sort: sort.key, dir: sort.direction });
  if (query) params.set("q", query);
  if (bounds.from) params.set("from", bounds.from);
  if (bounds.to) params.set("to", bounds.to);

  function setSort(key: string, direction?: Direction) {
    updateSort((current) => ({
      key,
      direction: direction ?? (current.key === key ? (current.direction === "asc" ? "desc" : "asc") : key === "date" || key === defaultSortKey ? "desc" : "asc"),
    }));
  }

  function reset() {
    setSearch(""); setFrom(""); setTo(""); setSort(defaultSortKey, "desc"); setPage(1);
  }

  return { page, pageSize, setPage, search, setSearch, query, from, setFrom, to, setTo, bounds, rangeError: bounds.invalid, sort, setSort, sortFocus, params, reset };
}

type Controls = ReturnType<typeof useListControls>;

export function ListToolbar({ controls, placeholder, onReset, children, dateLabel }: {
  controls: Controls; placeholder?: string; onReset?: () => void; children?: ReactNode; dateLabel?: string;
}) {
  return <div className="list-toolbar" role="search" aria-label="جستجو و فیلتر این فهرست">
    <div className="list-toolbar-top">
      <SearchBox value={controls.search} onChange={controls.setSearch} placeholder={placeholder} />
      <button type="button" className="button button-outline list-reset" onClick={() => { controls.reset(); onReset?.(); }}>
        <RotateCcw size={15} aria-hidden="true" /> پاک کردن فیلترها
      </button>
    </div>
    <div className="list-filters">
      {children}
      <div className="list-date-range" role="group" aria-label={dateLabel ? `بازهٔ تاریخ ${dateLabel}` : "بازهٔ تاریخ"}>
        <CalendarDays size={17} aria-hidden="true" />
        <label className="list-field"><span>{dateLabel ? `از تاریخ ${dateLabel}` : "از تاریخ"}</span><input aria-invalid={controls.rangeError || undefined} type="date" value={controls.from} onChange={(e) => controls.setFrom(e.target.value)} /></label>
        <label className="list-field"><span>{dateLabel ? `تا تاریخ ${dateLabel}` : "تا تاریخ"}</span><input aria-invalid={controls.rangeError || undefined} type="date" value={controls.to} onChange={(e) => controls.setTo(e.target.value)} /></label>
      </div>
    </div>
    {controls.rangeError && <Notice>تاریخ شروع باید پیش از تاریخ پایان یا برابر با آن باشد.</Notice>}
  </div>;
}

export function ListFilter({ label, value, options, onChange, icon: Icon = SlidersHorizontal }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void; icon?: LucideIcon;
}) {
  return <label className="list-field list-select"><span><Icon size={14} aria-hidden="true" />{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>;
}

export function ListSort({ controls, options }: { controls: Controls; options: Option[] }) {
  const ascending = controls.sort.direction === "asc";
  const Arrow = ascending ? ArrowUp : ArrowDown;
  return <div className="list-sort">
    <ListFilter label="مرتب‌سازی" value={controls.sort.key} onChange={(key) => controls.setSort(key)} options={options} icon={ArrowDownUp} />
    <button className="icon-button" type="button" onClick={() => controls.setSort(controls.sort.key)} aria-label={ascending ? "تغییر به ترتیب نزولی" : "تغییر به ترتیب صعودی"} title={ascending ? "صعودی" : "نزولی"}><Arrow size={16} aria-hidden="true" /></button>
  </div>;
}

export function SortHeading({ title, sortKey, controls, icon: Icon }: {
  title: string; sortKey: string; controls?: Controls; icon?: LucideIcon;
}) {
  const button = useRef<HTMLButtonElement | null>(null);
  const sortFocus = controls?.sortFocus;
  const attachButton = useCallback((element: HTMLButtonElement | null) => {
    if (sortFocus) {
      if (!element && button.current === document.activeElement) sortFocus.current = sortKey;
      if (element && sortFocus.current === sortKey) {
        sortFocus.current = null;
        if (document.activeElement === document.body) element.focus();
      }
    }
    button.current = element;
  }, [sortFocus, sortKey]);
  const active = controls?.sort.key === sortKey;
  const ascending = controls?.sort.direction === "asc";
  const DirectionIcon = active ? (ascending ? ArrowUp : ArrowDown) : ArrowDownUp;
  return <th scope="col" aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}>
    {controls ? <button ref={attachButton} className="sort-heading" type="button" onClick={() => controls.setSort(sortKey)}>
      {Icon && <Icon size={15} aria-hidden="true" />}<span>{title}</span><DirectionIcon className="sort-direction" size={13} aria-hidden="true" />
    </button> : <span className="sort-heading">{Icon && <Icon size={15} aria-hidden="true" />}{title}</span>}
  </th>;
}

export function ListDate({ value }: { value?: string | null }) {
  return value && Number.isFinite(Date.parse(value))
    ? <time className="list-date" dateTime={value}><CalendarDays size={14} aria-hidden="true" />{date(value, true)}</time>
    : <span className="muted">—</span>;
}

export function usePageSelection<T extends { id: string }>(items: readonly T[], scope: string, canSelect?: (item: T) => boolean) {
  const [state, setState] = useState({ scope, ids: new Set<string>() });
  useEffect(() => {
    setState((previous) => previous.scope === scope ? previous : { scope, ids: new Set() });
  }, [scope]);
  const available = items.filter((item) => !canSelect || canSelect(item)).map((item) => item.id);
  const ids = state.scope === scope ? available.filter((id) => state.ids.has(id)) : [];
  const selected = new Set(ids);
  const all = available.length > 0 && available.length === ids.length;
  const some = ids.length > 0 && !all;
  const clear = () => setState({ scope, ids: new Set() });
  function toggle(id: string) {
    if (!available.includes(id)) return;
    setState((previous) => {
      const next = new Set(previous.scope === scope ? previous.ids : []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { scope, ids: next };
    });
  }
  const toggleAll = () => setState({ scope, ids: new Set(all ? [] : available) });
  return { available, ids, selected, all, some, clear, toggle, toggleAll };
}

type Selection = ReturnType<typeof usePageSelection>;

export function SelectionCheckbox({ selection, id, label }: { selection: Selection; id?: string; label: string }) {
  const checkbox = useRef<HTMLInputElement>(null);
  useEffect(() => { if (checkbox.current) checkbox.current.indeterminate = id === undefined && selection.some; }, [id, selection.some]);
  const isHeader = id === undefined;
  return <input className="list-checkbox" ref={checkbox} type="checkbox" aria-label={label}
    disabled={isHeader ? !selection.available.length : !selection.available.includes(id)}
    checked={isHeader ? selection.all : selection.selected.has(id)}
    onChange={() => isHeader ? selection.toggleAll() : selection.toggle(id)} />;
}

export function SelectionHeading({ selection }: { selection: Selection }) {
  return <th className="selection-column" scope="col"><SelectionCheckbox selection={selection} label="انتخاب همهٔ موارد این صفحه" /></th>;
}

export function SelectionCell({ selection, id, label }: { selection: Selection; id: string; label: string }) {
  return <td className="selection-column"><SelectionCheckbox selection={selection} id={id} label={`انتخاب ${label}`} /></td>;
}

export function BulkActions({ selection, type }: { selection: Selection; type: TrashEntityType | "restore" }) {
  const { admin, token, invalidate } = useAuth();
  const [targets, setTargets] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const running = useRef(false);
  if (admin?.role !== "owner") return null;
  const restoring = type === "restore";
  const Icon = restoring ? RotateCcw : Trash2;
  const label = restoring ? "بازیابی انتخاب‌شده‌ها" : "انتقال انتخاب‌شده‌ها به سطل زباله";

  async function submit() {
    if (running.current || !targets.length) return;
    running.current = true;
    setPending(true);
    let completed = 0;
    let failure = "";
    try {
      for (const id of targets) {
        try {
          if (type === "restore") await trashApi.restore(token, id);
          else await trashApi.move(token, type, id);
          completed++;
        } catch (error) {
          failure ||= error instanceof Error ? error.message : "انجام عملیات ممکن نبود.";
          if (error instanceof ApiError && error.status === 401) { invalidate(); break; }
          if (error instanceof ApiError && (error.status === 0 || error.status === 403)) break;
        }
      }
      setResult({
        success: completed === targets.length,
        message: completed === targets.length
          ? `${number(completed)} مورد ${restoring ? "بازیابی شد" : "به سطل زباله منتقل شد"}.`
          : `${number(completed)} از ${number(targets.length)} مورد انجام شد. ${failure}`,
      });
      if (completed) selection.clear();
      setTargets([]);
      // Refresh even after an uncertain network response; the server may have applied the action.
      notifyAdminDataChanged();
    } finally { running.current = false; setPending(false); }
  }

  return <>
    {result && <div className="bulk-result"><Notice success={result.success}>{result.message}</Notice></div>}
    {selection.ids.length > 0 && <div className="bulk-bar">
      <strong role="status">{number(selection.ids.length)} مورد از این صفحه انتخاب شد</strong>
      <button className={`button ${restoring ? "button-primary" : "button-outline"}`} type="button" onClick={() => { setResult(null); setTargets([...selection.ids]); }}><Icon size={16} aria-hidden="true" />{label}</button>
      <button className="icon-button" type="button" aria-label="پاک کردن انتخاب‌ها" title="پاک کردن انتخاب‌ها" onClick={selection.clear}><X size={15} aria-hidden="true" /></button>
    </div>}
    {targets.length > 0 && <Modal title={label} onClose={() => { if (!pending) setTargets([]); }}>
      <div className="form-stack danger-confirm">
        <p>{number(targets.length)} مورد {restoring ? "به فهرست فعال بازگردد؟" : "به سطل زباله منتقل شود؟"}</p>
        {!restoring && <p className="muted">موارد منتقل‌شده از بخش‌های فعال پنهان می‌شوند و امکان بازیابی آن‌ها وجود دارد.</p>}
        <div className="form-actions">
          <button type="button" className={`button ${restoring ? "button-primary" : "button-danger"}`} disabled={pending} onClick={() => void submit()}><Icon size={16} aria-hidden="true" />{pending ? "در حال انجام…" : label}</button>
          <button className="button button-outline" type="button" disabled={pending} onClick={() => setTargets([])}>انصراف</button>
        </div>
      </div>
    </Modal>}
  </>;
}
