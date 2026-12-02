"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

export function PrintButton({ disabled = false }: { disabled?: boolean }) {
  return (
    <Button type="button" disabled={disabled} onClick={() => window.print()}>
      <Printer size={16} />
      인쇄하기
    </Button>
  );
}
