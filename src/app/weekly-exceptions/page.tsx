import { CalendarX2 } from "lucide-react";

import { OperationPeriodEmpty } from "@/components/operation-period-empty";
import { WeeklyExceptionManager } from "@/components/weekly-exception-manager";
import { OperationWeekFilter } from "@/components/operation-week-filter";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { listMembers, listParticipations, listWeeklyExceptions } from "@/lib/data";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { isSupabaseReady } from "@/lib/supabase-server";
import { selectOperationWeek, type OperationWeekParams } from "@/lib/operation-week";

export const dynamic = "force-dynamic";

type WeeklyExceptionsPageProps = {
  searchParams?: Promise<OperationWeekParams>;
};

export default async function WeeklyExceptionsPage({ searchParams }: WeeklyExceptionsPageProps) {
  if (!isSupabaseReady()) {
    return <SupabaseRequiredPanel showEnvGuide={false} />;
  }

  const periods = await listOperationPeriods();
  if (!periods.length) return <OperationPeriodEmpty />;
  const { period, weeks, selectedWeek } = selectOperationWeek(periods, (await searchParams) ?? {})!;

  const [members, participations, exceptions] = await Promise.all([
    listMembers(),
    listParticipations(period.year, period.half),
    listWeeklyExceptions(selectedWeek.weekStart),
  ]);
  const periodMemberIds = new Set(participations.map(participation => participation.member_id));

  return (
    <div className="page-stack">
      <section className="panel panel-highlight">
        <div className="section-head members-form-head">
          <div>
            <h2 className="title-with-icon">
              <CalendarX2 size={18} /> 주간 제외 관리
            </h2>
          </div>
        </div>
      </section>

      <OperationWeekFilter pathname="/weekly-exceptions" period={period} periods={periods} weeks={weeks} selectedWeek={selectedWeek.weekStart} />

      <WeeklyExceptionManager
        key={`${period.year}-${period.half}-${selectedWeek.weekStart}`}
        weekStart={selectedWeek.weekStart}
        weekLabel={selectedWeek.label}
        period={period}
        members={members.filter(member => periodMemberIds.has(member.id)).map((member) => ({
          id: member.id,
          name: member.name,
        }))}
        exceptions={exceptions.filter(exception => periodMemberIds.has(exception.member_id))}
      />
    </div>
  );
}
