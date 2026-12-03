"use client";

import { Badge } from "@/components/ui/badge";

import { HelpTooltip } from "@/components/help-tooltip";

import { Select } from "@/components/ui/select";
import { useActionState, useMemo } from "react";
import { ActionFeedbackModal } from "@/components/action-feedback-modal";

import {
  deleteWeeklyExceptionAction,
  type WeeklyExceptionActionState,
  upsertWeeklyExceptionAction,
} from "@/app/weekly-exceptions/actions";
import { Button } from "@/components/ui/button";
import { SortableTableHeader } from "@/components/sortable-table-header";
import { useTableSort } from "@/components/use-table-sort";
import type { WeeklyException } from "@/lib/data";
import type { SortAccessors } from "@/lib/table-sort";
import type { SettlementPeriod } from "@/lib/settlement-period";

type MemberOption = {
  id: string;
  name: string;
};

type WeeklyExceptionManagerProps = {
  members: MemberOption[];
  weekStart: string;
  weekLabel?: string;
  period: Pick<SettlementPeriod, "year" | "half" | "revision">;
  exceptions: WeeklyException[];
};

const initialState: WeeklyExceptionActionState = {
  ok: false,
  message: "",
  submittedAt: 0,
};

const exceptionSortAccessors = {
  member: row => row.members?.name,
  reason: row => row.reason?.trim() || null,
} satisfies SortAccessors<WeeklyException, string>;

export function WeeklyExceptionManager({
  members,
  weekStart,
  weekLabel = `${weekStart} 주차`,
  period,
  exceptions,
}: WeeklyExceptionManagerProps) {
  const {sort, sortedRows, toggleSort} = useTableSort(exceptions, exceptionSortAccessors);
  const [createState, createAction, createPending] = useActionState(
    upsertWeeklyExceptionAction,
    initialState,
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteWeeklyExceptionAction,
    initialState,
  );

  const usedMemberIds = useMemo(
    () => new Set(exceptions.map((item) => item.member_id)),
    [exceptions],
  );
  const availableMembers = useMemo(
    () => members.filter((member) => !usedMemberIds.has(member.id)),
    [members, usedMemberIds],
  );
  const latestState = createState.submittedAt >= deleteState.submittedAt ? createState : deleteState;

  return (
    <div className="weekly-exception-manager">
      <section className="panel admin-detail-panel filter-panel">
        <form action={createAction} className="admin-detail-form">
          <section className="admin-detail-form">
            <div className="admin-form-section-head">
              <div className="admin-form-section-title-row">
                <h3 className="heading-with-help">{weekLabel} 제외 대상 등록<HelpTooltip label="주간 제외">선택한 주차의 목표·벌금 계산에서 제외하며, 운동 기록은 유지됩니다.</HelpTooltip></h3>
              </div>
            </div>

            <input type="hidden" name="week_start" value={weekStart} />
            <input type="hidden" name="year" value={period.year} />
            <input type="hidden" name="half" value={period.half} />
            <input type="hidden" name="period_revision" value={period.revision ?? ""} />

            <div className="admin-form-grid admin-form-grid-exception">
              <label>
                제외 회원
                <Select name="member_id" required defaultValue="" disabled={createPending || availableMembers.length === 0}>
                  <option value="" disabled>
                    회원 선택
                  </option>
                  <option value="all" disabled={availableMembers.length === 0}>
                    전체 ({availableMembers.length}명)
                  </option>
                  {availableMembers.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </Select>
              </label>

              <label>
                제외 사유
                <input type="text" name="reason" placeholder="예: 출장, 감기, 개인 일정" />
              </label>
            </div>
          </section>

          <ActionFeedbackModal state={latestState} />

          <div className="admin-form-actions">
            <Button type="submit" size="lg" disabled={createPending || availableMembers.length === 0}>
              {createPending ? "처리 중..." : "제외 처리"}
            </Button>
          </div>
        </form>
      </section>

      <section className="panel admin-detail-panel">
        <div className="admin-detail-form">
          <div className="admin-form-section-head">
            <div className="admin-form-section-title-row">
              <h3>등록된 제외 대상</h3>
              <Badge variant="success">{exceptions.length}명</Badge>
            </div>
          </div>

          {exceptions.length > 0 ? (
            <div className="table-scroll">
              <table className="table exception-table" aria-label={`${weekLabel} 제외 대상`}>
                <thead>
                  <tr>
                    <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "member", label: "회원"}]} />
                    <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "reason", label: "제외 사유"}]} />
                    <th scope="col">관리</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((item) => (
                    <tr key={`${item.member_id}-${item.week_start}`}>
                      <td>{item.members?.name ?? "-"}</td>
                      <td>{item.reason?.trim() || "사유 없음"}</td>
                      <td>
                        <form action={deleteAction}>
                          <input type="hidden" name="member_id" value={item.member_id} />
                          <input type="hidden" name="week_start" value={item.week_start} />
                          <input type="hidden" name="year" value={period.year} />
                          <input type="hidden" name="half" value={period.half} />
                          <input type="hidden" name="period_revision" value={period.revision ?? ""} />
                          <Button type="submit" variant="outline" size="sm" disabled={deletePending} aria-label={`${item.members?.name ?? "회원"} 제외 해제`}>
                            해제
                          </Button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
              <div className="weekly-exceptions-empty">
                <p className="weekly-exceptions-subcopy">선택한 주차에 제외 처리된 회원이 없습니다.</p>
              </div>
          )}
        </div>
      </section>
    </div>
  );
}
