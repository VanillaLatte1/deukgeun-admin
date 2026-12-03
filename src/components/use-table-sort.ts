"use client";

import { useState } from "react";
import { nextTableSort, sortTableRows, type SortAccessors, type SortState } from "@/lib/table-sort";

export function useTableSort<Row, Key extends string>(rows: readonly Row[], accessors: SortAccessors<Row, Key>, initialSort: SortState<Key> | null = null) {
  const [sort, setSort] = useState(initialSort);
  return {
    sort,
    sortedRows: sortTableRows(rows, accessors, sort),
    toggleSort: (key: Key) => setSort(current => nextTableSort(current, key)),
  };
}
