"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import { Info } from "lucide-react";
import type { MemberActionState } from "@/app/members/actions";
import { FormSelectField } from "@/components/form-select-field";
import { MemberGoalSettlementFields } from "@/components/member-goal-settlement-fields";
import { useMemberFormGuard } from "@/components/member-form-guard";
import { defaultMemberStart, memberFormSnapshot } from "@/lib/member-form-state";
import { Button } from "@/components/ui/button";
import { showSuccessToast } from "@/components/ui/toast";
import { OperationPeriodPicker } from "@/components/operation-period-picker";
import { type SettlementPeriod } from "@/lib/settlement-period";
import { newMemberExemptWeek, type Participation, type ParticipationWindow } from "@/lib/participation";
import { addDays, isValidYmd, todayYmd } from "@/lib/calendar";

type MemberOption = { id: string; name: string; gender: string | null };
type Props = {
  action: (prev: MemberActionState, form: FormData) => Promise<MemberActionState>;
  submitLabel: string;
  settlementPeriod: SettlementPeriod;
  periods: SettlementPeriod[];
  member?: MemberOption | null;
  registrationId?: string;
  participation?: Participation | null;
  participationHistory?: readonly ParticipationWindow[];
  today?: string;
};
type DetailFormState = MemberActionState & { periodKey?: string };

