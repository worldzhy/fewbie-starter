#!/usr/bin/env node
/**
 * R5: platform-level layouts reuse the framework shells instead of rebuilding
 * the frame, and never own the content width.
 *
 * Three historical drifts are checked on every nested `layout.tsx`:
 * - a hand-written fixed sidebar frame (`fixed bottom-0 left-0`, or the old
 *   `project-sidebar` class) instead of rendering `SidebarShell`;
 * - a hand-written topbar frame (`fixed inset-x-0 top-0`, or a sticky `h-14`
 *   bar) instead of rendering `TopbarShell`;
 * - a `<main>` that caps the content column (`max-w-*`): width belongs to the
 *   platform shell, and a second cap shifts the content away from the bar.
 *
 * The root `src/app/layout.tsx` is framework-owned and excluded.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { listFiles, pathExists } from "./lib/walk.mjs";

const RAW_SIDEBAR_FRAME = /fixed\s+bottom-0\s+left-0/;
const LEGACY_SIDEBAR_CLASS = /project-sidebar/;
const RAW_TOPBAR_FRAME = /fixed\s+inset-x-0\s+top-0|sticky\s+top-0[^"']*\bh-14\b/;
const CAPPED_MAIN = /<main\b[^>]*\bmax-w-/;
// Importing (or naming in a comment) a shell is not rendering it: only a JSX
// element owns the frame (R83-16).
const SIDEBAR_RENDER = /<SidebarShell\b/;
const TOPBAR_RENDER = /<TopbarShell\b/;
const COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const IMPORT_STATEMENT = /^[ \t]*import\s+[\s\S]*?from\s+["'][^"']+["'];?[ \t]*$/gm;

function stripComments(source) {
  return source.replace(COMMENT, "");
}

function stripImports(source) {
  return source.replace(IMPORT_STATEMENT, "");
}

/** Messages for one layout source; empty means the layout satisfies R5. */
export function inspectLayout(source) {
  const code = stripImports(stripComments(source));
  const messages = [];
  const rebuildsSidebar = RAW_SIDEBAR_FRAME.test(code) || LEGACY_SIDEBAR_CLASS.test(code);
  if (rebuildsSidebar && !SIDEBAR_RENDER.test(code)) {
    messages.push("account-level layouts must render SidebarShell instead of hand-writing the fixed sidebar frame");
  }
  if (RAW_TOPBAR_FRAME.test(code) && !TOPBAR_RENDER.test(code)) {
    messages.push("platform layouts must render TopbarShell instead of hand-writing the topbar frame");
  }
  if (CAPPED_MAIN.test(code)) {
    messages.push("nested layouts must not cap the content column; the platform shell owns the width");
  }
  return messages;
}

/** Scan nested `layout.tsx` files for a hand-written sidebar frame. */
export async function checkLayoutShell(root = process.cwd()) {
  const appRoot = path.join(root, "src", "app");
  if (!(await pathExists(appRoot))) return [];
  const files = (await listFiles(appRoot, { extensions: [".tsx"] })).filter(
    (file) => file === "layout.tsx" || file.endsWith("/layout.tsx"),
  );
  const violations = [];
  for (const file of files) {
    // The root layout is the framework's own; the rule targets scoped layouts.
    if (file === "layout.tsx") continue;
    const source = await readFile(path.join(appRoot, file), "utf8");
    for (const message of inspectLayout(source)) {
      violations.push({ file: `src/app/${file}`, message });
    }
  }
  return violations;
}

async function main() {
  const violations = await checkLayoutShell();
  if (violations.length === 0) return;
  for (const violation of violations) {
    console.error(`R5 ${violation.file}: ${violation.message}`);
  }
  process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
