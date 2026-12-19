import { useEffect, useState } from "react";
import { AdminAuth, useAuth } from "./auth";
import { sections, Shell } from "./components/Shell";
import { MobileDemo } from "./components/mobile-demo/MobileDemo";
import { Loading } from "./components/ui";
import { Admins } from "./pages/Admins";
import { Audit } from "./pages/Audit";
import { Bom, isBomView, type BomView } from "./pages/Bom";
import { Dashboard } from "./pages/Dashboard";
import { Login } from "./pages/Login";
import { Photos } from "./pages/Photos";
import { Records } from "./pages/Records";
import { Settings } from "./pages/Settings";
import { Trash } from "./pages/Trash";
import { UserProfile } from "./pages/UserProfile";
import type { Section } from "./types";

type AdminRoute = { section: Section; userId?: string; bomView?: BomView };

function currentRoute(): AdminRoute {
  const hash = location.hash.slice(1);
  const profile = /^users\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(hash);
  if (profile) return { section: "users", userId: profile[1] };
  if (hash.startsWith("bom/")) {
    const view = hash.slice(4);
    if (isBomView(view)) return { section: "bom", bomView: view };
  }
  return { section: sections.some(({ id }) => id === hash) ? hash as Section : "dashboard" };
}
function AdminApp() {
  const { ready, admin } = useAuth();
  const [{ section, userId, bomView }, setRoute] = useState(currentRoute);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const changed = () => setRoute(currentRoute());
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    document.title = `لیزانا | ${userId ? "پروندهٔ کاربر" : sections.find((s) => s.id === section)?.title || "پنل مدیریت"}`;
    if (userId) document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [section, userId, bomView]);
  if (!ready)
    return (
      <div className="app-loading">
        <Loading label="در حال بررسی حساب…" />
      </div>
    );
  if (!admin) return <Login />;
  const page =
    userId ? (
      <UserProfile key={userId} userId={userId} refresh={refresh} />
    ) : section === "dashboard" ? (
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
    ) : section === "bom" ? (
      <Bom view={bomView} refresh={refresh} />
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
