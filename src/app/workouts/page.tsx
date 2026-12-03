import { ClipboardCheck } from "lucide-react";

import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { WorkoutEntryForm } from "@/components/workout-entry-form";
import {
  getWorkoutWeekData,
  listParticipationWindows,
  listMembers,
} from "@/lib/data";
import { todayYmd, weekStartForDate } from "@/lib/calendar";
import { isSupabaseReady } from "@/lib/supabase-server";
import { listOperationPeriods } from "@/lib/operation-periods-server";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  if (!isSupabaseReady()) {
    return <SupabaseRequiredPanel showEnvGuide={false} />;
  }

  const defaultWorkoutDate = todayYmd();
  const [members, initialWeekData, participations, periods] = await Promise.all([
    listMembers(),
    getWorkoutWeekData(weekStartForDate(defaultWorkoutDate)),
    listParticipationWindows(),
    listOperationPeriods(),
  ]);

  return (
    <div className="page-stack form-page">
      <section className="panel panel-highlight">
        <div className="section-head members-form-head">
          <div>
            <h2 className="title-with-icon">
              <ClipboardCheck size={18} /> 운동 인증 등록
            </h2>
          </div>
        </div>
      </section>

      <section className="panel admin-detail-panel">
        <WorkoutEntryForm
          periods={periods}
          members={members}
          defaultWorkoutDate={defaultWorkoutDate}
          initialWeekData={initialWeekData}
          participations={participations.map(({member_id,year,half,status,starts_at,ends_at}) => ({member_id,year,half,status,starts_at,ends_at}))}
        />
      </section>
    </div>
  );
}
