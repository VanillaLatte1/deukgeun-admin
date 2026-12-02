import { isValidYmd, weekStartForDate } from "./calendar";
import { participatesInWeek, type ParticipationWindow } from "./participation";
import { periodForDate } from "./operation-period";
import type { SettlementPeriod } from "./settlement-period";

export function workoutParticipationGuidance(participations: ParticipationWindow[], memberId: string, date: string, periods: readonly SettlementPeriod[]) {
  if (!isValidYmd(date)) return null;
  const rows = participations.filter(p => p.member_id === memberId);
  if (rows.some(p => participatesInWeek(p, weekStartForDate(date)))) return null;
  const period = periodForDate(periods, date);
  if (!period) return {reason: "운동 날짜에 해당하는 운영 기간이 없습니다. 운영 일정을 먼저 확인해 주세요.", href: "/operation-periods"};
  const {year, half} = period;
  const row = rows.find(p => p.year === year && p.half === half);
  const reason = !row ? "해당 반기의 참여 정보가 등록되지 않았습니다."
    : row.status !== "confirmed" ? "참여 여부가 아직 미확정입니다."
    : !row.starts_at || !row.ends_at ? "참여 시작일과 종료일 확인이 필요합니다."
    : "선택한 주차가 확정된 참여 기간에 포함되지 않습니다. 운동 날짜와 참여 기간을 확인해 주세요.";
  return { reason, href: `/members/${memberId}/edit?year=${year}&half=${half}#participation` };
}
