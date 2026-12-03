"use client";

import { HelpTooltip } from "@/components/help-tooltip";

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { ActionFeedbackModal } from "@/components/action-feedback-modal";
import type { MemberActionState } from "@/app/members/actions";
import { FormSelectField } from "@/components/form-select-field";
import { MemberGoalSettlementFields } from "@/components/member-goal-settlement-fields";
import { PersonalGoalsEditor } from "@/components/personal-goals-editor";
import { useMemberFormGuard } from "@/components/member-form-guard";
import { memberFormSnapshot } from "@/lib/member-form-state";
import { ParticipationEntryFields } from "@/components/participation-entry-fields";
import { entrySelection, midwayWeeks, type EntrySelection } from "@/lib/participation-entry";
import { Button } from "@/components/ui/button";
import { showSuccessToast } from "@/components/ui/toast";
import { OperationPeriodPicker } from "@/components/operation-period-picker";
import { type SettlementPeriod } from "@/lib/settlement-period";
import type { Participation } from "@/lib/participation";

type MemberOption = { id: string; name: string; gender: string | null };
type Props = {
  action: (prev: MemberActionState, form: FormData) => Promise<MemberActionState>;
  submitLabel: string;
  settlementPeriod: SettlementPeriod;
  periods: SettlementPeriod[];
  member?: MemberOption | null;
  registrationId?: string;
  participation?: Participation | null;
};
type DetailFormState = MemberActionState & { periodKey?: string };

