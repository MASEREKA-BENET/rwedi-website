import {
  api,
  auth,
  el,
  ordered,
  pageUrl,
  preview,
  profilePages,
  root,
  safeUrl,
  sections,
} from "../js/cms.js";
import { config } from "../js/config.js";
import { connect, currentUserId, demo, identity, mutate, read, role } from "./store.js";
import { button } from "./button.js";
const nav = document.querySelector("nav"),
  view = document.querySelector("#view"),
  notice = document.querySelector("#notice"),
  account = document.querySelector("#account");
const groups = [
  ["Workspace", ["overview", "pages", "news", "media", "notifications"]],
  ["People page photos", Object.keys(profilePages)],
  [
    "Site content",
    ["slides", "programmes", "projects", "founders", "partners", "activities"],
  ],
  ["Administration", ["navigation", "flags", "settings", "staff", "activity"]],
];
let workspace;
let section = "overview",
  state,
  search = "",
  filter = "All",
  busy = false;
const names = { overview: "Overview", ...sections, ...profilePages };
const adminOnly = ["settings", "flags", "navigation", "staff", "activity"];
const menu = document.querySelector("#menu"),
  sidebar = document.querySelector("#sidebar");
menu.onclick = () =>
  menu.setAttribute("aria-expanded", String(sidebar.classList.toggle("open")));
