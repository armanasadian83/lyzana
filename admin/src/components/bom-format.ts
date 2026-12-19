export const bomCurrencies = ["USD", "IRT", "IRR", "EUR", "GBP", "AED"] as const;
export type BomCurrency = (typeof bomCurrencies)[number];

export const currencyNames: Record<BomCurrency, string> = {
  USD: "دلار آمریکا", IRT: "تومان", IRR: "ریال", EUR: "یورو", GBP: "پوند", AED: "درهم",
};

const integerFormat = new Intl.NumberFormat("fa-IR");
const dateFormat = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Tehran",
});
const timestampFormat = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran",
});

export function bomMoney(value: string) {
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(value);
  if (!match) return "—";
  const [, sign, integer, fraction] = match;
  const decimals = (fraction ?? "").replace(/0+$/, "").replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
  return `${sign ? "−" : ""}${integerFormat.format(BigInt(integer))}${decimals ? `٫${decimals}` : ""}`;
}

export function tehranToday() {
  return new Intl.DateTimeFormat("sv-SE", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Tehran",
  }).format(new Date());
}

export function bomDate(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
}

export function bomTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : timestampFormat.format(date);
}

export function bomMonth(month: string) {
  // The aggregates are Gregorian months in the accounting time zone. Keep their labels exact.
  return month.replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]).replace("-", "/");
}