export function MemberDetailForm({ action, submitLabel, settlementPeriod: initialPeriod, periods, member, registrationId, participation: p, participationHistory, today = todayYmd() }: Props) {
  const router = useRouter();
  const [period, setPeriod] = useState(initialPeriod);
  const periodKey = `${period.year}-${period.half}`;
  const [initialMemberId] = useState(member?.id ?? registrationId);
  const [participationStatus, setParticipationStatus] = useState(p?.status ?? "pending");
  const [endingEarly, setEndingEarly] = useState(Boolean(member && p?.ends_at && p.ends_at !== initialPeriod.endsAt));
  const startDateEdited = useRef(false);
  // Controlled text/date/number fields survive React Action resets, including failures.
  const [draft, setDraft] = useState<Record<string, string>>(() => ({
    name: member?.name ?? "", starts_at: p ? p.starts_at ?? "" : member ? initialPeriod.startsAt : defaultMemberStart(initialPeriod, today), ends_at: p?.ends_at ?? initialPeriod.endsAt,
    target_minutes: p?.target_minutes == null ? "" : String(p.target_minutes),
    penalty_amount: p?.penalty_amount == null ? "" : String(p.penalty_amount),
    goal_proof_date: p?.goal_proof_date ?? "", goal_proof_note: p?.goal_proof_note ?? "", evidence_note: p?.evidence_note ?? "",
  }));
  const fieldProps = (name: string) => ({
    value: draft[name] ?? "",
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = event.target.value;
      if (name === "starts_at") startDateEdited.current = true;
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
  const endsAt = endingEarly ? draft.ends_at : period.endsAt;
  const datesOutsidePeriod = [draft.starts_at, endsAt].some(date => date && (date < period.startsAt || date > period.endsAt)) ||
    (member && draft.goal_proof_date && (draft.goal_proof_date < period.proofStartsAt || draft.goal_proof_date > period.proofEndsAt));
  function changePeriod(value: SettlementPeriod) {
    if (member || pending || (value.year === period.year && value.half === period.half)) return;
    const nextPeriod = periods.find(p => p.year === value.year && p.half === value.half);
    if (!nextPeriod) return;
    const nextDates = { starts_at: startDateEdited.current ? draft.starts_at : defaultMemberStart(nextPeriod, today), ends_at: nextPeriod.endsAt };
    setDraft(current => ({...current, ...nextDates}));
    setPeriod(nextPeriod);
    markChange(undefined, undefined, nextPeriod, nextDates);
  }
  function toggleEarlyEnd() {
    if (!member || pending) return;
    const next = !endingEarly;
    const nextEnd = next ? today >= (draft.starts_at || period.startsAt) && today <= period.endsAt ? today : "" : period.endsAt;
    setEndingEarly(next);
    setDraft(current => ({...current, ends_at: nextEnd}));
    markChange("end_mode", next ? "custom" : "semester", period, {ends_at: nextEnd});
  }
  // Preview the selected dates without changing the saved participation status.
  const validStart = isValidYmd(draft.starts_at) && draft.starts_at >= period.startsAt && draft.starts_at <= period.endsAt;
  const validEnd = isValidYmd(endsAt) && endsAt >= draft.starts_at && endsAt <= period.endsAt;
  const preview = { member_id: savedMemberId ?? "new-member", year: period.year, half: period.half,
    status: "confirmed" as const, starts_at: draft.starts_at, ends_at: endsAt };
  // Replace the edited semester with the draft so its old start date cannot skew the preview.
  const otherPeriods = (participationHistory ?? []).filter(item => item.year !== period.year || item.half !== period.half);
  const exemptWeek = validStart && validEnd && (!member || participationHistory !== undefined)
    ? newMemberExemptWeek(preview, otherPeriods) : null;
  const goalStartsAt = exemptWeek ? addDays(exemptWeek, 7) : null;
  const exemptionHint = goalStartsAt ? `${participationStatus === "pending" ? "참여 확정 시 " : ""}첫 주 면제 · ${preview.ends_at < goalStartsAt
    ? "참여 종료일까지 목표 판정 제외"
    : `${Number(goalStartsAt.slice(5, 7))}월 ${Number(goalStartsAt.slice(8, 10))}일(일)부터 목표 적용`}` : "";
  const goalFields = <section className="member-form-section">
    <div className="member-form-section-head"><h3>반기 고정 주간 목표</h3><p>목표 수정은 선택 반기 전체에 적용됩니다.</p></div>
    <div className="member-form-grid member-form-grid-weekly">
      <FormSelectField label="주간 목표 횟수" name="target_sessions" onValueChange={value => markChange("target_sessions", value)} defaultValue={p?.target_sessions == null ? "" : String(p.target_sessions)} options={[{ value: "", label: "미확정" }, ...[1,2,3,4,5].map(n => ({ value: String(n), label: `${n}회` }))]} />
      <label>기본 운동 시간(분)<input type="number" name="target_minutes" min={1} max={1440} step={1} placeholder="미확정" {...fieldProps("target_minutes")} /></label>
    </div>
  </section>;
  const evidenceNote = <label className="member-form-note">참여·목표 확인 근거<textarea name="evidence_note" rows={3} {...fieldProps("evidence_note")} /></label>;
  return <>
    <form ref={formRef} action={formAction} onChange={() => markChange()} className="member-detail-form form-with-columns">
      <input type="hidden" name="member_id" value={savedMemberId ?? ""} />
      <input type="hidden" name="year" value={period.year} />
      <input type="hidden" name="half" value={period.half} />
      <input type="hidden" name="period_revision" value={period.revision ?? ""} />
      <input type="hidden" name="end_mode" value={endingEarly ? "custom" : "semester"} />
      {!endingEarly && <input type="hidden" name="ends_at" value={period.endsAt} />}
      <input type="hidden" name="partial_week_policy" value={p?.partial_week_policy ?? "pending"} />
      {participationId && <input type="hidden" name="participation_id" value={participationId} />}
      <fieldset className="member-form-fields" disabled={pending} inert={pending}>
        {!member && <div className="member-registration-period"><OperationPeriodPicker periods={periods} label="등록할 기간" value={period} disabled={pending} onChange={changePeriod} /></div>}
        <div className="member-form-notice"><strong>{period.label} 회원 정보·목표</strong><span>확인된 값만 입력하세요. 미확정 항목은 비워 두면 계산을 보류합니다.</span></div>
        {datesOutsidePeriod && <p className="error" role="alert">{member ? "입력한 날짜가 등록 기간과 다릅니다. 참여 날짜와 증적 날짜를 선택한 기간에 맞게 수정해 주세요." : "입력한 참여 날짜가 등록 기간과 다릅니다. 선택한 기간 안으로 수정해 주세요."}</p>}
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
              <div className="member-form-grid member-form-grid-basic member-participation-grid">
                <FormSelectField label="참여 확인 상태" name="status" onValueChange={value => { setParticipationStatus(value === "confirmed" ? "confirmed" : "pending"); markChange("status", value); }} defaultValue={p?.status ?? "pending"} options={[{ value: "pending", label: "미확정" }, { value: "confirmed", label: "참여 확정" }]} />
                <div className="member-start-date-field">
                  <div className="member-start-date-label"><label htmlFor="member-participation-start">참여 시작일</label><FirstWeekHelp disabled={pending} /></div>
                  <input id="member-participation-start" type="date" name="starts_at" min={period.startsAt} max={period.endsAt} required={participationStatus === "confirmed"} aria-describedby={exemptionHint ? "member-first-week-hint" : undefined} {...fieldProps("starts_at")} />
                  <span id="member-first-week-hint" className="member-first-week-hint" role="status">{exemptionHint}</span>
                </div>
                {endingEarly && <label id="member-end-date-field">참여 종료일<input type="date" name="ends_at" min={draft.starts_at || period.startsAt} max={period.endsAt} required {...fieldProps("ends_at")} /></label>}
              </div>
              <div className="member-end-setting">
                <span>{endingEarly ? "설정한 종료일까지 참여합니다." : `운영 종료일(${period.endsAt})까지 참여합니다.`}</span>
                {member && <Button type="button" variant="outline" size="sm" aria-expanded={endingEarly} aria-controls={endingEarly ? "member-end-date-field" : undefined} onClick={toggleEarlyEnd}>{endingEarly ? "운영 종료일까지 참여" : "중도 종료 설정"}</Button>}
              </div>
            </section>
            {member && <>{goalFields}{evidenceNote}</>}
          </div>
          <div className="form-section-column">
            {member ? <MemberGoalSettlementFields settlementPeriod={period} participation={p} onValueChange={markChange} fieldProps={fieldProps} /> : <>
              {goalFields}
              <section className="member-form-section">
                <div className="member-form-section-head"><h3>벌금액 설정</h3><p>참여 전에 정하는 개인 벌금액입니다.</p></div>
                <div className="member-form-grid member-form-grid-weekly">
                  <label>본인 설정 벌금액<input type="number" name="penalty_amount" min={0} max={2147483647} step={1} placeholder="미확정" {...fieldProps("penalty_amount")} /></label>
                </div>
              </section>
              {evidenceNote}
            </>}
          </div>
        </div>
      </fieldset>
      {stateMatchesPeriod && state.message && !state.ok ? <p className="error" role="alert">{state.message}</p> : null}
      <div className="member-form-actions">
        <span className="member-unsaved-state" role="status">{dirty && !pending ? "저장하지 않은 변경사항" : ""}</span>
        <Button type="submit" size="lg" disabled={pending || (!member && stateMatchesPeriod && state.ok)}>
          {pending ? "저장 중..." : submitLabel}
        </Button>
      </div>
    </form>
  </>;
}

function FirstWeekHelp({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return <Popover.Root open={open && !disabled} onOpenChange={setOpen}>
    <Popover.Trigger openOnHover delay={200} disabled={disabled} aria-label="첫 주 면제 안내"
      render={<Button type="button" variant="ghost" size="icon-xs" />}><Info aria-hidden="true" /></Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner side="top" align="start" sideOffset={8} collisionPadding={12} className="member-help-positioner">
        <Popover.Popup className="member-help-popup" initialFocus={type => type === "keyboard"}>
          <Popover.Title className="sr-only">첫 주 면제 안내</Popover.Title>
          <Popover.Description>신규 회원이 주중(월~토)에 참여하면 해당 주는 목표 판정과 주간 벌금에서 제외됩니다. 다음 일요일부터 적용하며, 운동 기록은 남길 수 있습니다.</Popover.Description>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}