export function MemberDetailForm({ action, submitLabel, settlementPeriod: initialPeriod, periods, member, registrationId, participation: p }: Props) {
  const router = useRouter();
  const [period, setPeriod] = useState(initialPeriod);
  const periodKey = `${period.year}-${period.half}`;
  const [initialMemberId] = useState(member?.id ?? registrationId);
  const [entry, setEntry] = useState(() => entrySelection(initialPeriod, p?.starts_at));
  // Controlled text/date/number fields survive React Action resets, including failures.
  const [draft, setDraft] = useState<Record<string, string>>(() => ({
    name: member?.name ?? "",
    target_minutes: p?.target_minutes == null ? "" : String(p.target_minutes),
    penalty_amount: p?.penalty_amount == null ? "" : String(p.penalty_amount),
    goal_proof_date: p?.goal_proof_date ?? "",
  }));
  const fieldProps = (name: string) => ({
    value: draft[name] ?? "",
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setDraft(current => ({ ...current, [name]: value }));
    },
  });
  const formRef = useRef<HTMLFormElement>(null);
  const baseline = useRef("");
  const dirtyRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const updateGuard = useMemberFormGuard();
  useEffect(() => {
    if (formRef.current) baseline.current = memberFormSnapshot(new FormData(formRef.current));
  }, []);
  const markChange = (name?: string, value?: string, nextPeriod = period, overrides: Record<string, string> = {}) => {
    if (!formRef.current) return;
    const fields = new FormData(formRef.current);
    fields.set("year", String(nextPeriod.year));
    fields.set("half", nextPeriod.half);
    fields.set("period_revision", nextPeriod.revision ?? "");
    for (const [key, nextValue] of Object.entries(overrides)) fields.set(key, nextValue);
    const snapshot = memberFormSnapshot(fields, name && value !== undefined ? { name, value } : undefined);
    dirtyRef.current = snapshot !== baseline.current;
    setDirty(dirtyRef.current);
    updateGuard({ dirty: dirtyRef.current, pending: false });
  };
  const [state, formAction, pending] = useActionState(async (previous: DetailFormState, form: FormData): Promise<DetailFormState> => {
    const submittedPeriodKey = `${form.get("year")}-${form.get("half")}`;
    updateGuard({ dirty: dirtyRef.current, pending: true });
    let result: MemberActionState;
    try {
      result = await action(previous, form);
    } catch {
      result = { ok: false, message: "저장 결과를 확인하지 못했습니다. 입력은 유지했습니다. 다시 저장하기 전에 목록에서 반영 여부를 확인해 주세요.", submittedAt: Date.now() };
    }
    if (result.ok) {
      baseline.current = memberFormSnapshot(form);
      dirtyRef.current = false;
      setDirty(false);
      showSuccessToast();
    }
    updateGuard({ dirty: dirtyRef.current, pending: false });
    if (result.ok && !member && result.memberId) {
      router.replace(`/members/${result.memberId}/edit?year=${form.get("year")}&half=${form.get("half")}`);
    }
    return { ...result, periodKey: submittedPeriodKey, memberId: result.memberId ?? previous.memberId,
      participationId: result.participationId ?? (previous.periodKey === submittedPeriodKey ? previous.participationId : undefined) };
  }, { ok: false, message: "", submittedAt: 0 });
  const savedMemberId = state.memberId ?? initialMemberId;
  const stateMatchesPeriod = state.periodKey === periodKey;
  const participationId = (stateMatchesPeriod ? state.participationId : undefined) ?? p?.id;
  const startsAt = entry.entryMode === "semester" ? period.startsAt : entry.entryWeek;
  const datesOutsidePeriod = (entry.entryMode === "midway" && entry.entryWeek && !midwayWeeks(period).includes(entry.entryWeek)) ||
    (member && draft.goal_proof_date && (draft.goal_proof_date < period.proofStartsAt || draft.goal_proof_date > period.proofEndsAt));
  function changePeriod(value: SettlementPeriod) {
    if (member || pending || (value.year === period.year && value.half === period.half)) return;
    const nextPeriod = periods.find(p => p.year === value.year && p.half === value.half);
    if (!nextPeriod) return;
    const nextEntry = {...entry, entryWeek: ""};
    setEntry(nextEntry);
    setPeriod(nextPeriod);
    markChange(undefined, undefined, nextPeriod, {entry_mode: nextEntry.entryMode, entry_week: "", starts_at: nextEntry.entryMode === "semester" ? nextPeriod.startsAt : "", ends_at: nextPeriod.endsAt});
  }
  function changeEntry(value: EntrySelection) {
    setEntry(value);
    markChange(undefined, undefined, period, {entry_mode: value.entryMode, entry_week: value.entryWeek, starts_at: value.entryMode === "semester" ? period.startsAt : value.entryWeek});
  }
  const goalFields = <section className="member-form-section">
    <div className="member-form-section-head"><h3 className="heading-with-help">반기 고정 주간 목표<HelpTooltip label="반기 고정 주간 목표">목표를 수정하면 선택한 반기 전체에 적용됩니다.</HelpTooltip></h3></div>
    <div className="member-form-grid member-form-grid-weekly">
      <FormSelectField label="주간 목표 횟수" name="target_sessions" onValueChange={value => markChange("target_sessions", value)} defaultValue={p?.target_sessions == null ? "" : String(p.target_sessions)} options={[{ value: "", label: "미확정" }, ...[1,2,3,4,5].map(n => ({ value: String(n), label: `${n}회` }))]} />
      <label>기본 운동 시간(분)<input type="number" name="target_minutes" min={1} max={1440} step={1} placeholder="미확정" {...fieldProps("target_minutes")} /></label>
    </div>
  </section>;
  return <>
    <form ref={formRef} action={formAction} onChange={() => markChange()} className="member-detail-form form-with-columns">
      <input type="hidden" name="member_id" value={savedMemberId ?? ""} />
      <input type="hidden" name="year" value={period.year} />
      <input type="hidden" name="half" value={period.half} />
      <input type="hidden" name="period_revision" value={period.revision ?? ""} />
      <input type="hidden" name="starts_at" value={startsAt} />
      <input type="hidden" name="end_mode" value="semester" />
      <input type="hidden" name="ends_at" value={period.endsAt} />
      <input type="hidden" name="partial_week_policy" value={p?.partial_week_policy ?? "pending"} />
      {participationId && <input type="hidden" name="participation_id" value={participationId} />}
      <fieldset className="member-form-fields" disabled={pending} inert={pending}>
        <div className="member-form-section-head"><h3 className="heading-with-help">{period.label} 회원 정보·목표<HelpTooltip label="회원 정보·목표">미확정 항목은 비워 둘 수 있으며, 관련 계산은 보류됩니다.</HelpTooltip></h3></div>
        {datesOutsidePeriod && <p className="error" role="alert">{member ? "입력한 날짜가 등록 기간과 다릅니다. 참여 주차와 증적 날짜를 선택한 반기에 맞게 수정해 주세요." : "선택한 반기에 맞는 도중 참여 주차를 선택해 주세요."}</p>}
        <div className="form-section-layout">
          <div className="form-section-column">
            <section className="member-form-section">
              <div className="member-form-section-head"><h3>회원 정보</h3></div>
              <div className="member-form-grid member-form-grid-basic">
                <label>이름<input name="name" required maxLength={100} {...fieldProps("name")} /></label>
                <FormSelectField label="성별" name="gender" onValueChange={value => markChange("gender", value)} defaultValue={member?.gender ?? ""} options={[{ value: "M", label: "남성" }, { value: "F", label: "여성" }]} />
              </div>
            </section>
            <section id="participation" className="member-form-section">
              <div className="member-form-section-head"><h3>참여 정보</h3></div>
              <ParticipationEntryFields period={period} value={entry} onChange={changeEntry}>
                <OperationPeriodPicker periods={periods} label={member ? "참여 반기" : "등록할 기간"} value={period} disabled={pending} onChange={changePeriod}
                  hrefForPeriod={member ? selected => `/members/${member.id}/edit?year=${selected.year}&half=${selected.half}` : undefined} />
              </ParticipationEntryFields>
            </section>
            {member && <>{goalFields}<PersonalGoalsEditor initialGoals={p?.personal_goals} legacyFinalGoal={p?.legacy_final_goal} onValueChange={markChange} /></>}
          </div>
          <div className="form-section-column">
            {member ? <MemberGoalSettlementFields settlementPeriod={period} participation={p} onValueChange={markChange} fieldProps={fieldProps} /> : <>
              {goalFields}
              <PersonalGoalsEditor initialGoals={p?.personal_goals} legacyFinalGoal={p?.legacy_final_goal} onValueChange={markChange} />
              <section className="member-form-section">
                <div className="member-form-section-head"><h3>벌금액 설정</h3></div>
                <div className="member-form-grid member-form-grid-weekly">
                  <label>본인 설정 벌금액<input type="number" name="penalty_amount" min={0} max={2147483647} step={1} placeholder="미확정" {...fieldProps("penalty_amount")} /></label>
                </div>
              </section>
            </>}
          </div>
        </div>
      </fieldset>
      <ActionFeedbackModal state={state} enabled={stateMatchesPeriod && !state.ok} />
      <div className="member-form-actions">
        <span className="member-unsaved-state" role="status">{dirty && !pending ? "저장하지 않은 변경사항" : ""}</span>
        <Button type="submit" size="lg" disabled={pending || (!member && stateMatchesPeriod && state.ok)}>
          {pending ? "저장 중..." : submitLabel}
        </Button>
      </div>
    </form>
  </>;
}
