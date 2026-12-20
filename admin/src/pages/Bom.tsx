import { Activity, BadgeDollarSign, ChartNoAxesCombined, Globe2, HandCoins, LifeBuoy, ReceiptText, Server } from "lucide-react";
import { useAuth } from "../auth";
import { AppStoreIcon } from "../components/AppStoreIcon";
import { GooglePlayIcon } from "../components/GooglePlayIcon";
import { Notice } from "../components/ui";
import { BomAppleSettings } from "./BomAppleSettings";
import { BomAppStoreDownloads, BomGoogleDownloads } from "./BomGoogleDownloads";
import { BomGoogleSettings, BomLedger } from "./BomLedger";
import { BomApiUsage, BomOverall } from "./BomReports";
import "./Bom.css";

const navigation = [
  { id: "overall", label: "هزینه و درآمد", icon: ChartNoAxesCombined },
  { id: "api", label: "هزینهٔ API", icon: Activity },
  { id: "server", label: "سرور و VPS", icon: Server },
  { id: "maintenance", label: "نگهداری", icon: LifeBuoy },
  { id: "google", label: "Google Play", icon: null },
  { id: "apple", label: "App Store", icon: null },
  { id: "domain", label: "دامنه و خدمات", icon: Globe2 },
  { id: "revenue", label: "درآمدها", icon: ReceiptText },
  { id: "funding", label: "تأمین سرمایه", icon: HandCoins },
] as const;

export type BomView = (typeof navigation)[number]["id"];

export function isBomView(value: string): value is BomView {
  return navigation.some(({ id }) => id === value);
}

export function Bom({ view = "overall", refresh }: { view?: BomView; refresh: number }) {
  const { admin } = useAuth();
  return <div className="bom-page">
    <div className="page-heading">
      <div className="page-title">
        <span className="page-title-icon"><BadgeDollarSign size={23} strokeWidth={1.7} aria-hidden="true" /></span>
        <div><h1><bdi>BOM</bdi></h1><p>هزینه‌ها، درآمدها و سرمایهٔ لیزانا</p></div>
      </div>
    </div>
    {admin?.role === "owner" ? <>
      <nav className="bom-nav" aria-label="بخش‌های هزینه و درآمد">
        {navigation.map(({ id, label, icon: Icon }) => <a className="header-control bom-nav-link" key={id} href={id === "overall" ? "#bom" : `#bom/${id}`} aria-current={view === id ? "page" : undefined}>
          <span className="nav-icon">
            {Icon ? <Icon size={16} strokeWidth={1.7} aria-hidden="true" /> : id === "google" ? <GooglePlayIcon /> : <AppStoreIcon />}
          </span><bdi>{label}</bdi>
        </a>)}
      </nav>
      {view === "overall" ? <BomOverall refresh={refresh} /> : view === "api" ? <BomApiUsage refresh={refresh} /> : view === "google" || view === "apple" ? (
        <div className="bom-store-page-content">
          {view === "google" ? <>
            <BomGoogleDownloads refresh={refresh} />
            <BomGoogleSettings refresh={refresh} />
          </> : <>
            <BomAppStoreDownloads refresh={refresh} />
            <BomAppleSettings refresh={refresh} />
          </>}
          <BomLedger key={view} group={view} refresh={refresh} />
        </div>
      ) : <BomLedger key={view} group={view} refresh={refresh} />}
    </> : <Notice>نمایش داده‌های مالی به دسترسی مدیر اصلی نیاز دارد.</Notice>}
  </div>;
}
