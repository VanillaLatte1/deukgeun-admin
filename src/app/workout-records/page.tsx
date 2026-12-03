import { Select } from "@/components/ui/select";
import { ClipboardList, RotateCcw } from "lucide-react";

import { OperationPeriodEmpty } from "@/components/operation-period-empty";
import { OperationWeekFilter } from "@/components/operation-week-filter";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { WorkoutManageTable } from "@/components/workout-manage-table";
import { Button, ButtonLink } from "@/components/ui/button";
import { getWorkoutRecordsData } from "@/lib/data";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { selectOperationWeek, type OperationWeekParams } from "@/lib/operation-week";
import { isSupabaseReady } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

type WorkoutRecordsPageProps = {
  searchParams?: Promise<OperationWeekParams & { member?: string | string[] }>;
};

export default async function WorkoutRecordsPage({ searchParams }: WorkoutRecordsPageProps) {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel showEnvGuide={false} />;
  const periods = await listOperationPeriods();
  if (!periods.length) return <OperationPeriodEmpty />;

  const params = (await searchParams) ?? {};
  const { period, weeks, selectedWeek } = selectOperationWeek(periods, params)!;
  const requestedMember = (Array.isArray(params.member) ? params.member[0] : params.member)?.trim() ?? "";
  const { members, workouts, selectedMemberId } = await getWorkoutRecordsData(period, selectedWeek.weekStart, requestedMember);
  const scopeKey = `${period.year}-${period.half}-${selectedWeek.weekStart}-${selectedMemberId}`;
  const resetHref = `/workout-records?year=${period.year}&half=${period.half}&week=${selectedWeek.weekStart}`;

  return (
    <div className="page-stack">
      <section className="panel panel-highlight">
        <div className="section-head members-form-head">
          <div>
            <h2 className="title-with-icon">
              <ClipboardList size={18} /> 인증 기록 관리
            </h2>
          </div>
        </div>
      </section>

      <OperationWeekFilter pathname="/workout-records" period={period} periods={periods}
        weeks={weeks} selectedWeek={selectedWeek.weekStart} selectedMemberId={selectedMemberId}>
        <form key={scopeKey} method="get" action="/workout-records" className="operation-week-member-form">
          <input type="hidden" name="year" value={period.year} />
          <input type="hidden" name="half" value={period.half} />
          <input type="hidden" name="week" value={selectedWeek.weekStart} />
          <label>
            회원
            <Select name="member" defaultValue={selectedMemberId} aria-label="회원 선택">
              <option value="">전체 회원</option>
              {members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
            </Select>
          </label>
          <div className="admin-form-actions admin-form-actions-inline">
            <Button type="submit">검색</Button>
            <ButtonLink variant="outline" href={resetHref}><RotateCcw size={15} />초기화</ButtonLink>
          </div>
        </form>
      </OperationWeekFilter>

      <section className="panel">
        <div className="section-head records-head">
          <h3>{selectedWeek.label} 인증 기록</h3>
          <p className="weekly-exceptions-subcopy">{workouts.length}건 조회됨</p>
        </div>
        <WorkoutManageTable key={scopeKey} workouts={workouts} />
      </section>
    </div>
  );
}
