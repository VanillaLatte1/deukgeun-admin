import type { SortAccessors } from "./table-sort";

export type MemberRow = {
  id: string; name: string; genderLabel: string;
  finalGoalStatusLabel: string; personalGoalLabels?: string[];
  settlementLabel: string; finalFineLabel: string;
  targetSessionsLabel: string; targetMinutesLabel: string; createdAtLabel: string;
  hasParticipation: boolean;
  // Use original numbers rather than parsing formatted labels.
  targetSessions: number | null; targetMinutes: number | null;
};

export const memberSortAccessors = {
  name: row => row.name,
  gender: row => row.genderLabel === "-" ? null : row.genderLabel,
  targetSessions: row => row.targetSessions,
  targetMinutes: row => row.targetMinutes,
} satisfies SortAccessors<MemberRow, string>;
