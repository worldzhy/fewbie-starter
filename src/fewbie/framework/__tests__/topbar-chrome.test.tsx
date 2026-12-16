import assert from "node:assert/strict";
import { afterEach, describe, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FolderGit2 } from "lucide-react";

import { TopbarNav } from "../shell/topbar-chrome";
import { TooltipProvider } from "@/fewbie/ui/tooltip";

afterEach(cleanup);

const items = [{ key: "projects", label: "Projects", icon: FolderGit2, active: true, href: "/projects" }];

// Icon-only entries render tooltips, which need the provider the root layout
// mounts in the application.
const withProvider = { wrapper: TooltipProvider };

describe("TopbarNav", () => {
  test("labels icon-only entries without rendering the text", () => {
    render(<TopbarNav ariaLabel="Primary" items={items} />, withProvider);
    const link = screen.getByRole("link", { name: "Projects" });
    assert.equal(link.getAttribute("aria-current"), "page");
    assert.equal(screen.queryByText("Projects"), null);
  });

  test("renders the label from the sm breakpoint when showLabels is on", () => {
    render(<TopbarNav ariaLabel="Primary" showLabels items={items} />, withProvider);
    const label = screen.getByText("Projects");
    assert.ok(label.className.includes("hidden"));
    assert.ok(label.className.includes("sm:inline"));
  });

  test("uses onSelect for entries without a link", () => {
    let selected = "";
    render(
      <TopbarNav
        ariaLabel="Primary"
        items={[
          { key: "tasks", label: "Tasks", icon: FolderGit2, active: false, onSelect: () => (selected = "tasks") },
        ]}
      />,
      withProvider,
    );
    screen.getByRole("button", { name: "Tasks" }).click();
    assert.equal(selected, "tasks");
  });

  test("renders trailing host content inside the nav", () => {
    render(
      <TopbarNav ariaLabel="Primary" items={items}>
        <button type="button">{"More"}</button>
      </TopbarNav>,
      withProvider,
    );
    const nav = screen.getByRole("navigation", { name: "Primary" });
    assert.ok(nav.contains(screen.getByRole("button", { name: "More" })));
  });
});
