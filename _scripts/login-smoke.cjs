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
    await page.route("**/js/config.js", route => route.fulfill({contentType:"application/javascript",body:"export const config={authUrl:location.origin+'/auth',dataApiUrl:location.origin+'/data'}"}));
    await page.route("**/auth/**", async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === "/auth/sign-in/email") signedIn = true;
      if (pathname === "/auth/sign-out") signedIn = false;
      await route.fulfill({json:signedIn ? session : null});
    });
    await page.route("**/data/**", async route => {
      assert.equal(route.request().headers().authorization, "Bearer " + token);
      const check = route.request().url().includes("/rpc/cms_role");
      if (check) roleChecks++;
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
    console.log("Passed password sign-in, staff authorization and session restoration.");
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(e => {console.error(e);process.exitCode=1;});
