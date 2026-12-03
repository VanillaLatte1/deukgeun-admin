"use client";

import { Select } from "@/components/ui/select";
import { useId, type ReactNode } from "react";
import { entryExemptionHint, entryWeekLabel, midwayWeeks, type EntrySelection } from "@/lib/participation-entry";
import type { SettlementPeriod } from "@/lib/settlement-period";

export function ParticipationEntryFields({ period, value, onChange, children, submitFields = true }: {
  period: SettlementPeriod; value: EntrySelection; onChange: (value: EntrySelection) => void;
  children?: ReactNode; submitFields?: boolean;
}) {
  const id = useId();
  const weeks = midwayWeeks(period);
  const validWeek = weeks.includes(value.entryWeek) ? value.entryWeek : "";
  const hint = entryExemptionHint(period, value.entryMode, validWeek);
  return <div className="participation-entry-fields">
    {submitFields && value.entryMode === "semester" && <input type="hidden" name="entry_week" value="" />}
    <div className="participation-entry-row">
      {children}
      <div className="participation-entry-mode">
        <label>참여 방식<Select name={submitFields ? "entry_mode" : undefined} value={value.entryMode}
          onValueChange={value => onChange({entryMode: value === "midway" ? "midway" : "semester", entryWeek: ""})}>
          <option value="semester">시작부터 참여</option>
          <option value="midway" disabled={!weeks.length}>도중에 참여</option>
        </Select></label>
        {value.entryMode === "midway" && <label className="participation-entry-week">참여 시작 주차<Select name={submitFields ? "entry_week" : undefined} value={validWeek} required
          aria-describedby={hint ? `${id}-hint` : undefined} onValueChange={nextWeek => onChange({...value, entryWeek: nextWeek})}>
          <option value="">주차 선택</option>
          {weeks.map(week => <option key={week} value={week}>{entryWeekLabel(week, period)}</option>)}
        </Select><span id={`${id}-hint`} className="member-first-week-hint" role="status">{hint}</span></label>}
      </div>
    </div>
  </div>;
}
