"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionFeedbackModal } from "@/components/action-feedback-modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
        const status = today < p.startsAt ? {label: "예정", tone: "upcoming"}
          : today <= p.endsAt ? {label: "운동 중", tone: "active"}
          : today < p.proofStartsAt ? {label: "인증 예정", tone: "upcoming"}
          : today <= p.proofEndsAt ? {label: "인증 중", tone: "proof"} : {label: "종료", tone: "ended"};
        return <Button key={key} type="button" variant="outline" className="operation-period-row" aria-pressed={selected === key} disabled={saving} onClick={() => changeSelection(key)}>
          <span className="operation-period-card-head">
            <strong>{p.label}</strong>
            <span className="operation-period-card-meta">
              <Badge variant={status.tone === "active" ? "success" : status.tone === "proof" ? "info" : status.tone === "upcoming" ? "warning" : "neutral"}>{status.label}</Badge>
              <Badge>참여 {counts[key] ?? 0}명</Badge>
            </span>
          </span>
          <span className="operation-period-card-dates">
            <Badge variant="success"><span>운동 기간</span><span>{p.startsAt} ~ {p.endsAt}</span></Badge>
            <Badge variant="info"><span>개인 목표 인증</span><span>{p.proofStartsAt} ~ {p.proofEndsAt}</span></Badge>
          </span>
        </Button>;
      })}
    </div>
    <OperationPeriodForm key={period ? `${selected}-${period.revision}-${editorRevision}` : `new-${editorRevision}`} period={period} today={today}
      onDirty={setDirty} onSaving={setSaving} onSaved={setSelected} />
  </section>;
}

function OperationPeriodForm({period, today, onDirty, onSaving, onSaved}: {
  period?: SettlementPeriod; today: string;
  onDirty: (dirty: boolean) => void; onSaving: (pending: boolean) => void; onSaved: (key: string) => void;
}) {
  const router = useRouter();
  const updateGuard = useMemberFormGuard();
  const [year, setYear] = useState(period?.year ?? Number(today.slice(0, 4)));
  const [half, setHalf] = useState<HalfYearKey>(period?.half ?? (Number(today.slice(5, 7)) <= 6 ? "1" : "2"));
  const [draft, setDraft] = useState({label: period?.label ?? `${year}년 ${half === "1" ? "상반기" : "하반기"}`, starts_at: period?.startsAt ?? "", ends_at: period?.endsAt ?? "",
    proof_starts_at: period?.proofStartsAt ?? "", proof_ends_at: period?.proofEndsAt ?? ""});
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
      <section className="operation-period-dates" aria-labelledby="workout-period-heading">
        <h4 id="workout-period-heading">운동 기간</h4>
        <div className="member-form-grid">
          <label>운동 시작일<input type="date" name="starts_at" {...field("starts_at")} required /></label>
          <label>운동 종료일<input type="date" name="ends_at" {...field("ends_at")} min={draft.starts_at} required /></label>
        </div>
      </section>
      <section className="operation-period-dates" aria-labelledby="goal-proof-period-heading">
        <h4 id="goal-proof-period-heading">개인 목표 인증 기간</h4>
        <div className="member-form-grid">
          <label>인증 시작일<input name="proof_starts_at" type="date" {...field("proof_starts_at")} min={draft.starts_at} required /></label>
          <label>인증 종료일<input name="proof_ends_at" type="date" {...field("proof_ends_at")} min={draft.proof_starts_at || draft.starts_at} required /></label>
        </div>
      </section>
    </fieldset>
    <ActionFeedbackModal state={state} enabled={!state.ok} />
    <div className="member-form-actions"><Button type="submit" disabled={pending || (!period && state.ok)}>{pending ? "저장 중..." : period ? "변경사항 저장" : "운영 기간 등록"}</Button></div>
  </form>;
}
