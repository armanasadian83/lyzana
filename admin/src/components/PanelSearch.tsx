import { ChevronLeft, LoaderCircle, Search, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError, request } from "../api";
import { useAuth } from "../auth";
import { actionLabel, areaLabel, date, digits, kindLabel, localPhone, number, roleLabel, statusLabel } from "../format";
import type { Admin, Analysis, Audit, PageData, Photo, Report, Section, TrashItem, User } from "../types";
import { RecordDetail } from "./Details";
import { ListDate } from "./ListControls";
import { trashTypeLabel } from "./TrashAction";
import { Modal, Notice } from "./ui";
import "./PanelSearch.css";

type SectionLink = { id: Section; title: string; icon: LucideIcon };
type Detail = { kind: "record"; entity: "analyses" | "reports"; id: string };
type Destination = Detail | { kind: "user"; id: string } | { kind: "section"; section: Section };
type Hit = { id: string; title: string; note?: string; timestamp?: string | null; destination: Destination };
type SearchRows = { users: User; analyses: Analysis; reports: Report; photos: Photo; audit: Audit; trash: TrashItem };
type SearchSection = keyof SearchRows | "admins";
type Group = { hits: Hit[]; total: number };
type SearchState = {
  key: string;
  pending: number;
  groups: Partial<Record<SearchSection, Group>>;
  failed: SearchSection[];
};

const limit = 4;
const searchSections = ["users", "analyses", "reports", "photos", "admins", "audit", "trash"] as const;
const aliases: Record<Section, string> = {
  dashboard: "آمار پیشخوان خانه dashboard",
  admins: "مدیر نقش دسترسی admins",
  users: "کاربر حساب موبایل users",
  analyses: "آنالیز تحلیل درخواست analyses",
  reports: "گزارش نتیجه reports",
  photos: "عکس تصویر گالری فایل photos",
  settings: "تنظیمات برنامه پشتیبانی settings",
  audit: "رویداد فعالیت لاگ ممیزی audit",
  trash: "سطل زباله حذف بازیابی trash",
  bom: "هزینه درآمد مالی حسابداری بودجه سرور دامنه نگهداری BOM",
};

