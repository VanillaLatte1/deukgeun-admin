"use client";
import type { ChangeEventHandler } from "react";
import { FormSelectField } from "@/components/form-select-field";
import type { SettlementPeriod } from "@/lib/settlement-period";
import type { Participation } from "@/lib/participation";

export function MemberGoalSettlementFields({ settlementPeriod: period, participation: p, onValueChange, fieldProps }: { settlementPeriod: SettlementPeriod; participation?: Participation | null; onValueChange?: (name: string, value: string) => void; fieldProps: (name: string) => { value: string; onChange: ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement> } }) {
  return <section className="member-form-section member-form-section-emphasis">
    <div className="member-form-section-head"><h3>{period.label} 최종 목표·정산</h3><p>확인 전에는 미확정으로 유지합니다. 증적은 {period.proofStartsAt} ~ {period.proofEndsAt} 기준입니다.</p></div>
    <div className="member-form-grid member-form-grid-settlement">
      <FormSelectField label="최종 목표 달성 여부" name="overall_goal_achieved" onValueChange={value => onValueChange?.("overall_goal_achieved", value)} defaultValue={p?.overall_goal_achieved == null ? "pending" : String(p.overall_goal_achieved)} options={[{ value: "pending", label: "미확정" }, { value: "true", label: "달성" }, { value: "false", label: "미달성" }]} />
      <label>본인 설정 벌금액<input type="number" name="penalty_amount" min={0} max={2147483647} step={1} placeholder="미확정" {...fieldProps("penalty_amount")} /></label>
      <FormSelectField label={`${period.proofMonthLabel} 운동 증적`} name="goal_proof_achieved" onValueChange={value => onValueChange?.("goal_proof_achieved", value)} defaultValue={p?.goal_proof_achieved == null ? "pending" : String(p.goal_proof_achieved)} options={[{ value: "pending", label: "미확정" }, { value: "true", label: "있음" }, { value: "false", label: "없음" }]} />
      <label>증적 날짜<input type="date" name="goal_proof_date" min={period.proofStartsAt} max={period.proofEndsAt} {...fieldProps("goal_proof_date")} /></label>
      <label className="span-3">증적 메모<textarea name="goal_proof_note" rows={3} {...fieldProps("goal_proof_note")} /></label>
    </div>
  </section>;
}
