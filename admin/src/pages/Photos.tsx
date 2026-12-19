import {
  Expand,
  HardDrive,
  Image as ImageIcon,
  ScanFace,
  UserRound,
  Waves,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAuth } from "../auth";
import { ProtectedPhoto, RecordDetail } from "../components/Details";
import {
  BulkActions,
  ListDate,
  ListFilter,
  ListSort,
  ListToolbar,
  SelectionCheckbox,
  useListControls,
  usePageSelection,
} from "../components/ListControls";
import { TrashAction } from "../components/TrashAction";
import {
  Empty,
  Loading,
  Modal,
  Notice,
  Pagination,
  useApi,
  usePageBounds,
} from "../components/ui";
import { areaLabel, kindLabel, localPhone, number } from "../format";
import type { PageData, Photo } from "../types";
import "./Photos.css";

const categories = [
  { value: "", label: "همهٔ آنالیزها" },
  { value: "skin", label: kindLabel("skin") },
  { value: "hair", label: kindLabel("hair") },
];
const sortOptions = [
  { value: "date", label: "زمان دریافت" },
  { value: "name", label: "نام کاربر" },
  { value: "type", label: "نوع آنالیز" },
  { value: "area", label: "ناحیه عکس" },
  { value: "size", label: "حجم فایل" },
];
const skinAreas = ["front", "left", "right", "forehead"];
const hairAreas = ["hairline", "part", "crown"];
const allAreas = [...skinAreas, ...hairAreas];

function categoryAreas(kind: string) {
  if (kind === "skin") return skinAreas;
  if (kind === "hair") return hairAreas;
  return allAreas;
}

function photoRegion(photo: Photo) {
  return areaLabel[photo.areaId] || photo.areaId;
}

function photoOwner(photo: Photo) {
  return photo.displayName || localPhone(photo.phone);
}

function photoSize(bytes: number) {
  return bytes >= 1024 ** 2
    ? number(bytes / 1024 ** 2) + " مگابایت"
    : number(Math.ceil(bytes / 1024)) + " کیلوبایت";
}

function GalleryCard({
  photo,
  onOpen,
  owner,
  marked,
  selectionControl,
}: {
  photo: Photo;
  onOpen: () => void;
  owner: boolean;
  marked: boolean;
  selectionControl?: ReactNode;
}) {
  const title = photoRegion(photo);
  const name = photoOwner(photo);
  const KindIcon = photo.kind === "skin" ? ScanFace : Waves;
  return (
    <article className={"photo-gallery-card" + (marked ? " photo-gallery-marked" : "")}>
      <div className="photo-gallery-image">
        <ProtectedPhoto photo={photo} />
        <button
          type="button"
          className="photo-gallery-open"
          onClick={onOpen}
          aria-label={`مشاهدهٔ عکس ${title}، ${name}`}
        >
          <span>
            <Expand size={14} aria-hidden="true" />
            مشاهدهٔ عکس
          </span>
        </button>
        {selectionControl && <label className="photo-gallery-mark">{selectionControl}</label>}
        {owner && (
          <div className="photo-gallery-trash">
            <TrashAction type="photo" id={photo.id} label={`${title}، ${name}`} />
          </div>
        )}
      </div>
      <div className="photo-gallery-body">
        <div className="photo-gallery-heading">
          <h2>{title}</h2>
          <span className="photo-gallery-kind">
            <KindIcon size={14} aria-hidden="true" />
            {kindLabel(photo.kind)}
          </span>
        </div>
        <dl className="photo-gallery-metadata">
          <div>
            <dt><UserRound size={15} aria-hidden="true" /> کاربر</dt>
            <dd>{name}</dd>
          </div>
          <div>
            <dt>زمان دریافت</dt>
            <dd><ListDate value={photo.createdAt} /></dd>
          </div>
          <div>
            <dt><HardDrive size={15} aria-hidden="true" /> حجم فایل</dt>
            <dd>{photoSize(photo.byteSize)}</dd>
          </div>
        </dl>
      </div>
    </article>
  );
}

