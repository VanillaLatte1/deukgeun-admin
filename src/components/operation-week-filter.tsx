"use client";

import { OperationPeriodPicker } from "@/components/operation-period-picker";
import { ButtonLink } from "@/components/ui/button";
import type { ReactNode } from "react";
import type { SettlementPeriod } from "@/lib/settlement-period";
import type { OperationWeek } from "@/lib/operation-week";

export function OperationWeekFilter({ pathname, period, periods, weeks, selectedWeek, selectedMemberId, children }: {
  pathname: "/weekly-exceptions" | "/workout-records";
  period: SettlementPeriod;
  periods: readonly SettlementPeriod[];
  weeks: readonly OperationWeek[];
  selectedWeek: string;
  selectedMemberId?: string;
  children?: ReactNode;
}) {
  const periodHref = (value: SettlementPeriod) => `${pathname}?year=${value.year}&half=${value.half}`;
  const memberQuery = selectedMemberId ? `&member=${encodeURIComponent(selectedMemberId)}` : "";
  return <section className="panel admin-detail-panel filter-panel operation-week-filter">
    <div className="admin-detail-form">
      <div className="operation-week-filter-controls">
        <OperationPeriodPicker periods={periods} value={period} onChange={() => {}} hrefForPeriod={periodHref} />
        {children}
      </div>
      <nav className="operation-week-tabs" aria-label={`${period.label} 주차 선택`}>
        {weeks.map(week => <ButtonLink key={week.weekStart}
          href={`${periodHref(period)}&week=${week.weekStart}${memberQuery}`} scroll={false}
          variant={week.weekStart === selectedWeek ? "default" : "outline"}
          aria-current={week.weekStart === selectedWeek ? "page" : undefined}
          aria-label={week.label} className="operation-week-tab">
          <span>{week.number}주차</span><small>{week.dateLabel}</small>
        </ButtonLink>)}
      </nav>
    </div>
  </section>;
}
