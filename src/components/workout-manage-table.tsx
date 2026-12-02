"use client";

import { ExternalLink, ImageOff } from "lucide-react";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  deleteWorkoutSession,
  updateWorkoutSession,
  type WorkoutActionState,
} from "@/app/workouts/actions";
import { FileInputField } from "@/components/file-input-field";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import type { WorkoutSession } from "@/lib/data";
import { statusLabel, type ProgressStatus } from "@/lib/progress";
import {
  getWorkoutPolicy,
  WORKOUT_TYPE_GENERAL,
  WORKOUT_TYPE_RUNNING,
} from "@/lib/workout-policy";

type WorkoutManageTableProps = {
  workouts: WorkoutSession[];
};

const initialActionState: WorkoutActionState = {
  ok: false,
  message: "",
  submittedAt: 0,
};

// Fixed Korean time without depending on the server or browser's locale/ICU data.
function formatRegisteredAt(value: string) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "-";
  const date = new Date(timestamp + 9 * 60 * 60 * 1000);
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function ProofCell({
  label,
  path,
  url,
}: {
  label: string;
  path: string | null;
  url: string | null;
}) {
  if (!path) {
    return <span className="proof-missing">없음</span>;
  }

  if (!url) {
    return (
      <span className="proof-manual">
        <ImageOff size={15} />
        이미지 없음
      </span>
    );
  }

  return (
    <a className="proof-thumb-link" href={url} target="_blank" rel="noreferrer" aria-label={`${label} 새 창으로 보기`}>
      {/* Signed proof URLs can expire and are intentionally rendered without optimization. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="proof-thumb" src={url} alt={label} loading="lazy" />
      <span>
        보기
        <ExternalLink size={13} />
      </span>
    </a>
  );
}

export function WorkoutManageTable({ workouts }: WorkoutManageTableProps) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [showStartUploader, setShowStartUploader] = useState(false);
  const [showEndUploader, setShowEndUploader] = useState(false);
  const [editingExerciseType, setEditingExerciseType] = useState(WORKOUT_TYPE_GENERAL);
  const [editOpenedAt, setEditOpenedAt] = useState(0);
  const [deleteOpenedAt, setDeleteOpenedAt] = useState(0);

  const [updateState, updateAction, updatePending] = useActionState(
    updateWorkoutSession,
    initialActionState,
  );
  const [deleteState, deleteAction] = useActionState(deleteWorkoutSession, initialActionState);

  useEffect(() => {
    if (updateState.ok || deleteState.ok) {
      router.refresh();
    }
  }, [updateState.ok, updateState.submittedAt, deleteState.ok, deleteState.submittedAt, router]);

  const editingWorkout = workouts.find((item) => item.id === editingId) ?? null;

  function openEditor(workout: WorkoutSession) {
    setEditOpenedAt(updateState.submittedAt);
    setEditingId(workout.id);
    setShowStartUploader(false);
    setShowEndUploader(false);
    setEditingExerciseType(workout.exercise_type);
  }

  const editingPolicy = useMemo(
    () => getWorkoutPolicy(editingExerciseType),
    [editingExerciseType],
  );

  return (
    <>
      <div className="table-scroll table-scroll-wide">
        <table className="table" aria-label="운동 인증 기록">
          <thead>
            <tr>
              <th>등록 시각</th>
              <th>회원</th>
              <th>운동일</th>
              <th>회차</th>
              <th>종류</th>
              <th>시간(분)</th>
              <th>진행 상태</th>
              <th>시작 이미지</th>
              <th>종료 이미지</th>
              <th>관리</th>
            </tr>
          </thead>
          <tbody>
            {workouts.map((workout) => {
              const policy = getWorkoutPolicy(workout.exercise_type);
              const status: ProgressStatus =
                workout.duration_minutes >= policy.minimumValidMinutes ? "complete" : "in_progress";

              return (
                <tr key={workout.id}>
                  <td><time dateTime={workout.created_at}>{formatRegisteredAt(workout.created_at)}</time></td>
                  <td>{workout.members?.name ?? "-"}</td>
                  <td>{workout.workout_date}</td>
                  <td>{workout.session_no}회차</td>
                  <td>{policy.label}</td>
                  <td>{workout.duration_minutes}</td>
                  <td>
                    <span className={`badge status-${status}`}>{statusLabel(status)}</span>
                  </td>
                  <td>
                    <ProofCell label="시작 인증 이미지" path={workout.start_image_path} url={workout.start_image_url} />
                  </td>
                  <td>
                    <ProofCell label="종료 인증 이미지" path={workout.end_image_path} url={workout.end_image_url} />
                  </td>
                  <td>
                    <div className="row-actions">
                      <Button type="button" variant="outline" size="sm" onClick={() => openEditor(workout)}>
                        수정
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => { setDeleteOpenedAt(deleteState.submittedAt); setDeleteTargetId(workout.id); }}
                      >
                        삭제
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {workouts.length === 0 ? (
              <tr>
                <td colSpan={10} className="table-empty-cell">조건에 맞는 인증 기록이 없습니다.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {updateState.message && !updateState.ok && updateState.submittedAt > editOpenedAt ? <p className="error">{updateState.message}</p> : null}
      {deleteState.message && !deleteState.ok && deleteState.submittedAt > deleteOpenedAt ? <p className="error">{deleteState.message}</p> : null}

      <Modal
        open={Boolean(editingWorkout) && !(updateState.ok && updateState.submittedAt > editOpenedAt)}
        title="인증 수정"
        description="운동 날짜, 회차, 종류, 시간을 정정하고 필요할 때만 이미지를 교체하세요."
        onClose={() => setEditingId(null)}
        size="lg"
        showDefaultActions={false}
      >
        {editingWorkout ? (
          <form action={updateAction} className="form-grid edit-modal-grid">
            <input type="hidden" name="id" value={editingWorkout.id} />

            <label>
              운동 날짜
              <input
                type="date"
                name="workout_date"
                defaultValue={editingWorkout.workout_date}
                required
              />
            </label>

            <label>
              회차
              <select name="session_no" defaultValue={String(editingWorkout.session_no)}>
                <option value="1">1회차</option>
                <option value="2">2회차</option>
                <option value="3">3회차</option>
                <option value="4">4회차</option>
                <option value="5">5회차</option>
                {editingWorkout.session_no > 5 ? (
                  <option value={String(editingWorkout.session_no)}>{editingWorkout.session_no}회차 (기존 기록)</option>
                ) : null}
              </select>
            </label>

            <label>
              운동 종류
              <select
                name="exercise_type"
                value={editingExerciseType}
                onChange={(event) =>
                  setEditingExerciseType(
                    event.target.value === WORKOUT_TYPE_RUNNING
                      ? WORKOUT_TYPE_RUNNING
                      : WORKOUT_TYPE_GENERAL,
                  )
                }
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
                min={editingPolicy.minimumValidMinutes}
                defaultValue={editingWorkout.duration_minutes}
                required
              />
            </label>

            <label className="span-2">
              메모(선택)
              <textarea name="notes" rows={3} defaultValue={editingWorkout.notes ?? ""} />
            </label>

            <div className="edit-proof-preview span-2">
              <div className="edit-proof-card">
                <div className="edit-proof-head">
                  <strong>
                    {editingPolicy.requiredImageCount === 1 ? "인증 이미지(현재)" : "시작 이미지(현재)"}
                  </strong>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowStartUploader((prev) => !prev)}
                  >
                    교체
                  </Button>
                </div>
                {editingWorkout.start_image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={editingWorkout.start_image_url} alt="시작 인증 이미지" loading="lazy" />
                ) : (
                  <span className="muted">{editingWorkout.start_image_path ? "이미지를 불러올 수 없습니다." : "첨부된 이미지가 없습니다."}</span>
                )}
                {showStartUploader ? (
                  <FileInputField
                    label={editingPolicy.requiredImageCount === 1 ? "인증 이미지 업로드" : "시작 이미지 업로드"}
                    name="start_image"
                  />
                ) : null}
              </div>

              {editingPolicy.requiredImageCount === 2 ? (
                <div className="edit-proof-card">
                  <div className="edit-proof-head">
                    <strong>종료 이미지(현재)</strong>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowEndUploader((prev) => !prev)}
                    >
                      교체
                    </Button>
                  </div>
                  {editingWorkout.end_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={editingWorkout.end_image_url} alt="종료 인증 이미지" loading="lazy" />
                  ) : (
                    <span className="muted">{editingWorkout.end_image_path ? "이미지를 불러올 수 없습니다." : "첨부된 이미지가 없습니다."}</span>
                  )}
                  {showEndUploader ? <FileInputField label="종료 이미지 업로드" name="end_image" /> : null}
                </div>
              ) : (
                <div className="edit-proof-card">
                  <div className="edit-proof-head">
                    <strong>러닝 안내</strong>
                  </div>
                  <span className="muted">
                    러닝은 인증 사진 1장을 선택해 첨부할 수 있습니다. 기존 종료 이미지는 유지됩니다.
                  </span>
                </div>
              )}
            </div>

            <p className="muted span-2">
              이미지 교체 버튼을 누르지 않으면 기존 이미지가 유지됩니다. 같은 주간에 동일 회차가 있으면 저장되지 않습니다.
            </p>

            <Button type="submit" size="lg" disabled={updatePending}>
              {updatePending ? "수정 중..." : "수정 저장"}
            </Button>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleteTargetId) && !(deleteState.ok && deleteState.submittedAt > deleteOpenedAt)}
        title="인증 삭제"
        description="정말 이 인증을 삭제할까요? 삭제 후에는 복구할 수 없습니다."
        onClose={() => setDeleteTargetId(null)}
        confirmLabel={isDeleting ? "삭제 중..." : "삭제"}
        confirmVariant="destructive"
        confirmDisabled={isDeleting}
        onConfirm={() => {
          if (!deleteTargetId || isDeleting) return;
          startDeleteTransition(async () => {
            const formData = new FormData();
            formData.set("id", deleteTargetId);
            await deleteAction(formData);
          });
        }}
      />
    </>
  );
}
