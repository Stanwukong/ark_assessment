const zone = "Africa/Lagos";

const nairaFormat = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const numberFormat = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 3 });
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zone });

export const naira = (value: number) => nairaFormat.format(value);
/** For quoted prices in their own currency. */
export const money = (value: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: currency === "NGN" ? "narrowSymbol" : "code", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(value);
export const number = (value: number) => numberFormat.format(value);
export const percent = (value: number) => `${numberFormat.format(value)}%`;
/** For date-only values such as "2026-12-24". */
export const day = (value: string | null) => (value ? dateFormat.format(new Date(`${value}T00:00:00Z`)) : "—");
/** For timestamps, shown in Nigerian time. */
export const moment = (value: string | null) => (value ? timeFormat.format(new Date(value)) : "—");
/** Today's date in Nigeria, matching private.today() in the database. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());

/** "in_progress" becomes "In progress". */
export const label = (value: string) => {
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
