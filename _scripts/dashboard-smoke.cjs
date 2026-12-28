// Run against a local build using playwright-core and a Chromium executable supplied by the operator.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 800 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const origin = process.env.TEST_ORIGIN || "http://localhost:10000";
    await page.route("**/js/config.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: "export const config={authUrl:'',dataApiUrl:'',uploadUrl:''}",
      }),
    );
    await page.goto(origin + "/admin/?preview=1");
    await page.getByRole("heading", { name: "Website overview" }).waitFor();
    for (const [label, section] of [
      ["Create project","projects"], ["Write article","news"], ["Add programme","programmes"],
      ["Add partner","partners"], ["Upload photograph","media"], ["Add activity","activities"]
    ]) {
      await page.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").waitFor();
      assert.equal(new URL(page.url()).hash,"#" + section);
      await page.getByRole("button",{name:"Cancel",exact:true}).click();
      await page.goto(origin + "/admin/?preview=1#overview");
    }
    const modules = ["pages","programmes","projects","news","partners","founders","media","activities"];
    for (const [i, section] of modules.entries()) {
      await page.locator(".stat-card").nth(i).click();
      assert.equal(new URL(page.url()).hash, "#" + section);
      await page.goto(origin + "/admin/?preview=1#overview");
    }
    await page.route("**/index.html", route => route.fulfill({status:503,body:"Unavailable"}));
    await page.getByRole("button",{name:"Check availability"}).click();
    await page.getByText("Website unavailable",{exact:true}).first().waitFor();
    await page.unroute("**/index.html");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("button", { name: "Pages", exact: true }).click();
    await page.getByRole("button", { name: "Add page", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByLabel("Title", { exact: true })
      .fill("Community calendar");
    await dialog.getByLabel("URL name").fill("community-calendar");
    await dialog.getByLabel("Visible", { exact: true }).check();
    await dialog
      .getByRole("button", { name: "Add block", exact: true })
      .click();
    await dialog.locator("summary").filter({ hasText: "rich text" }).click();
    await dialog.getByLabel("Block title").fill("Community events");
    await dialog.getByLabel("Body text").fill("New workshop dates.");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.goto(origin + "/p/?slug=community-calendar");
    await page.getByRole("heading", { name: "Community events" }).waitFor();
    await page.getByText("New workshop dates.").waitFor();
    await page.goto(origin + "/");
    // The fallback also has a hero slide. Wait for the seeded CMS snapshot.
    await page.waitForFunction(() => !!document.body.dataset.contactEmail);
    assert.equal(await page.locator(".programme-card").count(), 4);
    await page.goto(origin + "/html/about.html");
    await page.waitForFunction(() => document.body.dataset.contactEmail);
    assert.equal(await page.locator(".founder-card").count(), 3);
    await page.goto(origin + "/admin/?preview=1#pages");
    await page.getByRole("button", { name: "Add page" }).waitFor();
    const row = page.locator(".row").filter({ hasText: "Community calendar" });
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await dialog.getByLabel("URL name").fill("calendar");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.goto(origin + "/p/?slug=community-calendar");
    await page.waitForURL("**/p/?slug=calendar");
    await page.getByText("New workshop dates.").waitFor();
    await page.goto(origin + "/admin/?preview=1#pages");
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await dialog.getByLabel("Visible", { exact: true }).first().uncheck();
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.goto(origin + "/p/?slug=calendar");
    await page.waitForFunction(() => document.body.dataset.contactEmail);
    await page.getByRole("heading", { name: "Page unavailable" }).waitFor();
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(origin + "/admin/?preview=1#pages");
    page.once("dialog", (d) => d.accept());
    await row.getByRole("button", { name: "Delete" }).click();
    await row.waitFor({ state: "hidden" });
    await page.route("**/js/config.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: "export const config={authUrl:'',dataApiUrl:'https://example.invalid/rest',uploadUrl:''}",
      }),
    );
    await page.route("https://example.invalid/**", (r) => r.abort());
    await page.goto(origin + "/html/contact.html");
    await page.waitForFunction(
      () => document.querySelectorAll(".nav-item").length > 0,
    );
    await page.getByRole("heading", { name: "Connect with RAANET" }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Passed mobile/desktop editing, publication, redirects, hiding, deletion, collections and static fallback.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
