"use client";

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// Visual rules live in button.css. Page classes should only control placement.
const buttonVariants = cva("app-button", {
  variants: {
    variant: {
      default: "app-button--primary",
      outline: "app-button--outline",
      secondary: "app-button--secondary",
      ghost: "app-button--ghost",
      destructive: "app-button--destructive",
      link: "app-button--link",
    },
    size: {
      default: "app-button--md",
      xs: "app-button--xs",
      sm: "app-button--sm",
      lg: "app-button--lg",
      icon: "app-button--md app-button--icon",
      "icon-xs": "app-button--xs app-button--icon",
      "icon-sm": "app-button--sm app-button--icon",
      "icon-lg": "app-button--lg app-button--icon",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

type ButtonAppearance = VariantProps<typeof buttonVariants>;

function Button({ className, variant = "default", size = "default", ...props }: ButtonPrimitive.Props & ButtonAppearance) {
  return <ButtonPrimitive data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

// Navigation keeps native link semantics, including modifier-click/open in new tab.
function LinkPending() {
  const { pending } = useLinkStatus();
  return <span className="app-button-pending" data-link-pending={pending || undefined} role="status">
    <span className="sr-only">{pending ? "이동 중" : null}</span>
  </span>;
}

function ButtonLink({ className, variant = "outline", size = "default", children, ...props }: ComponentProps<typeof Link> & ButtonAppearance) {
  return <Link data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props}>
    {children}<LinkPending />
  </Link>;
}

export { Button, ButtonLink, buttonVariants };
