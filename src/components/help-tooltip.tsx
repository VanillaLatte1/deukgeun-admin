"use client";

import { useId, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function HelpTooltip({ label, children }: { label: string; children: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return <Popover.Root open={open} onOpenChange={setOpen} triggerId={open ? id : null}>
    <Popover.Trigger id={id} openOnHover delay={200} closeDelay={150}
      aria-label={`${label} 도움말`} aria-describedby={open ? `${id}-description` : undefined}
      onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setOpen(true); }}
      render={<Button type="button" variant="ghost" size="icon-xs" className="help-tooltip-trigger" />}>
      <CircleAlert aria-hidden="true" />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner side="top" align="center" sideOffset={6} collisionPadding={12} className="help-tooltip-positioner">
        <Popover.Popup className="help-tooltip-popup" aria-label={`${label} 도움말`} initialFocus={false} finalFocus={false}>
          <Popover.Description id={`${id}-description`}>{children}</Popover.Description>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}
