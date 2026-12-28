const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const seed = require("../admin/initial.json");
const origin = process.env.TEST_ORIGIN || "http://localhost:10000";

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/js/config.js", route => route.fulfill({
      contentType: "application/javascript",
      body: "export const config={authUrl:'',dataApiUrl:''};",
    }));
    const records = structuredClone(seed);
    const row = (kind, slug) => records.find(r => r.kind === kind && r.slug === slug);
    function add(kind, slug, data, options = {}) {
      records.push({ kind, slug, id: crypto.randomUUID(), title: slug, position: 99,
        visible: true, data, ...options });
    }
    add("programmes", "additional-programme", { body: "Additional programme description." });
    add("projects", "additional-project", { status: "In progress", body: "Additional project description." });
    add("partners", "community-partner", { body: "Partner description.", url: "https://example.org/" });
    add("partners", "hidden-partner", {}, { visible: false });
    add("founders", "team-profile", { profilePage: "our-team", role: "Coordinator" });
    add("news", "published-story", { category: "Community", summary: "Published summary." });
    add("news", "scheduled-story", {}, { publish_at: "2999-01-01T00:00:00Z" });
    add("news", "hidden-story", {}, { visible: false });
    add("activities", "private-activity", {}, { visible: false });
    add("navigation", "partners", { url: "index.html#partners", location: "header" });
    const home = row("pages", "home");
    const news = row("pages", "news");
    home.data.blocks.find(b => b.template === "home-4").visible = false;
    home.data.blocks.find(b => b.template === "home-1").values[1] = "Edited introduction";
    const existingProject = records.find(r => r.kind === "projects" && r.slug !== "additional-project");
    existingProject.data.status = "Revised status";
    existingProject.data.image = "assets/programme-youth.jpeg";
    home.data.blocks.unshift({ type: "rich_text", title: "First edited block", body: "An editor wrote this." });
    news.data.blocks.unshift({ type: "rich_text", title: "Story introduction" });
    row("pages", "programmes").title = "Our programme directory";
    const slide = records.find(r => r.kind === "slides");
    slide.data.image = "assets/programme-youth.jpeg";
    slide.data.headline = "Edited slide headline";
    const storyFlag = row("flags", "news");

    await page.goto(origin + "/");
    async function persist() {
      await page.evaluate(rows => {
        localStorage.setItem("raanet.editor.preview.v1", JSON.stringify({ records: rows, redirects: {}, activity: [], staff: [] }));
      }, records);
    }
    async function open(path) {
      await page.goto(origin + path);
      await page.waitForFunction(() => !!document.body.dataset.contactEmail);
    }
    await persist();
    await open("/");
    assert.match(await page.locator("main > :first-child").innerText(), /First edited block/);
    assert.equal(await page.locator(".hero h1").textContent(), slide.data.headline);
    assert.ok((await page.locator(".hero-slide img").first().getAttribute("src")).endsWith(slide.data.image));
    assert.equal(await page.locator(".feature-project").count(), 0);
    await page.getByRole("heading", { name: "Edited introduction" }).waitFor();
    for (const text of ["published-story", "community-partner", "additional-programme"])
      await page.getByText(text, { exact: true }).first().waitFor({ state: "attached" });
    assert.doesNotMatch(await page.locator("main").innerText(), /scheduled-story|hidden-story|private-activity/);
    assert.equal(await page.locator(".site-nav a[href$='#partners']").count(), 1);
    assert.equal(await page.getByRole("link", { name: "Our programme directory", exact: true, includeHidden: true }).count(), 2);
    assert.equal(await page.locator("#resources").count(), 1);
    const profile = page.locator("#resources .resource-card a");
    const pdf = await page.request.get(await profile.evaluate(a => a.href));
    assert.equal(pdf.status(), 200);
    assert.ok((await pdf.body()).subarray(0, 5).equals(Buffer.from("%PDF-")));
    assert.equal(await page.locator("#partners").getByRole("heading", { name: "community-partner", exact: true }).count(), 1);
    assert.doesNotMatch(await page.locator("#partners").innerText(), /hidden-partner/);
    await open("/html/our-networks.html");
    await page.getByRole("heading", { name: "community-partner" }).waitFor();
    assert.doesNotMatch(await page.locator("main").innerText(), /hidden-partner/);
    await page.goto(origin + "/admin/?preview=1#settings");
    await page.locator(".row").getByRole("button", { name: "Edit", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Organisational profile PDF link").fill("docs/Organisational%20Profile.pdf#page=2");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.waitFor({ state: "hidden" });
    await open("/");
    assert.ok((await profile.getAttribute("href")).endsWith("Profile.pdf#page=2"));
    await open("/html/programmes.html#additional-programme");
    assert.ok(await page.locator("#additional-programme details").evaluate(n => n.open));
    assert.match(await page.locator("#additional-programme").innerText(), /Additional programme description/);
    assert.match(await page.locator("#additional-programme img").getAttribute("src"), /community-development.jpg$/);
    await open("/html/projects.html");
    const existing = page.locator(".project-feature").filter({ hasText: existingProject.title });
    assert.equal(await existing.locator(".status-label").textContent(), "Revised status");
    assert.ok((await existing.locator("img").getAttribute("src")).endsWith(existingProject.data.image));
    const project = page.locator(".project-feature").filter({ hasText: "additional-project" });
    assert.match(await project.innerText(), /In progress/);
    assert.doesNotMatch(await project.innerText(), /Kithoma|six-month|Demonstration plots/);
    assert.match(await project.locator("img").getAttribute("src"), /featured-project.jpg$/);
    await open("/html/our-team.html");
    await page.getByText("team-profile", { exact: true }).waitFor();
    await open("/html/news.html");
    await page.getByRole("heading", { name: "Story introduction" }).waitFor();
    await page.getByRole("searchbox").fill("unmatched phrase");
    assert.equal(await page.locator(".story-archive-card:visible").count(), 0);
    await page.getByRole("searchbox").fill("published");
    await page.getByRole("link", { name: /Read More/ }).click();
    await page.getByRole("heading", { name: "published-story" }).waitFor();
    for (const slug of ["scheduled-story", "hidden-story"]) {
      await open("/p/?article=" + slug);
      await page.getByText("Page unavailable", { exact: true }).waitFor();
    }
    storyFlag.visible = false;
    await persist();
    for (const path of ["/", "/html/news.html", "/p/?article=published-story"]) {
      await open(path);
      assert.doesNotMatch(await page.locator("main").innerText(), /published-story/);
    }
    // Isolate every API request. A success must come from the inquiry RPC.
    await page.route("**/js/config.js", route => route.fulfill({
      contentType: "application/javascript",
      body: "export const config={authUrl:'/fixture/auth',dataApiUrl:'/fixture/data'};",
    }));
    await page.route("**/fixture/auth/token/anonymous", route => route.fulfill({
      json: { token: "browser-fixture", expires_at: Date.now() / 1000 + 300 },
    }));
    await page.route("**/fixture/data/rpc/cms_published", route => route.fulfill({
      json: { records: records.filter(r => r.visible && !r.publish_at), redirects: {} },
    }));
    const requests = [];
    let reply = false;
    await page.route("**/fixture/data/rpc/cms_send_inquiry", route => {
      assert.equal(route.request().method(), "POST");
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: reply });
    });
    await open("/");
    const form = page.locator(".newsletter-form");
    const input = form.getByLabel("Email address");
    const send = form.getByRole("button");
    await input.fill("person@local");
    await send.click();
    await form.getByText(/complete email address/).waitFor();
    assert.equal(requests.length, 0);
    await input.fill("Person@example.org");
    await send.click();
    await form.getByText(/could not confirm receipt/).waitFor();
    assert.equal(await input.inputValue(), "Person@example.org");
    reply = true;
    await form.evaluate(f => { f.requestSubmit(); f.requestSubmit(); });
    await form.getByText(/request was sent/).waitFor();
    assert.equal(requests.length, 2);
    assert.equal(requests[1].sender_email, "Person@example.org");
    assert.equal(requests[1].reason, "Newsletter subscription");
    assert.equal(await input.inputValue(), "");
    await input.fill("person@example.org");
    await send.click();
    await form.getByText(/already received/).waitFor();
    assert.equal(requests.length, 2);
    assert.deepEqual(errors, []);
    console.log("Passed public blocks, publication, collections, profiles, navigation, article filters and image fallbacks.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
