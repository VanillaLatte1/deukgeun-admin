"use client";
import type { ChangeEventHandler } from "react";
import { FormSelectField } from "@/components/form-select-field";
import type { SettlementPeriod } from "@/lib/settlement-period";
import type { Participation } from "@/lib/participation";

export function MemberGoalSettlementFields({ settlementPeriod: period, participation: p, onValueChange, fieldProps }: { settlementPeriod: SettlementPeriod; participation?: Participation | null; onValueChange?: (name: string, value: string) => void; fieldProps: (name: string) => { value: string; onChange: ChangeEventHandler<HTMLInputElement> } }) {
  return <section className="member-form-section member-form-section-emphasis">
    <div className="member-form-section-head"><h3>{period.label} 최종 목표·정산</h3><p>개인 목표 인증 기간: {period.proofStartsAt} ~ {period.proofEndsAt}</p></div>
    <div className="member-form-grid member-form-grid-settlement">
      <FormSelectField label="최종 목표 달성 여부" name="overall_goal_achieved" onValueChange={value => onValueChange?.("overall_goal_achieved", value)} defaultValue={p?.overall_goal_achieved == null ? "pending" : String(p.overall_goal_achieved)} options={[{ value: "pending", label: "미확정" }, { value: "true", label: "달성" }, { value: "false", label: "미달성" }]} />
      <label>본인 설정 벌금액<input type="number" name="penalty_amount" min={0} max={2147483647} step={1} placeholder="미확정" {...fieldProps("penalty_amount")} /></label>
      <FormSelectField label="개인 목표 인증 자료" name="goal_proof_achieved" onValueChange={value => onValueChange?.("goal_proof_achieved", value)} defaultValue={p?.goal_proof_achieved == null ? "pending" : String(p.goal_proof_achieved)} options={[{ value: "pending", label: "미확정" }, { value: "true", label: "있음" }, { value: "false", label: "없음" }]} />
      <label>인증 날짜<input type="date" name="goal_proof_date" min={period.proofStartsAt} max={period.proofEndsAt} {...fieldProps("goal_proof_date")} /></label>
    </div>
  </section>;
}
