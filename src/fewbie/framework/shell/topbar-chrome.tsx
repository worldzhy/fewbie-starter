"use client";

import Link from "next/link";
import { type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

import { Button } from "@/fewbie/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/fewbie/ui/tooltip";

export interface TopbarNavItem {
  key: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  /** Renders a link; omit it when `onSelect` owns the navigation. */
  href?: string;
  onSelect?: () => void;
}

interface TopbarNavProps {
  items: TopbarNavItem[];
  ariaLabel: string;
  /**
   * Show each entry's label from `sm` up. Off (default) renders icon-only
   * buttons whose accessible name and tooltip carry the label.
   */
  showLabels?: boolean;
  className?: string;
  /** Trailing host content, e.g. an overflow menu, rendered inside the nav. */
  children?: React.ReactNode;
}

const ACTIVE_CLASS = "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary";

/**
 * Topbar navigation shared by every host: the entry data stays with the host,
 * whether labels are shown is a parameter, and the active style is declared
 * once (ADR-021).
 */
export function TopbarNav({ items, ariaLabel, showLabels = false, className, children }: TopbarNavProps) {
  return (
    <nav aria-label={ariaLabel} className={cn("flex items-center gap-1", className)}>
      {items.map((item) => (
        <TopbarNavEntry key={item.key} item={item} showLabels={showLabels} />
      ))}
      {children}
    </nav>
  );
}

function TopbarNavEntry({ item, showLabels }: { item: TopbarNavItem; showLabels: boolean }) {
  const Icon = item.icon;
  const content = (
    <>
      <Icon className="size-4" />
      {showLabels ? <span className="hidden sm:inline">{item.label}</span> : null}
    </>
  );
  const button = (
    <Button
      asChild={Boolean(item.href)}
      variant="ghost"
      size={showLabels ? "sm" : "icon"}
      className={cn("text-muted-foreground", item.active && ACTIVE_CLASS)}
      aria-label={showLabels ? undefined : item.label}
      aria-current={item.active ? "page" : undefined}
      onClick={item.onSelect}
    >
      {item.href ? <Link href={item.href}>{content}</Link> : content}
    </Button>
  );

  if (showLabels) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{item.label}</TooltipContent>
    </Tooltip>
  );
}
