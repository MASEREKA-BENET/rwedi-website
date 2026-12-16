import { el, root, sections } from "../js/cms.js";
import { button } from "./button.js";

const metrics = [
  ["pages", "Website pages", "files"], ["programmes", "Programmes", "sprout"],
  ["projects", "Projects", "folder"], ["news", "News articles", "newspaper"],
  ["partners", "Partners", "handshake"], ["founders", "Founders & team", "users"],
  ["media", "Media files", "image"], ["activities", "Community activities", "calendar-days"]
];
const actions = [
  ["projects", "Create project"], ["news", "Write article"], ["programmes", "Add programme"],
  ["partners", "Add partner"], ["media", "Upload photograph"], ["activities", "Add activity"]
];
const zone = "Africa/Kampala";
const day = new Intl.DateTimeFormat("en-CA", {timeZone: zone, year:"numeric", month:"2-digit", day:"2-digit"});
const dateTime = new Intl.DateTimeFormat("en-GB", {timeZone: zone, dateStyle:"medium", timeStyle:"short"});
export function stamp(value) {
  return value && Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) + " EAT" : "Date unavailable";
}
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", new URL("admin/icons.svg#" + name, root));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "workspace-icon");
  svg.append(use);
  return svg;
}
function panel(title) {
  const card = el("section", null, "panel workspace-panel");
  card.append(el("h2", title));
  return card;
}
function tally(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return counts;
}
function chart(title, counts, empty, details) {
  const card = panel(title);
  const max = Math.max(1, ...counts.values());
  for (const [name, count] of counts) {
    const line = el("div", null, "chart-line");
    const meter = el("meter");
    meter.min = 0; meter.max = max; meter.value = count;
    meter.setAttribute("aria-label", name);
    line.append(el("span", name), meter, el("b", String(count)));
    if (details) {
      const point = el("details", null, "chart-point");
      const summary = el("summary");
      summary.append(line);
      const list = el("ul");
      for (const title of details(name)) list.append(el("li", title));
      point.append(summary, list);
      card.append(point);
    } else card.append(line);
  }
  if (!counts.size) card.append(el("p", empty, "empty"));
  return card;
}
function analytics(state, admin) {
  const card = panel("Organizational analytics");
  const grid = el("div", null, "chart-grid");
  const projects = state.records.filter(r => r.kind === "projects");
  const programmes = new Map(state.records.filter(r => r.kind === "programmes").map(r => [r.id, r.title]));
  function projectChart(title, category) {
    return chart(title, tally(projects.map(category)), "No projects recorded.",
      name => projects.filter(r => category(r) === name).map(r => r.title));
  }
  grid.append(projectChart("Projects by status", r => r.data.status || "Unspecified"),
    projectChart("Projects by programme", r => programmes.get(r.data.programme_id) || "Unassigned"));
  const filter = el("select");
  const label = el("label", "Reporting period");
  for (const [value, text] of [[3,"Last 3 months"],[6,"Last 6 months"],[12,"Last 12 months"],[0,"All recorded dates"]]) filter.append(new Option(text,value));
  filter.value = "6";
  label.append(filter);
  const trends = el("div", null, "chart-grid");
  function redraw() {
    const today = day.format(new Date());
    const start = new Date(today + "T00:00:00Z");
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - Number(filter.value) + 1);
    const from = Number(filter.value) ? start.toISOString().slice(0,7) : "";
    const inPeriod = m => m >= from && m <= today.slice(0,7);
    const series = values => tally(values.filter(Boolean).map(d => d.slice(0,7)).filter(inPeriod).sort());
    const articles = state.records.filter(r => r.kind === "news" &&
      (r.first_published_at ? Date.parse(r.first_published_at) <= Date.now() :
        r.visible && (!r.publish_at || Date.parse(r.publish_at) <= Date.now())));
    const dates = articles.map(r => r.first_published_at || r.publish_at).filter(Boolean).map(d => day.format(new Date(d)));
    const published = chart("Articles published", series(dates), "No dated publications in this period.",
      month => articles.filter(r => {
        const date = r.first_published_at || r.publish_at;
        return date && day.format(new Date(date)).startsWith(month);
      }).map(r => r.title));
    if (dates.length < articles.length) published.append(el("small", (articles.length - dates.length) + " published article(s) have no recorded publication date."));
    const conducted = state.records.filter(r => r.kind === "activities" && r.data.status === "Conducted" && r.data.date <= today);
    trends.replaceChildren(published, chart("Activities conducted", series(conducted.map(r => r.data.date)), "No conducted activities in this period.",
      month => conducted.filter(r => r.data.date.startsWith(month)).map(r => r.title)));
    if (admin) {
      const counts = state.months === undefined ? tally(state.activity.filter(a => a.kind && a.kind !== "staff").map(a => day.format(new Date(a.at)).slice(0,7)).sort()) :
        new Map((state.months || []).map(r => [r.month, Number(r.total)]));
      const updates = chart("Monthly content updates", new Map([...counts].filter(([m]) => inPeriod(m))), state.months === null ? "Update history unavailable." : "No classified content changes in this period.");
      updates.append(el("small", "Counts content changes recorded since the workspace upgrade."));
      trends.append(updates);
    }
  }
  filter.onchange = redraw;
  redraw();
  card.append(grid, label, trends);
  return card;
}
export async function checkSite(labels) {
  for (const label of labels) label.textContent = "Checking website…";
  let status;
  try {
    const response = await fetch(new URL("index.html",root), {cache:"no-store", signal:AbortSignal.timeout(8000)});
    status = response.ok && (await response.text()).includes("RAANET") ? "Website online" : "Website unavailable";
  } catch { status = "Website check failed"; }
  for (const label of labels) label.textContent = status;
}
export function overviewPanels(state, identity, admin, go, create, phase) {
  const welcome = el("div", null, "welcome");
  const name = identity.split("@")[0].replace(/[._-]+/g," ");
  const online = el("span", "Checking website…", "availability");
  welcome.append(el("p", new Intl.DateTimeFormat("en-GB",{dateStyle:"full",timeZone:zone}).format(new Date())), el("h2","Welcome, " + name), online);
  const stats = el("div", null, "workspace-stats");
  for (const [kind,label,symbol] of metrics) {
    const item = button("", () => go(kind), "stat-card");
    item.append(icon(symbol), el("strong", String(state.records.filter(r => r.kind === kind).length)), el("span",label));
    stats.append(item);
  }
  const quick = panel("Quick actions");
  const shortcuts = el("div", null, "shortcut-grid");
  for (const [kind,label] of actions) {
    const link = button(label, () => {go(kind); return create();});
    link.prepend(icon(metrics.find(m => m[0] === kind)[2]));
    shortcuts.append(link);
  }
  quick.append(shortcuts);
  const health = panel("Website health");
  const status = el("strong");
  const updated = state.records.map(r => r.updated_at).filter(Boolean).sort((a,b) => Date.parse(b)-Date.parse(a))[0];
  const articles = state.records.filter(r => r.kind === "news");
  health.append(status, el("p","Last content update · " + stamp(updated)), el("p","Published articles · " + articles.filter(r => phase(r) === "Published").length),
    el("p","Unpublished drafts (pages and articles) · " + drafts(state).length), button("Check availability", () => checkSite([online,status])));
  checkSite([online,status]);
  return [welcome,stats,quick,analytics(state,admin),health];
}
function drafts(state) {
  return state.records.filter(r => ["news","pages"].includes(r.kind) && !r.visible);
}
export function notifications(state, admin, open, review) {
  const wrap = el("div",null,"chart-grid");
  if (admin) {
    for (const partnership of [false,true]) {
      const box = panel(partnership ? "Partnership requests" : "Website inquiries");
      const rows = (state.inquiries || []).filter(r => !r.reviewed && (r.subject.toLowerCase() === "partnership") === partnership);
      for (const row of rows) {
        const entry = el("details");
        entry.append(el("summary",row.subject + " · " + row.name),el("p",row.email),el("p",row.message),el("small",stamp(row.received_at)),button("Mark reviewed", () => review(row)));
        box.append(entry);
      }
      if (!rows.length) box.append(el("p",state.inquiries === null ? "Inbox unavailable. Refresh to retry." : "No new messages.", "empty"));
      wrap.append(box);
    }
  }
  const today = day.format(new Date());
  const planned = state.records.filter(r => r.kind === "activities" && r.data.status === "Planned" && r.data.date >= today).sort((a,b)=>a.data.date.localeCompare(b.data.date));
  for (const [title, rows] of [["Pending content",drafts(state)],["Upcoming activities",planned]]) {
    const box = panel(title);
    for (const r of rows) box.append(button(r.title + (r.data.date ? " · " + r.data.date : ""),()=>open(r),"notification-link"));
    if (!rows.length) box.append(el("p","Nothing pending.","empty"));
    wrap.append(box);
  }
  if (admin) {
    const box = panel("Administrative alerts");
    const events = state.activity.filter(a => ["settings","staff","flags","navigation"].includes(a.kind));
    for (const a of events.slice(0,10)) box.append(el("p",(sections[a.kind] || a.kind) + " · " + a.item + " · " + stamp(a.at)));
    if (!events.length) box.append(el("p","No administrative alerts in recent activity.","empty"));
    wrap.append(box);
  }
  return wrap;
}