function notify(message) {
  notice.textContent = message;
}
function go(next) {
  if (!names[next] || (adminOnly.includes(next) && role !== "admin"))
    next = "overview";
  section = next;
  location.hash = next;
  search = "";
  filter = "All";
  sidebar.classList.remove("open");
  menu.setAttribute("aria-expanded", "false");
  draw();
}
window.addEventListener("hashchange", () => {
  if (state && location.hash.slice(1) !== section) go(location.hash.slice(1));
});
function heading(title, act) {
  const bar = el("div", null, "titlebar");
  bar.append(el("h1", title));
  if (act) bar.append(act);
  view.append(bar);
}
function phase(r) {
  if (!r.visible) return "Hidden";
  if (r.publish_at && Date.parse(r.publish_at) > Date.now()) return "Scheduled";
  return "Published";
}
async function save(row, old, remove = false) {
  if (busy) throw Error("A change is already being saved.");
  busy = true;
  try {
    const saved = await mutate(row.kind ? "content" : "staff", row, old, remove);
    try {
      state = await read();
    } catch {
      notify("Your change was saved. Refresh the dashboard to see the latest records.");
      return;
    }
    draw();
    notify(remove && row.user_id ? "Dashboard access removed." : remove ? "Item removed." :
      !old && row.kind ? "Item created. URL name: " + saved.slug : "Changes saved.");
  } finally {
    busy = false;
  }
}
async function edit(row, isNew = false) {
  const { editRecord, editStaff } = await import("./editor.js");
  if (section === "staff")
    return editStaff(row, isNew, (d) => save(d, isNew ? null : row));
  return editRecord(
    row,
    state.records,
    (d) => save(d, isNew ? null : row),
    isNew,
  );
}
function create() {
  const peoplePage = Object.hasOwn(profilePages, section);
  const kind = peoplePage ? "founders" : section;
  if (section === "staff")
    return edit({ user_id: "", role: "editor", enabled: true }, true);
  return edit(
    {
      id: crypto.randomUUID(),
      kind,
      title: "",
      slug: "",
      visible: !["pages", "news", "activities"].includes(section),
      publish_at: null,
      position: (ordered(state.records, kind).at(-1)?.position || 0) + 10,
      data: peoplePage ? { profilePage: section } : section === "pages" ? { blocks: [], nav: true } : {},
    },
    true,
  );
}
function dup(r) {
  const copy = structuredClone(r);
  copy.id = crypto.randomUUID();
  copy.title += " (copy)";
  copy.slug += "-copy-" + copy.id.slice(0, 4);
  copy.visible = false;
  delete copy.updated_at;
  if (copy.kind === "pages") delete copy.data.source;
  return edit(copy, true);
}
function rowView(r, all) {
  const line = el("div", null, "row"),
    info = el("div"),
    actions = el("div", null, "compact");
  if (r.data?.image) {
    const src = safeUrl(r.data.image, true);
    if (src) {
      const img = el("img", null, "thumb");
      img.src = src;
      img.alt = r.data.alt || "";
      line.append(img);
    }
  }
  info.append(
    el("b", r.title || r.email || r.user_id),
    el(
      "small",
      section === "staff"
        ? r.role + (r.enabled ? " · Enabled" : " · Disabled")
        : r.kind === "pages"
          ? (r.data.blocks?.length || 0) + " blocks · /" + r.slug
          : r.kind === "founders"
            ? profilePages[r.data.profilePage] || "Choose a profile page in Edit"
            : r.slug,
    ),
  );
  line.append(info);
  if (section !== "staff")
    line.append(el("span", section === "activities" ? r.data.status : phase(r), "status" + (!r.visible ? " off" : "")));
  actions.append(button("Edit", () => edit(r)));
  if (section === "staff" && role === "admin" && r.user_id !== currentUserId)
    actions.append(button("Delete", async () => {
      if (confirm("Remove dashboard access for " + (r.email || r.user_id) + "?"))
        await save(r, r, true);
    }, "danger"));
  if (section !== "staff" && !["settings", "flags"].includes(section)) {
    if (section === "media")
      actions.append(
        button("Copy URL", () =>
          navigator.clipboard.writeText(safeUrl(r.data.image, true)),
        ),
      );
    if (["pages", "news"].includes(section))
      actions.append(button("Duplicate", () => dup(r)));
    const i = all.indexOf(r);
    async function move(delta) {
      const target = all[i + delta];
      if (!target) return;
      if (!demo) {
        await api("rpc/cms_move", {
          method: "POST",
          body: { item_id: r.id, direction: delta },
          staff: true,
        });
        state = await read();
        draw();
        return;
      }
      const adjacent = all[i + delta * 2];
      const position = adjacent
        ? Math.round((target.position + adjacent.position) / 2)
        : target.position + delta * 1024;
      if (position === target.position || position === adjacent?.position) {
        for (const [j, entry] of all.entries())
          await mutate("content", { ...entry, position: j * 1024 }, entry);
        state = await read();
        draw();
        notify("Order spacing refreshed. Select the move again.");
        return;
      }

      await save({ ...r, position }, r);
    }
    if (i > 0) actions.append(button("↑", () => move(-1)));
    if (i < all.length - 1) actions.append(button("↓", () => move(1)));
    for (const b of actions.children)
      if (["↑", "↓"].includes(b.textContent))
        b.setAttribute(
          "aria-label",
          "Move " + r.title + (b.textContent === "↑" ? " up" : " down"),
        );
    if (!(r.kind === "pages" && r.slug === "home"))
      actions.append(
        button(
          "Delete",
          async () => {
            if (
              r.kind === "media" &&
              state.records.some(
                (other) =>
                  other.id !== r.id &&
                  JSON.stringify(other.data).includes(
                    JSON.stringify(r.data.image),
                  ),
              )
            )
              throw Error("This image is still used in site content.");
            if (confirm("Delete “" + r.title + "”?")) await save(r, r, true);
          },
          "danger",
        ),
      );
  }
  line.append(actions);
  return line;
}
function peoplePageLinks() {
  const panel = el("section", null, "panel");
  panel.append(el("h2", "People page photos"));
  const links = el("div", null, "compact");
  for (const [slug, label] of Object.entries(profilePages))
    links.append(button(label, () => go(slug)));
  panel.append(links);
  return panel;
}
function peoplePage() {
  heading(profilePages[section], button("Add person and photo", create, "primary"));
  const people = ordered(state.records, "founders")
    .filter(r => (r.data.profilePage || "our-founders") === section);
  const list = el("div", null, "list");
  for (const person of people) {
    const row = el("div", null, "row");
    const src = safeUrl(person.data.image, true);
    if (src) {
      const img = el("img", null, "thumb");
      img.src = src;
      img.alt = person.data.alt || "";
      row.append(img);
    }
    row.append(el("b", person.title), el("small", person.data.profilePage ? phase(person) : "Save to show on this page"),
      button("Edit photo and details", () => edit(person)));
    list.append(row);
  }
  if (!people.length) list.append(el("p", "Choose Add person and photo to fill the first card.", "empty"));
  view.append(list);
}
function overview() {
  heading("Website overview");
  const [welcome, ...panels] = workspace.overviewPanels(state, identity, role === "admin", go, create, phase);
  const home = state.records.find(
    (r) => r.kind === "pages" && r.slug === "home",
  );
  const hero = el("section", null, "banner");
  const copy = el("div", null, "banner-copy");
  const cover = ordered(state.records, "slides").find(
    (slide) => slide.visible && safeUrl(slide.data.image, true),
  );
  if (cover) {
    const img = el("img");
    img.src = safeUrl(cover.data.image, true);
    img.alt = cover.data.alt || "";
    hero.append(img);
  }
  copy.append(welcome);
  if (home)
    copy.append(
      button(
        "Edit homepage",
        () => {
          go("pages");
          return edit(home);
        },
        "hero-edit",
      ),
    );
  hero.append(copy);
  view.append(hero, peoplePageLinks());
  view.append(...panels);
  const panel = el("section", null, "panel");
  panel.append(el("h2", "Website pages"));
  for (const p of ordered(state.records, "pages")) {
    const row = el("div", null, "row");
    row.append(
      el("b", p.title),
      button("Edit page", () => {
        go("pages");
        return edit(p);
      }),
    );
    panel.append(row);
  }
  const columns = el("div", null, "overview-columns");
  columns.append(panel);
  if (role === "admin")
    activity(state.activity.slice(0, 5), "Recent activity", columns);
  view.append(columns);
}
function activity(rows, title, parent = view) {
  const panel = el("section", null, "panel activity-panel");
  panel.append(el("h2", title));
  for (const a of rows) {
    const line = el("div", null, "row"),
      info = el("div");
    info.append(
      el("b", a.item),
      el("small", [a.event || a.action, sections[a.kind], workspace.stamp(a.at),
        state.staff.find(s => s.user_id === a.actor)?.email || a.actor || "Actor unavailable"].filter(Boolean).join(" · ")),
    );
    line.append(info);
    panel.append(line);
  }
  if (!rows.length) panel.append(el("p", "No changes recorded yet.", "empty"));
  parent.append(panel);
}
function draw() {
  const logo = safeUrl(
    state.records.find((r) => r.kind === "settings")?.data.logo,
    true,
  );
  if (logo) {
    document.querySelector(".identity img").src = logo;
    document.querySelector('link[rel="icon"]').href = logo;
  }
  view.replaceChildren();
  document.querySelector("#current-section").textContent = names[section];
  nav.querySelectorAll("button").forEach((n) => {
    const active = n.dataset.section === section;
    n.classList.toggle("active", active);
    if (active) n.setAttribute("aria-current", "page");
    else n.removeAttribute("aria-current");
  });
  if (section === "overview") {
    overview();
    return;
  }
  if (Object.hasOwn(profilePages, section)) {
    peoplePage();
    return;
  }
  if (section === "pages" || section === "founders") view.append(peoplePageLinks());
  if (section === "notifications") {
    async function refresh() {
      notify("Loading notifications...");
      try { state = await read(); draw(); notify("Notifications refreshed."); }
      catch (error) { notify(error.message); }
    }
    heading("Notifications", button("Refresh", refresh));
    view.append(workspace.notifications(state, role === "admin", r => {go(r.kind); return edit(r);}, async row => {
      await api("cms_inquiries?id=eq." + encodeURIComponent(row.id), {method:"PATCH",body:{reviewed:true},staff:true});
      await refresh();
    }));
    return;
  }
  if (section === "activity") {
    heading("Activity log");
    activity(state.activity, "Latest changes");
    return;
  }
  const canAdd = !["flags", "settings"].includes(section);
  heading(
    names[section],
    canAdd
      ? button(
          section === "staff"
            ? "Grant access"
            : "Add " +
                ({
                  pages: "page",
                  news: "article",
                  media: "image",
                  slides: "slide",
                  founders: "person",
                  projects: "project",
                  programmes: "programme",
                  partners: "partner",
                  activities: "activity",
                  navigation: "link",
                }[section] || "item"),
          create,
          "primary",
        )
      : null,
  );
  const tools = el("div", null, "tools"),
    input = el("input");
  input.type = "search";
  input.placeholder = "Search " + names[section].toLowerCase();
  input.setAttribute("aria-label", input.placeholder);
  input.value = search;
  tools.append(input);
  const select = el("select");
  select.setAttribute("aria-label", "Publication status");
  for (const s of ["All", "Published", "Scheduled", "Hidden"])
    select.append(new Option(s, s));
  select.value = filter;
  if (!["staff","activities"].includes(section)) tools.append(select);
  view.append(tools);
  const container = el("div", null, "list");
  view.append(container);
  const refresh = () => {
    container.replaceChildren();
    const all =
      section === "staff" ? state.staff : ordered(state.records, section);
    for (const r of all.filter(
      (r) =>
        (r.title || r.email || r.user_id)
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (filter === "All" || phase(r) === filter),
    ))
      container.append(rowView(r, all));
    if (!container.childElementCount)
      container.append(
        el(
          "p",
          search || filter !== "All" ? "No matching items." : "No items yet.",
          "empty",
        ),
      );
  };
  input.oninput = () => {
    search = input.value;
    refresh();
  };
  select.onchange = () => {
    filter = select.value;
    refresh();
  };
  refresh();
}
let publicBrand;
const brand = view.querySelector(".auth-brand");
const loginPanel = view.querySelector(".login");
const signInForm = document.querySelector("#staff-sign-in");
function authPanel(initial = false) {
  document.body.classList.add("auth-mode");
  if (!initial) {
    loginPanel.replaceChildren();
    view.replaceChildren(brand, loginPanel);
  }
  if (config.dataApiUrl) {
    publicBrand ??= api("rpc/cms_published", {
      method: "POST",
      body: {},
      signal: AbortSignal.timeout(3000),
    })
      .then(
        (snapshot) =>
          snapshot.records.find((row) => row.kind === "settings")?.data,
      )
      .catch(() => null);
    publicBrand.then((settings) => {
      if (!loginPanel.isConnected || !settings) return;
      const photo = safeUrl(settings.login_image, true);
      const mark = safeUrl(settings.logo, true);
      if (photo) document.querySelector("#auth-photo img").src = photo;
      if (mark) brand.querySelector("img").src = mark;
    });
  }
  return loginPanel;
}
let initialSession;
function login(msg = "", initial = false) {
  state = null;
  nav.replaceChildren();
  account.replaceChildren();
  const box = authPanel(initial);
  if (!initial) box.append(
    el("h1", "Staff sign in"),
    el("p", "Access the RAANET publishing workspace.", "auth-description"),
  );
  notify(msg);
  if (config.authUrl && config.dataApiUrl) {
    const f = signInForm;
    if (!initial) {
      f.reset();
      box.append(f);
    }
    const { email, password } = f.elements;
    const toggle = f.querySelector(".password-control button");
    const submit = f.querySelector("[type=submit]");
    password.type = "password";
    toggle.textContent = "Show";
    toggle.setAttribute("aria-label", "Show password");
    toggle.onclick = () => {
      const show = password.type === "password";
      password.type = show ? "text" : "password";
      toggle.textContent = show ? "Hide" : "Show";
      toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
    };
    submit.disabled = false;
    f.onsubmit = async (e) => {
      e.preventDefault();
      submit.disabled = true;
      try {
        await initialSession;
        if (!f.isConnected) return;
        const { error } = await (
          await auth()
        ).signIn.email({ email: email.value, password: password.value });
        if (error) throw Error(error.message);
        password.value = "";
        await start();
      } catch (e) {
        notify(e.message);
      } finally {
        submit.disabled = false;
      }
    };
    box.append(
      button("Set or reset password", async () => {
        if (!email.reportValidity()) return;
        const address = email.value.trim(),
          client = await auth();
        const { error } = await client.emailOtp.requestPasswordReset({
          email: address,
        });
        if (error) throw Error(error.message);
        const recovery = el("form"),
          otp = el("input"),
          next = el("input");
        otp.required = true;
        otp.autocomplete = "one-time-code";
        otp.inputMode = "numeric";
        next.type = "password";
        next.minLength = 12;
        next.required = true;
        next.autocomplete = "new-password";
        for (const [name, control] of [
          ["Code from your email", otp],
          ["New password", next],
        ]) {
          const label = el("label", name);
          label.append(control);
          recovery.append(label);
        }
        const submit = el("button", "Save password", "primary");
        recovery.append(submit);
        box.replaceChildren(
          el("h1", "Set password"),
          el("p", "Enter the code sent to " + address + "."),
          recovery,
          button("Back to sign in", () => login(), "text-action"),
        );
        recovery.onsubmit = async (e) => {
          e.preventDefault();
          submit.disabled = true;
          try {
            const result = await client.emailOtp.resetPassword({
              email: address,
              otp: otp.value.trim(),
              password: next.value,
            });
            if (result.error) throw Error(result.error.message);
            await login("Password saved. Sign in to continue.");
          } catch (error) {
            notify(error.message);
          } finally {
            submit.disabled = false;
          }
        };
      }),
    );
  } else {
    signInForm.remove();
    box.append(
      el("p", "Configure the public Neon endpoints to enable staff sign-in."),
    );
  }
  if (preview) {
    const a = el("a", "Open local editing preview");
    a.href = "?preview=1";
    box.append(a);
  }
}
async function start(initial = false) {
  try {
    const token = new URLSearchParams(location.search).get("token");
    if (token) {
      view.replaceChildren();
      const box = authPanel(),
        label = el("label", "New password"),
        input = el("input");
      input.type = "password";
      input.minLength = 12;
      input.required = true;
      input.autocomplete = "new-password";
      label.append(input);
      box.append(
        el("h1", "Set password"),
        label,
        button(
          "Save password",
          async () => {
            if (!input.reportValidity()) return;
            const { error } = await (
              await auth()
            ).resetPassword({ token, newPassword: input.value });
            if (error) throw Error(error.message);
            history.replaceState({}, "", location.pathname);
            await login("Password saved. Sign in to continue.");
          },
          "primary",
        ),
      );
      return;
    }
    if (initial && !demo) login("", true);
    if (!(await connect())) {
      if (!initial || demo) login();
      return;
    }
    notify("Loading workspace...");
    [state, workspace] = await Promise.all([read(), import("./overview.js")]);
    document.body.classList.remove("auth-mode");
    nav.replaceChildren();
    notify(demo ? "Local preview · Changes are saved in this browser." : "");
    for (const [label, items] of groups) {
      const allowed = items.filter(
        (s) => !adminOnly.includes(s) || role === "admin",
      );
      if (!allowed.length) continue;
      nav.append(el("small", label));
      for (const s of allowed) {
        const b = button(names[s], () => go(s));
        b.dataset.section = s;
        nav.append(b);
      }
    }
    account.replaceChildren(
      el("strong", identity),
      el("div", role),
      button(demo ? "Exit preview" : "Sign out", async () => {
        if (!demo) await (await auth()).signOut();
        location.assign(location.pathname);
      }),
    );
    const headerActions = document.querySelector("#workspace-actions");
    const bell = button("", () => go("notifications"));
    bell.setAttribute("aria-label","Open notifications");
    bell.append(workspace.icon("bell"));
    const profile = el("details",null,"profile-menu");
    const summary = el("summary",null);
    summary.setAttribute("aria-label","Account menu");
    summary.append(workspace.icon("circle-user-round"));
    const menuBody = el("div");
    menuBody.append(el("strong", identity), el("small",role), button(demo ? "Exit preview" : "Sign out", () => account.querySelector("button").click()));
    profile.append(summary,menuBody);
    headerActions.replaceChildren(bell,profile);
    go(location.hash.slice(1) || "overview");
  } catch (e) {
    if (initial && signInForm.isConnected) notify(e.message);
    else login(e.message);
  }
}
const clocks = document.querySelectorAll(".dashboard-clock");
const clockFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "Africa/Kampala",
  hourCycle: "h12",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
function updateClock() {
  const now = new Date();
  const display = clockFormat.format(now) + " EAT";
  for (const clock of clocks) {
    clock.dateTime = now.toISOString();
    clock.textContent = display;
  }
}
updateClock();
setInterval(updateClock, 1000);
document.addEventListener("visibilitychange", updateClock);
initialSession = start(true);
