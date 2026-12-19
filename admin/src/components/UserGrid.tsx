import { UserRound } from "lucide-react";
import { useState } from "react";
import { localPhone } from "../format";
import type { User } from "../types";
import { ListDate, SelectionCheckbox, type usePageSelection } from "./ListControls";
import { TrashAction } from "./TrashAction";
import { Empty } from "./ui";
import "./UserGrid.css";

type Selection = ReturnType<typeof usePageSelection>;

function avatarSource(value?: string | null) {
  const candidate = value?.trim();
  if (!candidate || /[\u0000-\u0020\u007f\\]/.test(candidate)) return null;
  if (/^\/assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/.test(candidate)) return candidate;
  if (!/^https:\/\//i.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function UserAvatar({ url }: { url?: string | null }) {
  const source = avatarSource(url);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  return (
    <div className="user-grid-avatar-ring" aria-hidden="true">
      <div className="user-grid-avatar">
        {source && unavailable !== source ? (
          <img
            key={source}
            src={source}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setUnavailable(source)}
          />
        ) : <UserRound size={32} strokeWidth={1.45} />}
      </div>
    </div>
  );
}

function UserCard({ user, selection }: {
  user: User;
  selection?: Selection;
}) {
  const phone = localPhone(user.phone);
  const name = user.displayName?.trim() ? user.displayName : null;
  const label = name ? `${name}، ${phone}` : phone;
  const firstLogin = user.firstSignedInAt;
  const loggedIn = firstLogin && Number.isFinite(Date.parse(firstLogin));

  return (
    <li className="user-grid-card" data-selected={selection?.selected.has(user.id) || undefined}>
      {selection && (
        <label className="user-grid-card-selection">
          <SelectionCheckbox selection={selection} id={user.id} label={`انتخاب کاربر ${label}`} />
        </label>
      )}
      <a className="user-grid-profile-link" href={`#users/${encodeURIComponent(user.id)}`} aria-label={`پروندهٔ کاربر ${label}`}>
        <UserAvatar url={user.profilePhotoUrl} />
        <div className="user-grid-identity">
          <h2>{name || "نام ثبت نشده"}</h2>
          <span className="user-grid-phone" dir="ltr">{phone}</span>
        </div>
        <dl className="user-grid-login">
          <dt>اولین ورود ثبت‌شده</dt>
          <dd>{loggedIn ? <ListDate value={firstLogin} /> : <span className="user-grid-login-missing">ثبت نشده</span>}</dd>
        </dl>
      </a>
      {selection && <div className="user-grid-actions"><TrashAction type="user" id={user.id} label={label} /></div>}
    </li>
  );
}

export function UserGrid({ items, selection }: {
  items: User[];
  selection?: Selection;
}) {
  if (!items.length) return <Empty title="کاربری پیدا نشد" description="جستجو یا فیلترها را تغییر دهید." />;

  return (
    <section className="user-grid-region" aria-label="فهرست کاربران">
      {selection && (
        <label className="user-grid-select-page">
          <SelectionCheckbox selection={selection} label="انتخاب همهٔ کاربران این صفحه" />
          <span>انتخاب همهٔ کاربران این صفحه</span>
        </label>
      )}
      <ul className="user-grid" role="list">
        {items.map((user) => <UserCard key={user.id} user={user} selection={selection} />)}
      </ul>
    </section>
  );
}
