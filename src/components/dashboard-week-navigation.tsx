"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { OperationPeriodPicker } from "@/components/operation-period-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { OperationWeek } from "@/lib/operation-week";
import type { SettlementPeriod } from "@/lib/settlement-period";

export function DashboardWeekNavigation({ period, periods, weeks, selectedWeek, currentWeek, sort, status }: {
  period: SettlementPeriod;
  periods: readonly SettlementPeriod[];
  weeks: readonly OperationWeek[];
  selectedWeek: OperationWeek;
  currentWeek: string;
  sort: string;
  status: string;
}) {
  const tabsRef = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ before: false, after: false });
  const periodHref = (value: SettlementPeriod) => `/?year=${value.year}&half=${value.half}&sort=${encodeURIComponent(sort)}&status=${encodeURIComponent(status)}`;
  const isCurrent = selectedWeek.weekStart === currentWeek;

  useEffect(() => {
    const tabs = tabsRef.current;
    if (!tabs) return;
    const updateEdges = () => setEdges({ before: tabs.scrollLeft > 1, after: tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1 });
    const centerSelected = () => {
      const active = tabs.querySelector<HTMLElement>('[aria-current="page"]');
      if (active) tabs.scrollTo({ left: active.offsetLeft - (tabs.clientWidth - active.clientWidth) / 2 });
      updateEdges();
    };
    centerSelected();
    tabs.addEventListener("scroll", updateEdges, { passive: true });
    const observer = new ResizeObserver(centerSelected);
    observer.observe(tabs);
    return () => { tabs.removeEventListener("scroll", updateEdges); observer.disconnect(); };
  }, [period.year, period.half, selectedWeek.weekStart]);

  const scrollWeeks = (direction: number) => {
    const tabs = tabsRef.current;
    if (tabs) tabs.scrollBy({
      left: direction * Math.max(160, tabs.clientWidth * .75),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };

  return <>
    <header className="weekly-header">
      <div>
        <p className="weekly-eyebrow">{period.label} · {selectedWeek.number}주차</p>
        <h2>주간 대시보드</h2>
        <p className="weekly-date"><CalendarDays size={17} aria-hidden="true" />{selectedWeek.dateLabel.replace(" ~ ", " — ")}<Badge variant="success" size="sm">{isCurrent ? "이번 주" : selectedWeek.weekStart > currentWeek ? "예정" : "지난 주"}</Badge></p>
      </div>
      <div className="weekly-controls">
        <OperationPeriodPicker compact periods={periods} value={period} onChange={() => {}} hrefForPeriod={periodHref} />
        <ButtonLink href="/workouts" variant="default" className="weekly-create-action"><Plus size={16} aria-hidden="true" />인증 등록</ButtonLink>
      </div>
    </header>
    <div className="weekly-week-strip">
      <Button type="button" variant="ghost" size="icon" aria-label="앞쪽 주차 보기" disabled={!edges.before} onClick={() => scrollWeeks(-1)}><ChevronLeft size={16} aria-hidden="true" /></Button>
      <nav ref={tabsRef} className="weekly-week-tabs" aria-label={`${period.label} 주차 선택`}>
        {weeks.map(week => {
          const active = week.weekStart === selectedWeek.weekStart;
          const content = <><span className="weekly-week-tab-title"><strong>{week.number}주차</strong>{week.weekStart === currentWeek && <Badge variant="success" size="sm">이번 주</Badge>}</span><small>{week.dateLabel}</small></>;
          const props = { className: "weekly-week-tab", "aria-label": `${week.label}${week.weekStart === currentWeek ? ", 이번 주" : ""}`, "aria-current": active ? "page" as const : undefined };
          return week.weekStart > currentWeek
            ? <Button key={week.weekStart} type="button" variant="ghost" disabled {...props}>{content}</Button>
            : <ButtonLink key={week.weekStart} href={`${periodHref(period)}&week=${week.weekStart}`} variant="ghost" scroll={false} {...props}>{content}</ButtonLink>;
        })}
      </nav>
      <Button type="button" variant="ghost" size="icon" aria-label="뒤쪽 주차 보기" disabled={!edges.after} onClick={() => scrollWeeks(1)}><ChevronRight size={16} aria-hidden="true" /></Button>
    </div>
  </>;
}