export function Photos({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  const canTrash = admin?.role === "owner";
  const controls = useListControls(12);
  const { page, setPage, query, from, to, rangeError } = controls;
  const [kind, setKind] = useState("");
  const [area, setArea] = useState("");
  const [selected, setSelected] = useState<Photo | null>(null);
  const [analysis, setAnalysis] = useState("");
  const params = new URLSearchParams(controls.params);
  if (kind) params.set("type", kind);
  if (area) params.set("area", area);
  const scope = params.toString();
  const { data, error, loading, reload } = useApi<PageData<Photo>>(
    "/v1/admin/photos?" + scope,
    refresh,
  );
  usePageBounds(rangeError ? null : data, page, setPage);
  const selection = usePageSelection(data?.items ?? [], scope);
  const isFiltered = Boolean(query || kind || area || from || to);
  const areaOptions = [
    { value: "", label: "همهٔ ناحیه‌ها" },
    ...categoryAreas(kind).map((id) => ({ value: id, label: areaLabel[id] })),
  ];

  function changeKind(value: string) {
    setKind(value);
    if (!categoryAreas(value).includes(area)) setArea("");
    setPage(1);
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>عکس‌ها</h1>
          <p>عکس‌های دریافت‌شده در درخواست‌های آنالیز</p>
        </div>
        {!rangeError && data && (
          <div className="subtle-counter">
            <ImageIcon size={17} aria-hidden="true" />
            {number(data.total)} عکس
          </div>
        )}
      </div>
      <section className="panel photos-panel" aria-label="گالری عکس‌ها">
        <ListToolbar
          controls={controls}
          placeholder="جستجو بر اساس نام، شماره موبایل یا ناحیه"
          onReset={() => {
            setKind("");
            setArea("");
            selection.clear();
          }}
        >
          <ListFilter label="نوع آنالیز" value={kind} onChange={changeKind} options={categories} />
          <ListFilter
            label="ناحیه عکس"
            value={area}
            onChange={(value) => { setArea(value); setPage(1); }}
            options={areaOptions}
          />
          <ListSort controls={controls} options={sortOptions} />
        </ListToolbar>
        {canTrash && !rangeError && (
          <div className="photo-gallery-selection-bar">
            {selection.available.length > 0 && (
              <label className="photo-gallery-select-page">
                <SelectionCheckbox selection={selection} label="انتخاب همهٔ عکس‌های این صفحه" />
                <span>انتخاب عکس‌های این صفحه</span>
              </label>
            )}
            <BulkActions selection={selection} type="photo" />
          </div>
        )}
        {!rangeError && (loading ? (
          <Loading />
        ) : error ? (
          <div className="panel-error">
            <Notice>{error}</Notice>
            <button type="button" className="button button-outline" onClick={reload}>تلاش دوباره</button>
          </div>
        ) : data && (
          <>
            {data.items.length ? (
              <div className="photo-gallery-grid">
                {data.items.map((photo) => (
                  <GalleryCard
                    key={photo.id}
                    photo={photo}
                    onOpen={() => setSelected(photo)}
                    owner={canTrash}
                    marked={canTrash && selection.selected.has(photo.id)}
                    selectionControl={canTrash ? (
                      <SelectionCheckbox
                        selection={selection}
                        id={photo.id}
                        label={`انتخاب عکس ${photoRegion(photo)}، ${photoOwner(photo)}`}
                      />
                    ) : undefined}
                  />
                ))}
              </div>
            ) : (
              <Empty
                title={isFiltered ? "عکسی با این فیلترها پیدا نشد" : "هنوز عکسی دریافت نشده است"}
                description={isFiltered ? "فیلترها را تغییر دهید تا عکس‌های دیگری بیابید." : "عکس‌ها پس از ثبت آنالیز در برنامه در این بخش نمایش داده می‌شوند."}
              />
            )}
            <Pagination page={data.page} total={data.total} pageSize={data.pageSize} onChange={setPage} />
          </>
        ))}
      </section>
      <p className="privacy-note">عکس‌ها فقط با دسترسی ادمین از سرور دریافت می‌شوند.</p>
      {selected && !analysis && (
        <Modal title={photoRegion(selected)} onClose={() => setSelected(null)} wide>
          <ProtectedPhoto photo={selected} large />
          <dl className="detail-facts">
            <div><dt>کاربر</dt><dd>{photoOwner(selected)}</dd></div>
            <div><dt>نوع آنالیز</dt><dd>{kindLabel(selected.kind)}</dd></div>
            <div><dt>ناحیه عکس</dt><dd>{photoRegion(selected)}</dd></div>
            <div><dt>زمان دریافت</dt><dd><ListDate value={selected.createdAt} /></dd></div>
            <div><dt>حجم عکس</dt><dd>{photoSize(selected.byteSize)}</dd></div>
          </dl>
          <div className="inline-actions">
            <TrashAction
              type="photo"
              id={selected.id}
              label={photoRegion(selected)}
              onTrashed={() => setSelected(null)}
            />
            <button type="button" className="button button-outline" onClick={() => setAnalysis(selected.analysisId)}>
              مشاهدهٔ درخواست مرتبط
            </button>
          </div>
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
