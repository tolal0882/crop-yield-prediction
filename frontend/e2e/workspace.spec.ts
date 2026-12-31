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
  await page
    .getByLabel("Crop", { exact: true })
    .selectOption({ label: "Chili · 1" });
  await expect(
    page.getByRole("heading", { name: "Global filters" }),
  ).toBeVisible();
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

test("creates a farm location through the record form", async ({
  page,
}, info) => {
  await page.goto("/locations");
  await page.getByLabel("Email").fill("playwright@test.invalid");
  await page
    .getByLabel("Password", { exact: true })
    .fill("playwright-local-fixture");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Farm locations" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/farm-management#locations$/);
  const locations = page.getByRole("region", { name: "Farm locations" });
  await locations.getByRole("button", { name: "Add record" }).click();
  await locations.getByLabel("Country").fill("Cambodia");
  const province = "Location fixture " + info.project.name;
  await locations.getByLabel("Province").fill(province);
  await locations.getByRole("button", { name: "Save record" }).click();
  await expect(locations.getByRole("cell", { name: province })).toBeVisible();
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
    page.getByRole("cell", { name: "YieldLab Sample Farm" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add record" })).toHaveCount(0);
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
