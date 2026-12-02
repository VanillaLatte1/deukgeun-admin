import { addDays, overlappingWeeks, weekStartForDate } from "./calendar";
import { getSettlementPeriod, type HalfYearKey, type SettlementPeriod } from "./settlement-period";

export const WEEKLY_SHORTFALL_FINE_AMOUNT = 10_000;
export type Participation = {
  period?: SettlementPeriod;
  id: string;
  member_id: string;
  year: number;
  half: HalfYearKey;
  status: "pending" | "confirmed";
  starts_at: string | null;
  ends_at: string | null;
  target_sessions: number | null;
  target_minutes: number | null;
  overall_goal_achieved: boolean | null;
  penalty_amount: number | null;
  goal_proof_achieved: boolean | null;
  goal_proof_date: string | null;
  goal_proof_note: string | null;
  // Retained for partial weeks outside the new member's midweek entry exemption.
  partial_week_policy: "pending" | "full";
  evidence_note: string | null;
};

export type ParticipationWindow = Pick<Participation, "member_id" | "year" | "half" | "status" | "starts_at" | "ends_at">;
export type CountableWorkout = { member_id: string; workout_date: string; duration_minutes?: number };
export type ExceptionKey = { member_id: string; week_start: string };
export type WeekResult = { weekStart: string; state: "outside" | "excused" | "first_week_exempt" | "pending" | "complete" | "shortfall"; done: number; partial: boolean };

// Only a new member's first confirmed midweek start is exempt. Sunday starts,
// returning members and semester renewals keep the existing assessment rules.
// Use the actual participation date, not the form submission or reporting date.
export function newMemberExemptWeek(p: ParticipationWindow, history: readonly ParticipationWindow[]) {
  if (p.status !== "confirmed" || !p.starts_at || !p.ends_at) return null;
  let firstStart = p.starts_at;
  for (const candidate of history) {
    if (candidate.member_id === p.member_id && candidate.status === "confirmed" && candidate.starts_at && candidate.ends_at && candidate.starts_at < firstStart) firstStart = candidate.starts_at;
  }
  const week = weekStartForDate(firstStart);
  // A new member's one exempt week can span two semesters; renewal adds no extra week.
  return firstStart === week || p.starts_at > addDays(week, 6) ? null : week;
}

export function participatesInWeek(p: ParticipationWindow, week: string) {
  return p.status === "confirmed" && p.starts_at !== null && p.ends_at !== null &&
    p.starts_at <= addDays(week, 6) && p.ends_at >= week;
}

export function workoutIsInParticipation(p: ParticipationWindow, date: string) {
  return p.status === "confirmed" && p.starts_at !== null && p.ends_at !== null &&
    date >= p.starts_at && date <= p.ends_at;
}

export function finalFinePolicy(p: Participation) {
  const period = p.period ?? getSettlementPeriod(p.year, p.half);
  if (p.status !== "confirmed" || !p.starts_at || !p.ends_at || p.target_sessions === null || p.target_minutes === null || p.overall_goal_achieved === null || p.penalty_amount === null) {
    return { amount: null, rate: null, reason: "참여·목표·최종 판정·벌금액 미확정" };
  }
  if (p.overall_goal_achieved) return { amount: 0, rate: 0, reason: "최종 목표 달성" };
  if (p.goal_proof_achieved === null || (p.goal_proof_achieved && (!p.goal_proof_date || p.goal_proof_date < period.proofStartsAt || p.goal_proof_date > period.proofEndsAt))) {
    return { amount: null, rate: null, reason: `${period.proofMonthLabel} 증적 정보 미확정` };
  }
  const rate = p.goal_proof_achieved ? 0.5 : 1;
  return { amount: Math.round(p.penalty_amount * rate), rate, reason: p.goal_proof_achieved ? `${period.proofMonthLabel} 운동 증적 확인` : "최종 목표 미달성·증적 없음" };
}