function normalize(text: string) {
  return digits(text.normalize("NFKC"))
    .replace(/ك/g, "ک")
    .replace(/[يى]/g, "ی")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\u200c/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normalizeNumber(text: string) {
  return normalize(text).replace(/[\s()-]/g, "").replace(/^(?:\+98|0098|98)(?=9)/, "0");
}

function person(name: string | null | undefined, phone?: string | null) {
  return name?.trim() || (phone ? localPhone(phone) : "کاربر لیزانا");
}

const toHit: { [K in keyof SearchRows]: (row: SearchRows[K]) => Hit } = {
  users: (row) => ({
    id: row.id,
    title: person(row.displayName, row.phone),
    note: row.displayName?.trim() ? localPhone(row.phone) : undefined,
    timestamp: row.createdAt,
    destination: { kind: "user", id: row.id },
  }),
  analyses: (row) => ({
    id: row.id,
    title: person(row.displayName, row.phone),
    note: kindLabel(row.kind) + " · " + (statusLabel[row.status] || row.status),
    timestamp: row.createdAt,
    destination: { kind: "record", entity: "analyses", id: row.id },
  }),
  reports: (row) => ({
    id: row.id,
    title: person(row.displayName, row.phone),
    note: kindLabel(row.kind),
    timestamp: row.createdAt,
    destination: { kind: "record", entity: "reports", id: row.id },
  }),
  photos: (row) => ({
    id: row.id,
    title: areaLabel[row.areaId] || row.areaId,
    note: person(row.displayName, row.phone) + " · " + kindLabel(row.kind),
    timestamp: row.createdAt,
    destination: { kind: "record", entity: "analyses", id: row.analysisId },
  }),
  audit: (row) => ({
    id: row.id,
    title: actionLabel[row.action] || row.action,
    note: row.actorName || (row.actorPhone ? localPhone(row.actorPhone) : undefined),
    timestamp: row.createdAt,
    destination: { kind: "section", section: "audit" },
  }),
  trash: (row) => ({
    id: row.id,
    title: row.label,
    note: trashTypeLabel[row.entityType],
    timestamp: row.deletedAt,
    destination: { kind: "section", section: "trash" },
  }),
};

async function searchPage<K extends keyof SearchRows>(section: K, query: string, token: string, signal: AbortSignal): Promise<Group> {
  const params = new URLSearchParams({ q: query, page: "1", pageSize: String(limit) });
  const result = await request<PageData<SearchRows[K]>>(`/v1/admin/${section}?${params}`, { token, signal });
  return { hits: result.items.map(toHit[section]), total: result.total };
}

async function searchAdmins(query: string, token: string, signal: AbortSignal): Promise<Group> {
  const result = await request<{ items: Admin[] }>("/v1/admin/admins", { token, signal });
  const term = normalize(query);
  const numberTerm = /^[+\d\s()-]+$/.test(term) ? normalizeNumber(term) : "";
  const matches = result.items.filter((admin) => (
    normalize(`${admin.displayName ?? ""} ${admin.phone} ${roleLabel[admin.role]} ${admin.id}`).includes(term)
    || Boolean(numberTerm && normalizeNumber(admin.phone).includes(numberTerm))
  ));
  return {
    total: matches.length,
    hits: matches.slice(0, limit).map((admin) => ({
      id: admin.id,
      title: person(admin.displayName, admin.phone),
      note: roleLabel[admin.role] + (admin.active ? "" : " · غیرفعال"),
      timestamp: admin.createdAt,
      destination: { kind: "section", section: "admins" },
    })),
  };
}

function SearchHit({ hit, section, onOpen, onNavigate }: {
  hit: Hit;
  section: SearchSection;
  onOpen: (detail: Detail) => void;
  onNavigate: () => void;
}) {
  const contents = <>
    <span className="panel-search-row-copy">
      <strong>{hit.title}</strong>
      {hit.note && <span>{hit.note}</span>}
    </span>
    {hit.timestamp && <ListDate value={hit.timestamp} />}
    <ChevronLeft size={15} aria-hidden="true" />
  </>;

  if (hit.destination.kind === "section") {
    return <a className="panel-search-row" href={"#" + hit.destination.section} onClick={onNavigate}>{contents}</a>;
  }
  if (hit.destination.kind === "user") {
    return <a className="panel-search-row" href={`#users/${encodeURIComponent(hit.destination.id)}`} onClick={onNavigate}>{contents}</a>;
  }
  const detail = hit.destination;
  const label = section === "photos"
    ? ["مشاهدهٔ درخواست مرتبط با عکس " + hit.title, hit.note, hit.timestamp && date(hit.timestamp, true)].filter(Boolean).join("، ")
    : undefined;
  return <button
    type="button"
    className="panel-search-row"
    onClick={() => onOpen(detail)}
    aria-label={label}
  >{contents}</button>;
}

export function PanelSearch({ sections }: { sections: readonly SectionLink[] }) {
  const { admin, token, invalidate } = useAuth();
  const canViewTrash = admin?.role === "owner";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [revision, retry] = useState(0);
  const [result, setResult] = useState<SearchState | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const term = query.trim();
  const lookup = normalize(term);
  const canSearch = lookup.length >= 2;
  const searchKey = JSON.stringify([term, admin?.id ?? "", canViewTrash, revision]);
  const current = result?.key === searchKey ? result : null;
  const searching = canSearch && (!current || current.pending > 0);

  useEffect(() => {
    function keyboardShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", keyboardShortcut);
    return () => window.removeEventListener("keydown", keyboardShortcut);
  }, []);

  useEffect(() => {
    if (!open || !token || !canSearch) return;
    const controller = new AbortController();
    const available = searchSections.filter((section) => section !== "trash" || canViewTrash);
    const timer = window.setTimeout(() => {
      setResult({ key: searchKey, pending: available.length, groups: {}, failed: [] });
      function update(section: SearchSection, group?: Group) {
        if (controller.signal.aborted) return;
        setResult((previous) => {
          if (previous?.key !== searchKey) return previous;
          return {
            ...previous,
            pending: previous.pending - 1,
            groups: group ? { ...previous.groups, [section]: group } : previous.groups,
            failed: group ? previous.failed : [...previous.failed, section],
          };
        });
      }
      for (const section of available) {
        const lookup = section === "admins"
          ? searchAdmins(term, token, controller.signal)
          : searchPage(section, term, token, controller.signal);
        void lookup.then((group) => update(section, group)).catch((error: unknown) => {
          if (controller.signal.aborted) return;
          if (error instanceof ApiError && (error.status === 401 || (error.status === 403 && error.code === "admin_required"))) {
            controller.abort();
            invalidate();
            return;
          }
          update(section);
        });
      }
    }, 330);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, token, term, searchKey, canSearch, canViewTrash, invalidate]);

  function close() {
    setOpen(false);
    setQuery("");
    setResult(null);
  }

  function openDetail(destination: Detail) {
    close();
    setDetail(destination);
  }

  const allowedLinks = sections.filter(({ id }) => id !== "trash" || canViewTrash);
  const quickLinks = allowedLinks.filter(({ id, title }) => !lookup || normalize(`${title} ${aliases[id]}`).includes(lookup));
  const groups = searchSections.flatMap((section) => {
    const group = current?.groups[section];
    const label = allowedLinks.find((link) => link.id === section)?.title;
    return group?.hits.length && label ? [{ section, label, ...group }] : [];
  });
  const failures = (current?.failed ?? []).flatMap((section) => {
    const label = allowedLinks.find((link) => link.id === section)?.title;
    return label ? [label] : [];
  });

  return (
    <>
      <button
        type="button"
        className="header-control header-tool panel-search-trigger"
        aria-label="جستجو در پنل مدیریت"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        aria-expanded={open}
        title="جستجو در پنل مدیریت"
        onClick={() => setOpen(true)}
      >
        <Search size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && (
        <Modal title="جستجو در پنل مدیریت" onClose={close} wide>
          <div className="panel-search">
            <label className="panel-search-field">
              <Search size={19} aria-hidden="true" />
              <input
                type="search"
                data-dialog-initial-focus
                aria-label="جستجو در پنل مدیریت"
                placeholder="نام، شماره موبایل یا عنوان بخش"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={100}
                autoComplete="off"
              />
              <kbd dir="ltr" aria-hidden="true">Ctrl / ⌘ K</kbd>
            </label>
            {quickLinks.length > 0 && (
              <section className="panel-search-group" aria-labelledby="panel-search-quick-title">
                <h3 id="panel-search-quick-title">بخش‌های پنل</h3>
                <div className="panel-search-quick-links">
                  {quickLinks.map(({ id, title, icon: Icon }) => (
                    <a className="panel-search-quick" key={id} href={"#" + id} onClick={close}>
                      <Icon size={16} aria-hidden="true" />
                      <span>{title}</span>
                      <ChevronLeft size={14} aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </section>
            )}
            {groups.map(({ section, label, hits, total }) => (
              <section className="panel-search-group" key={section} aria-label={label}>
                <div className="panel-search-group-heading">
                  <h3>{label}</h3>
                  {total > hits.length && <span>{number(hits.length)} از {number(total)} نتیجه</span>}
                </div>
                <div className="panel-search-rows">
                  {hits.map((hit) => (
                    <SearchHit key={hit.id} hit={hit} section={section} onOpen={openDetail} onNavigate={close} />
                  ))}
                </div>
              </section>
            ))}
            {searching && (
              <p className="panel-search-status" role="status">
                <LoaderCircle size={16} className="spin" aria-hidden="true" /> در حال جستجو…
              </p>
            )}
            {lookup.length === 1 && <p className="panel-search-status">برای جستجوی داده‌ها، دست‌کم دو نویسه وارد کنید.</p>}
            {failures.length > 0 && (
              <div className="panel-search-failure">
                <Notice>جستجو در این بخش‌ها انجام نشد. {failures.join("، ")}</Notice>
                <button className="button button-outline" type="button" onClick={() => retry((value) => value + 1)}>تلاش دوباره</button>
              </div>
            )}
            {current?.pending === 0 && !groups.length && !quickLinks.length && !failures.length && (
              <p className="panel-search-status" role="status">نتیجه‌ای برای این جستجو پیدا نشد.</p>
            )}
          </div>
        </Modal>
      )}
      {detail?.kind === "record" && <RecordDetail entity={detail.entity} id={detail.id} onClose={() => setDetail(null)} />}
    </>
  );
}
