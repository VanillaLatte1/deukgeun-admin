import { listOperationPeriods } from "@/lib/operation-periods-server";
import { listParticipationPeriods } from "@/lib/data";
import { isSupabaseReady } from "@/lib/supabase-server";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { MemberFormGuard } from "@/components/member-form-guard";
import { OperationPeriodsManager } from "@/components/operation-periods-manager";
import { todayYmd } from "@/lib/calendar";

export const dynamic = "force-dynamic";
export default async function OperationPeriodsPage() {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel showEnvGuide={false} />;
  const [periods, participations] = await Promise.all([listOperationPeriods(), listParticipationPeriods()]);
  const counts = Object.fromEntries(periods.map(p => [`${p.year}-${p.half}`, participations.filter(row => row.year === p.year && row.half === p.half).length]));
  return <MemberFormGuard><div className="page-stack">
    <section className="panel panel-highlight"><h2>운영 기간 관리</h2></section>
    <OperationPeriodsManager periods={periods} counts={counts} today={todayYmd()} />
  </div></MemberFormGuard>;
}
