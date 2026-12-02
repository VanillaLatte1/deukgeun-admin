// Date-only arithmetic is UTC; today's business date is always Asia/Seoul.
export function todayYmd(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function isValidYmd(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekStartForDate(value: string) {
  return addDays(value, -new Date(`${value}T00:00:00Z`).getUTCDay());
}

export function overlappingWeeks(from: string, to: string) {
  const weeks: string[] = [];
  if (from > to) return weeks;
  for (let week = weekStartForDate(from); week <= to; week = addDays(week, 7)) weeks.push(week);
  return weeks;
}
