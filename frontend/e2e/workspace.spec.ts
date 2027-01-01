import { expect, test } from "@playwright/test";

test("admin signs in, navigates 10-page console, and signs out", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(
    page.getByRole("tab", { name: "Request account" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Request account" }).click();
  await expect(
    page.getByRole("heading", { name: "Request a staff account" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill("playwright@test.invalid");
  await page
    .getByLabel("Password", { exact: true })
    .fill("playwright-local-fixture");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Admin Dashboard", level: 1 }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  const nav = page.getByRole("navigation", { name: "Workspace modules" });
  for (const title of [
    "Admin Dashboard",
    "User Management",
    "Role & Permission Management",
    "Farm Configuration",
    "AI Yield & ML Studio",
    "Data Import & Export",
    "Data Validation",
    "QA/QC Configuration",
    "Audit Logs",
    "System Settings",
    "Backup & Recovery",
  ]) {
    await expect(
      nav.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
  }

  await nav.getByRole("link", { name: "AI Yield & ML Studio" }).click();
  await expect(
    page.getByRole("heading", { name: "AI Yield & ML Studio", level: 1 }),
  ).toBeVisible();

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await nav.getByRole("link", { name: "QA/QC Configuration" }).click();
  await expect(
    page.getByRole("heading", { name: "QA/QC Configuration", level: 1 }),
  ).toBeVisible();

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await nav.getByRole("link", { name: "System Settings" }).click();
  await expect(
    page.getByRole("heading", { name: "System Settings", level: 1 }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Security" }).click();
  await expect(page.getByText("Minimum password length")).toBeVisible();
  await expect(page.getByRole("banner").getByLabel("Current page")).toHaveText(
    "System Settings",
  );

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await nav.getByRole("link", { name: "Backup & Recovery" }).click();
  await expect(
    page.getByRole("heading", { name: "Backup & Recovery", level: 1 }),
  ).toBeVisible();

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  const sidebar = page.getByRole("complementary", { name: "Main navigation" });
  await sidebar.getByLabel("Switch role view").selectOption("field_worker");
  await expect(
    page.getByRole("heading", {
      name: "Field Observations & Monitoring",
      level: 1,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to Administrator" }).click();
  await expect(
    page.getByRole("heading", { name: "Admin Dashboard", level: 1 }),
  ).toBeVisible();

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await expect(sidebar.getByLabel("User profile")).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "Sign out" })).toHaveCSS(
    "backdrop-filter",
    /blur/,
  );
  await sidebar.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to YieldLab" }),
  ).toBeVisible();
});

test("creates a farm location and full hierarchy through Farm Configuration tabs", async ({
  page,
}, info) => {
  await page.goto("/locations");
  await page.getByLabel("Email").fill("playwright@test.invalid");
  await page
    .getByLabel("Password", { exact: true })
    .fill("playwright-local-fixture");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Farm locations", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/farm-management#locations$/);

  const locations = page.getByRole("tabpanel", { name: "Farm locations" });
  await locations.getByRole("button", { name: "Add Farm Location" }).click();
  const dialog = page.getByRole("dialog", { name: "Add Farm Location" });
  await expect(dialog.getByLabel("Farm coordinate map")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Pick coordinates" }),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Satellite" })).toBeVisible();
  await dialog.getByRole("combobox", { name: "Province" }).click();
  await page.getByRole("option", { name: /Pursat/ }).click();
  await dialog.getByRole("combobox", { name: "District" }).click();
  await page.getByRole("option", { name: "Krakor" }).click();
  const village = "Village " + info.project.name;
  await dialog.getByLabel("Village").fill(village);
  await dialog.getByRole("button", { name: "Add location" }).click();
  await expect(locations.getByText(village)).toBeVisible();

  await page.getByRole("button", { name: /Bulk import/ }).click();
  const imp = page.getByRole("dialog", { name: "Bulk import farm records" });
  await expect(imp.getByRole("link", { name: /CSV template/ })).toBeVisible();
  await imp.getByRole("button", { name: "Close dialog" }).click();
});

test("opens the demo and uses sliding Farm management tabs", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Try demo account" }).click();
  await expect(
    page.getByRole("heading", { name: "Farm overview" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(
    page.getByText("Demo workspace · Read-only sample data"),
  ).toBeVisible();
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  const modules = page.getByRole("navigation", { name: "Workspace modules" });
  await expect(
    modules.getByRole("link", { name: "Zones", exact: true }),
  ).toHaveCount(0);
  await modules
    .getByRole("link", { name: "Farm management", exact: true })
    .click();
  await expect(page).toHaveURL(/\/farm-management$/);
  await expect(
    page.getByRole("heading", { name: "Farm management", level: 1 }),
  ).toBeVisible();

  const fmTabs = page.getByRole("tablist", {
    name: "Farm management sections",
  });
  await expect(fmTabs.getByRole("tab", { name: "Farms" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page
      .getByRole("tabpanel", { name: "Farms" })
      .getByRole("cell", { name: "YieldLab Sample Farm" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Farm" })).toHaveCount(0);

  await fmTabs.getByRole("tab", { name: "Blocks" }).click();
  await expect(page).toHaveURL(/\/farm-management#blocks$/);
  await expect(page.getByRole("tabpanel", { name: "Blocks" })).toBeVisible();
  await expect(page.getByRole("banner").getByLabel("Current page")).toHaveText(
    "Farm management",
  );
  await page.goBack();
  await expect(page.getByRole("tabpanel", { name: "Farms" })).toBeVisible();

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  const sidebar = page.getByRole("complementary", { name: "Main navigation" });
  await expect(sidebar.getByLabel("User profile")).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "Sign out" })).toHaveCSS(
    "backdrop-filter",
    /blur/,
  );
  await sidebar.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Try demo account" }),
  ).toBeVisible();
});

test("keeps the glass navigation and expandable search accessible while scrolling", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try demo account" }).click();
  await expect(
    page.getByRole("heading", { name: "Farm overview" }),
  ).toBeVisible();
  await expect(page.locator(".stat").first()).toHaveCSS(
    "backdrop-filter",
    /blur/,
  );
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  const sidebar = page.getByRole("complementary", { name: "Main navigation" });
  await expect(sidebar).toHaveCSS("position", "fixed");
  await expect(sidebar).toHaveCSS("backdrop-filter", /blur/);
  await sidebar
    .getByRole("link", { name: "Farm management", exact: true })
    .click();

  const topbar = page.getByRole("banner");
  await expect(topbar).toHaveCSS("backdrop-filter", /blur/);
  await expect(
    page.getByRole("button", { name: "Filters", exact: true }),
  ).toHaveCount(0);
  const initialTop = (await topbar.boundingBox())!.y;
  const initialSidebarTop =
    info.project.name === "desktop"
      ? (await sidebar.boundingBox())!.y
      : undefined;
  await page.evaluate(() => window.scrollTo(0, 320));
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThanOrEqual(0);
  expect(Math.abs((await topbar.boundingBox())!.y - initialTop)).toBeLessThan(
    2,
  );
  if (initialSidebarTop !== undefined) {
    expect(
      Math.abs((await sidebar.boundingBox())!.y - initialSidebarTop),
    ).toBeLessThan(2);
  }

  await page.getByRole("button", { name: "Open search" }).click();
  const searchInput = page.getByLabel("Search pages");
  await expect(searchInput).toBeVisible();
  await expect(searchInput).toBeFocused();
  await searchInput.fill("Farm");
  await expect(
    topbar
      .locator(".search-results")
      .getByRole("link", { name: /Farm management/i }),
  ).toBeVisible();
  await searchInput.press("Escape");
  await expect(searchInput).toHaveCSS("opacity", "0");

  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(sidebar).toBeInViewport();
    await page.getByRole("button", { name: "Close navigation" }).click();
    await expect(sidebar).toBeHidden();
  }
});

test("shows one Administration tab at a time and preserves deep links", async ({
  page,
}, info) => {
  await page.goto("/administration");
  await page.getByLabel("Email").fill("playwright@test.invalid");
  await page
    .getByLabel("Password", { exact: true })
    .fill("playwright-local-fixture");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  const tabs = page.getByRole("tablist", { name: "Administration sections" });
  const currentPanel = page.getByRole("tabpanel");
  await expect(
    tabs.getByRole("tab", { name: "User management" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(currentPanel).toHaveAccessibleName("User management");
  await expect(currentPanel).toHaveCount(1);

  await tabs.getByRole("tab", { name: "Roles and permissions" }).click();
  await expect(page).toHaveURL(/\/administration#roles$/);
  await expect(currentPanel).toHaveAccessibleName("Roles and permissions");

  if (info.project.name === "mobile") {
    expect(
      await tabs.evaluate((list) => list.scrollWidth > list.clientWidth),
    ).toBe(true);
  }
  await page.goto("/audit");
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(
    page.getByRole("heading", { name: "Audit Logs", level: 1 }),
  ).toBeVisible();
});
