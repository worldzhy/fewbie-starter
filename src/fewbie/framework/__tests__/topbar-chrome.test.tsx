import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FolderGit2 } from "lucide-react";

import { computeVisibleCount, TopbarNav } from "../shell/topbar-chrome";
import { TooltipProvider } from "@/fewbie/ui/tooltip";

// jsdom has no layout: every width is 0, so the collapse measurement needs the
// nav width and one entry width stated by the test.
function stubLayout(navWidth: number, itemWidth: number) {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => navWidth });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const width = this.getAttribute("aria-label") === "More" ? 32 : itemWidth;
    return { width, height: 24, top: 0, left: 0, right: width, bottom: 24, x: 0, y: 0, toJSON: () => ({}) };
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
});

const items = [{ key: "projects", label: "Projects", icon: FolderGit2, active: true, href: "/projects" }];

const fourItems = ["One", "Two", "Three", "Four"].map((label) => ({
  key: label,
  label,
  icon: FolderGit2,
  active: false,
  href: `/${label.toLowerCase()}`,
}));

// Icon-only entries render tooltips, which need the provider the root layout
// mounts in the application.
const withProvider = { wrapper: TooltipProvider };

describe("computeVisibleCount", () => {
  test("keeps every entry when the row fits", () => {
    assert.equal(computeVisibleCount([40, 40, 40], 200, 4, 0, 32), 3);
  });

  test("reserves the overflow trigger when the row overflows", () => {
    // Five 40px entries and four 4px gaps need 216px; the 32px trigger leaves
    // room for three entries (128px + gap + trigger = 164px).
    assert.equal(computeVisibleCount([40, 40, 40, 40, 40], 200, 4, 0, 32), 3);
  });

  test("counts the host's trailing content as reserved space", () => {
    assert.equal(computeVisibleCount([40, 40, 40], 200, 4, 40, 32), 3);
  });

  test("collapses every entry when none fits", () => {
    assert.equal(computeVisibleCount([40], 30, 4, 0, 32), 0);
  });
});

describe("TopbarNav", () => {
  test("labels icon-only entries without rendering the text", () => {
    render(<TopbarNav ariaLabel="Primary" overflowLabel="More" items={items} />, withProvider);
    const link = screen.getByRole("link", { name: "Projects" });
    assert.equal(link.getAttribute("aria-current"), "page");
    assert.equal(screen.queryByText("Projects"), null);
  });

  test("renders the label from the sm breakpoint when showLabels is on", () => {
    render(<TopbarNav ariaLabel="Primary" overflowLabel="More" showLabels items={items} />, withProvider);
    const label = screen.getByText("Projects");
    assert.ok(label.className.includes("hidden"));
    assert.ok(label.className.includes("sm:inline"));
  });

  test("uses onSelect for entries without a link", () => {
    let selected = "";
    render(
      <TopbarNav
        ariaLabel="Primary"
        overflowLabel="More"
        items={[
          { key: "tasks", label: "Tasks", icon: FolderGit2, active: false, onSelect: () => (selected = "tasks") },
        ]}
      />,
      withProvider,
    );
    screen.getByRole("button", { name: "Tasks" }).click();
    assert.equal(selected, "tasks");
  });

  test("renders no overflow trigger while every entry fits", () => {
    stubLayout(200, 40);
    render(<TopbarNav ariaLabel="Primary" overflowLabel="More" items={fourItems} />, withProvider);
    assert.equal(screen.queryByRole("button", { name: "More" }), null);
  });

  test("renders the overflow trigger once entries stop fitting", () => {
    stubLayout(200, 60);
    render(<TopbarNav ariaLabel="Primary" overflowLabel="More" items={fourItems} />, withProvider);
    assert.ok(screen.getByRole("button", { name: "More" }));
  });

  test("renders trailing host content inside the nav", () => {
    render(
      <TopbarNav ariaLabel="Primary" overflowLabel="More" items={items}>
        <button type="button">{"Extra"}</button>
      </TopbarNav>,
      withProvider,
    );
    const nav = screen.getByRole("navigation", { name: "Primary" });
    assert.ok(nav.contains(screen.getByRole("button", { name: "Extra" })));
  });
});
