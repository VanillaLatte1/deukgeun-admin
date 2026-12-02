"use client";

import { useActionState, useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, GripVertical, X } from "lucide-react";
import type { MemberTransferState } from "@/app/members/actions";
import { OperationPeriodPicker } from "@/components/operation-period-picker";
import { Button } from "@/components/ui/button";
import { showSuccessToast } from "@/components/ui/toast";
import { useMemberFormGuard } from "@/components/member-form-guard";
import { makeTransferDraft, retargetTransferDrafts, type TransferDraft, type TransferSource } from "@/lib/participation-transfer";
import { type HalfYearKey, type SettlementPeriod } from "@/lib/settlement-period";

type Props = {
  action: (state: MemberTransferState, form: FormData) => Promise<MemberTransferState>;
  period: SettlementPeriod;
  periods: SettlementPeriod[];
  members: { id: string; name: string }[];
  sources: TransferSource[];
};
type PointerDrag = {
  pointerId: number;
  source: TransferSource;
  element: HTMLLIElement;
  startX: number;
  startY: number;
  active: boolean;
};

function positionDragPreview(preview: HTMLDivElement, x: number, y: number) {
  const left = Math.max(8, Math.min(x - preview.offsetWidth / 2, document.documentElement.clientWidth - preview.offsetWidth - 8));
  const top = Math.max(8, Math.min(y - preview.offsetHeight / 2, window.innerHeight - preview.offsetHeight - 8));
  preview.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  preview.style.visibility = "visible";
}

type TransferFormState = MemberTransferState & { periodKey?: string };

