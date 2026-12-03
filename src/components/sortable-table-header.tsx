"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { nextTableSort, type SortState } from "@/lib/table-sort";

export function SortableTableHeader<Key extends string>({ columns, sort, onSort, label }: {
  columns: { key: Key; label: string; href?: string }[];
  sort: SortState<Key> | null;
  onSort?: (key: Key) => void;
  label?: string;
}) {
  const active = sort && columns.some(column => column.key === sort.key) ? sort : null;
  return <th scope="col" aria-sort={active ? active.direction === "asc" ? "ascending" : "descending" : undefined}>
    {label && <span className="table-sort-group-label">{label}</span>}
    <div className="table-sort-controls">
      {columns.map(column => {
        const selected = sort?.key === column.key;
        const Icon = selected ? sort.direction === "asc" ? ArrowUp : ArrowDown : ArrowUpDown;
        const action = `${column.label} ${nextTableSort(sort, column.key).direction === "asc" ? "오름차순" : "내림차순"} 정렬`;
        const content = <>{column.label}<Icon size={13} aria-hidden="true" /></>;
        const appearance = {variant: "ghost" as const, size: "sm" as const, className: "table-sort-button", "aria-label": action, title: action, "data-sort-active": selected ? "true" : undefined};
        return column.href
          ? <ButtonLink key={column.key} href={column.href} scroll={false} {...appearance}>{content}</ButtonLink>
          : <Button key={column.key} type="button" onClick={() => onSort?.(column.key)} {...appearance}>{content}</Button>;
      })}
    </div>
  </th>;
}
