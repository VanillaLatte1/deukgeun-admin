import { addDays, isValidYmd, overlappingWeeks, todayYmd, weekStartForDate } from "./calendar";
import { periodForDate, selectOperationPeriod } from "./operation-period";
import type { SettlementPeriod } from "./settlement-period";

export type OperationWeekParams = {
  year?: string | string[];
  half?: string | string[];
  week?: string | string[];
};

export type OperationWeek = {
  weekStart: string;
  number: number;
  dateLabel: string;
  label: string;
};

export function selectOperationWeek(
  periods: readonly SettlementPeriod[],
  params: OperationWeekParams = {},
  today = todayYmd(),
) {
  const requestedWeek = (Array.isArray(params.week) ? params.week[0] : params.week)?.trim() ?? "";
  // Keep older week-only links usable, including a Monday operation start.
  const legacyPeriod = params.year === undefined && params.half === undefined
    && isValidYmd(requestedWeek) && weekStartForDate(requestedWeek) === requestedWeek
    ? periodForDate(periods, requestedWeek) ?? periods.find(period => overlappingWeeks(period.startsAt, period.endsAt).includes(requestedWeek))
    : undefined;
  const period = legacyPeriod ?? selectOperationPeriod(periods, params, today);
  if (!period) return null;

  const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  const weeks: OperationWeek[] = overlappingWeeks(period.startsAt, period.endsAt).map((weekStart, index) => {
    const from = weekStart < period.startsAt ? period.startsAt : weekStart;
    const weekEnd = addDays(weekStart, 6);
    const to = weekEnd > period.endsAt ? period.endsAt : weekEnd;
    const dateLabel = `${shortDate(from)} ~ ${shortDate(to)}`;
    return { weekStart, number: index + 1, dateLabel, label: `${index + 1}주차 (${dateLabel})` };
  });
  const selectedWeek = weeks.find(week => week.weekStart === requestedWeek)
    ?? weeks.find(week => week.weekStart === weekStartForDate(today))
    ?? (today < period.startsAt ? weeks[0] : weeks[weeks.length - 1]);
  return { period, weeks, selectedWeek };
}
