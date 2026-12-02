import { listOperationPeriods } from "@/lib/operation-periods-server";
import { listParticipations } from "@/lib/data";
import { isSupabaseReady } from "@/lib/supabase-server";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { MemberFormGuard } from "@/components/member-form-guard";
import { OperationPeriodsManager } from "@/components/operation-periods-manager";
import { todayYmd } from "@/lib/calendar";

export const dynamic = "force-dynamic";
export default async function OperationPeriodsPage() {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel showEnvGuide={false} />;
  const [periods, participations] = await Promise.all([listOperationPeriods(), listParticipations()]);
  const counts = Object.fromEntries(periods.map(p => [`${p.year}-${p.half}`, participations.filter(row => row.year === p.year && row.half === p.half).length]));
  return <MemberFormGuard><div className="page-stack">
    <section className="panel panel-highlight"><h2>운영 기간 관리</h2><p>운영 이름과 실제 일정을 등록하면 회원 등록·목표 집계·정산에 함께 적용됩니다.</p></section>
    <OperationPeriodsManager periods={periods} counts={counts} today={todayYmd()} />
  </div></MemberFormGuard>;
}
