"use client";

import { Popover } from "@base-ui/react/popover";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { HalfYearKey } from "@/lib/settlement-period";

type PeriodValue = { year: number; half: HalfYearKey };
type PeriodPickerProps = {
  value: PeriodValue;
  years?: readonly number[];
  label?: string;
  disabled?: boolean;
  onChange: (value: PeriodValue) => void;
};

const YEARS_PER_PAGE = 12;
const MEMBER_YEARS = Array.from({ length: 2100 - 2026 + 1 }, (_, index) => 2026 + index);

export function PeriodPicker({ value, years = MEMBER_YEARS, label = "조회 기간", disabled = false, onChange }: PeriodPickerProps) {
  const [open, setOpen] = useState(false);
  const selectedIndex = years.indexOf(value.year);
  const selectedPage = Math.max(0, Math.floor(selectedIndex / YEARS_PER_PAGE));
  const [yearPage, setYearPage] = useState(selectedPage);
  const selectedYearRef = useRef<HTMLButtonElement>(null);
  const visibleYears = years.slice(yearPage * YEARS_PER_PAGE, (yearPage + 1) * YEARS_PER_PAGE);

  function selectYear(year: number) {
    if (disabled) return;
    setOpen(false);
    if (year !== value.year) onChange({ ...value, year });
  }

  return (
    <div className="period-picker" role="group" aria-label={label}>
      <span className="period-picker-label">{label}</span>
      <div className="period-picker-controls">
        <div className="period-picker-year" role="group" aria-label="연도">
          <Button type="button" variant="ghost" size="icon" aria-label="이전 연도"
            disabled={disabled || selectedIndex <= 0} onClick={() => selectYear(years[selectedIndex - 1])}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Popover.Root open={open && !disabled} onOpenChange={(nextOpen) => {
            if (disabled) return;
            if (nextOpen) setYearPage(selectedPage);
            setOpen(nextOpen);
          }}>
            <Popover.Trigger disabled={disabled} aria-label={`${value.year}년, 연도 선택`}
              render={<Button type="button" variant="outline" />}>
              {value.year}년 <ChevronDown aria-hidden="true" />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner sideOffset={8} align="start" collisionPadding={16} className="period-year-positioner">
                <Popover.Popup className="period-year-popup" initialFocus={selectedYearRef}>
                  <div className="period-year-heading">
                    <Popover.Title>연도 선택</Popover.Title>
                    <Popover.Close render={<Button type="button" variant="ghost" size="sm" />}>닫기</Popover.Close>
                  </div>
                  <div className="period-year-pagination">
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="이전 연도 범위"
                      disabled={disabled || yearPage === 0} onClick={() => setYearPage(yearPage - 1)}>
                      <ChevronLeft aria-hidden="true" />
                    </Button>
                    <span aria-live="polite">{visibleYears[0]}–{visibleYears.at(-1)}</span>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="다음 연도 범위"
                      disabled={disabled || (yearPage + 1) * YEARS_PER_PAGE >= years.length} onClick={() => setYearPage(yearPage + 1)}>
                      <ChevronRight aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="period-year-grid" role="group" aria-label="선택 가능한 연도">
                    {visibleYears.map((year) => (
                      <Button key={year} ref={year === value.year ? selectedYearRef : undefined}
                        type="button" variant={year === value.year ? "secondary" : "outline"}
                        disabled={disabled} aria-pressed={year === value.year} onClick={() => selectYear(year)}>
                        {year}
                      </Button>
                    ))}
                  </div>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Button type="button" variant="ghost" size="icon" aria-label="다음 연도"
            disabled={disabled || selectedIndex < 0 || selectedIndex >= years.length - 1}
            onClick={() => selectYear(years[selectedIndex + 1])}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        <div className="period-picker-halves" role="group" aria-label="반기">
          {(["1", "2"] as const).map((half) => (
            <Button key={half} type="button" variant={value.half === half ? "secondary" : "ghost"}
              disabled={disabled} aria-pressed={value.half === half} onClick={() => {
                if (half !== value.half) onChange({ ...value, half });
              }}>
              {half === "1" ? "상반기" : "하반기"}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
