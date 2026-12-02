"use client";

import { useActionState, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";

import { createWorkoutSession, type WorkoutActionState } from "@/app/workouts/actions";
import { FileInputField } from "@/components/file-input-field";
import { MemberSearchSelect } from "@/components/member-search-select";
import { useWorkoutWeek } from "@/components/use-workout-week";
import { Modal } from "@/components/modal";
import { Button, ButtonLink } from "@/components/ui/button";
import { workoutParticipationGuidance } from "@/lib/workout-participation-guidance";
import { weekStartForDate, isValidYmd } from "@/lib/calendar";
import { participatesInWeek, type ParticipationWindow } from "@/lib/participation";
import type { WorkoutWeekData } from "@/lib/data";
import type { SettlementPeriod } from "@/lib/settlement-period";
import { periodForDate } from "@/lib/operation-period";
import {
  getWorkoutPolicy,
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
  const [checkingParticipation, startParticipationCheck] = useTransition();
  const [state, formAction, isPending] = useActionState(
    createWorkoutSession,
    initialWorkoutActionState,
  );
  const [dismissedAt, setDismissedAt] = useState(0);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [selectedWorkoutDate, setSelectedWorkoutDate] = useState(defaultWorkoutDate);
  const [selectedSessionNo, setSelectedSessionNo] = useState("1");
  const [sessionMode, setSessionMode] = useState<"auto" | "manual">("auto");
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
      return new Set<string>();
    }

    const selectedWeekStart = weekStartForDate(selectedWorkoutDate);

    return new Set(
      (week.data?.slots ?? [])
        .filter(
          (slot) =>
            slot.member_id === selectedMemberId &&
            weekStartForDate(slot.workout_date) === selectedWeekStart,
        )
        .map((slot) => String(slot.session_no)),
    );
  }, [week.data, selectedMemberId, selectedWorkoutDate]);

  const sessionOptions = useMemo(
    () =>
      ["1", "2", "3", "4", "5"].map((value) => ({
        value,
        disabled: takenSessions.has(value),
      })),
    [takenSessions],
  );

  const availableSession = useMemo(
    () => sessionOptions.find((option) => !option.disabled)?.value ?? "",
    [sessionOptions],
  );

  const effectiveSessionNo = !weekReady ? "" :
    sessionMode === "manual"
      ? selectedSessionNo
      : selectedSessionNo && !takenSessions.has(selectedSessionNo)
        ? selectedSessionNo
        : availableSession;
  const guidanceDate = selectedWeek ? selectedWorkoutDate : defaultWorkoutDate;
  const guidancePeriod = periodForDate(periods, guidanceDate);
  const eligibleMembers = members.filter(m => selectedWeek && participations.some(p => p.member_id === m.id && participatesInWeek(p, selectedWeek)));
  const effectiveMemberId = eligibleMembers.some(m => m.id === selectedMemberId) ? selectedMemberId : "";
  const participationGuidance = selectedMemberId ? workoutParticipationGuidance(participations, selectedMemberId, selectedWorkoutDate, periods) : null;
  const isExcusedMember = week.data?.exceptions.some(e => e.member_id === effectiveMemberId && e.week_start === selectedWeek);
  const hasAutoSession = Boolean(availableSession);
  const takenSessionText =
    !weekReady ? (week.error ? "확인 필요" : "확인 중...") : takenSessions.size > 0
      ? [...takenSessions].sort((a, b) => Number(a) - Number(b)).map((value) => `${value}회차`).join(", ")
      : "등록된 회차 없음";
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
    setSelectedSessionNo("1");
    setSessionMode("auto");
    setExerciseType(WORKOUT_TYPE_GENERAL);
    setDurationMinutes(getWorkoutPolicy(WORKOUT_TYPE_GENERAL).defaultDurationMinutes);
  };

  return (
    <>
      <form key={formKey} action={formAction} className="admin-detail-form form-with-columns">
        <input type="hidden" name="session_no" value={effectiveSessionNo} />

        <div className="admin-form-notice">
          <strong>회원과 날짜, 회차를 확인해 주세요.</strong>
          <span>
            사진은 선택 사항입니다. 일반 운동은 시작/종료 사진, 러닝은 인증 사진을 첨부할 수 있습니다.
            회차를 직접 선택하려면 관리자 보정 모드를 사용하세요.
          </span>
        </div>

        <div className="form-section-layout">
          <div className="form-section-column">
            <section className="admin-form-section">
              <div className="admin-form-section-head">
                <div className="admin-form-section-title-row">
                  <h3>회원 및 운동 정보</h3>
                  <span className="admin-form-step" aria-hidden="true">1</span>
                </div>
                <p>선택한 날짜의 주차에 참여가 확정된 회원만 등록할 수 있습니다.</p>
              </div>

              <div className="admin-form-grid admin-form-grid-workout-basic">
                <MemberSearchSelect
                  members={members}
                  name="member_id"
                  label="회원"
                  selectedValue={selectedMemberId}
                  onValueChange={setSelectedMemberId}
                />

                <label>
                  운동 날짜
                  <input
                    type="date"
                    name="workout_date"
                    required
                    value={selectedWorkoutDate}
                    onChange={(event) => { setSelectedWorkoutDate(event.target.value); setSelectedMemberId(""); }}
                  />
                </label>

                <label>
                  운동 종류
                  <select
                    name="exercise_type"
                    value={exerciseType}
                    onChange={(event) => handleExerciseTypeChange(event.target.value)}
                  >
                    <option value={WORKOUT_TYPE_GENERAL}>일반 운동</option>
                    <option value={WORKOUT_TYPE_RUNNING}>러닝</option>
                  </select>
                </label>

                <label>
                  운동 시간(분)
                  <input
                    type="number"
                    name="duration_minutes"
                    min={policy.minimumValidMinutes}
                    value={durationMinutes}
                    onChange={(event) => setDurationMinutes(Number(event.target.value))}
                    required
                  />
                </label>

                <label>
                  회차 입력 방식
                  <select
                    value={sessionMode}
                    onChange={(event) => setSessionMode(event.target.value === "manual" ? "manual" : "auto")}
                  >
                    <option value="auto">자동 추천</option>
                    <option value="manual">관리자 보정</option>
                  </select>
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

              <div className="admin-session-panel" aria-live="polite">
                <div>
                  <strong>등록된 회차</strong>
                  <span>{takenSessionText}</span>
                </div>
                <div>
                  <strong>{sessionMode === "manual" ? "보정 회차" : "추천 회차"}</strong>
                  {sessionMode === "manual" ? (
                    <select aria-label="보정 회차" disabled={!weekReady} value={selectedSessionNo} onChange={(event) => setSelectedSessionNo(event.target.value)}>
                      {sessionOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.value}회차{option.disabled ? " - 이미 등록됨" : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{!weekReady ? (week.error ? "확인 필요" : "확인 중...") : effectiveSessionNo ? `${effectiveSessionNo}회차` : "배정 가능한 회차 없음"}</span>
                  )}
                </div>
              </div>

              {week.error ? <div className="participation-guidance" role="alert">
                <p>{week.error}</p>
                <Button type="button" variant="outline" onClick={week.retry}>주차 정보 다시 확인</Button>
              </div> : null}

              {sessionMode === "manual" && takenSessions.has(selectedSessionNo) ? (
                <p className="error" role="alert">
                  선택한 회차는 이미 등록되어 있습니다. 저장 시 서버에서 중복을 막습니다.
                </p>
              ) : null}

              {isExcusedMember ? (
                <p className="error" role="status">
                  이 회원은 이번 주 제외 처리 상태입니다. 기록은 저장할 수 있지만 진행 집계에서는 제외됩니다.
                </p>
              ) : null}

              {weekReady && selectedMemberId && !hasAutoSession && sessionMode === "auto" ? (
                <p className="error" role="status">선택한 회원은 이번 주 1~5회차 인증이 모두 등록되어 있습니다.</p>
              ) : null}
            </section>

          </div>
          <div className="form-section-column">
            <section className="admin-form-section workout-proof-section">
              <div className="admin-form-section-head">
                <div className="admin-form-section-title-row">
                  <h3>인증 이미지 (선택)</h3>
                  <span className="admin-form-step" aria-hidden="true">2</span>
                </div>
                <p>
                  {policy.requiredImageCount === 1
                    ? "러닝 인증 사진 한 장을 첨부할 수 있습니다."
                    : "시작과 종료 이미지를 첨부할 수 있습니다."}
                </p>
              </div>

              <div className="admin-form-grid admin-form-grid-proof">
                <FileInputField
                  label={policy.requiredImageCount === 1 ? "인증 이미지" : "시작 이미지"}
                  name="start_image"
                />

                {policy.requiredImageCount === 2 ? (
                  <FileInputField label="종료 이미지" name="end_image" />
                ) : (
                  <div className="admin-form-helper-card">
                    <strong>러닝 등록 안내</strong>
                    <p>러닝은 종료 이미지 없이 등록되며, 최소 30분 이상 운동 시간 입력이 필요합니다.</p>
                  </div>
                )}
              </div>
            </section>

            <section className="admin-form-section">
              <div className="admin-form-section-head">
                <div className="admin-form-section-title-row">
                  <h3>추가 메모</h3>
                  <span className="admin-form-step" aria-hidden="true">3</span>
                </div>
                <p>정정 사유나 확인 근거가 있으면 간단히 남겨 주세요.</p>
              </div>

              <div className="admin-form-grid">
                <label className="admin-form-full">
                  메모(선택)
                  <textarea name="notes" rows={4} placeholder="예: 카톡 인증 기준 수기 보정" />
                </label>
              </div>
            </section>

          </div>
        </div>

        {!state.ok && state.message ? <p className="error" role="alert">{state.message}</p> : null}

        <div className="admin-form-actions">
          <Button type="submit" size="lg" disabled={isPending || !weekReady || !effectiveMemberId || (!effectiveSessionNo && sessionMode === "auto")}>
            {isPending ? "등록 중..." : "인증 등록"}
          </Button>
        </div>
      </form>

      <Modal
        open={showSuccessModal}
        title="등록 완료"
        description={state.message || "운동 인증이 정상적으로 저장되었습니다."}
        onClose={handleSuccessClose}
      />
    </>
  );
}