export function MemberParticipationTransfer({ action, period: initialPeriod, periods, members, sources }: Props) {
  const router = useRouter();
  const updateGuard = useMemberFormGuard();
  const [period, setPeriod] = useState(initialPeriod);
  const periodKey = `${period.year}-${period.half}`;
  const [periodNotice, setPeriodNotice] = useState("");
  const targetOrder = period.year * 2 + Number(period.half);
  const [sourcePeriod, setSourcePeriod] = useState(() => {
    const alternatives = sources.filter(source => source.year !== period.year || source.half !== period.half)
      .sort((a, b) => (b.year * 2 + Number(b.half)) - (a.year * 2 + Number(a.half)));
    const previous = alternatives.find(source => source.year * 2 + Number(source.half) < targetOrder) ?? alternatives[0];
    return previous ? { year: previous.year, half: previous.half } : {
      year: period.half === "1" && period.year > 2026 ? period.year - 1 : period.year,
      half: (period.half === "1" ? "2" : "1") as HalfYearKey,
    };
  });
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TransferDraft[]>([]);
  const [dragging, setDragging] = useState(false);
  const [draggedMemberId, setDraggedMemberId] = useState<string | null>(null);
  const [recentlyAdded, setRecentlyAdded] = useState<string[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const dragPreview = useRef<HTMLDivElement | null>(null);
  const pointerDrag = useRef<PointerDrag | null>(null);
  const dropTarget = useRef<HTMLElement | null>(null);
  const [completed, setCompleted] = useState<Record<string, string[]>>({});

  const names = new Map(members.map(member => [member.id, member.name]));
  const registered = new Set([...(completed[periodKey] ?? []), ...sources.filter(source => source.year === period.year && source.half === period.half).map(source => source.member_id)]);
  const candidates = sources.filter(source => source.year === sourcePeriod.year && source.half === sourcePeriod.half && names.has(source.member_id))
    .filter(source => names.get(source.member_id)!.includes(search.trim()))
    .sort((a, b) => names.get(a.member_id)!.localeCompare(names.get(b.member_id)!, "ko"));
  const available = candidates.filter(source => !registered.has(source.member_id) && !selected.some(row => row.memberId === source.member_id));
  const [state, formAction, pending] = useActionState(async (previous: TransferFormState, form: FormData): Promise<TransferFormState> => {
    const submittedPeriodKey = `${form.get("year")}-${form.get("half")}`;
    updateGuard({ dirty: true, pending: true });
    let result: MemberTransferState;
    try { result = await action(previous, form); }
    catch { result = { ok: false, message: "저장 결과를 확인하지 못했습니다. 선택은 유지했습니다. 다시 등록하면 이미 추가된 회원은 건너뜁니다.", submittedAt: Date.now(), results: [] }; }
    const done = result.results.filter(row => row.status !== "failed").map(row => row.memberId);
    const created = result.results.filter(row => row.status === "created").length;
    const existing = result.results.filter(row => row.status === "exists").length;
    setCompleted(current => ({ ...current, [submittedPeriodKey]: [...new Set([...(current[submittedPeriodKey] ?? []), ...done])] }));
    setSelected(current => current.filter(row => !done.includes(row.memberId)));
    updateGuard({ dirty: selected.some(row => !done.includes(row.memberId)), pending: false });
    if (created) showSuccessToast(`${created}명의 참여 정보가 등록되었습니다`);
    else if (existing) showSuccessToast(`${existing}명은 이미 등록되어 있습니다`);
    if (done.length) router.refresh();
    return { ...result, periodKey: submittedPeriodKey };
  }, { ok: false, message: "", submittedAt: 0, results: [] });
  const stateMatchesPeriod = state.periodKey === periodKey;
  const datesOutsidePeriod = selected.some(row => [row.startsAt, row.endsAt].some(date => date && (date < period.startsAt || date > period.endsAt)));
  useEffect(() => { updateGuard({ dirty: selected.length > 0, pending }); }, [selected.length, pending, updateGuard]);
  const endDrag = useCallback(() => {
    const drag = pointerDrag.current;
    pointerDrag.current = null;
    if (drag?.element.hasPointerCapture(drag.pointerId)) drag.element.releasePointerCapture(drag.pointerId);
    dragPreview.current?.remove();
    dragPreview.current = null;
    document.body.classList.remove("member-transfer-dragging");
    setDraggedMemberId(null);
    setDragging(false);
  }, []);
  useEffect(() => {
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && pointerDrag.current) {
        event.preventDefault();
        endDrag();
      }
    };
    window.addEventListener("blur", endDrag);
    document.addEventListener("keydown", cancelOnEscape);
    return () => {
      window.removeEventListener("blur", endDrag);
      document.removeEventListener("keydown", cancelOnEscape);
      endDrag();
    };
  }, [endDrag]);
  useEffect(() => {
    if (!recentlyAdded.length) return;
    const timer = window.setTimeout(() => setRecentlyAdded([]), 1600);
    return () => window.clearTimeout(timer);
  }, [recentlyAdded]);

  function add(ids: string[]) {
    if (pending) return;
    const rows = available.filter(source => ids.includes(source.member_id)).map(source => makeTransferDraft(source, period));
    setSelected(current => [...current, ...rows.filter(row => !current.some(item => item.memberId === row.memberId))].slice(0, 200));
    const added = rows.slice(0, 200 - selected.length);
    if (added.length) {
      setRecentlyAdded(added.map(row => row.memberId));
      setAnnouncement(added.length === 1 ? `${names.get(added[0].memberId)}님을 추가했습니다. 목표를 확인해 주세요.` : `${added.length}명을 추가했습니다. 목표를 확인해 주세요.`);
    }
  }
  function edit(id: string, patch: Partial<TransferDraft>) {
    setSelected(current => current.map(row => row.memberId === id ? { ...row, ...patch } : row));
  }
  function changePeriod(value: { year: number; half: HalfYearKey }) {
    if (pending || (value.year === period.year && value.half === period.half)) return;
    endDrag();
    const next = periods.find(p => p.year === value.year && p.half === value.half);
    if (!next) return;
    const nextRegistered = [...(completed[`${value.year}-${value.half}`] ?? []),
      ...sources.filter(source => source.year === value.year && source.half === value.half).map(source => source.member_id)];
    const nextSelected = retargetTransferDrafts(selected, period, next, nextRegistered);
    const removed = selected.length - nextSelected.length;
    setSelected(nextSelected);
    setPeriod(next);
    setPeriodNotice(removed ? `${removed}명은 ${next.label}에 이미 등록되어 선택에서 제외했습니다. 나머지 회원의 목표와 참여 날짜를 확인해 주세요.` :
      selected.length ? "선택한 회원과 목표는 유지했습니다. 변경된 등록 기간과 참여 날짜를 확인해 주세요." : "");
  }
  function prepareDrag(event: PointerEvent<HTMLLIElement>, source: TransferSource) {
    if (event.button !== 0 || !event.isPrimary || event.pointerType === "touch" || pending || pointerDrag.current ||
      !available.some(item => item.member_id === source.member_id) || selected.length >= 200 ||
      (event.target as Element).closest("button, a, input, select, textarea, summary")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerDrag.current = { pointerId: event.pointerId, source, element: event.currentTarget, startX: event.clientX, startY: event.clientY, active: false };
  }
  function showDragPreview(source: TransferSource) {
    // Native HTML dragging is disabled; this is the only moving preview.
    const preview = document.createElement("div");
    preview.className = "member-transfer-drag-preview";
    preview.setAttribute("aria-hidden", "true");
    const name = document.createElement("strong");
    name.textContent = names.get(source.member_id) ?? "회원";
    const goal = document.createElement("span");
    goal.textContent = `${source.target_sessions == null ? "목표 횟수 미확정" : `주 ${source.target_sessions}회`} · ${source.target_minutes == null ? "시간 미확정" : `${source.target_minutes}분`}`;
    const hint = document.createElement("small");
    hint.textContent = "＋ 1명 · 명단에 추가";
    preview.append(name, goal, hint);
    document.body.append(preview);
    document.body.classList.add("member-transfer-dragging");
    dragPreview.current = preview;
    setDraggedMemberId(source.member_id);
    setAnnouncement(`${name.textContent}님을 잡았습니다. 오른쪽 명단에 놓으면 추가됩니다.`);
  }
  function isOverDropTarget(x: number, y: number) {
    return !!dropTarget.current?.contains(document.elementFromPoint(x, y));
  }
  function moveDrag(event: PointerEvent<HTMLLIElement>) {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!(event.buttons & 1)) { endDrag(); return; }
    if (!drag.active) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
      drag.active = true;
      showDragPreview(drag.source);
    }
    event.preventDefault();
    if (dragPreview.current) {
      positionDragPreview(dragPreview.current, event.clientX, event.clientY);
      if (event.clientX < 0 || event.clientY < 0 || event.clientX > document.documentElement.clientWidth || event.clientY > window.innerHeight) {
        dragPreview.current.style.visibility = "hidden";
      }
    }
    setDragging(isOverDropTarget(event.clientX, event.clientY));
  }
  function drop(event: PointerEvent<HTMLLIElement>) {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.active && isOverDropTarget(event.clientX, event.clientY)) add([drag.source.member_id]);
    endDrag();
  }

  return <form action={formAction} className="member-transfer-form">
    <input type="hidden" name="year" value={period.year} />
    <input type="hidden" name="half" value={period.half} />
    <input type="hidden" name="period_revision" value={period.revision ?? ""} />
    <input type="hidden" name="members" value={JSON.stringify(selected)} />
    <span className="sr-only" role="status">{announcement}</span>
    <fieldset className="member-form-fields" disabled={pending} inert={pending}>
      <div className="member-registration-period"><OperationPeriodPicker periods={periods} label="등록할 기간" value={period} disabled={pending} onChange={changePeriod} /></div>
      {periodNotice && <p className="member-transfer-description" role="status">{periodNotice}</p>}
      {datesOutsidePeriod && <p className="error" role="alert">직접 입력한 참여 날짜가 등록 기간과 다릅니다. 해당 회원의 참여 날짜를 수정해 주세요.</p>}
      <div className="form-section-layout">
        <section className="form-section-column member-transfer-source">
          <div className="member-transfer-heading"><h3>불러올 명단</h3><span>{candidates.length}명</span></div>
          <OperationPeriodPicker periods={periods.filter(p => sources.some(s => s.year === p.year && s.half === p.half))} label="불러올 기간" value={sourcePeriod} disabled={pending} onChange={setSourcePeriod} />
          {sourcePeriod.year === period.year && sourcePeriod.half === period.half && <p className="member-transfer-description">등록할 기간과 같습니다. 불러올 명단은 다른 기간을 선택해 주세요.</p>}
          <div className="member-transfer-toolbar">
            <label>회원 검색<input value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} placeholder="이름 검색" /></label>
            <Button type="button" variant="outline" size="sm" disabled={available.length === 0 || selected.length >= 200}
              onClick={() => add(available.map(source => source.member_id))}>모두 추가</Button>
          </div>
          <ul className="member-transfer-list" aria-label="불러올 회원 목록">
            {candidates.map(source => {
              const added = selected.some(row => row.memberId === source.member_id);
              const exists = registered.has(source.member_id);
              return <li key={source.member_id} className={`member-transfer-row${draggedMemberId === source.member_id ? " is-drag-source" : ""}`} draggable={false}
                data-drag-enabled={!added && !exists && !pending && selected.length < 200}
                onDragStart={event => event.preventDefault()} onPointerDown={event => prepareDrag(event, source)}
                onPointerMove={moveDrag} onPointerUp={drop} onPointerCancel={endDrag}
                onLostPointerCapture={event => { if (pointerDrag.current?.pointerId === event.pointerId) endDrag(); }}>
                <span className="member-transfer-grip" title="잡아서 오른쪽 명단에 놓기"><GripVertical size={18} aria-hidden="true" /></span>
                <div className="member-transfer-person"><strong>{names.get(source.member_id)}</strong>
                  <span>{source.target_sessions == null ? "목표 횟수 미확정" : `주 ${source.target_sessions}회`} · {source.target_minutes == null ? "운동 시간 미확정" : `${source.target_minutes}분`}</span></div>
                <Button type="button" size="sm" variant="outline" disabled={added || exists || selected.length >= 200}
                  aria-label={`${names.get(source.member_id)} ${exists ? "이미 등록" : added ? "추가됨" : "추가"}`}
                  onClick={() => add([source.member_id])}>{exists ? "이미 등록" : added ? "추가됨" : <><ArrowRight size={14} aria-hidden="true" />추가</>}</Button>
              </li>;
            })}
          </ul>
          {candidates.length === 0 && <p className="member-transfer-empty">{search ? "검색 결과가 없습니다." : "선택한 기간에 등록된 회원이 없습니다. 다른 연도·반기를 선택해 주세요."}</p>}
        </section>
        <section ref={dropTarget} className={`form-section-column member-transfer-target${draggedMemberId ? " is-drop-ready" : ""}${dragging ? " is-dragging" : ""}`}
          aria-label="이번 참여 명단">
          <div className="member-transfer-heading"><h3>{period.label}에 추가할 회원</h3><span role="status">선택 {selected.length}명</span></div>
          <p className="member-transfer-description">{draggedMemberId ? `${names.get(draggedMemberId)}님 · ${dragging ? "지금 놓으면 명단에 추가됩니다" : "이 영역에 놓아 주세요"}` : "주간 목표만 가져옵니다. 최종 판정·벌금·증적은 미확정으로 시작합니다."}</p>
          {selected.length === 0 ? <div className="member-transfer-empty member-transfer-drop-hint"><ArrowRight aria-hidden="true" /><p>{dragging ? "여기에 놓으면 추가됩니다" : "참여할 회원을 이곳으로 드래그하세요."}</p><span>왼쪽의 추가 버튼으로도 선택할 수 있습니다.</span></div> : <ul className="member-transfer-list" aria-label="추가할 회원 목록">
            {selected.map(row => <li key={row.memberId} className={`member-transfer-card${recentlyAdded.includes(row.memberId) ? " is-just-added" : ""}`}>
              <div className="member-transfer-heading"><strong>{names.get(row.memberId)}</strong><Button type="button" variant="ghost" size="icon-sm" aria-label={`${names.get(row.memberId)} 선택 해제`} onClick={() => setSelected(current => current.filter(item => item.memberId !== row.memberId))}><X aria-hidden="true" /></Button></div>
              <div className="member-form-grid member-transfer-goals">
                <label>주간 목표 횟수<select aria-label={`${names.get(row.memberId)} 주간 목표 횟수`} value={row.targetSessions} onChange={event => edit(row.memberId, { targetSessions: event.target.value })}>
                  <option value="">미확정</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}회</option>)}
                </select></label>
                <label>기본 운동 시간(분)<input aria-label={`${names.get(row.memberId)} 기본 운동 시간`} type="number" min={1} max={1440} step={1} placeholder="미확정" value={row.targetMinutes} onChange={event => edit(row.memberId, { targetMinutes: event.target.value })} /></label>
              </div>
              <details className="member-transfer-period" open={Boolean(row.startsAt && (row.startsAt < period.startsAt || row.startsAt > period.endsAt)) || undefined}><summary>{row.status === "confirmed" ? "참여 확정" : "참여 미확정"} · {row.startsAt || "시작일 미확정"}부터 · 변경</summary>
                <div className="member-form-grid member-transfer-dates">
                  <label>참여 상태<select value={row.status} onChange={event => edit(row.memberId, { status: event.target.value as TransferDraft["status"] })}><option value="confirmed">참여 확정</option><option value="pending">미확정</option></select></label>
                  <label>시작일<input type="date" min={period.startsAt} max={period.endsAt} required={row.status === "confirmed"} value={row.startsAt} onChange={event => edit(row.memberId, { startsAt: event.target.value })} /></label>
                </div>
                <p className="member-transfer-description">운영 종료일({period.endsAt})까지 참여합니다. 중도 종료는 등록 후 회원 수정에서 설정할 수 있습니다.</p>
              </details>
              {stateMatchesPeriod && state.results.some(result => result.memberId === row.memberId && result.status === "failed") && <p className="error">등록 결과를 확인하지 못했습니다. 다시 등록할 수 있습니다.</p>}
            </li>)}
          </ul>}
          {selected.length >= 200 && <p>한 번에 최대 200명까지 등록할 수 있습니다.</p>}
        </section>
      </div>
    </fieldset>
    {stateMatchesPeriod && state.message && !state.ok && <p className="error" role="alert">{state.message}</p>}
    <div className="member-form-actions member-transfer-actions">
      <span className="member-unsaved-state">{selected.length ? "아직 등록되지 않았습니다. 목표와 시작일을 확인해 주세요." : ""}</span>
      <Button type="submit" size="lg" disabled={pending || selected.length === 0}>{pending ? "등록 중..." : `선택한 ${selected.length}명 참여 등록`}</Button>
    </div>
  </form>;
}
