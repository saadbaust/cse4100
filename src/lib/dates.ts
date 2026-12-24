// Bangladesh has no summer time, so Dhaka is always six hours ahead of UTC.
const OFFSET = "+06:00";
const ZONE = "Asia/Dhaka";

function parts(date: Date, options: Intl.DateTimeFormatOptions) {
  const list = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, ...options }).formatToParts(date);
  return Object.fromEntries(list.map(({ type, value }) => [type, value])) as Record<string, string>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 10 Jan 2027 */
export function formatDate(date: Date) {
  const { day, month, year } = parts(date, { day: "numeric", month: "numeric", year: "numeric" });
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

/** 10 Jan 2027, 5:00 pm */
export function formatDateTime(date: Date) {
  const { hour, minute } = parts(date, { hour: "numeric", minute: "2-digit", hourCycle: "h23" });
  const h = Number(hour);
  return `${formatDate(date)}, ${h % 12 || 12}:${minute} ${h < 12 ? "am" : "pm"}`;
}

/** The value for a date and time field, such as 2027-01-10T17:00. */
export function toDhakaInput(date: Date) {
  const p = parts(date, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Reads a date and time field as Dhaka time. Returns null when it is not a real date. */
export function fromDhakaInput(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return null;
  const date = new Date(`${text}:00${OFFSET}`);
  return !Number.isNaN(date.getTime()) && toDhakaInput(date) === text ? date : null;
}

/** Shows a plain date such as 2027-01-10, which has no time. */
export const formatDay = (day: string | null) => (day === null ? "not set" : formatDate(new Date(`${day}T00:00:00${OFFSET}`)));

/** "6 Jan – 21 Jan 2027". The first year is written only when it is another one. */
export function formatPeriod(first: string | null, last: string | null) {
  if (!first || !last) return "";
  const [from, to] = [formatDay(first), formatDay(last)];
  return `${first.slice(0, 4) === last.slice(0, 4) ? from.slice(0, -5) : from} – ${to}`;
}
