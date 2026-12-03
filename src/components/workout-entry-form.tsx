"use client";

import { Badge } from "@/components/ui/badge";

import { Select } from "@/components/ui/select";
import { useActionState, useId, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";

import { createWorkoutSession, type WorkoutActionState } from "@/app/workouts/actions";
import { FileInputField } from "@/components/file-input-field";
import { MemberSearchSelect } from "@/components/member-search-select";
import { useWorkoutWeek } from "@/components/use-workout-week";
import { NoticeModal } from "@/components/modal";
import { ActionFeedbackModal } from "@/components/action-feedback-modal";
import { Button, ButtonLink } from "@/components/ui/button";
import { HelpTooltip } from "@/components/help-tooltip";
import { workoutParticipationGuidance } from "@/lib/workout-participation-guidance";
import { weekStartForDate, isValidYmd } from "@/lib/calendar";
import { participatesInWeek, type ParticipationWindow } from "@/lib/participation";
import type { WorkoutWeekData } from "@/lib/data";
import type { SettlementPeriod } from "@/lib/settlement-period";
import { periodForDate } from "@/lib/operation-period";
import {
  getWorkoutPolicy,
  nextWorkoutSessionNo,
  WORKOUT_TYPE_GENERAL,
  WORKOUT_TYPE_RUNNING,
} from "@/lib/workout-policy";

type MemberOption = {
  id: string;
  name: string;
  gender: string | null;
};

type WorkoutEntryFormProps = {
  periods: SettlementPeriod[];
  members: MemberOption[];
  defaultWorkoutDate: string;
  initialWeekData: WorkoutWeekData;
  participations: ParticipationWindow[];
};

const initialWorkoutActionState: WorkoutActionState = {
  ok: false,
  message: "",
  submittedAt: 0,
};

export function WorkoutEntryForm({
  members,
  defaultWorkoutDate,
  initialWeekData,
  participations,
  periods,
}: WorkoutEntryFormProps) {
  const router = useRouter();
  const fieldId = useId();
  const [checkingParticipation, startParticipationCheck] = useTransition();
  const [state, formAction, isPending] = useActionState(
    createWorkoutSession,
    initialWorkoutActionState,
  );
  const [dismissedAt, setDismissedAt] = useState(0);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [selectedWorkoutDate, setSelectedWorkoutDate] = useState(defaultWorkoutDate);
  const [selectedSessionNo, setSelectedSessionNo] = useState<number | null>(null);
  const [exerciseType, setExerciseType] = useState(WORKOUT_TYPE_GENERAL);
  const [durationMinutes, setDurationMinutes] = useState(
    getWorkoutPolicy(WORKOUT_TYPE_GENERAL).defaultDurationMinutes,
  );

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const policy = useMemo(() => getWorkoutPolicy(exerciseType), [exerciseType]);
  const selectedWeek = isValidYmd(selectedWorkoutDate) ? weekStartForDate(selectedWorkoutDate) : "";
  const week = useWorkoutWeek(selectedWeek, initialWeekData);
  const weekReady = Boolean(week.data) && !checkingParticipation;
  const takenSessions = useMemo(() => {
    if (!selectedMemberId || !isValidYmd(selectedWorkoutDate)) {
      return new Set<number>();
    }

    const selectedWeekStart = weekStartForDate(selectedWorkoutDate);

    return new Set(
      (week.data?.slots ?? [])
        .filter(
          (slot) =>
            slot.member_id === selectedMemberId &&
            weekStartForDate(slot.workout_date) === selectedWeekStart,
        )
        .map((slot) => slot.session_no),
    );
  }, [week.data, selectedMemberId, selectedWorkoutDate]);

  const guidanceDate = selectedWeek ? selectedWorkoutDate : defaultWorkoutDate;
  const guidancePeriod = periodForDate(periods, guidanceDate);
  const eligibleMembers = members.filter(m => selectedWeek && participations.some(p => p.member_id === m.id && participatesInWeek(p, selectedWeek)));
  const effectiveMemberId = eligibleMembers.some(m => m.id === selectedMemberId) ? selectedMemberId : "";
  const availableSessions = [1, 2, 3, 4, 5].filter(sessionNo => !takenSessions.has(sessionNo));
  const effectiveSessionNo = effectiveMemberId && weekReady
    ? selectedSessionNo !== null && availableSessions.includes(selectedSessionNo)
      ? selectedSessionNo : nextWorkoutSessionNo(takenSessions)
    : null;
  const sessionPlaceholder = !effectiveMemberId ? "" : !weekReady
    ? (week.error ? "확인 필요" : "확인 중...")
    : "등록 가능한 회차 없음";
  const participationGuidance = selectedMemberId ? workoutParticipationGuidance(participations, selectedMemberId, selectedWorkoutDate, periods) : null;
  const isExcusedMember = week.data?.exceptions.some(e => e.member_id === effectiveMemberId && e.week_start === selectedWeek);
  const showSuccessModal =
    state.ok && state.submittedAt > 0 && state.submittedAt !== dismissedAt;
  const formKey = state.ok ? state.submittedAt : dismissedAt;

  if (!mounted) {
    return null;
  }

  const handleExerciseTypeChange = (nextValue: string) => {
    const nextType =
      nextValue === WORKOUT_TYPE_RUNNING ? WORKOUT_TYPE_RUNNING : WORKOUT_TYPE_GENERAL;
    setExerciseType(nextType);
    setDurationMinutes(getWorkoutPolicy(nextType).defaultDurationMinutes);
  };

  const handleSuccessClose = () => {
    setDismissedAt(state.submittedAt);
    setSelectedMemberId("");
    setSelectedWorkoutDate(defaultWorkoutDate);
    setSelectedSessionNo(null);
    setExerciseType(WORKOUT_TYPE_GENERAL);
    setDurationMinutes(getWorkoutPolicy(WORKOUT_TYPE_GENERAL).defaultDurationMinutes);
  };

  return (
    <>
      <form key={formKey} action={formAction} className="admin-detail-form form-with-columns">
        <input type="hidden" name="session_no" value={effectiveSessionNo ?? ""} />

        <div className="form-section-layout">
          <div className="form-section-column">
            <section className="admin-form-section">
              <div className="admin-form-section-head">
                <div className="admin-form-section-title-row">
                  <h3>회원 및 운동 정보</h3>
                  <Badge variant="success" aria-hidden="true">1</Badge>
                </div>
                <p>선택한 날짜의 주차에 참여가 확정된 회원만 등록할 수 있습니다.</p>
              </div>

              <div className="admin-form-grid admin-form-grid-workout-basic">
                <MemberSearchSelect
                  members={members}
                  name="member_id"
                  label="회원"
                  selectedValue={selectedMemberId}
                  onValueChange={(value) => { setSelectedMemberId(value); setSelectedSessionNo(null); }}
                />

                <label>
                  운동 날짜
                  <input
                    type="date"
                    name="workout_date"
                    required
                    value={selectedWorkoutDate}
                    onChange={(event) => { setSelectedWorkoutDate(event.target.value); setSelectedMemberId(""); setSelectedSessionNo(null); }}
                  />
                </label>

                <label>
                  운동 종류
                  <Select
                    name="exercise_type"
                    value={exerciseType}
                    onValueChange={(value) => handleExerciseTypeChange(value)}
                  >
                    <option value={WORKOUT_TYPE_GENERAL}>일반 운동</option>
                    <option value={WORKOUT_TYPE_RUNNING}>러닝</option>
                  </Select>
                </label>

                <div className="help-field">
                  <div className="help-field-label">
                    <label htmlFor={`${fieldId}-duration`}>운동 시간(분)</label>
                    {exerciseType === WORKOUT_TYPE_RUNNING && <HelpTooltip label="러닝 운동 시간">{`러닝은 최소 ${policy.minimumValidMinutes}분 이상이어야 합니다.`}</HelpTooltip>}
                  </div>
                  <input
                    id={`${fieldId}-duration`}
                    type="number"
                    name="duration_minutes"
                    min={policy.minimumValidMinutes}
                    value={durationMinutes}
                    onChange={(event) => setDurationMinutes(Number(event.target.value))}
                    required
                  />
                </div>

                <label>
                  회차
                  <Select
                    value={effectiveSessionNo ?? ""}
                    disabled={isPending || effectiveSessionNo === null}
                    onValueChange={(value) => setSelectedSessionNo(Number(value))}
                  >
                    {effectiveSessionNo === null
                      ? <option value="" disabled>{sessionPlaceholder}</option>
                      : availableSessions.map(sessionNo => <option key={sessionNo} value={sessionNo}>{sessionNo}회차</option>)}
                  </Select>
                </label>
              </div>

              {!selectedWeek ? <p className="error" role="status">운동 날짜를 입력하면 해당 주차의 참여 여부를 확인합니다.</p> : null}
              {members.length === 0 ? <div className="participation-guidance" role="status">
                <p>등록된 회원이 없습니다. 회원과 반기 참여 정보를 먼저 등록해 주세요.</p>
                <ButtonLink href={guidancePeriod ? `/members/new?year=${guidancePeriod.year}&half=${guidancePeriod.half}` : "/operation-periods"} target="_blank" rel="noopener noreferrer">{guidancePeriod ? "회원 등록 (새 탭)" : "운영 기간 관리 (새 탭)"}</ButtonLink>
                <Button type="button" variant="outline" disabled={checkingParticipation} onClick={() => startParticipationCheck(() => router.refresh())}>다시 확인</Button>
              </div> : participationGuidance ? <div className="participation-guidance" role="status">
                <p>{participationGuidance.reason}</p>
                <p>참여 정보를 저장한 뒤 돌아와 다시 확인해 주세요. 입력 중인 인증 내용은 유지됩니다.</p>
                <div className="participation-guidance-actions">
                  <ButtonLink href={participationGuidance.href} target="_blank" rel="noopener noreferrer">참여 정보 수정 (새 탭)</ButtonLink>
                  <Button type="button" variant="outline" disabled={checkingParticipation} onClick={() => startParticipationCheck(() => router.refresh())}>{checkingParticipation ? "확인 중..." : "참여 정보 다시 확인"}</Button>
                </div>
              </div> : selectedWeek && eligibleMembers.length === 0 && !selectedMemberId ? <p className="participation-guidance" role="status">선택한 주차에 참여가 확정된 회원이 없습니다. 회원을 선택하면 확인할 항목과 참여 정보 수정 경로를 안내합니다.</p> : null}

              {week.error ? <div className="participation-guidance" role="alert">
                <p>{week.error}</p>
                <Button type="button" variant="outline" onClick={week.retry}>주차 정보 다시 확인</Button>
              </div> : null}

              {isExcusedMember ? (
                <p className="error" role="status">
                  이 회원은 이번 주 제외 처리 상태입니다. 기록은 저장할 수 있지만 진행 집계에서는 제외됩니다.
                </p>
              ) : null}

            </section>

          </div>
          <div className="form-section-column">
            <section className="admin-form-section workout-proof-section">
              <div className="admin-form-section-head">
                <div className="admin-form-section-title-row">
                  <h3>인증 이미지 (선택)</h3>
                  <Badge variant="success" aria-hidden="true">2</Badge>
                </div>
              </div>

              <div className="admin-form-grid admin-form-grid-proof">
                <FileInputField
                  label={policy.requiredImageCount === 1 ? "인증 이미지" : "시작 이미지"}
                  name="start_image"
                />

                {policy.requiredImageCount === 2 ? (
                  <FileInputField label="종료 이미지" name="end_image" />
                ) : null}
              </div>
            </section>

          </div>
        </div>

        <ActionFeedbackModal state={state} enabled={!state.ok} />

        <div className="admin-form-actions">
          <Button type="submit" size="lg" disabled={isPending || !effectiveSessionNo}>
            {isPending ? "등록 중..." : "인증 등록"}
          </Button>
        </div>
      </form>

      <NoticeModal
        open={showSuccessModal}
        title="등록 완료"
        description={state.message || "운동 인증이 정상적으로 저장되었습니다."}
        onClose={handleSuccessClose}
      />
    </>
  );
}
