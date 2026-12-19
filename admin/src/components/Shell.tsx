import {
  Activity, BadgeDollarSign, CalendarDays, ClipboardList, FileChartColumn, Image,
  LayoutDashboard, LogOut, RotateCw, Settings2, ShieldCheck, Trash2, Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type PointerEvent, type PropsWithChildren } from 'react';
import { useAuth } from '../auth';
import { date, roleLabel } from '../format';
import type { Section } from '../types';
import { PanelSearch } from './PanelSearch';
import { Notice } from './ui';

export const sections: { id: Section; title: string; icon: LucideIcon }[] = [
  { id: 'dashboard', title: 'داشبورد', icon: LayoutDashboard },
  { id: 'admins', title: 'ادمین‌ها', icon: ShieldCheck },
  { id: 'users', title: 'کاربران', icon: Users },
  { id: 'analyses', title: 'درخواست‌های آنالیز', icon: ClipboardList },
  { id: 'reports', title: 'گزارشات', icon: FileChartColumn },
  { id: 'photos', title: 'عکس‌ها', icon: Image },
  { id: 'settings', title: 'مدیریت برنامه', icon: Settings2 },
  { id: 'audit', title: 'رویدادها', icon: Activity },
  { id: 'trash', title: 'سطل زباله', icon: Trash2 },
  { id: 'bom', title: 'BOM', icon: BadgeDollarSign },
];
export const sectionTitle = (id: Section) => sections.find((section) => section.id === id)!.title;
export const navigate = (id: Section) => { location.hash = id; };

function moveHighlight(event: PointerEvent<HTMLElement>) {
  if (event.pointerType === 'touch') return;
  const control = (event.target as Element).closest<HTMLElement>('.header-control, .glass-hover, .data-table tbody tr, .photo-gallery-card, .user-grid-card');
  if (!control) return;
  const bounds = control.getBoundingClientRect();
  control.style.setProperty('--highlight-x', `${event.clientX - bounds.left}px`);
  control.style.setProperty('--highlight-y', `${event.clientY - bounds.top}px`);
}

export function Shell({ section, refresh, children }: PropsWithChildren<{ section: Section; refresh: () => void }>) {
  const { admin, logout } = useAuth();
  const visibleSections = admin?.role === 'owner' ? sections : sections.filter(({ id }) => id !== 'bom');
  const today = new Date();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  return (
    <div className="app-shell" onPointerMove={moveHighlight}>
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault();
        const main = document.getElementById('main-content');
        main?.focus();
      }}>رفتن به محتوای اصلی</a>
      <header className="admin-header">
        <div className="topbar">
          <div className="header-container">
            <a className="brand" href="#dashboard" aria-label="لیزانا، داشبورد">
              <img src="/brand/lyzana-wordmark.png" alt="lyzana" />
              <span>پنل مدیریت</span>
            </a>
            <div className="topbar-actions">
              <time className="header-date" dateTime={today.toISOString()}><CalendarDays size={15} strokeWidth={1.65} aria-hidden="true" />{date(today.getTime())}</time>
              <div className="account-info">
                <div className="avatar" aria-hidden="true">{admin?.displayName?.slice(0, 1) || 'م'}</div>
                <div>
                  <strong>{admin?.displayName || 'مدیر لیزانا'}</strong>
                  <span><ShieldCheck size={12} strokeWidth={1.7} aria-hidden="true" />{admin && roleLabel[admin.role]}</span>
                </div>
              </div>
              <div className="header-tools">
                <PanelSearch sections={visibleSections} />
                <button type="button" className="header-control header-tool refresh-tool" aria-label="بروزرسانی" title="بروزرسانی" onClick={refresh}>
                  <RotateCw size={17} strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button type="button" className="header-control header-tool logout-tool" aria-label="خروج از حساب" title="خروج از حساب" disabled={loggingOut} onClick={async () => {
                  setLoggingOut(true); setError('');
                  try { await logout(); }
                  catch (e) { setError(e instanceof Error ? e.message : 'خروج انجام نشد.'); }
                  finally { setLoggingOut(false); }
                }}><LogOut size={17} strokeWidth={1.75} aria-hidden="true" /></button>
              </div>
            </div>
          </div>
        </div>
        <div className="navigation-bar">
          <nav className="header-container horizontal-nav" aria-label="منوی مدیریت">
            {visibleSections.map(({ id, title, icon: Icon }) => (
              <a key={id} href={'#' + id} className="header-control nav-item" aria-current={section === id ? 'page' : undefined}>
                <span className="nav-icon"><Icon size={15} strokeWidth={1.75} aria-hidden="true" /></span>
                <span>{title}</span>
              </a>
            ))}
          </nav>
        </div>
      </header>
      <div className="workspace">
        <main id="main-content" tabIndex={-1}>{error && <Notice>{error}</Notice>}{children}</main>
        <footer className="workspace-footer"><span>lyzana</span><span>پنل مدیریت لیزانا</span></footer>
      </div>
    </div>
  );
}
