export type SortDirection = "asc" | "desc";
export type SortState<Key extends string = string> = { key: Key; direction: SortDirection };
export type SortValue = string | number | null | undefined;
export type SortAccessors<Row, Key extends string> = Record<Key, (row: Row) => SortValue>;

const collator = new Intl.Collator("ko", { numeric: true, sensitivity: "base" });
function isMissing(value: SortValue) {
  return value == null || value === "" || (typeof value === "number" && !Number.isFinite(value));
}

export function compareSortValues(left: SortValue, right: SortValue, direction: SortDirection) {
  const leftMissing = isMissing(left), rightMissing = isMissing(right);
  // Unknown values stay last in either direction, distinct from a known zero.
  if (leftMissing || rightMissing) return leftMissing === rightMissing ? 0 : leftMissing ? 1 : -1;
  const compared = typeof left === "number" && typeof right === "number"
    ? left - right : collator.compare(String(left), String(right));
  return direction === "asc" ? compared : -compared;
}

export function nextTableSort<Key extends string>(current: SortState<Key> | null, key: Key): SortState<Key> {
  return { key, direction: current?.key === key && current.direction === "asc" ? "desc" : "asc" };
}

export function sortTableRows<Row, Key extends string>(rows: readonly Row[], accessors: SortAccessors<Row, Key>, sort: SortState<Key> | null): Row[] {
  if (!sort) return [...rows];
  const value = accessors[sort.key];
  return rows.map((row, index) => ({row, index}))
    .sort((a, b) => compareSortValues(value(a.row), value(b.row), sort.direction) || a.index - b.index)
    .map(item => item.row);
}
