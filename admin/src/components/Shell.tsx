import {
  Activity, CalendarDays, ClipboardList, FileChartColumn, Image,
  LayoutDashboard, LogOut, RefreshCw, Settings2, ShieldCheck, Trash2, Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type PropsWithChildren } from 'react';
import { useAuth } from '../auth';
import { date, roleLabel } from '../format';
import type { Section } from '../types';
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
];
export const sectionTitle = (id: Section) => sections.find((section) => section.id === id)!.title;
export const navigate = (id: Section) => { location.hash = id; };

export function Shell({ section, refresh, children }: PropsWithChildren<{ section: Section; refresh: () => void }>) {
  const { admin, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">رفتن به محتوای اصلی</a>
      <header className="admin-header">
        <div className="topbar">
          <div className="header-container">
            <a className="brand" href="#dashboard" aria-label="لیزانا، داشبورد">
              <img src="/brand/lyzana-wordmark.png" alt="lyzana" />
              <span>پنل مدیریت</span>
            </a>
            <div className="topbar-actions">
              <time className="header-date"><CalendarDays size={16} strokeWidth={1.6} />{date(Date.now())}</time>
              <div className="account-info">
                <div className="avatar" aria-hidden="true">{admin?.displayName?.slice(0, 1) || 'م'}</div>
                <div><strong>{admin?.displayName || 'مدیر لیزانا'}</strong><span>{admin && roleLabel[admin.role]}</span></div>
              </div>
              <div className="header-tools">
                <button className="icon-button" aria-label="بروزرسانی" title="بروزرسانی" onClick={refresh}><RefreshCw size={18} strokeWidth={1.7} /></button>
                <button className="icon-button" aria-label="خروج از حساب" title="خروج از حساب" disabled={loggingOut} onClick={async () => {
                  setLoggingOut(true); setError('');
                  try { await logout(); }
                  catch (e) { setError(e instanceof Error ? e.message : 'خروج انجام نشد.'); }
                  finally { setLoggingOut(false); }
                }}><LogOut size={18} strokeWidth={1.7} /></button>
              </div>
            </div>
          </div>
        </div>
        <div className="navigation-bar">
          <nav className="header-container horizontal-nav" aria-label="منوی مدیریت">
            {sections.map(({ id, title, icon: Icon }) => (
              <a key={id} href={'#' + id} className={'nav-item' + (section === id ? ' active' : '')} aria-current={section === id ? 'page' : undefined}>
                <Icon size={17} strokeWidth={1.65} /><span>{title}</span>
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
