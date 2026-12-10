// Exercise the bundled Neon SDK and the real dashboard with isolated HTTP fixtures.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const express = require("express");
const path = require("node:path");

(async () => {
  const server = express().use("/rwedi-website", express.static(path.join(__dirname, "../dist"))).listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage();
    const base = "http://127.0.0.1:" + server.address().port;
    const token = ["fixture", Buffer.from(JSON.stringify({exp: Math.floor(Date.now()/1000)+900})).toString("base64url"), "fixture"].join(".");
    const session = {user:{id:"test-staff",email:"staff@example.invalid"},session:{token}};
    let signedIn = false;
    let roleChecks = 0;
    await page.route("**/js/config.js", route => route.fulfill({contentType:"application/javascript",body:"export const config={authUrl:location.origin+'/auth',dataApiUrl:location.origin+'/data',uploadUrl:location.origin+'/upload'}"}));
    await page.route("**/auth/**", async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === "/auth/sign-in/email") signedIn = true;
      if (pathname === "/auth/sign-out") signedIn = false;
      await route.fulfill({json:signedIn ? session : null});
    });
    const records = require("../admin/initial.json").map(row => structuredClone(row));
    let uploads = 0;
    const uploadedUrl = base + "/rwedi-website/assets/raanet-logo-small.png";
    await page.route("**/upload", async route => {
      const req = route.request();
      assert.equal(req.headers().authorization, "Bearer " + token);
      assert.equal(req.headers()["content-type"], "image/jpeg");
      assert.equal(req.postDataBuffer().readUInt16BE(0), 0xffd8);
      uploads++;
      await route.fulfill({json:{url:uploadedUrl}});
    });
    await page.route("**/data/**", async route => {
      assert.equal(route.request().headers().authorization, "Bearer " + token);
      const check = route.request().url().includes("/rpc/cms_role");
      if (check) roleChecks++;
      const req = route.request();
      if (new URL(req.url()).pathname.endsWith("/cms_content")) {
        if (req.method() === "GET") return route.fulfill({json:records});
        const row = req.postDataJSON();
        const i = records.findIndex(r => r.id === row.id);
        if (i < 0) records.push(row); else records[i] = row;
        return route.fulfill({json:[row]});
      }
      await route.fulfill({json:check ? "admin" : []});
    });
    await page.goto(base + "/rwedi-website/admin/");
    await page.getByLabel("Email address").fill(session.user.email);
    await page.getByLabel("Password", {exact:true}).fill("fixture-password");
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    await page.getByRole("heading",{name:"Website overview"}).waitFor();
    await page.reload();
    await page.getByRole("heading",{name:"Website overview"}).waitFor();
    assert.equal(roleChecks,2);
    const dialog = page.getByRole("dialog");
    for (const [section, title] of [["News", "Workshop"], ["Founders", "Enos Kabale"]]) {
      await page.locator("nav").getByRole("button", {name:section, exact:true}).click();
      if (section === "News") {
        await page.getByRole("button", {name:"Add article"}).click();
        await dialog.getByLabel("Title",{exact:true}).fill(title);
      } else {
        await page.locator(".row").filter({hasText:title}).getByRole("button",{name:"Edit",exact:true}).click();
      }
      await dialog.locator("input[type=file]").setInputFiles(path.join(__dirname,"../assets/raanet-logo-small.png"));
      await dialog.getByText("Image selection updated.",{exact:false}).waitFor();
      assert.equal(await dialog.locator(".image-picker img").getAttribute("src"),uploadedUrl);
      await dialog.getByLabel("Image description").fill("Community photograph");
      await dialog.getByRole("button",{name:"Save changes"}).click();
      await dialog.waitFor({state:"hidden"});
      assert.equal(records.find(r=>r.title===title).data.image,uploadedUrl);
    }
    assert.equal(uploads,2);
    console.log("Passed password sign-in, staff authorization session restoration, article upload and founder replacement.");
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(e => {console.error(e);process.exitCode=1;});
