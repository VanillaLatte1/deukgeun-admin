"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { Button } from "@/components/ui/button";

export function GoalStreakMembers({ members, weeks, periodQuery }: {
  members: readonly { id: string; name: string }[];
  weeks: number;
  periodQuery: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);

  if (members.length === 0) return <>0<small>명</small></>;

  return <Popover.Root open={open} onOpenChange={setOpen} triggerId={open ? id : null}>
    <Popover.Trigger id={id} openOnHover delay={200} closeDelay={150}
      aria-label={`연속 목표 달성 회원 ${members.length}명 명단`}
      onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setOpen(true); }}
      render={<Button type="button" variant="ghost" className="weekly-streak-trigger" />}>
      {members.length}<small>명</small>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={12} className="weekly-streak-positioner">
        <Popover.Popup className="weekly-streak-popup" initialFocus={false} finalFocus={false}>
          <Popover.Title className="weekly-streak-title">{weeks}주 연속 목표 달성 · {members.length}명</Popover.Title>
          <ul className="weekly-streak-members">
            {members.map(member => <li key={member.id}>
              <Link href={`/members/${member.id}/edit?${periodQuery}`}>{member.name}</Link>
            </li>)}
          </ul>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}
