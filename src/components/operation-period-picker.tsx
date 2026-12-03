"use client";

import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import type { HalfYearKey, SettlementPeriod } from "@/lib/settlement-period";

export function OperationPeriodPicker({periods, value, label = "운영 기간", disabled, onChange, hrefForPeriod, compact = false}: {
  periods: readonly SettlementPeriod[]; value: {year: number; half: HalfYearKey}; label?: string; disabled?: boolean;
  onChange: (period: SettlementPeriod) => void;
  hrefForPeriod?: (period: SettlementPeriod) => string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = periods.find(p => p.year === value.year && p.half === value.half);
  return <div className="operation-period-picker" role="group" aria-label={label}>
    {!compact && <span className="period-picker-label">{label}</span>}
    <Popover.Root open={open && !disabled} onOpenChange={setOpen}>
      <Popover.Trigger disabled={disabled || !periods.length} render={<Button type="button" variant="outline" className="operation-period-trigger" />}>
        <CalendarDays aria-hidden="true" /><span className="operation-period-value" title={selected ? `${selected.label} ${selected.startsAt} ~ ${selected.endsAt}` : undefined}>
          <strong>{selected?.label ?? "기간 선택"}</strong>{selected && !compact && <> <small>{selected.startsAt} ~ {selected.endsAt}</small></>}
        </span><ChevronDown aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal><Popover.Positioner align="start" sideOffset={8} collisionPadding={12} className="period-year-positioner">
        <Popover.Popup className="operation-period-popup" aria-label={label}>
          <div className="operation-period-options">
            {[...periods].sort((a, b) => b.startsAt.localeCompare(a.startsAt)).map(p => {
              const active = p.year === value.year && p.half === value.half;
              const content = <><span className="operation-period-value" title={`${p.label} ${p.startsAt} ~ ${p.endsAt}`}><strong>{p.label}</strong> <small>{p.startsAt} ~ {p.endsAt}</small></span>{active && <Check aria-hidden="true" />}</>;
              if (hrefForPeriod) return <ButtonLink key={`${p.year}-${p.half}`} href={hrefForPeriod(p)} variant="ghost" aria-current={active ? "page" : undefined} className="operation-period-option" onClick={() => setOpen(false)}>{content}</ButtonLink>;
              return <Button key={`${p.year}-${p.half}`} type="button" variant="ghost" aria-pressed={active} className="operation-period-option"
                onClick={() => { setOpen(false); if (!active) onChange(p); }}>
                {content}
              </Button>;
            })}
          </div>
        </Popover.Popup>
      </Popover.Positioner></Popover.Portal>
    </Popover.Root>
  </div>;
}
