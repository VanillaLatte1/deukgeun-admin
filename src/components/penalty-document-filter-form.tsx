"use client";

import { PrintButton } from "@/components/print-button";
import { OperationPeriodPicker } from "@/components/operation-period-picker";
import { useQueryFilter } from "@/components/use-query-filter";
import type { HalfYearKey, SettlementPeriod } from "@/lib/settlement-period";

type PenaltyDocumentFilterFormProps = {
  periods: SettlementPeriod[];
  selectedYear: number;
  selectedHalf: HalfYearKey;
  weekStarts: string[];
  selectedWeekStart: string;
  members: Array<{
    id: string;
    name: string;
  }>;
  selectedMemberId: string;
  selectedAccount: string;
};

export function PenaltyDocumentFilterForm({
  periods,
  selectedYear,
  selectedHalf,
  weekStarts,
  selectedWeekStart,
  members,
  selectedMemberId,
  selectedAccount,
}: PenaltyDocumentFilterFormProps) {
  const { filters, updateFilters, pending } = useQueryFilter("/penalty-documents", {
    year: String(selectedYear), half: selectedHalf, member: selectedMemberId, weekStart: selectedWeekStart,
  });

  return (
    <div className="form-grid penalty-filter-form" aria-busy={pending}>
      <OperationPeriodPicker periods={periods} value={{ year: Number(filters.year), half: filters.half }}
        onChange={({ year, half }) => updateFilters({ year: String(year), half })} />
      <label>
        회원 선택
        <select name="member" value={filters.member} onChange={(event) => updateFilters({ member: event.target.value })} disabled={pending || members.length === 0}>
          {members.length === 0 ? <option value="">선택할 회원이 없습니다</option> : null}
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </label>

      <label>
        기준 주차
        <select name="weekStart" value={filters.weekStart} onChange={(event) => updateFilters({ weekStart: event.target.value })} disabled={pending || weekStarts.length === 0}>
          {weekStarts.length === 0 ? <option value="">조회 가능한 주차 없음</option> : null}
          {weekStarts.map((weekStart) => (
            <option key={weekStart} value={weekStart}>
              {weekStart}
            </option>
          ))}
        </select>
      </label>

      <label className="span-3 penalty-account-field">
        입금 계좌
        <input type="text" name="account" value={selectedAccount} readOnly />
      </label>

      <div className="penalty-filter-actions">
        <PrintButton disabled={pending} />
      </div>
      <span className="sr-only" role="status">{pending ? "벌금 문서 조회 중" : ""}</span>
    </div>
  );
}
