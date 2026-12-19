import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  LoaderCircle,
  Search,
  X,
} from "lucide-react";
import { adminDataChangedEvent, ApiError, request } from "../api";
import { useAuth } from "../auth";
import { number, statusLabel } from "../format";

export function useApi<T>(path: string, refresh = 0) {
  const { token, invalidate } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    window.addEventListener(adminDataChangedEvent, reload);
    return () => window.removeEventListener(adminDataChangedEvent, reload);
  }, [reload]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    request<T>(path, { token, signal: controller.signal })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        if (e instanceof ApiError && [401, 403].includes(e.status)) {
          invalidate();
          return;
        }
        setError(e instanceof Error ? e.message : "دریافت اطلاعات انجام نشد.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [path, token, invalidate, refresh, revision]);
  return { data, error, loading, reload };
}

export function usePageBounds(data: { total: number; pageSize: number } | null, page: number, setPage: (page: number) => void) {
  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
    if (page > lastPage) setPage(lastPage);
  }, [data, page, setPage]);
}

export function useSearch() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  return { search, setSearch, query };
}

export function Loading({
  label = "در حال دریافت اطلاعات…",
}: {
  label?: string;
}) {
  return (
    <div className="loading" role="status">
      <LoaderCircle size={22} className="spin" />
      <span>{label}</span>
    </div>
  );
}

export function Notice({
  children,
  success = false,
}: PropsWithChildren<{ success?: boolean }>) {
  return (
    <div
      className={"notice " + (success ? "notice-success" : "")}
      role={success ? "status" : "alert"}
    >
      <AlertCircle size={17} />
      <span>{children}</span>
    </div>
  );
}

export function Empty({
  title = "هنوز اطلاعاتی ثبت نشده است",
  description,
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="empty">
      <FileSearch size={30} strokeWidth={1.4} />
      <strong>{title}</strong>
      {description && <span>{description}</span>}
    </div>
  );
}

export function Status({ value }: { value: string }) {
  return (
    <span className={"status status-" + value}>
      <i />
      {statusLabel[value] || value}
    </span>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder = "جستجو بر اساس نام یا شماره موبایل",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="search-box">
      <Search size={17} />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        maxLength={100}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function Pagination({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pagination">
      <span role="status">
        {total
          ? `${number((page - 1) * pageSize + 1)} تا ${number(Math.min(page * pageSize, total))} از ${number(total)} مورد`
          : "۰ مورد"}
      </span>
      <div>
        <button
          className="icon-button"
          aria-label="صفحه قبل"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronRight size={17} />
        </button>
        <span>
          صفحه {number(page)} از {number(pages)}
        </span>
        <button
          className="icon-button"
          aria-label="صفحه بعد"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          <ChevronLeft size={17} />
        </button>
      </div>
    </div>
  );
}

export function DetailButton({ onClick, label }: { onClick: () => void; label?: string }) {
  return (
    <button className="text-button detail-button" type="button" aria-label={label} onClick={onClick}>
      جزئیات
      <ArrowLeft size={15} />
    </button>
  );
}

const modalStack: HTMLDivElement[] = [];
let previousBodyOverflow = "";

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: PropsWithChildren<{ title: string; onClose: () => void; wide?: boolean }>) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    if (!modalStack.length) previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = ref.current!;
    modalStack.push(dialog);
    (dialog.querySelector<HTMLElement>("[data-dialog-initial-focus]") ?? dialog.querySelector("button"))?.focus();
    function onKey(e: KeyboardEvent) {
      if (modalStack.at(-1) !== dialog) return;
      if (e.key === "Escape") closeRef.current();
      if (e.key !== "Tab") return;
      const all = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]',
        ),
      ];
      const first = all[0],
        last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      const index = modalStack.indexOf(dialog);
      if (index >= 0) modalStack.splice(index, 1);
      if (!modalStack.length) document.body.style.overflow = previousBodyOverflow;
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, []);
  return createPortal(
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={"modal " + (wide ? "modal-wide" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-heading">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="بستن" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>, document.body,
  );
}

export function Panel({
  title,
  action,
  children,
  className = "",
}: PropsWithChildren<{
  title: string;
  action?: ReactNode;
  className?: string;
}>) {
  return (
    <section className={"panel " + className}>
      <div className="panel-heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
