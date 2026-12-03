"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { FormSelectField } from "@/components/form-select-field";
import { Button } from "@/components/ui/button";
import { GOAL_METRICS, MAX_PERSONAL_GOALS, type GoalMetric, type LegacyFinalGoal, type PersonalGoal } from "@/lib/personal-goals";

type GoalDraft = { id: string; type: "measurement" | "practice"; metric: GoalMetric; baseline: string; target: string; weekly_sessions: string; minutes_per_session: string };
function toDraft(goal: PersonalGoal): GoalDraft {
  return { id: goal.id, type: goal.type, metric: goal.type === "measurement" ? goal.metric : "weight",
    baseline: goal.type === "measurement" ? String(goal.baseline) : "", target: goal.type === "measurement" ? String(goal.target) : "",
    weekly_sessions: goal.type === "practice" ? String(goal.weekly_sessions) : "", minutes_per_session: goal.type === "practice" ? String(goal.minutes_per_session) : "" };
}
function serialize(goals: GoalDraft[]) {
  return JSON.stringify(goals.map(g => g.type === "practice"
    ? { id: g.id, type: g.type, weekly_sessions: g.weekly_sessions, minutes_per_session: g.minutes_per_session }
    : { id: g.id, type: g.type, metric: g.metric, baseline: g.baseline, target: g.target }));
}

export function PersonalGoalsEditor({ initialGoals = [], legacyFinalGoal, onValueChange }: { initialGoals?: PersonalGoal[]; legacyFinalGoal?: LegacyFinalGoal | null; onValueChange: (name: string, value: string) => void }) {
  const [goals, setGoals] = useState(() => initialGoals.map(toDraft));
  function change(next: GoalDraft[]) {
    setGoals(next);
    onValueChange("personal_goals", serialize(next));
  }
  function edit(id: string, patch: Partial<GoalDraft>) { change(goals.map(g => g.id === id ? { ...g, ...patch } : g)); }
  function add() {
    change([...goals, { id: crypto.randomUUID(), type: "measurement", metric: "weight", baseline: "", target: "", weekly_sessions: "", minutes_per_session: "" }]);
  }
  return <section className="member-form-section personal-goals-editor" onChange={event => event.stopPropagation()}>
    <div className="member-form-section-head personal-goals-heading">
      <h3>개인 목표</h3>
      <Button type="button" variant="outline" size="sm" onClick={add} disabled={goals.length >= MAX_PERSONAL_GOALS}><Plus size={16} aria-hidden="true" />목표 추가</Button>
    </div>
    <input type="hidden" name="personal_goals" value={serialize(goals)} />
    {goals.length === 0 && !legacyFinalGoal && <p className="personal-goals-empty">등록된 개인 목표가 없습니다.</p>}
    <div className="personal-goals-list">
      {legacyFinalGoal && <div className="personal-goal-card" role="group" aria-label="최종 목표">
        <div className="member-form-grid personal-goal-fields">
          <label>목표명<input type="text" readOnly value={legacyFinalGoal.title ?? ""} /></label>
          <label>목표값<input type="text" readOnly value={legacyFinalGoal.value ?? ""} /></label>
          {legacyFinalGoal.note !== null && <label className="span-3">목표 메모<textarea readOnly value={legacyFinalGoal.note} rows={2} /></label>}
        </div>
      </div>}
      {goals.map((goal, index) => <div className="personal-goal-card" key={goal.id} role="group" aria-label={`개인 목표 ${index + 1}`}>
        <div className="personal-goal-card-head"><strong>목표 {index + 1}</strong><Button type="button" variant="ghost" size="sm" aria-label={`목표 ${index + 1} 삭제`} onClick={() => change(goals.filter(g => g.id !== goal.id))}><Trash2 size={15} aria-hidden="true" />삭제</Button></div>
        <div className="member-form-grid personal-goal-fields">
          <FormSelectField label="목표 종류" name={`goal-type-${goal.id}`} submitValue={false} defaultValue={goal.type} options={[{ value: "measurement", label: "신체 수치" }, { value: "practice", label: "운동 실천" }]} onValueChange={value => edit(goal.id, { type: value as GoalDraft["type"] })} />
          {goal.type === "measurement" ? <>
            <FormSelectField label="신체 지표" name={`goal-metric-${goal.id}`} submitValue={false} defaultValue={goal.metric} options={Object.entries(GOAL_METRICS).map(([value, metric]) => ({ value, label: `${metric.label} (${metric.unit})` }))} onValueChange={value => edit(goal.id, { metric: value as GoalMetric })} />
            <label>시작 수치 ({GOAL_METRICS[goal.metric].unit})<input type="number" required min={0} max={GOAL_METRICS[goal.metric].max} step="0.01" value={goal.baseline} onChange={e => edit(goal.id, { baseline: e.target.value })} /></label>
            <label>목표 수치 ({GOAL_METRICS[goal.metric].unit})<input type="number" required min={0} max={GOAL_METRICS[goal.metric].max} step="0.01" value={goal.target} onChange={e => edit(goal.id, { target: e.target.value })} /></label>
          </> : <>
            <label>매주 운동 횟수<input type="number" required min={1} max={5} step={1} value={goal.weekly_sessions} onChange={e => edit(goal.id, { weekly_sessions: e.target.value })} /></label>
            <label>1회 운동 시간(분)<input type="number" required min={1} max={1440} step={1} value={goal.minutes_per_session} onChange={e => edit(goal.id, { minutes_per_session: e.target.value })} /></label>
          </>}
        </div>
      </div>)}
    </div>
  </section>;
}
