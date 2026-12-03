"use client";

import { Badge } from "@/components/ui/badge";

import { Select } from "@/components/ui/select";
import { ExternalLink, ImageOff } from "lucide-react";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  deleteWorkoutSession,
  updateWorkoutSession,
  type WorkoutActionState,
} from "@/app/workouts/actions";
import { FileInputField } from "@/components/file-input-field";
import { Modal } from "@/components/modal";
import { ActionFeedbackModal } from "@/components/action-feedback-modal";
import { Button } from "@/components/ui/button";
import { SortableTableHeader } from "@/components/sortable-table-header";
import { useTableSort } from "@/components/use-table-sort";
import type { WorkoutSession } from "@/lib/data";
import type { SortAccessors } from "@/lib/table-sort";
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

const workoutSortAccessors = {
  registered: row => Date.parse(row.created_at),
  member: row => row.members?.name,
  date: row => row.workout_date,
  session: row => row.session_no,
  type: row => getWorkoutPolicy(row.exercise_type).label,
  minutes: row => row.duration_minutes,
  status: row => Number(row.duration_minutes >= getWorkoutPolicy(row.exercise_type).minimumValidMinutes),
} satisfies SortAccessors<WorkoutSession, string>;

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
    return <Badge>없음</Badge>;
  }

  if (!url) {
    return (
      <Badge>
        <ImageOff size={15} aria-hidden="true" />
        이미지 없음
      </Badge>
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
  const {sort, sortedRows, toggleSort} = useTableSort(workouts, workoutSortAccessors);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [showStartUploader, setShowStartUploader] = useState(false);
  const [showEndUploader, setShowEndUploader] = useState(false);
  const [editingExerciseType, setEditingExerciseType] = useState(WORKOUT_TYPE_GENERAL);
  const [editOpenedAt, setEditOpenedAt] = useState(0);
  const [deleteOpenedAt, setDeleteOpenedAt] = useState(0);
  const editSubmitRef = useRef<HTMLButtonElement>(null);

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
              <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "registered", label: "등록 시각"}]} />
              <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "member", label: "회원"}]} />
              <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "date", label: "운동일"}]} />
              <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "session", label: "회차"}]} />
              <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "type", label: "종류"}]} />
              <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "minutes", label: "시간(분)"}]} />
              <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "status", label: "진행 상태"}]} />
              <th scope="col">시작 이미지</th>
              <th scope="col">종료 이미지</th>
              <th scope="col">관리</th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((workout) => {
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
                    <Badge variant={status === "complete" ? "success" : "warning"}>{statusLabel(status)}</Badge>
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

      <Modal
        open={Boolean(editingWorkout) && !(updateState.ok && updateState.submittedAt > editOpenedAt)}
        title="인증 수정"
        onClose={() => setEditingId(null)}
        size="lg"
        showDefaultActions={false}
      >
        <ActionFeedbackModal state={updateState} enabled={!updateState.ok && updateState.submittedAt > editOpenedAt} finalFocus={editSubmitRef} />
        {editingWorkout ? (
          <form className="form-grid edit-modal-grid" onSubmit={event => {
            event.preventDefault();
            if (updatePending) return;
            // Dispatch without a form Action: failed saves must keep inputs and files.
            const formData = new FormData(event.currentTarget);
            startTransition(() => updateAction(formData));
          }}>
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
              <Select name="session_no" defaultValue={String(editingWorkout.session_no)}>
                <option value="1">1회차</option>
                <option value="2">2회차</option>
                <option value="3">3회차</option>
                <option value="4">4회차</option>
                <option value="5">5회차</option>
                {editingWorkout.session_no > 5 ? (
                  <option value={String(editingWorkout.session_no)}>{editingWorkout.session_no}회차 (기존 기록)</option>
                ) : null}
              </Select>
            </label>

            <label>
              운동 종류
              <Select
                name="exercise_type"
                value={editingExerciseType}
                onValueChange={(value) =>
                  setEditingExerciseType(
                    value === WORKOUT_TYPE_RUNNING
                      ? WORKOUT_TYPE_RUNNING
                      : WORKOUT_TYPE_GENERAL,
                  )
                }
              >
                <option value={WORKOUT_TYPE_GENERAL}>일반 운동</option>
                <option value={WORKOUT_TYPE_RUNNING}>러닝</option>
              </Select>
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

            <Button ref={editSubmitRef} type="submit" size="lg" disabled={updatePending}>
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
      >
        <ActionFeedbackModal state={deleteState} enabled={!deleteState.ok && deleteState.submittedAt > deleteOpenedAt} />
      </Modal>
    </>
  );
}
