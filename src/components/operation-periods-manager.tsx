"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { showSuccessToast } from "@/components/ui/toast";
import { useMemberFormGuard } from "@/components/member-form-guard";
import { saveOperationPeriodAction, type OperationPeriodState } from "@/app/operation-periods/actions";
import type { HalfYearKey, SettlementPeriod } from "@/lib/settlement-period";

export function OperationPeriodsManager({periods, counts, today}: {periods: SettlementPeriod[]; counts: Record<string, number>; today: string}) {
  const [selected, setSelected] = useState("");
  const [editorRevision, setEditorRevision] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const period = periods.find(p => `${p.year}-${p.half}` === selected);
  const changeSelection = (key: string) => {
    if (saving || (dirty && !window.confirm("저장하지 않은 입력을 버리고 다른 일정을 열까요?"))) return;
    setDirty(false); setSelected(key); setEditorRevision(value => value + 1);
  };
  return <section className="panel operation-period-manager">
    <div className="operation-period-list">
      <div className="section-head"><h3>등록된 운영 기간</h3><Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => changeSelection("")}>새 운영 기간</Button></div>
      {!periods.length && <p>등록된 운영 기간이 없습니다. 첫 일정을 등록해 주세요.</p>}
      {[...periods].sort((a, b) => b.startsAt.localeCompare(a.startsAt)).map(p => {
        const key = `${p.year}-${p.half}`;
        return <Button key={key} type="button" variant="outline" className="operation-period-row" aria-pressed={selected === key} disabled={saving} onClick={() => changeSelection(key)}>
          <span><strong>{p.label}</strong><small>{p.startsAt} ~ {p.endsAt}</small></span>
          <span>{today < p.startsAt ? "예정" : today > p.endsAt ? "종료" : "운영 중"}<small>참여 {counts[key] ?? 0}명</small></span>
        </Button>;
      })}
    </div>
    <OperationPeriodForm key={period ? `${selected}-${period.revision}-${editorRevision}` : `new-${editorRevision}`} period={period} locked={Boolean(counts[selected])} today={today}
      onDirty={setDirty} onSaving={setSaving} onSaved={setSelected} />
  </section>;
}

function OperationPeriodForm({period, locked, today, onDirty, onSaving, onSaved}: {
  period?: SettlementPeriod; locked: boolean; today: string;
  onDirty: (dirty: boolean) => void; onSaving: (pending: boolean) => void; onSaved: (key: string) => void;
}) {
  const router = useRouter();
  const updateGuard = useMemberFormGuard();
  const [year, setYear] = useState(period?.year ?? Number(today.slice(0, 4)));
  const [half, setHalf] = useState<HalfYearKey>(period?.half ?? (Number(today.slice(5, 7)) <= 6 ? "1" : "2"));
  const [draft, setDraft] = useState({label: period?.label ?? `${year}년 ${half === "1" ? "상반기" : "하반기"}`, starts_at: period?.startsAt ?? "", ends_at: period?.endsAt ?? "",
    proof_starts_at: period?.proofStartsAt ?? "", proof_ends_at: period?.proofEndsAt ?? "", workout_proof_ends_at: period?.workoutProofEndsAt ?? "", final_deadline: period?.finalDeadline ?? ""});
  const change = () => { onDirty(true); updateGuard({dirty: true, pending: false}); };
  const changeIdentity = (nextYear: number, nextHalf: HalfYearKey) => {
    const defaultLabel = `${year}년 ${half === "1" ? "상반기" : "하반기"}`;
    if (draft.label === defaultLabel) setDraft(current => ({...current, label: `${nextYear}년 ${nextHalf === "1" ? "상반기" : "하반기"}`}));
    setYear(nextYear); setHalf(nextHalf); change();
  };
  const field = (key: keyof typeof draft) => ({value: draft[key], onChange: (event: React.ChangeEvent<HTMLInputElement>) => { setDraft(current => ({...current, [key]: event.target.value})); change(); }});
  const [state, action, pending] = useActionState(async (previous: OperationPeriodState, form: FormData) => {
    onSaving(true); updateGuard({dirty: true, pending: true});
    let result: OperationPeriodState;
    try { result = await saveOperationPeriodAction(previous, form); }
    catch { result = {ok: false, message: "저장 결과를 확인하지 못했습니다. 입력은 유지했습니다. 목록의 반영 여부를 확인해 주세요.", submittedAt: Date.now()}; }
    onSaving(false); onDirty(!result.ok); updateGuard({dirty: !result.ok, pending: false});
    if (result.ok) { showSuccessToast(); onSaved(`${result.year}-${result.half}`); router.refresh(); }
    return result;
  }, {ok: false, message: "", submittedAt: 0});
  return <form action={action} className="operation-period-editor">
    <h3>{period ? "운영 기간 수정" : "운영 기간 등록"}</h3>
    <input type="hidden" name="year" value={year} /><input type="hidden" name="half" value={half} />
    <input type="hidden" name="revision" value={period?.revision ?? ""} />
    <fieldset disabled={pending} className="member-form-fields">
      <div className="member-form-grid">
        <label>연도<input type="number" min={2026} max={2100} value={year} readOnly={Boolean(period)} onChange={e => changeIdentity(Number(e.target.value), half)} required /></label>
        <div><span className="operation-period-field-label">반기</span><div className="operation-period-half-buttons">
          {(["1", "2"] as const).map(value => <Button key={value} type="button" variant={half === value ? "secondary" : "outline"} disabled={Boolean(period)} aria-pressed={half === value} onClick={() => changeIdentity(year, value)}>{value === "1" ? "상반기" : "하반기"}</Button>)}
        </div></div>
      </div>
      <label>운영 이름<input name="label" maxLength={80} placeholder={`${year}년 ${half === "1" ? "상반기" : "하반기"}`} {...field("label")} required /></label>
      <div className="member-form-grid">
        <label>시작일<input type="date" name="starts_at" {...field("starts_at")} readOnly={locked} required /></label>
        <label>종료일<input type="date" name="ends_at" {...field("ends_at")} readOnly={locked} min={draft.starts_at} required /></label>
      </div>
      {locked && <p className="member-transfer-description">참여자가 등록된 일정은 이름만 수정할 수 있습니다. 기존 참여·집계 기간은 유지됩니다.</p>}
      <details className="operation-period-settlement"><summary>집계·정산 일정</summary>
        <p>기본 증적 기간은 운영 종료 월의 1일부터 운영 종료일까지입니다. 운동 집계 종료일과 정산 마감일은 운영 종료일을 사용합니다.</p>
        <div className="member-form-grid">
          <label>증적 시작일<input name="proof_starts_at" type="date" {...field("proof_starts_at")} readOnly={locked} /></label>
          <label>증적 종료일<input name="proof_ends_at" type="date" {...field("proof_ends_at")} readOnly={locked} /></label>
          <label>운동 집계 종료일<input name="workout_proof_ends_at" type="date" {...field("workout_proof_ends_at")} readOnly={locked} /></label>
          <label>정산 마감일<input name="final_deadline" type="date" {...field("final_deadline")} readOnly={locked} /></label>
        </div>
      </details>
    </fieldset>
    {!state.ok && state.message && <p role="alert" className="error">{state.message}</p>}
    <div className="member-form-actions"><Button type="submit" disabled={pending || (!period && state.ok)}>{pending ? "저장 중..." : period ? "변경사항 저장" : "운영 기간 등록"}</Button></div>
  </form>;
}
