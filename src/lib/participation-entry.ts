import { addDays, isValidYmd, overlappingWeeks, weekStartForDate } from "./calendar";
import type { SettlementPeriod } from "./settlement-period";

export type EntryMode = "semester" | "midway";
export type EntrySelection = { entryMode: EntryMode; entryWeek: string };

export function midwayWeeks(period: SettlementPeriod) {
  return overlappingWeeks(period.startsAt, period.endsAt).slice(1);
}

export function entrySelection(period: SettlementPeriod, startsAt?: string | null): EntrySelection {
  const week = startsAt && isValidYmd(startsAt) ? weekStartForDate(startsAt) : "";
  return week && week > weekStartForDate(period.startsAt)
    ? { entryMode: "midway", entryWeek: week }
    : { entryMode: "semester", entryWeek: "" };
}

export function entryStart(period: SettlementPeriod, mode: string, week: string): string {
  if (mode === "semester") return period.startsAt;
  if (mode !== "midway") throw new Error("참여 방식을 선택하세요.");
  if (!isValidYmd(week) || !midwayWeeks(period).includes(week)) throw new Error("선택한 반기 안의 도중 참여 주차를 선택하세요.");
  return week;
}

export function entryWeekLabel(week: string, period: SettlementPeriod) {
  const end = addDays(week, 6) < period.endsAt ? addDays(week, 6) : period.endsAt;
  return `${week} ~ ${end}`;
}

export function entryExemptionHint(period: SettlementPeriod, mode: EntryMode, week: string) {
  if (mode !== "midway" || !midwayWeeks(period).includes(week)) return "";
  const next = addDays(week, 7);
  return `참여 주차 면제 · ${next > period.endsAt ? "반기 종료까지 목표 판정 제외" : `${Number(next.slice(5, 7))}월 ${Number(next.slice(8, 10))}일(일)부터 목표 적용`}`;
}
