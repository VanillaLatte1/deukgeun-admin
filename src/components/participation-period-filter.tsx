"use client";

import type { SettlementPeriod } from "@/lib/settlement-period";
import { OperationPeriodPicker } from "@/components/operation-period-picker";
import { useQueryFilter } from "@/components/use-query-filter";


export function ParticipationPeriodFilter({ period, periods }: { period: SettlementPeriod; periods: SettlementPeriod[] }) {
  const { filters, updateFilters, pending } = useQueryFilter("/members", { year: String(period.year), half: period.half });
  return <div className="participation-period-filter" aria-busy={pending}>
    <OperationPeriodPicker periods={periods} value={{ year: Number(filters.year), half: filters.half }}
      onChange={({ year, half }) => updateFilters({ year: String(year), half })} />
    <span className="sr-only" role="status">{pending ? "참여자 조회 중" : ""}</span>
  </div>;
}
