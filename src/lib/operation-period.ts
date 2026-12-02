import { isValidYmd, todayYmd } from "./calendar";
import type { HalfYearKey, SettlementPeriod } from "./settlement-period";

export type OperationPeriodRow = {
  year: number; half: HalfYearKey; label: string; starts_at: string; ends_at: string;
  workout_proof_ends_at: string; proof_starts_at: string; proof_ends_at: string;
  final_deadline: string; updated_at: string;
};

export function toSettlementPeriod(row: OperationPeriodRow): SettlementPeriod {
  const month = Number(row.proof_starts_at.slice(5, 7));
  return { year: row.year, half: row.half, label: row.label, shortLabel: row.label,
    startsAt: row.starts_at, endsAt: row.ends_at, workoutProofEndsAt: row.workout_proof_ends_at,
    proofMonth: month, proofMonthLabel: "최종 목표", proofStartsAt: row.proof_starts_at,
    proofEndsAt: row.proof_ends_at, finalDeadline: row.final_deadline, revision: row.updated_at };
}

export function periodForDate(periods: readonly SettlementPeriod[], date: string) {
  return periods.find(period => period.startsAt <= date && period.endsAt >= date);
}

export function selectOperationPeriod(periods: readonly SettlementPeriod[], params: {year?: string | string[]; half?: string | string[]} = {}, today = todayYmd()) {
  const one = (value?: string | string[]) => Array.isArray(value) ? value[0] : value;
  if (params.year !== undefined || params.half !== undefined) {
    const found = periods.find(p => p.year === Number(one(params.year)) && p.half === one(params.half));
    if (!found) throw new Error("등록된 운영 기간을 선택해 주세요.");
    return found;
  }
  const ordered = [...periods].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return periodForDate(ordered, today) ?? ordered.find(p => p.startsAt > today) ?? ordered.at(-1) ?? null;
}

export function parseOperationPeriod(form: FormData) {
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const year = Number(text("year")), half = text("half");
  if (!Number.isInteger(year) || year < 2026 || year > 2100 || !["1", "2"].includes(half)) throw new Error("연도와 반기를 확인하세요.");
  const label = text("label");
  if (!label || label.length > 80) throw new Error("운영 기간 이름을 1~80자로 입력하세요.");
  const starts_at = text("starts_at"), ends_at = text("ends_at");
  if (![starts_at, ends_at].every(isValidYmd) || starts_at > ends_at) throw new Error("운영 시작일과 종료일을 확인하세요.");
  const monthStart = `${ends_at.slice(0, 7)}-01`;
  const proof_starts_at = text("proof_starts_at") || (monthStart < starts_at ? starts_at : monthStart);
  const proof_ends_at = text("proof_ends_at") || ends_at;
  const workout_proof_ends_at = text("workout_proof_ends_at") || ends_at;
  const final_deadline = text("final_deadline") || ends_at;
  if (![proof_starts_at, proof_ends_at, workout_proof_ends_at, final_deadline].every(isValidYmd) ||
    proof_starts_at < starts_at || proof_ends_at > ends_at || proof_starts_at > proof_ends_at ||
    workout_proof_ends_at < starts_at || workout_proof_ends_at > ends_at || final_deadline < ends_at) {
    throw new Error("증적 기간·운동 집계 종료일은 운영 기간 안에, 정산 마감일은 운영 종료일 이후로 설정하세요.");
  }
  return {year, half: half as HalfYearKey, label, starts_at, ends_at, workout_proof_ends_at, proof_starts_at, proof_ends_at, final_deadline};
}
