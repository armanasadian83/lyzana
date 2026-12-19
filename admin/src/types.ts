export type AdminRole = "owner" | "editor" | "viewer";
export type Admin = {
  id: string;
  phone: string;
  displayName: string | null;
  role: AdminRole;
  active: boolean;
  createdAt?: string;
};
export type User = {
  id: string;
  phone: string;
  displayName: string | null;
  createdAt: string;
  firstSignedInAt?: string | null;
  lastSignedInAt?: string | null;
  profilePhotoUrl?: string | null;
  analysisCount: number;
  reportCount: number;
};
export type Analysis = {
  id: string;
  userId: string;
  phone: string;
  displayName: string | null;
  kind: "skin" | "hair";
  status: string;
  source: string;
  photoCount: number;
  createdAt: string;
  completedAt?: string | null;
};
export type Observation = {
  areaId: string;
  area: string;
  label: string;
  level: number | null;
  detail: string;
  issueScores?: Partial<Record<string, number | null>>;
};
export type IssueMetric = {
  id: string;
  label: string;
  percentage: number | null;
  description: string;
};
export type ReportData = {
  schemaVersion?: 2;
  issues?: IssueMetric[];
  id: string;
  kind: "skin" | "hair";
  summary: string;
  observations: Observation[];
  createdAt: number;
  date: string;
};
export type Report = {
  id: string;
  analysisId: string;
  userId: string;
  phone: string;
  displayName: string | null;
  kind: "skin" | "hair";
  summary: string;
  source: string;
  createdAt: string;
};
export type Photo = {
  id: string;
  analysisId: string;
  userId: string;
  phone: string;
  displayName: string | null;
  kind: "skin" | "hair";
  areaId: string;
  contentType: string;
  byteSize: number;
  createdAt: string;
  contentUrl: string;
};
export type AnalysisDetail = Partial<Analysis & Report> & {
  report: Pick<ReportData, "summary" | "observations" | "schemaVersion" | "issues"> | null;
  photos: Photo[];
};
export type Audit = {
  id: string;
  action: string;
  actorPhone?: string;
  actorName?: string | null;
  targetId?: string | null;
  createdAt: string;
  details?: Record<string, unknown>;
};
export type Settings = {
  appName: string;
  supportPhone: string;
  newAnalysesEnabled: boolean;
  updatedAt?: string;
};
export type Overview = {
  counts: {
    users: number;
    admins: number;
    analyses: number;
    reports: number;
    photos: number;
    pendingAnalyses: number;
    completedAnalyses: number;
  };
  series: { date: string; users: number; analyses: number }[];
  recentAnalyses: Analysis[];
  recentActivity: Audit[];
  statusCounts?: Record<string, number>;
};
export type PageData<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
export type TrashEntityType = "user" | "admin" | "analysis" | "report" | "photo" | "audit";
export type TrashItem = {
  id: string;
  entityType: TrashEntityType;
  entityId: string;
  label: string;
  deletedAt: string;
  deletedBy: string | null;
  deletedByName?: string | null;
  deletedByPhone?: string | null;
  metadata: Record<string, unknown>;
};
export type Section =
  | "dashboard"
  | "admins"
  | "users"
  | "analyses"
  | "reports"
  | "photos"
  | "settings"
  | "audit"
  | "trash"
  | "bom";
