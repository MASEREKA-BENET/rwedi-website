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
    let finishSessionCheck;
    const sessionGate = new Promise(resolve => { finishSessionCheck = resolve; });
    await page.route("**/js/config.js", route => route.fulfill({contentType:"application/javascript",body:"export const config={authUrl:location.origin+'/auth',dataApiUrl:location.origin+'/data',uploadUrl:location.origin+'/upload'}"}));
    await page.route("**/auth/**", async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === "/auth/get-session") await sessionGate;
      if (pathname === "/auth/token/anonymous") return route.fulfill({json:{token,expires_at:Math.floor(Date.now()/1000)+600}});
      if (pathname === "/auth/sign-in/email") signedIn = true;
      if (pathname === "/auth/sign-out") signedIn = false;
      await route.fulfill({json:signedIn ? session : null});
    });
    const records = require("../admin/initial.json").map(row => structuredClone(row));
    const inquiries = [];
    const staff = [session.user, {id:"other-staff",email:"other@example.invalid"}]
      .map(user => ({user_id:user.id,email:user.email,role:"admin",enabled:true}));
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
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.endsWith("/cms_staff")) return route.fulfill({json:staff});
      if (pathname.endsWith("/cms_remove_staff")) {
        assert.equal(route.request().postDataJSON().target_id, "other-staff");
        staff.splice(1,1);
        return route.fulfill({json:true});
      }
      if (pathname.endsWith("/cms_send_inquiry")) {
        const data = route.request().postDataJSON();
        inquiries.push({id:"fixture", name:data.sender_name, email:data.sender_email, message:data.body_text, subject:data.reason, received_at:new Date().toISOString(), reviewed:false});
        return route.fulfill({json:true});
      }
      if (pathname.endsWith("/cms_inquiries")) {
        if (route.request().method() === "PATCH") inquiries[0].reviewed = true;
        return route.fulfill({json:inquiries});
      }
      if (route.request().url().includes("/rpc/cms_published")) return route.fulfill({json:{records:records.filter(r=>r.visible),redirects:{}}});
      const check = route.request().url().includes("/rpc/cms_role");
      if (check) roleChecks++;
      const req = route.request();
      if (new URL(req.url()).pathname.endsWith("/cms_content")) {
        if (req.method() === "GET") return route.fulfill({json:records});
        const row = req.postDataJSON();
        if (req.method() === "PATCH") {
          const id = new URL(req.url()).searchParams.get("id");
          const existing = records.find(r => "eq." + r.id === id);
          assert.ok(existing);
          Object.assign(existing, row);
          return route.fulfill({json:[existing]});
        }
        assert.equal(req.method(), "POST");
        records.push(row);
        return route.fulfill({json:[row]});
      }
      await route.fulfill({json:check ? "admin" : []});
    });
    await page.goto(base + "/rwedi-website/admin/");
    for (const [width,height] of [[320,568],[360,800],[844,390],[768,1024],[820,1180],[1024,768],[1440,900]]) {
      await page.setViewportSize({width,height});
      assert(await page.getByLabel("Email address").isVisible());
      assert(await page.getByRole("button",{name:"Sign in",exact:true}).isEnabled());
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), "Login overflows at " + width);
    }
    await page.setViewportSize({width:360,height:800});
    await page.getByLabel("Email address").fill(session.user.email);
    finishSessionCheck();
    await page.getByRole("button",{name:"Show password"}).click();
    assert.equal(await page.getByLabel("Password",{exact:true}).getAttribute("type"),"text");
    await page.getByRole("button",{name:"Hide password"}).click();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.getByRole("button",{name:"Set or reset password"}).click();
    await page.getByLabel("Code from your email").waitFor();
    await page.getByRole("button",{name:"Back to sign in"}).click();
    await page.setViewportSize({width:1280,height:800});
    await page.getByLabel("Email address").fill(session.user.email);
    await page.getByLabel("Password", {exact:true}).fill("fixture-password");
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    await page.getByRole("heading",{name:"Website overview"}).waitFor();
    await page.reload();
    await page.getByRole("heading",{name:"Website overview"}).waitFor();
    assert.equal(roleChecks,2);
    const dialog = page.getByRole("dialog");
    await page.getByText("Website online",{exact:true}).first().waitFor();
    assert.equal(await page.locator(".stat-card").count(),8);
    for (const [width,height] of [[320,568],[768,1024],[1280,800]]) {
      await page.setViewportSize({width,height});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.getByLabel("Reporting period").selectOption("3");
    const projectChart = page.locator("section").filter({has:page.getByRole("heading",{name:"Projects by status",exact:true})}).last();
    await projectChart.locator("summary").first().click();
    assert(await projectChart.locator("li").first().isVisible());
    await page.getByLabel("Account menu").click();
    assert(await page.locator(".profile-menu").getByText(session.user.email).isVisible());
    await page.getByLabel("Account menu").click();
    await page.getByRole("button",{name:"Add activity",exact:true}).click();
    await dialog.getByLabel("Title",{exact:true}).fill("Field visit");
    await dialog.getByLabel("Activity date").fill("2099-01-01");
    await dialog.getByRole("button",{name:"Save changes"}).click();
    await dialog.waitFor({state:"hidden"});
    await page.getByRole("button",{name:"Open notifications"}).click();
    await page.getByRole("button",{name:/Field visit/}).waitFor();
    await page.goto(base + "/rwedi-website/html/contact.html");
    const inquiryForm = page.locator("[data-email-form]").first();
    await inquiryForm.getByRole("button",{name:"Send directly to RAANET"}).waitFor();
    await inquiryForm.locator("[name=name]").fill("Test visitor");
    await inquiryForm.locator("[name=email]").fill("visitor@example.invalid");
    await inquiryForm.locator("[name=subject]").selectOption({label:"Partnership"});
    await inquiryForm.locator("[name=message]").fill("Discuss a workshop");
    await inquiryForm.getByRole("button",{name:"Send directly to RAANET"}).click();
    await page.getByText("RAANET received your message.").waitFor();
    assert.equal(inquiries.length, 1);
    assert.equal(inquiries[0].message, "Discuss a workshop");
    // Inspect the Gmail draft locally without sending mail to anyone.
    await page.route("https://mail.google.com/**", route => route.fulfill({body:"Draft preview"}));
    await inquiryForm.locator("[name=name]").fill("Draft visitor");
    await inquiryForm.locator("[name=email]").fill("draft@example.invalid");
    await inquiryForm.locator("[name=message]").fill("Draft enquiry");
    const draftRequest = page.waitForRequest("https://mail.google.com/**");
    await inquiryForm.locator("button[type=submit]").click();
    const draft = new URL((await draftRequest).url()).searchParams;
    assert.equal(draft.get("to"), records.find(r => r.kind === "settings").data.email);
    assert.match(draft.get("body"), /Draft enquiry/);
    assert.equal(inquiries.length, 1);
    await page.goto(base + "/rwedi-website/admin/#notifications");
    await page.getByText("Partnership · Test visitor").click();
    await page.getByRole("button",{name:"Mark reviewed"}).click();
    await page.getByText("Notifications refreshed.").waitFor();
    assert(inquiries[0].reviewed);
    await page.locator("nav").getByRole("button",{name:"Staff access"}).click();
    const ownRow = page.locator(".row").filter({hasText:session.user.email});
    assert.equal(await ownRow.getByRole("button",{name:"Delete"}).count(),0);
    const otherRow = page.locator(".row").filter({hasText:"other@example.invalid"});
    page.once("dialog", d => d.dismiss());
    await otherRow.getByRole("button",{name:"Delete"}).click();
    assert.equal(staff.length,2);
    page.once("dialog", d => d.accept());
    await otherRow.getByRole("button",{name:"Delete"}).click();
    await page.getByText("Dashboard access removed.").waitFor();
    assert.equal(await otherRow.count(),0);
    for (const [section, kind, path] of [["Programmes","programmes","programmes"],["Projects","projects","projects"]]) {
      const record = records.find(r => r.kind === kind);
      await page.locator("nav").getByRole("button", { name:section, exact:true }).click();
      await page.locator(".row").filter({hasText:record.title}).getByRole("button", {name:"Edit",exact:true}).click();
      const title = record.title + " (review)";
      await dialog.getByLabel("Title", {exact:true}).fill(title);
      await dialog.getByRole("button",{name:"Save changes"}).click();
      await dialog.waitFor({state:"hidden"});
      await page.goto(base + "/rwedi-website/html/" + path + ".html");
      await page.getByRole("heading",{name:title,exact:true}).waitFor();
      await page.goto(base + "/rwedi-website/admin/");
      await page.getByRole("heading",{name:"Website overview"}).waitFor();
    }
    for (const [section, title] of [["News", "Workshop"], ["People profiles", "Enos Kabale"]]) {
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
      if (section === "News") {
        await dialog.locator(".publishing-options summary").click();
        await dialog.getByLabel("Publish article").check();
        await dialog.getByLabel("Paragraph",{exact:true}).fill("Reporting from the field.");
        await dialog.getByRole("button",{name:"Add photo",exact:true}).click();
        const photo = dialog.locator(".composition-card").last();
        await photo.locator("input[type=file]").setInputFiles(path.join(__dirname,"../assets/kasese-farmers-planting.jpg"));
        await photo.getByText("Image selection updated.",{exact:false}).waitFor();
        await photo.getByLabel("Image description").fill("Farmers in a field");
        await photo.getByLabel("Caption").fill("Kasese field visit");
        await dialog.getByText("Article preview",{exact:true}).click();
        await dialog.locator("figcaption").getByText("Kasese field visit").waitFor();
      }
      await dialog.getByRole("button",{name:"Save changes"}).click();
      await dialog.waitFor({state:"hidden"});
      assert.equal(records.find(r=>r.title===title).data.image,uploadedUrl);
    }
    await page.locator("nav").getByRole("button",{name:"Pages",exact:true}).click();
    for (const name of ["Home","About Us"]) {
      await page.locator(".row").filter({has:page.getByText(name,{exact:true})}).getByRole("button",{name:"Edit",exact:true}).click();
      await dialog.getByRole("button",{name:"Show page photos"}).click();
      if (name === "About Us") await dialog.locator(".background-editor summary").first().click();
      const picker = name === "Home" ? dialog.locator(".photos-only .image-picker:visible").first() : dialog.locator(".background-editor .image-picker").first();
      await picker.locator("input[type=file]").setInputFiles(path.join(__dirname,"../assets/raanet-logo-small.png"));
      await picker.getByText("Image selection updated.",{exact:false}).waitFor();
      await dialog.getByRole("button",{name:"Save changes"}).click();
      await dialog.waitFor({state:"hidden"});
    }
    assert.equal(uploads,5);
    await page.goto(base+"/rwedi-website/p/?article=workshop");
    await page.getByRole("heading",{name:"Workshop",level:1}).waitFor();
    assert.equal(await page.locator(".cms-article figure img").getAttribute("alt"),"Farmers in a field");
    await page.goto(base+"/rwedi-website/index.html");
    await page.waitForFunction(expected => document.querySelector(".hero-slide img")?.src===expected,uploadedUrl);
    await page.goto(base+"/rwedi-website/html/about.html");
    await page.waitForFunction(expected => document.querySelector(".page-hero-photo")?.src===expected,uploadedUrl);
    console.log("Passed sign-in, article composition and public rendering, founder replacement, homepage and background uploads.");
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(e => {console.error(e);process.exitCode=1;});
