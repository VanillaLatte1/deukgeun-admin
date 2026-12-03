import type { Participation } from "./participation";
import type { SettlementPeriod } from "./settlement-period";
import { entrySelection, type EntryMode } from "./participation-entry";

export type TransferSource = Pick<Participation, "id" | "member_id" | "year" | "half" | "target_sessions" | "target_minutes">;
export type TransferDraft = {
  memberId: string;
  sourceId: string;
  targetSessions: string;
  targetMinutes: string;
  startsAt: string;
  endsAt: string;
  entryMode?: EntryMode;
  entryWeek?: string;
};

export function makeTransferDraft(source: TransferSource, period: SettlementPeriod): TransferDraft {
  return {
    memberId: source.member_id, sourceId: source.id,
    targetSessions: source.target_sessions == null ? "" : String(source.target_sessions),
    targetMinutes: source.target_minutes == null ? "" : String(source.target_minutes),
    startsAt: period.startsAt, endsAt: period.endsAt, entryMode: "semester", entryWeek: "",
  };
}

export function retargetTransferDrafts(rows: TransferDraft[], previous: SettlementPeriod, next: SettlementPeriod, registeredIds: Iterable<string>): TransferDraft[] {
  const registered = new Set(registeredIds);
  return rows.filter(row => !registered.has(row.memberId)).map(row => {
    const mode = row.entryMode ?? entrySelection(previous, row.startsAt).entryMode;
    return {...row, entryMode: mode, entryWeek: "", startsAt: mode === "semester" ? next.startsAt : "", endsAt: next.endsAt};
  });
}
