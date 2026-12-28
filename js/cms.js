import { config } from "./config.js";
export const root = new URL("../", import.meta.url);
export const localKey = "raanet.editor.preview.v1";
export const preview =
  !config.dataApiUrl &&
  ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const sections = {
  pages: "Pages",
  slides: "Hero slides",
  programmes: "Programmes",
  projects: "Projects",
  founders: "People profiles",
  partners: "Partners",
  news: "News",
  media: "Media library",
  navigation: "Navigation",
  flags: "Feature visibility",
  settings: "Site settings",
  activities: "Community activities",
  notifications: "Notifications",
  staff: "Staff access",
  activity: "Activity log",
};
export const fields = {
  slides: ["image", "alt", "body", "label", "url"],
  programmes: ["image", "alt", "body"],
  projects: ["image", "alt", "body", "status"],
  activities: ["body", "venue"],
  founders: ["image", "alt", "body"],
  partners: ["image", "alt", "body", "url"],
  news: ["image", "alt", "summary", "body"],
  media: ["image", "alt"],
  navigation: ["url", "location"],
  settings: [
    "name",
    "logo",
    "login_image",
    "profile_pdf_url",
    "email",
    "phone",
    "whatsapp",
    "address",
    "hours",
    "footer",
    "footer_year",
  ],
  pages: ["meta_title", "description", "og_image"],
  flags: [],
};
export const profilePages = {
  "our-founders": "Our Founders",
  "our-team": "Our Team",
  "youth-advisory": "Youth Advisory",
  "board-members": "Board Members",
};
export const blockTypes = [
  "rich_text",
  "hero_simple",
  "slides",
  "image",
  "gallery",
  "cards",
  "two_column",
  "cta_banner",
  "button_row",
  "programmes",
  "projects",
  "founders",
  "partners",
  "news",
  "contact_info",
  "contact_form",
  "faq",
  "stats",
  "embed",
  "spacer",
  "divider",
];
export function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
export function safeUrl(value, image = false) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    if (value.startsWith("#") && !image)
      return new URL(value, location.href).href;
    const u = new URL(value, root);
    if (u.origin === root.origin && u.pathname.startsWith(root.pathname))
      return u.href;
    if (
      u.protocol === "https:" ||
      (!image && ["mailto:", "tel:"].includes(u.protocol))
    )
      return u.href;
  } catch {}
  return "";
}
export function pageUrl(row) {
  if (row.slug === "home") return new URL("index.html", root).href;
  if (
    row.slug === row.data.source &&
    ["about", "programmes", "projects", "news", "contact"].includes(row.slug)
  )
    return new URL("html/" + row.slug + ".html", root).href;
  return new URL("p/?slug=" + encodeURIComponent(row.slug), root).href;
}
export async function jsonFile(path) {
  const res = await fetch(new URL(path, root));
  if (!res.ok) throw Error("Could not load " + path);
  return res.json();
}
let authClient;
let publicToken;
export async function auth() {
  if (!authClient) {
    const { createAuthClient } = await import("./vendor/neon-auth.js");
    authClient = createAuthClient(config.authUrl);
  }
  return authClient;
}
export async function staffToken() {
  const {data, error} = await (await auth()).getSession();
  if (error) throw Error(error.message || "Could not load your staff session.");
  if (!data?.user || !data.session?.token) throw Error("Sign in to access the staff dashboard.");
  return data.session.token;
}
export async function api(
  path,
  { method = "GET", body, staff = false, signal } = {},
) {
  const headers = {
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  if (staff) {
    headers.Authorization = "Bearer " + await staffToken();
  } else {
    if (!publicToken || publicToken.expires_at * 1000 <= Date.now() + 30000) {
      const tokenResponse = await fetch(config.authUrl + "/token/anonymous", {
        credentials: "omit",
        signal,
      });
      if (!tokenResponse.ok) throw Error("Public access token unavailable.");
      publicToken = await tokenResponse.json();
    }
    headers.Authorization = "Bearer " + publicToken.token;
  }
  const r = await fetch(config.dataApiUrl.replace(/\/$/, "") + "/" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    const error = Error(e.message || "Request failed (" + r.status + ")");
    error.code = e.code;
    throw error;
  }
  return r.status === 204 ? null : r.json();
}
export async function localState() {
  const saved = localStorage.getItem(localKey);
  return saved
    ? JSON.parse(saved)
    : {
        records: await jsonFile("admin/initial.json"),
        activity: [],
        staff: [],
        redirects: {},
      };
}
export function published(state) {
  const records = state.records
    .filter(
      (r) =>
        r.visible && (!r.publish_at || Date.parse(r.publish_at) <= Date.now()),
    )
    .map((r) =>
      r.kind === "pages"
        ? {
            ...r,
            data: {
              ...r.data,
              blocks: r.data.blocks.filter((b) => b.visible !== false),
            },
          }
        : r,
    );
  return { records, redirects: state.redirects };
}
export function ordered(rows, kind) {
  return rows
    .filter((r) => r.kind === kind)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}
