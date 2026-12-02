export type ProgressStatus = "complete" | "in_progress" | "excused" | "pending";

export function getProgressStatus(done: number, target: number | null): ProgressStatus {
  if (target === null) return "pending";
  if (target < 0) return "excused";
  if (target <= 0) return "in_progress";
  return done >= target ? "complete" : "in_progress";
}

export function statusLabel(status: ProgressStatus) {
  if (status === "pending") return "계산 보류";
  if (status === "complete") return "완료";
  if (status === "excused") return "제외";
  return "진행 중";
}

// A boundary week may contain two semester goals for one person. Count people once.
export function summarizeMemberProgress<T extends { id: string }>(rows: { member: T; doneSessions: number; targetSessions: number | null }[]) {
  const groups = new Map<string, { member: T; statuses: ProgressStatus[] }>();
  for (const row of rows) {
    const group = groups.get(row.member.id) ?? { member: row.member, statuses: [] };
    group.statuses.push(getProgressStatus(row.doneSessions, row.targetSessions));
    groups.set(row.member.id, group);
  }
  return [...groups.values()].map(({ member, statuses }) => {
    const active = statuses.filter(status => status !== "excused");
    const status: ProgressStatus = active.length === 0 ? "excused" : active.includes("pending") ? "pending" : active.includes("in_progress") ? "in_progress" : "complete";
    return { member, status };
  });
}
