import { isValidYmd } from "./calendar";
import { getSettlementPeriod, type SettlementPeriod } from "./settlement-period";
import type { Participation } from "./participation";
import { parsePersonalGoals } from "./personal-goals";
import { entryStart } from "./participation-entry";

function text(form: FormData, key: string) { return String(form.get(key) ?? "").trim(); }
function optionalInteger(form: FormData, key: string, min: number, max: number) {
  const raw = text(form, key);
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${key}: ${min}~${max} 사이의 정수를 입력하세요.`);
  return value;
}
function optionalBoolean(form: FormData, key: string) {
  const value = text(form, key);
  if (!value || value === "pending") return null;
  if (value !== "true" && value !== "false") throw new Error("판정 값이 올바르지 않습니다.");
  return value === "true";
}
function optionalDate(form: FormData, key: string) {
  const value = text(form, key);
  if (!value) return null;
  if (!isValidYmd(value)) throw new Error("날짜를 올바르게 입력하세요.");
  return value;
}
export function parseParticipationInput(form: FormData, registeredPeriod?: SettlementPeriod): Omit<Participation, "id" | "member_id" | "period"> {
  const year = optionalInteger(form, "year", 2026, 2100);
  const half = text(form, "half");
  if (year === null || (half !== "1" && half !== "2")) throw new Error("연도와 반기를 선택하세요.");
  const period = registeredPeriod ?? getSettlementPeriod(year, half);
  if (period.year !== year || period.half !== half) throw new Error("등록된 운영 기간을 선택해 주세요.");
  // Saving a participation registers a confirmed member; status is not client-editable.
  const status = "confirmed";
  const partialPolicy = text(form, "partial_week_policy") || "pending";
  if (partialPolicy !== "full" && partialPolicy !== "pending") throw new Error("반기 경계·참여 종료 주의 목표 계산 방식을 선택하세요.");
  const endMode = text(form, "end_mode");
  if (endMode && endMode !== "semester" && endMode !== "custom") throw new Error("참여 종료 방식이 올바르지 않습니다.");
  const entryMode = text(form, "entry_mode");
  const starts = form.has("entry_mode") ? entryStart(period, entryMode, text(form, "entry_week")) : optionalDate(form, "starts_at");
  // Derive the automatic end on the server; legacy submissions keep their explicit dates.
  const ends = entryMode || endMode === "semester" ? period.endsAt : optionalDate(form, "ends_at");
  if (!entryMode && endMode === "custom" && !ends) throw new Error("중도 종료일을 입력하세요.");
  if (!starts) throw new Error("참여 시작일을 입력하세요.");
  if (!ends) throw new Error("참여 종료일을 확인하세요.");
  if ([starts, ends].some(d => d && (d < period.startsAt || d > period.endsAt)) || (starts && ends && starts > ends)) throw new Error("참여 기간은 선택 반기 안에서 시작일부터 종료일 순서로 입력하세요.");
  const proof = optionalBoolean(form, "goal_proof_achieved");
  const proofDate = optionalDate(form, "goal_proof_date");
  if (proof === true && (!proofDate || proofDate < period.proofStartsAt || proofDate > period.proofEndsAt)) throw new Error("개인 목표 인증 날짜를 해당 반기의 인증 기간 안으로 입력하세요.");
  return { year, half, status, starts_at: starts, ends_at: ends,
    // Older clients and transfer forms omit this field; never erase their saved goals.
    ...(form.has("personal_goals") ? { personal_goals: parsePersonalGoals(text(form, "personal_goals")) } : {}),
    target_sessions: optionalInteger(form, "target_sessions", 1, 5), target_minutes: optionalInteger(form, "target_minutes", 1, 1440),
    overall_goal_achieved: optionalBoolean(form, "overall_goal_achieved"), penalty_amount: optionalInteger(form, "penalty_amount", 0, 2147483647),
    goal_proof_achieved: proof, goal_proof_date: proof === true ? proofDate : null,
    partial_week_policy: partialPolicy };
}
