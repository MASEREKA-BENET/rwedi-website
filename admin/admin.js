import {
  api,
  auth,
  el,
  ordered,
  pageUrl,
  preview,
  root,
  safeUrl,
  sections,
} from "../js/cms.js";
import { config } from "../js/config.js";
import { connect, demo, identity, mutate, read, role } from "./store.js";
import { button, editRecord, editStaff } from "./editor.js";
const nav = document.querySelector("nav"),
  view = document.querySelector("#view"),
  notice = document.querySelector("#notice"),
  account = document.querySelector("#account");
const groups = [
  ["Workspace", ["overview", "pages", "news", "media"]],
  [
    "Site content",
    ["slides", "programmes", "projects", "founders", "partners"],
  ],
  ["Administration", ["navigation", "flags", "settings", "staff", "activity"]],
];
let section = "overview",
  state,
  search = "",
  filter = "All",
  busy = false;
const names = { overview: "Overview", ...sections };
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
    await mutate(section === "staff" ? "staff" : "content", row, old, remove);
    state = await read();
    draw();
    notify(remove ? "Item removed." : "Changes saved.");
  } finally {
    busy = false;
  }
}
function edit(row, isNew = false) {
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
  if (section === "staff")
    return edit({ user_id: "", role: "editor", enabled: true }, true);
  return edit(
    {
      id: crypto.randomUUID(),
      kind: section,
      title: "",
      slug: "",
      visible: !["pages", "news"].includes(section),
      publish_at: null,
      position: (ordered(state.records, section).at(-1)?.position || 0) + 10,
      data: section === "pages" ? { blocks: [], nav: true } : {},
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
  if (section === "media" && r.data.image) {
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
          : r.slug,
    ),
  );
  line.append(info);
  if (section !== "staff")
    line.append(el("span", phase(r), "status" + (!r.visible ? " off" : "")));
  actions.append(button("Edit", () => edit(r)));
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
function overview() {
  heading("Website overview");
  const home = state.records.find(
    (r) => r.kind === "pages" && r.slug === "home",
  );
  const hero = el("div", null, "banner"),
    copy = el("div");
  copy.append(
    el("small", "Rural Advancement Africa Network"),
    el("h2", "Manage your website"),
  );
  if (home)
    copy.append(
      button(
        "Edit homepage",
        () => {
          go("pages");
          return edit(home);
        },
        "primary",
      ),
    );
  hero.append(copy);
  const cover = ordered(state.records, "slides").find(
    (slide) => slide.visible && safeUrl(slide.data.image, true),
  );
  if (cover) {
    const img = el("img");
    img.src = safeUrl(cover.data.image, true);
    img.alt = cover.data.alt || "";
    hero.append(img);
  }
  view.append(hero);
  const metrics = el("div", null, "metrics");
  for (const kind of ["pages", "programmes", "news"]) {
    const metric = button("", () => go(kind), "metric");
    metric.append(
      el("span", sections[kind]),
      el("strong", String(ordered(state.records, kind).length)),
    );
    metrics.append(metric);
  }
  view.append(metrics);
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
  view.append(panel);
  if (role === "admin") activity(state.activity.slice(0, 5), "Recent activity");
}
function activity(rows, title) {
  const panel = el("section", null, "panel");
  panel.append(el("h2", title));
  for (const a of rows) {
    const line = el("div", null, "row"),
      info = el("div");
    info.append(
      el("b", a.item),
      el("small", a.action + " · " + new Date(a.at).toLocaleString()),
    );
    line.append(info);
    panel.append(line);
  }
  if (!rows.length) panel.append(el("p", "No changes recorded yet.", "empty"));
  view.append(panel);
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
  nav
    .querySelectorAll("button")
    .forEach((n) =>
      n.classList.toggle("active", n.dataset.section === section),
    );
  if (section === "overview") {
    overview();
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
                  founders: "founder",
                  projects: "project",
                  programmes: "programme",
                  partners: "partner",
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
  if (section !== "staff") tools.append(select);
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
async function login(msg = "") {
  state = null;
  nav.replaceChildren();
  account.replaceChildren();
  view.replaceChildren();
  const box = el("section", null, "panel login");
  view.append(box);
  box.append(el("h1", "Staff sign in"));
  notify(msg);
  if (config.authUrl && config.dataApiUrl) {
    const f = el("form"),
      email = el("input"),
      password = el("input");
    email.type = "email";
    email.autocomplete = "username";
    email.required = true;
    password.type = "password";
    password.required = true;
    password.autocomplete = "current-password";
    const add = (text, input) => {
      const label = el("label", text);
      label.append(input);
      f.append(label);
    };
    add("Email address", email);
    add("Password", password);
    const submit = el("button", "Sign in", "primary");
    f.append(submit);
    box.append(f);
    f.onsubmit = async (e) => {
      e.preventDefault();
      submit.disabled = true;
      try {
        const { error } = await (
          await auth()
        ).signIn.email({ email: email.value, password: password.value });
        if (error) throw Error(error.message);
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
  } else
    box.append(
      el("p", "Configure the public Neon endpoints to enable staff sign-in."),
    );
  if (preview) {
    const a = el("a", "Open local editing preview");
    a.href = "?preview=1";
    box.append(a);
  }
}
async function start() {
  try {
    const token = new URLSearchParams(location.search).get("token");
    if (token) {
      view.replaceChildren();
      const box = el("div", null, "panel login"),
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
      view.append(box);
      return;
    }
    if (!(await connect())) return login();
    state = await read();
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
    go(location.hash.slice(1) || "overview");
  } catch (e) {
    await login(e.message);
  }
}
start();
