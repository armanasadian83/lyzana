import { Image, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { ProtectedPhoto, RecordDetail } from "../components/Details";
import {
  Empty,
  Loading,
  Modal,
  Notice,
  Pagination,
  SearchBox,
  useApi,
  usePageBounds,
  useSearch,
} from "../components/ui";
import {
  areaLabel,
  date,
  digits,
  kindLabel,
  localPhone,
  number,
} from "../format";
import type { PageData, Photo } from "../types";
import { TrashAction } from "../components/TrashAction";

export function Photos({ refresh }: { refresh: number }) {
  const { search, setSearch, query } = useSearch();
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Photo | null>(null);
  const [analysis, setAnalysis] = useState("");
  useEffect(() => {
    setPage(1);
  }, [query, kind]);
  const params = new URLSearchParams({ page: String(page), pageSize: "12" });
  if (query) params.set("q", digits(query).replace(/^09/, "+989"));
  if (kind) params.set("type", kind);
  const { data, error, loading, reload } = useApi<PageData<Photo>>(
    "/v1/admin/photos?" + params,
    refresh,
  );
  usePageBounds(data, page, setPage);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>عکس‌ها</h1>
          <p>عکس‌های دریافت‌شده در درخواست‌های آنالیز</p>
        </div>
        <div className="subtle-counter">
          <Image size={17} />
          {number(data?.total || 0)} عکس
        </div>
      </div>
      <section className="panel photos-panel">
        <div className="table-toolbar">
          <SearchBox value={search} onChange={setSearch} />
          <div className="filter-controls">
            <SlidersHorizontal size={16} />
            <select
              aria-label="نوع عکس"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="">همهٔ آنالیزها</option>
              <option value="skin">پوست</option>
              <option value="hair">مو و پوست سر</option>
            </select>
          </div>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <div className="panel-error">
            <Notice>{error}</Notice>
            <button className="button button-outline" onClick={reload}>
              تلاش دوباره
            </button>
          </div>
        ) : (
          data && (
            <>
              {data.items.length ? (
                <div className="photo-grid">
                  {data.items.map((photo) => (
                    <div className="photo-tile" key={photo.id}>
                    <button
                      type="button"
                      className="photo-card"
                      onClick={() => setSelected(photo)}
                    >
                      <ProtectedPhoto photo={photo} />
                      <div>
                        <strong>
                          {areaLabel[photo.areaId] || photo.areaId}
                        </strong>
                        <span>
                          {photo.displayName || localPhone(photo.phone)}
                        </span>
                        <time>{date(photo.createdAt)}</time>
                      </div>
                    </button>
                    <div className="photo-card-actions"><TrashAction type="photo" id={photo.id} label={`${areaLabel[photo.areaId] || photo.areaId} · ${localPhone(photo.phone)}`} /></div>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty
                  title="هنوز عکسی دریافت نشده است"
                  description="عکس‌ها پس از ثبت آنالیز در برنامه در این بخش نمایش داده می‌شوند."
                />
              )}
              <Pagination
                page={data.page}
                total={data.total}
                pageSize={data.pageSize}
                onChange={setPage}
              />
            </>
          )
        )}
      </section>
      <p className="privacy-note">
        عکس‌ها فقط با دسترسی ادمین از سرور دریافت می‌شوند.
      </p>
      {selected && !analysis && (
        <Modal
          title={areaLabel[selected.areaId] || "جزئیات عکس"}
          onClose={() => setSelected(null)}
          wide
        >
          <ProtectedPhoto photo={selected} large />
          <dl className="detail-facts">
            <div>
              <dt>کاربر</dt>
              <dd>{selected.displayName || localPhone(selected.phone)}</dd>
            </div>
            <div>
              <dt>نوع آنالیز</dt>
              <dd>{kindLabel(selected.kind)}</dd>
            </div>
            <div>
              <dt>حجم عکس</dt>
              <dd>{number(Math.ceil(selected.byteSize / 1024))} کیلوبایت</dd>
            </div>
          </dl>
          <div className="inline-actions"><TrashAction type="photo" id={selected.id} label={areaLabel[selected.areaId] || selected.areaId} onTrashed={() => setSelected(null)} /></div>
          <button
            className="button button-outline"
            onClick={() => setAnalysis(selected.analysisId)}
          >
            مشاهدهٔ درخواست مرتبط
          </button>
        </Modal>
      )}
      {analysis && (
        <RecordDetail
          entity="analyses"
          id={analysis}
          onClose={() => {
            setAnalysis("");
            setSelected(null);
          }}
        />
      )}
    </>
  );
}
