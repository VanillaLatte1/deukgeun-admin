export const GOAL_METRICS = {
  weight: { label: "체중", unit: "kg", max: 1000 },
  skeletal_muscle: { label: "골격근량", unit: "kg", max: 1000 },
  body_fat_percentage: { label: "체지방률", unit: "%", max: 100 },
  body_fat_mass: { label: "체지방량", unit: "kg", max: 1000 },
} as const;
export type GoalMetric = keyof typeof GOAL_METRICS;
export type PersonalGoal = { id: string } & (
  | { type: "measurement"; metric: GoalMetric; baseline: number; target: number }
  | { type: "practice"; weekly_sessions: number; minutes_per_session: number }
);
export type LegacyFinalGoal = { title: string | null; value: string | null; note: string | null };
export const MAX_PERSONAL_GOALS = 20;

export function parsePersonalGoals(raw: string): PersonalGoal[] {
  if (raw.length > 20000) throw new Error("개인 목표 입력이 너무 큽니다.");
  let input: unknown;
  try { input = JSON.parse(raw); } catch { throw new Error("개인 목표 형식이 올바르지 않습니다."); }
  if (!Array.isArray(input) || input.length > MAX_PERSONAL_GOALS) throw new Error(`개인 목표는 최대 ${MAX_PERSONAL_GOALS}개까지 등록할 수 있습니다.`);
  const ids = new Set<string>();
  function number(value: unknown, min: number, max: number, integer = false): number {
    if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") throw new Error("개인 목표의 수치를 입력하세요.");
    const result = Number(value);
    if (!Number.isFinite(result) || result < min || result > max || (integer && !Number.isInteger(result))) throw new Error(`개인 목표 수치는 ${min}~${max} 범위${integer ? "의 정수" : ""}로 입력하세요.`);
    if (!integer && Math.abs(result * 100 - Math.round(result * 100)) > 0.000001) throw new Error("개인 목표 수치는 소수 둘째 자리까지 입력하세요.");
    return result;
  }
  return input.map(value => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("개인 목표 형식이 올바르지 않습니다.");
    const row = value as Record<string, unknown>;
    if (typeof row.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id) || ids.has(row.id.toLowerCase())) throw new Error("개인 목표 식별자가 올바르지 않습니다. 화면을 새로 열어 주세요.");
    ids.add(row.id.toLowerCase());
    if (row.type === "practice") return { id: row.id, type: "practice", weekly_sessions: number(row.weekly_sessions, 1, 5, true), minutes_per_session: number(row.minutes_per_session, 1, 1440, true) };
    if (row.type !== "measurement" || typeof row.metric !== "string" || !Object.hasOwn(GOAL_METRICS, row.metric)) throw new Error("목표 종류와 신체 지표를 선택하세요.");
    const metric = row.metric as GoalMetric;
    return { id: row.id, type: "measurement", metric, baseline: number(row.baseline, 0, GOAL_METRICS[metric].max), target: number(row.target, 0, GOAL_METRICS[metric].max) };
  });
}

export function formatPersonalGoal(goal: PersonalGoal) {
  if (goal.type === "practice") return `매주 ${goal.weekly_sessions}회 · 1회 ${goal.minutes_per_session}분 운동`;
  const metric = GOAL_METRICS[goal.metric];
  return `${metric.label} ${goal.baseline} → ${goal.target}${metric.unit}`;
}

export function formatPersonalGoals(goals: PersonalGoal[] = [], legacy?: LegacyFinalGoal | null) {
  const original = legacy ? [legacy.title, legacy.value, legacy.note].filter(text => text !== null && text !== "").join(" · ") : "";
  return [...(original ? [original] : []), ...goals.map(formatPersonalGoal)];
}
