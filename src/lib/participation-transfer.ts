import type { Participation } from "./participation";
import type { SettlementPeriod } from "./settlement-period";

export type TransferSource = Pick<Participation, "id" | "member_id" | "year" | "half" | "target_sessions" | "target_minutes">;
export type TransferDraft = {
  memberId: string;
  sourceId: string;
  targetSessions: string;
  targetMinutes: string;
  status: "pending" | "confirmed";
  startsAt: string;
  endsAt: string;
};

export function makeTransferDraft(source: TransferSource, period: SettlementPeriod): TransferDraft {
  return {
    memberId: source.member_id, sourceId: source.id,
    targetSessions: source.target_sessions == null ? "" : String(source.target_sessions),
    targetMinutes: source.target_minutes == null ? "" : String(source.target_minutes),
    status: "confirmed", startsAt: period.startsAt, endsAt: period.endsAt,
  };
}

export function retargetTransferDrafts(rows: TransferDraft[], previous: SettlementPeriod, next: SettlementPeriod, registeredIds: Iterable<string>): TransferDraft[] {
  const registered = new Set(registeredIds);
  return rows.filter(row => !registered.has(row.memberId)).map(row => ({
    ...row,
    // Keep a custom start for review; registration always runs to the selected semester end.
    startsAt: row.startsAt === previous.startsAt ? next.startsAt : row.startsAt,
    endsAt: next.endsAt,
  }));
}
