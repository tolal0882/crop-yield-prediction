import { expect, test } from "@playwright/test";

test("sign in, filter, open training and sign out", async ({ page }, info) => {
  await page.goto("/");
  await page.getByLabel("Email").fill("playwright@test.invalid");
  await page
    .getByLabel("Password", { exact: true })
    .fill("playwright-local-fixture");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Farm overview" }),
  ).toBeVisible();
  await expect(page.getByText("No verified harvests in scope")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Global filters" }),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Crop" }).click();
  await page.getByRole("option", { name: /Chili/ }).click();
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await page
    .getByRole("link", { name: "Model management", exact: true })
    .click();
  await expect(page).toHaveURL(/\/model-management$/);
  await page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Model training", exact: true })
    .click();
  await expect(page).toHaveURL(/\/model-management#training$/);
  await expect(
    page.getByRole("heading", { name: "Model training" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start training" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "User profile" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to YieldLab" }),
  ).toBeVisible();
});

test("creates a farm location and full hierarchy through Farm Management", async ({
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

  const locations = page.getByRole("region", { name: "Farm locations" });
  await locations.getByRole("button", { name: "Add Farm Location" }).click();
  const dialog = page.getByRole("dialog", { name: "Add Farm Location" });
  await dialog.getByRole("combobox", { name: "Province" }).click();
  await page.getByRole("option", { name: /Pursat/ }).click();
  await dialog.getByRole("combobox", { name: "District" }).click();
  await page.getByRole("option", { name: "Krakor" }).click();
  const village = "Village " + info.project.name;
  await dialog.getByLabel("Village").fill(village);
  await dialog.getByRole("button", { name: "Add location" }).click();
  await expect(locations.getByText(village)).toBeVisible();

  // Open Bulk import modal and verify templates are accessible
  await page.getByRole("button", { name: /Bulk import/ }).click();
  const imp = page.getByRole("dialog", { name: "Bulk import farm records" });
  await expect(imp.getByRole("link", { name: /CSV template/ })).toBeVisible();
  await imp.getByRole("button", { name: "Close dialog" }).click();
});

test("opens the demo and uses one Farm management page", async ({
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
  for (const name of [
    "Farms",
    "Zones",
    "Blocks",
    "Planting batches",
    "Production cycles",
    "Farm locations",
  ]) {
    await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
  }
  await expect(
    page
      .getByRole("region", { name: "Farms", exact: true })
      .getByRole("cell", { name: "YieldLab Sample Farm" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Farm" })).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Blocks", exact: true })
    .click();
  await expect(page).toHaveURL(/\/farm-management#blocks$/);
  await page.getByRole("button", { name: "User profile" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Try demo account" }),
  ).toBeVisible();
});

test("keeps the glass navigation and filters accessible while scrolling", async ({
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
  const initialTop = (await topbar.boundingBox())!.y;
  const initialSidebarTop =
    info.project.name === "desktop"
      ? (await sidebar.boundingBox())!.y
      : undefined;
  await page.evaluate(() => window.scrollTo(0, 320));
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(150);
  expect(Math.abs((await topbar.boundingBox())!.y - initialTop)).toBeLessThan(
    2,
  );
  if (initialSidebarTop !== undefined) {
    expect(
      Math.abs((await sidebar.boundingBox())!.y - initialSidebarTop),
    ).toBeLessThan(2);
  }

  const filters = page.getByRole("button", { name: "Filters", exact: true });
  await filters.click();
  const filterPanel = page.getByRole("region", { name: "Global filters" });
  await expect(filterPanel).toBeInViewport();
  await expect(filterPanel).toHaveCSS("backdrop-filter", /blur/);
  await page.getByRole("button", { name: "Close filters" }).click();
  await expect(filters).toBeFocused();
  await expect(filterPanel).toHaveCount(0);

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
  await expect(currentPanel).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: "User management" }),
  ).toHaveCount(0);

  await tabs
    .getByRole("tab", { name: "Roles and permissions" })
    .press("ArrowRight");
  await expect(currentPanel).toHaveAccessibleName("Farm access");

  if (info.project.name === "mobile") {
    expect(
      await tabs.evaluate((list) => list.scrollWidth > list.clientWidth),
    ).toBe(true);
  }
  await tabs.getByRole("tab", { name: "System settings" }).click();
  await expect(currentPanel).toHaveAccessibleName("System settings");
  await page.goBack();
  await expect(currentPanel).toHaveAccessibleName("Farm access");

  await page.goto("/audit");
  await expect(page).toHaveURL(/\/administration#audit$/);
  await expect(currentPanel).toHaveAccessibleName("Audit history");
  await expect(currentPanel).toHaveCount(1);
});
