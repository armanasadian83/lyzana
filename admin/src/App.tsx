import { useEffect, useState } from "react";
import { AdminAuth, useAuth } from "./auth";
import { sections, Shell } from "./components/Shell";
import { MobileDemo } from "./components/mobile-demo/MobileDemo";
import { Loading } from "./components/ui";
import { Admins } from "./pages/Admins";
import { Audit } from "./pages/Audit";
import { Dashboard } from "./pages/Dashboard";
import { Login } from "./pages/Login";
import { Photos } from "./pages/Photos";
import { Records } from "./pages/Records";
import { Settings } from "./pages/Settings";
import { Trash } from "./pages/Trash";
import type { Section } from "./types";

function currentSection(): Section {
  const hash = location.hash.slice(1);
  return sections.some((section) => section.id === hash)
    ? (hash as Section)
    : "dashboard";
}
function AdminApp() {
  const { ready, admin } = useAuth();
  const [section, setSection] = useState(currentSection);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const changed = () => setSection(currentSection());
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    document.title = `لیزانا | ${sections.find((s) => s.id === section)?.title || "پنل مدیریت"}`;
  }, [section]);
  if (!ready)
    return (
      <div className="app-loading">
        <Loading label="در حال بررسی حساب…" />
      </div>
    );
  if (!admin) return <Login />;
  const page =
    section === "dashboard" ? (
      <Dashboard refresh={refresh} />
    ) : section === "admins" ? (
      <Admins refresh={refresh} />
    ) : section === "users" ||
      section === "analyses" ||
      section === "reports" ? (
      <Records key={section} entity={section} refresh={refresh} />
    ) : section === "photos" ? (
      <Photos refresh={refresh} />
    ) : section === "settings" ? (
      <Settings refresh={refresh} />
    ) : section === "trash" ? (
      <Trash refresh={refresh} />
    ) : (
      <Audit refresh={refresh} />
    );
  return (
    <>
      <Shell section={section} refresh={() => setRefresh((n) => n + 1)}>
        {page}
      </Shell>
      <MobileDemo />
    </>
  );
}
export function App() {
  return (
    <AdminAuth>
      <AdminApp />
    </AdminAuth>
  );
}
