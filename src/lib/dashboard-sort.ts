import type { DashboardMemberRow } from "./data";
import { getProgressStatus } from "./progress";
import { compareSortValues, sortTableRows, type SortAccessors, type SortDirection, type SortState } from "./table-sort";

const statusOrder = {pending: 0, in_progress: 1, complete: 2, excused: 3};
const status = (row: DashboardMemberRow) => getProgressStatus(row.doneSessions, row.targetSessions);
export const dashboardSortAccessors = {
  name: row => row.member.name,
  status: row => statusOrder[status(row)],
} satisfies SortAccessors<DashboardMemberRow, string>;

export type DashboardSortField = keyof typeof dashboardSortAccessors;
export type DashboardSortKey = `${DashboardSortField}_${SortDirection}`;
export const dashboardSortLabels: Record<DashboardSortField, string> = {
  name: "회원 이름",
  status: "진행 상태",
};

export function parseDashboardSort(value: string): SortState<DashboardSortField> | null {
  const match = /^(.*)_(asc|desc)$/.exec(value);
  if (!match || !Object.hasOwn(dashboardSortAccessors, match[1])) return null;
  return {key: match[1] as DashboardSortField, direction: match[2] as SortDirection};
}

export function sortDashboardRows(rows: readonly DashboardMemberRow[], sort: SortState<DashboardSortField> | null) {
  const byName = (a: DashboardMemberRow, b: DashboardMemberRow) => compareSortValues(a.member.name, b.member.name, "asc");
  if (sort) return sortTableRows([...rows].sort(byName), dashboardSortAccessors, sort);
  return [...rows].sort(byName);
}
