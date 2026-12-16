"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

import { ShellInsetProvider } from "./shell-inset";

interface TopbarShellProps {
  /** Host-built header row: brand, primary navigation, account menu. */
  header: React.ReactNode;
  /** Extra classes for the header element, e.g. host brand tokens. */
  headerClassName?: string;
  /** Extra classes for the content column. */
  mainClassName?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Platform-level shell shared by every topbar layout: a fixed-height bar above
 * a full-width content column. The shell owns both the bar and the content
 * inset, so pages never declare their own width or padding (ADR-020).
 *
 * Sticky, not fixed: the bar stays in flow, so the content column needs no
 * offset and the inset has a single source.
 */
export function TopbarShell({ header, headerClassName, mainClassName, className, children }: TopbarShellProps) {
  return (
    <div className={cn("flex min-h-svh flex-col bg-background text-foreground", className)}>
      <header
        className={cn("sticky top-0 z-30 h-14 border-b border-border bg-background/95 backdrop-blur", headerClassName)}
      >
        <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">{header}</div>
      </header>

      <ShellInsetProvider>
        <main className={cn("min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8", mainClassName)}>{children}</main>
      </ShellInsetProvider>
    </div>
  );
}
