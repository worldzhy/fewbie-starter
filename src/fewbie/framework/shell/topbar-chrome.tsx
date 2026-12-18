"use client";

import Link from "next/link";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

import { Button } from "@/fewbie/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/fewbie/ui/dropdown-menu";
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
  /** Accessible name of the trigger that holds the entries which do not fit. */
  overflowLabel: string;
  /**
   * Show each entry's label from `sm` up. Off (default) renders icon-only
   * buttons whose accessible name and tooltip carry the label.
   */
  showLabels?: boolean;
  className?: string;
  /** Trailing host content, e.g. extra actions, rendered inside the nav. */
  children?: React.ReactNode;
}

const ACTIVE_CLASS = "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary";
// Hidden entries stay mounted so their intrinsic width keeps being measurable.
const COLLAPSED_CLASS = "invisible absolute";

/**
 * How many entries fit before the overflow trigger. Pure so the collapse rule
 * is testable without a layout engine: `trailingWidth` is the host content
 * after the trigger, `overflowWidth` the trigger itself.
 */
export function computeVisibleCount(
  itemWidths: readonly number[],
  available: number,
  gap: number,
  trailingWidth: number,
  overflowWidth: number,
): number {
  const spacing = (count: number) => (count > 1 ? gap * (count - 1) : 0);
  const total = itemWidths.reduce((sum, width) => sum + width, 0) + spacing(itemWidths.length);
  const trailing = trailingWidth > 0 ? trailingWidth + gap : 0;
  if (total + trailing <= available) return itemWidths.length;

  let visible = 0;
  let used = 0;
  for (const width of itemWidths) {
    const next = used + width + (visible > 0 ? gap : 0);
    if (next + trailing + gap + overflowWidth > available) break;
    used = next;
    visible += 1;
  }
  return visible;
}

/**
 * Topbar navigation shared by every host: the entry data stays with the host,
 * whether labels are shown is a parameter, and the active style is declared
 * once (ADR-021). The nav owns the header width left over beside the brand and
 * the trailing actions; entries that do not fit fold into one overflow menu
 * instead of scrolling horizontally (ADR-022).
 */
export function TopbarNav({
  items,
  ariaLabel,
  overflowLabel,
  showLabels = false,
  className,
  children,
}: TopbarNavProps) {
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const trailingRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemCount = items.length;
  const [visibleCount, setVisibleCount] = useState(itemCount);

  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const gap = Number.parseFloat(window.getComputedStyle(nav).columnGap) || 0;
    const widths = itemRefs.current.slice(0, itemCount).map((element) => element?.getBoundingClientRect().width ?? 0);
    const trailingWidth = trailingRef.current?.getBoundingClientRect().width ?? 0;
    const overflowWidth = triggerRef.current?.getBoundingClientRect().width ?? 0;
    const next = computeVisibleCount(widths, nav.clientWidth, gap, trailingWidth, overflowWidth);
    setVisibleCount((current) => (current === next ? current : next));
  }, [itemCount]);

  // Collapse before paint, so a narrow header never shows the overflowing row.
  useLayoutEffect(measure);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    // A label breakpoint (`sm` in showLabels) changes entry widths without
    // resizing the nav, so the window resize event covers that case.
    window.addEventListener("resize", measure);
    if (typeof ResizeObserver === "undefined") return () => window.removeEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    if (trailingRef.current) observer.observe(trailingRef.current);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [measure]);

  const overflowItems = items.slice(visibleCount);
  const overflowActive = overflowItems.some((item) => item.active);

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      className={cn("relative flex min-w-0 flex-1 items-center gap-1 overflow-hidden", className)}
    >
      {items.map((item, index) => (
        <span
          key={item.key}
          ref={(element) => {
            itemRefs.current[index] = element;
          }}
          className={cn("shrink-0", index >= visibleCount && COLLAPSED_CLASS)}
        >
          <TopbarNavEntry item={item} showLabels={showLabels} />
        </span>
      ))}

      {overflowItems.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              ref={triggerRef}
              variant="ghost"
              size="icon"
              aria-label={overflowLabel}
              aria-current={overflowActive ? "page" : undefined}
              className={cn("shrink-0 text-muted-foreground", overflowActive && ACTIVE_CLASS)}
            >
              <Ellipsis className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            {overflowItems.map((item) => {
              const Icon = item.icon;
              return (
                <DropdownMenuItem key={item.key} asChild={Boolean(item.href)} onSelect={item.onSelect}>
                  {item.href ? (
                    <Link href={item.href} aria-current={item.active ? "page" : undefined}>
                      <Icon className="size-4" />
                      {item.label}
                    </Link>
                  ) : (
                    <>
                      <Icon className="size-4" />
                      {item.label}
                    </>
                  )}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {children ? (
        <div ref={trailingRef} className="flex shrink-0 items-center gap-1">
          {children}
        </div>
      ) : null}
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
      // A labelled entry pairs the 16px icon with the default tier's 14px text;
      // the sm tier expects 14px icons and reads mismatched beside them.
      size={showLabels ? "default" : "icon"}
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
