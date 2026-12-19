import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { photoUrl } from "../api";
import { useAuth } from "../auth";
import { areaLabel, kindLabel, localPhone, number } from "../format";
import type { AnalysisDetail, IssueMetric, Photo } from "../types";
import { Person } from "./Tables";
import { ListDate } from "./ListControls";
import { Empty, Loading, Modal, Notice, Status, useApi } from "./ui";
import { TrashAction } from "./TrashAction";

function PercentageMetric({
  label,
  percentage,
}: Pick<IssueMetric, "label" | "percentage">) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <span>{label}</span>
        <span className="muted">
          {percentage === null ? "قابل ارزیابی نبود" : `${number(percentage)}٪`}
        </span>
      </div>
      {percentage !== null && (
        <div
          className="observation-track"
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage}
        >
          <i style={{ width: `${percentage}%` }} />
        </div>
      )}
    </div>
  );
}

export function ProtectedPhoto({
  photo,
  large = false,
}: {
  photo: Photo;
  large?: boolean;
}) {
  const { token } = useAuth();
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    const controller = new AbortController();
    setUrl("");
    setError(false);
    void photoUrl(photo.contentUrl, token, controller.signal)
      .then((value) => {
        objectUrl = value;
        if (active) setUrl(value);
        else URL.revokeObjectURL(value);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo.contentUrl, token]);
  return (
    <div className={"protected-photo " + (large ? "large-photo" : "")}>
      {url ? (
        <img src={url} alt={areaLabel[photo.areaId] || photo.areaId} />
      ) : error ? (
        <div className="photo-error">
          <ImageOff size={25} />
          <span>عکس در دسترس نیست</span>
        </div>
      ) : (
        <Loading label="دریافت عکس…" />
      )}
    </div>
  );
}

export function RecordDetail({
  entity,
  id,
  onClose,
}: {
  entity: "analyses" | "reports";
  id: string;
  onClose: () => void;
}) {
  const { data, error, loading } = useApi<AnalysisDetail>(
    "/v1/admin/" + entity + "/" + id,
  );
  const issues = data?.report?.schemaVersion === 2 ? data.report.issues ?? [] : [];
  return (
    <Modal
      title={entity === "reports" ? "جزئیات گزارش" : "جزئیات درخواست آنالیز"}
      onClose={onClose}
      wide
    >
      {loading ? (
        <Loading />
      ) : error ? (
        <Notice>{error}</Notice>
      ) : (
        data && (
          <>
            <div className="detail-summary">
              <Person name={data.displayName} phone={data.phone} />
              <div>
                {data.status && <Status value={data.status} />}
                <span className="prototype-label">گزارش آزمایشی</span>
                <TrashAction
                  type={entity === "reports" ? "report" : "analysis"}
                  id={id}
                  label={`${kindLabel(data.kind || "")} · ${data.phone ? localPhone(data.phone) : "درخواست آنالیز"}`}
                  onTrashed={onClose}
                />
              </div>
            </div>
            <dl className="detail-facts">
              <div>
                <dt>نوع آنالیز</dt>
                <dd>{kindLabel(data.kind || "")}</dd>
              </div>
              <div>
                <dt>تاریخ ثبت</dt>
                <dd><ListDate value={data.createdAt} /></dd>
              </div>
              {data.completedAt && <div><dt>تاریخ تکمیل</dt><dd><ListDate value={data.completedAt} /></dd></div>}
              <div>
                <dt>تعداد عکس</dt>
                <dd>{number(data.photos.length)}</dd>
              </div>
            </dl>
            {data.report ? (
              <section className="report-document">
                <h3>خلاصه گزارش</h3>
                <p style={{ whiteSpace: "pre-line" }}>{data.report.summary}</p>
                <div className="prototype-note">
                  این گزارش با داده‌های آزمایشی ساخته شده است.
                </div>
                {issues.length > 0 && (
                  <>
                    <h3>شاخص‌های گزارش</h3>
                    <div className="observations">
                      {issues.map((issue) => (
                        <div key={issue.id}>
                          <PercentageMetric label={issue.label} percentage={issue.percentage} />
                          <p style={{ whiteSpace: "pre-line" }}>{issue.description}</p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <h3>بررسی ناحیه‌ها</h3>
                <div className="observations">
                  {data.report.observations.map((observation) => (
                    <div key={observation.areaId}>
                      <div>
                        <strong>{observation.area}</strong>
                        <span>
                          {observation.level === null
                            ? "نامشخص"
                            : { 1: "کم", 2: "متوسط", 3: "زیاد" }[
                                observation.level
                              ]}
                        </span>
                      </div>
                      <span className="muted">{observation.label}</span>
                      <p style={{ whiteSpace: "pre-line" }}>{observation.detail}</p>
                      {issues.length > 0 && observation.issueScores ? (
                        <div style={{ display: "grid", gap: 12 }}>
                          {issues.map((issue) => (
                            <PercentageMetric
                              key={issue.id}
                              label={issue.label}
                              percentage={observation.issueScores?.[issue.id] ?? null}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="observation-track">
                          <i style={{ width: `${((observation.level || 0) / 3) * 100}%` }} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              <Empty title="گزارش هنوز آماده نشده است" />
            )}
            <h3 className="section-label">عکس‌های این درخواست</h3>
            {data.photos.length ? (
              <div className="detail-photos">
                {data.photos.map((photo) => (
                  <figure key={photo.id}>
                    <ProtectedPhoto photo={photo} />
                    <figcaption>
                      {areaLabel[photo.areaId] || photo.areaId}
                      <TrashAction type="photo" id={photo.id} label={areaLabel[photo.areaId] || photo.areaId} />
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <Empty title="عکسی دریافت نشده است" />
            )}
          </>
        )
      )}
    </Modal>
  );
}
