import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Appearance is owned by badge.css; page classes only position the badge.
const badgeVariants = cva("app-badge", {
  variants: {
    variant: {
      neutral: "app-badge--neutral",
      success: "app-badge--success",
      warning: "app-badge--warning",
      info: "app-badge--info",
    },
    size: { default: "app-badge--md", sm: "app-badge--sm" },
  },
  defaultVariants: { variant: "neutral", size: "default" },
});

export function Badge({ className, variant, size, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span {...props} data-slot="badge" className={cn(badgeVariants({ variant, size }), className)} />;
}
