"use client";

import { createContext, useContext, type ReactNode } from "react";

// False until an enclosing shell declares it already pads the content column.
const ShellInsetContext = createContext(false);

/** Marks the subtree as living inside a shell that owns the content inset. */
export function ShellInsetProvider({ children }: { children: ReactNode }) {
  return <ShellInsetContext.Provider value={true}>{children}</ShellInsetContext.Provider>;
}

/** Whether an enclosing platform shell already provides the content inset. */
export function useShellOwnsInset(): boolean {
  return useContext(ShellInsetContext);
}
