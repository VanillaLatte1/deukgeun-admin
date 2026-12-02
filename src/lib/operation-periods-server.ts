import "server-only";
import { cache } from "react";
import { createSupabaseAdmin } from "@/lib/supabase-server";
import { readAllRows } from "./read-all-rows";
import { toSettlementPeriod, type OperationPeriodRow } from "./operation-period";

export const listOperationPeriods = cache(async () => {
  try {
    const rows = await readAllRows<OperationPeriodRow>((from, to) => createSupabaseAdmin().from("operation_periods")
      .select("*").order("starts_at").order("year").order("half").range(from, to));
    return rows.map(toSettlementPeriod);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && ["42P01", "PGRST205"].includes(String(error.code))) {
      throw new Error("운영 기간 저장소가 아직 준비되지 않았습니다. 운영 기간 DB 변경을 적용한 뒤 다시 확인해 주세요.");
    }
    throw error;
  }
});

export async function requireOperationPeriod(form: FormData) {
  const year = Number(form.get("year")), half = String(form.get("half"));
  const period = (await listOperationPeriods()).find(p => p.year === year && p.half === half);
  if (!period) throw new Error("등록된 운영 기간을 선택해 주세요.");
  const revision = String(form.get("period_revision") ?? "");
  if (revision && revision !== period.revision) throw new Error("운영 일정이 변경되었습니다. 화면을 새로고침하고 날짜를 확인해 주세요.");
  return period;
}
