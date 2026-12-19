import { UserRound } from "lucide-react";
import { date, kindLabel, localPhone, number } from "../format";
import type { Analysis, Report, User } from "../types";
import { DetailButton, Empty, Status } from "./ui";
import { TrashAction } from "./TrashAction";

export function Person({
  name,
  phone,
}: {
  name: string | null | undefined;
  phone: string | undefined;
}) {
  return (
    <div className="person">
      <span className="person-icon">
        <UserRound size={17} strokeWidth={1.6} />
      </span>
      <div>
        <strong>{name || "کاربر لیزانا"}</strong>
        {phone && (
          <span className="phone-number" dir="ltr">
            {localPhone(phone)}
          </span>
        )}
      </div>
    </div>
  );
}

export function AnalysisTable({
  items,
  onDetail,
}: {
  items: Analysis[];
  onDetail: (id: string) => void;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>کاربر</th>
            <th>نوع آنالیز</th>
            <th>تاریخ ثبت</th>
            <th>وضعیت</th>
            <th>
              <span className="sr-only">جزئیات</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Person name={item.displayName} phone={item.phone} />
              </td>
              <td>{kindLabel(item.kind)}</td>
              <td className="muted">{date(item.createdAt, true)}</td>
              <td>
                <Status value={item.status} />
              </td>
              <td>
                <div className="row-actions">
                  <DetailButton onClick={() => onDetail(item.id)} />
                  <TrashAction type="analysis" id={item.id} label={`${kindLabel(item.kind)} · ${localPhone(item.phone)}`} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!items.length && <Empty title="هنوز درخواستی ثبت نشده است" />}
    </div>
  );
}

export function UserTable({
  items,
  onDetail,
}: {
  items: User[];
  onDetail: (id: string) => void;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>کاربر</th>
            <th>تاریخ عضویت</th>
            <th>آنالیزها</th>
            <th>گزارشات</th>
            <th>
              <span className="sr-only">جزئیات</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((user) => (
            <tr key={user.id}>
              <td>
                <Person name={user.displayName} phone={user.phone} />
              </td>
              <td className="muted">{date(user.createdAt, true)}</td>
              <td>{number(user.analysisCount)}</td>
              <td>{number(user.reportCount)}</td>
              <td>
                <div className="row-actions">
                  <DetailButton onClick={() => onDetail(user.id)} />
                  <TrashAction type="user" id={user.id} label={user.displayName || localPhone(user.phone)} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!items.length && (
        <Empty
          title="کاربری پیدا نشد"
          description="نام یا شماره موبایل دیگری را جستجو کنید."
        />
      )}
    </div>
  );
}

export function ReportTable({
  items,
  onDetail,
}: {
  items: Report[];
  onDetail: (id: string) => void;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>کاربر</th>
            <th>نوع گزارش</th>
            <th>تاریخ گزارش</th>
            <th>محتوا</th>
            <th>
              <span className="sr-only">جزئیات</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((report) => (
            <tr key={report.id}>
              <td>
                <Person name={report.displayName} phone={report.phone} />
              </td>
              <td>{kindLabel(report.kind)}</td>
              <td className="muted">{date(report.createdAt, true)}</td>
              <td>
                <span className="prototype-label">
                  {report.source === "prototype"
                    ? "گزارش آزمایشی"
                    : report.source}
                </span>
              </td>
              <td>
                <div className="row-actions">
                  <DetailButton onClick={() => onDetail(report.id)} />
                  <TrashAction type="report" id={report.id} label={`${kindLabel(report.kind)} · ${localPhone(report.phone)}`} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!items.length && <Empty title="هنوز گزارشی ثبت نشده است" />}
    </div>
  );
}