export function calculateParticipation(p: Participation, workouts: CountableWorkout[], exceptions: ExceptionKey[], from: string, to: string, history: readonly ParticipationWindow[] = [p]) {
  const period = p.period ?? getSettlementPeriod(p.year, p.half);
  const periodFrom = from > period.startsAt ? from : period.startsAt;
  const periodTo = to < period.workoutProofEndsAt ? to : period.workoutProofEndsAt;
  const reasons: string[] = [];
  const datesKnown = p.status === "confirmed" && p.starts_at !== null && p.ends_at !== null;
  if (!datesKnown) reasons.push("참여 여부 또는 참여 기간 미확정");
  const goalKnown = p.target_sessions !== null && p.target_sessions > 0 && p.target_minutes !== null;
  if (!goalKnown) reasons.push("주간 목표 또는 기본 운동 시간 미확정");
  const effectiveFrom = p.starts_at && p.starts_at > periodFrom ? p.starts_at : periodFrom;
  const effectiveTo = p.ends_at && p.ends_at < periodTo ? p.ends_at : periodTo;
  const counts = new Map<string, number>();
  for (const workout of workouts) {
    if (workout.member_id !== p.member_id || !workoutIsInParticipation(p, workout.workout_date) || workout.workout_date < periodFrom || workout.workout_date > periodTo) continue;
    const week = weekStartForDate(workout.workout_date);
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  const excused = new Set(exceptions.filter(e => e.member_id === p.member_id).map(e => e.week_start));
  const firstWeek = newMemberExemptWeek(p, history);
  const weeks: WeekResult[] = overlappingWeeks(periodFrom, periodTo).map(weekStart => {
    const weekEnd = addDays(weekStart, 6);
    const done = counts.get(weekStart) ?? 0;
    if (!datesKnown) return { weekStart, done, partial: false, state: "pending" };
    if (effectiveFrom > weekEnd || effectiveTo < weekStart || effectiveFrom > effectiveTo) return { weekStart, done, partial: false, state: "outside" };
    const partial = effectiveFrom > weekStart || effectiveTo < weekEnd;
    if (weekStart === firstWeek) return { weekStart, done, partial, state: "first_week_exempt" };
    // A genuine exemption remains distinct even when the week is partial.
    if (excused.has(weekStart)) return { weekStart, done, partial, state: "excused" };
    if (!goalKnown || (partial && p.partial_week_policy !== "full")) return { weekStart, done, partial, state: "pending" };
    return { weekStart, done, partial, state: done >= p.target_sessions! ? "complete" : "shortfall" };
  });
  if (weeks.some(w => w.partial && w.state === "pending") && p.partial_week_policy !== "full") reasons.push("반기 경계·참여 종료 주의 목표 계산 기준 확인 필요");
  const shortfalls = weeks.filter(w => w.state === "shortfall");
  const active = weeks.filter(w => w.state !== "outside" && w.state !== "excused" && w.state !== "first_week_exempt");
  const weeklyPending = !datesKnown || !goalKnown || weeks.some(w => w.state === "pending");
  const weeklyFineAmount = weeklyPending ? null : shortfalls.length * WEEKLY_SHORTFALL_FINE_AMOUNT;
  const final = finalFinePolicy(p);
  if (final.amount === null) reasons.push(final.reason);
  const hasEligibleWeek = datesKnown && weeks.some(w => w.state !== "outside");
  if (datesKnown && !hasEligibleWeek) reasons.push("기준 주차까지 참여 대상 주 없음");
  const totalFineAmount = weeklyFineAmount !== null && final.amount !== null && hasEligibleWeek ? weeklyFineAmount + final.amount : null;
  return {
    weeks, pendingReasons: [...new Set(reasons)], weeklyTargetSessions: p.target_sessions,
    activeWeeks: datesKnown ? active.length : null, excusedWeeks: weeks.filter(w => w.state === "excused").length,
    firstWeekExemptWeeks: weeks.filter(w => w.state === "first_week_exempt").length,
    firstWeekExemptStarts: weeks.filter(w => w.state === "first_week_exempt").map(w => w.weekStart),
    outsideWeeks: weeks.filter(w => w.state === "outside").length,
    targetSessionsTotal: weeklyPending ? null : active.length * p.target_sessions!,
    completedSessionsTotal: [...counts.values()].reduce((sum, count) => sum + count, 0),
    shortfallWeeks: weeklyPending ? null : shortfalls.length,
    shortfallWeekStarts: shortfalls.map(w => w.weekStart), weeklyFineAmount,
    finalGoalAchieved: p.overall_goal_achieved, penaltyAmount: p.penalty_amount,
    hasJuneGoalProof: p.goal_proof_achieved === true, juneGoalProofDate: p.goal_proof_date,
    finalFineRate: final.rate, finalFineReason: final.reason, finalFineAmount: hasEligibleWeek ? final.amount : null,
    totalFineAmount,
  };
}
