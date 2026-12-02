import { ClipboardCheck } from "lucide-react";

import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { WorkoutEntryForm } from "@/components/workout-entry-form";
import {
  getWorkoutWeekData,
  listParticipations,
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
    listParticipations(),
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
            <p className="member-page-subcopy">
              회원 선택부터 인증 이미지 업로드까지 한 화면에서 등록합니다. 회차 정정이 필요하면 관리자 보정 모드를 사용하세요.
            </p>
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
