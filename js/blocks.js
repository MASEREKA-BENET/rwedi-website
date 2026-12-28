import { el, jsonFile, ordered, root, safeUrl } from "./cms.js";
let library;
export function templates() {
  return (library ??= jsonFile("js/templates.json"));
}
function link(label, url, cls) {
  const a = el("a", label, cls);
  const href = safeUrl(url);
  if (href) a.href = href;
  return a;
}
function photo(url, alt) {
  const img = el("img");
  const src = safeUrl(url, true);
  if (src) img.src = src;
  img.alt = alt || "";
  img.loading = "lazy";
  return img;
}
function text(parent, value) {
  for (const p of (value || "").split(/\n\s*\n/))
    if (p) parent.append(el("p", p));
}
export function renderArticle(row) {
  const article = el("article", null, "cms-article");
  const data = row.data;
  article.append(el("h1", row.title || "Untitled article"));
  if (data.summary) article.append(el("p", data.summary, "article-intro"));
  if (data.image) article.append(photo(data.image, data.alt));
  const parts = data.story ?? [{ type: "paragraph", body: data.body }];
  for (const part of parts) {
    if (part.type === "image" && part.image) {
      const figure = el("figure");
      figure.append(photo(part.image, part.alt));
      if (part.caption) figure.append(el("figcaption", part.caption));
      article.append(figure);
    } else if (part.type === "heading") article.append(el("h2", part.body));
    else if (part.type === "quote") article.append(el("blockquote", part.body));
    else if (part.type === "list") {
      const list = el("ul");
      for (const line of (part.body || "").split("\n").filter((s) => s.trim()))
        list.append(el("li", line));
      article.append(list);
    } else if (part.type === "paragraph") text(article, part.body);
  }
  return article;
}
function build(tree, values, defaults) {
  if (typeof tree === "string") return document.createTextNode(tree);
  if (!Array.isArray(tree))
    return document.createTextNode(values[tree.field] ?? defaults[tree.field]?.value ?? "");
  const [tag, attributes, children] = tree,
    node = el(tag);
  for (const [key, ref] of Object.entries(attributes)) {
    const v = ref && typeof ref === "object" ? values[ref.field] ?? defaults[ref.field]?.value : ref;
    if (key === "href" && v !== defaults[ref.field]?.value)
      node.dataset.pageLink = "true";
    if (tag === "img" && key === "src" && v !== defaults[ref.field]?.value)
      node.dataset.pageImage = "true";
    if (key === "src" || key === "href") {
      const url = safeUrl(v, key === "src");
      if (url) node.setAttribute(key, url);
    } else node.setAttribute(key, v ?? "");
  }
  for (const child of children) node.append(build(child, values, defaults));
  return node;
}
export const blockFields = {
  rich_text: ["body"],
  hero_simple: ["body", "image", "alt", "label", "url"],
  image: ["image", "alt", "body"],
  two_column: ["body", "image", "alt", "label", "url"],
  cta_banner: ["body", "label", "url"],
  embed: ["url"],
  gallery: ["items"],
  cards: ["items"],
  button_row: ["items"],
  faq: ["items"],
  stats: ["items"],
  contact_form: [],
  contact_info: [],
  spacer: [],
  divider: [],
};
const collectionTypes = [
  "programmes",
  "projects",
  "founders",
  "partners",
  "news",
  "slides",
];
function collectionRows(rows, kind) {
  const items = ordered(rows, kind);
  // Founder and team records remain CMS-managed but are not public profile cards.
  return kind === "founders"
    ? []
    : items;
}
export function fillProfileCards(grid, profiles) {
  if (!grid) return;
  const slots = [...grid.children];
  for (const [index, row] of profiles.entries()) {
    const card = el("article", null, "founder-card");
    const portrait = el("div", null, "founder-portrait");
    const copy = el("div", null, "founder-card-copy");
    if (row.data.image) portrait.append(photo(row.data.image, row.data.alt));
    copy.append(el("h2", row.title));
    if (row.data.role) copy.append(el("p", row.data.role));
    text(copy, row.data.body);
    card.append(portrait, copy);
    if (slots[index]) slots[index].replaceWith(card);
    else grid.append(card);
  }
}
function collectionCard(row) {
  const article = el("article", null, "info-panel");
  if (row.data.image) article.append(photo(row.data.image, row.data.alt));
  if (row.kind === "projects" && row.data.status)
    article.append(el("span", row.data.status, "status-label"));
  article.append(el("h3", row.kind === "slides" && row.data.headline || row.title));
  if (row.kind === "founders" && row.data.role) article.append(el("p", row.data.role));
  text(article, row.data.summary || row.data.body);
  if (row.kind === "news")
    article.append(
      link(
        "Read article",
        new URL("p/?article=" + encodeURIComponent(row.slug), root).href,
      ),
    );
  else if (row.data.url)
    article.append(link(row.data.label || row.title, row.data.url));
  return article;
}
export function renderBlock(b, rows, lib) {
  if (b.type === "template" && lib[b.template]) {
    const template = lib[b.template];
    const node = build(template.tree, b.values || [], template.fields);
    if (b.backgrounds)
      node.dataset.backgrounds = JSON.stringify(
        b.backgrounds
          .filter((item) => safeUrl(item.src, true))
          .map((item) => ({
            label: item.label || "Background",
            src: safeUrl(item.src, true),
          })),
      );
    syncCollections(node, rows);
    return node;
  }
  const section = el("section", null, "content-section"),
    inner = el("div", null, "content-inner");
  section.append(inner);
  if (b.type === "divider") {
    inner.append(el("hr"));
    return section;
  }
  if (b.type === "spacer") return section;
  if (b.title) inner.append(el("h2", b.title, "section-heading"));
  if (collectionTypes.includes(b.type)) {
    if (
      b.type === "news" &&
      !rows.some((r) => r.kind === "flags" && r.slug === "news")
    )
      return document.createDocumentFragment();
    const grid = el("div", null, "mission-grid");
    for (const r of collectionRows(rows, b.type)) grid.append(collectionCard(r));
    if (!grid.childElementCount) return document.createDocumentFragment();
    inner.append(grid);
    return section;
  }
  if (b.type === "contact_info" || b.type === "contact_form") {
    const settings = rows.find((r) => r.kind === "settings")?.data || {};
    if (b.type === "contact_info") {
      text(inner, settings.address);
      inner.append(link(settings.email, "mailto:" + settings.email));
    } else {
      const form = el("form", null, "contact-form");
      form.dataset.emailForm = "";
      for (const [key, title] of [
        ["name", "Name"],
        ["email", "Email address"],
        ["message", "Message"],
      ]) {
        const label = el("label", title),
          input = el(key === "message" ? "textarea" : "input");
        input.name = key;
        input.required = true;
        if (key === "email") input.type = "email";
        label.append(input);
        form.append(label);
      }
      form.append(el("button", "Open email draft", "button button-green"));
      inner.append(form);
    }
    return section;
  }
  if (b.type === "embed") {
    try {
      const u = new URL(b.url);
      if (
        u.protocol === "https:" &&
        u.hostname === "www.youtube-nocookie.com" &&
        /^\/embed\/[\w-]+$/.test(u.pathname)
      ) {
        const frame = el("iframe");
        frame.title = b.title || "Video";
        frame.setAttribute(
          "sandbox",
          "allow-scripts allow-same-origin allow-presentation",
        );
        frame.src = u.href;
        inner.append(frame);
      }
    } catch {}
    return section;
  }
  if (b.image) inner.append(photo(b.image, b.alt));
  text(inner, b.body);
  if (b.label && b.url)
    inner.append(link(b.label, b.url, "button button-green"));
  for (const item of b.items || []) {
    if (b.type === "faq") {
      const d = el("details");
      d.append(el("summary", item.title));
      text(d, item.body);
      inner.append(d);
    } else if (b.type === "button_row")
      inner.append(link(item.title, item.url, "button button-green"));
    else {
      const card = el("article", null, "info-panel");
      if (item.image) card.append(photo(item.image, item.alt));
      card.append(el("h3", item.title));
      text(card, item.body);
      inner.append(card);
    }
  }
  return section;
}
// Original collection layouts have several presentations (e.g. founder portraits and full biographies).
// Use the matching original card as the presentation for each seeded record.
function syncCollections(node, rows) {
  const groups = [
    ["slides", ".hero-slide"],
    ["programmes", ".programme-card"],
    ["programmes", ".programme-detail"],
    ["founders", ".founder-card"],
    ["founders", ".founder-miniatures img"],
    ["projects", ".feature-project"],
    ["projects", ".project-feature"],
  ];
  for (const [kind, selector] of groups) {
    const originals = [...node.querySelectorAll(selector)];
    if (!originals.length) continue;
    const parent = originals[0].parentElement,
      marker = document.createComment(kind);
    parent.insertBefore(marker, originals[0]);
    originals.forEach((n) => n.remove());
    for (const [index, r] of collectionRows(rows, kind).entries()) {
      const original = originals[r.data.templateIndex] || originals[0],
        card = original.cloneNode(true);
      const seed = r.data.original || {},
        d = r.data,
        custom = r.data.templateIndex == null;
      const img = card.matches("img") ? card : card.querySelector("img");
      if (
        img &&
        (custom || !img.dataset.pageImage) &&
        (custom || d.image !== seed.image || d.alt !== seed.alt)
      ) {
        const src = safeUrl(d.image, true);
        if (src) img.src = src;
        else img.removeAttribute("src");
        img.alt = d.alt || "";
      }
      const heading = card.querySelector("h2,h3");
      if (heading && (custom || r.title !== seed.title))
        heading.textContent = r.title;
      if ((custom || d.body !== seed.body) && card.querySelector("p")) {
        const ps = card.querySelectorAll("p");
        const host = ps[0].parentNode;
        const anchor = document.createComment("copy");
        host.insertBefore(anchor, ps[0]);
        ps.forEach((p) => p.remove());
        const fragment = document.createDocumentFragment();
        text(fragment, d.body);
        anchor.replaceWith(fragment);
      }
      if (d.status && d.status !== seed.status && card.querySelector(".status-label"))
        card.querySelector(".status-label").textContent = d.status;
      if (custom && kind === "projects") {
        if (selector === ".project-feature") card.id = r.slug;
        card.querySelector(".project-facts")?.remove();
        if (!d.status) card.querySelector(".status-label")?.remove();
        // A newly created project has no seed-specific contact action or facts.
        card.querySelector(".project-copy a,.feature-project-copy a")?.remove();
      }
      if (selector === ".feature-project" && custom) {
        const url = new URL("html/projects.html", root);
        url.hash = r.slug;
        card.querySelector(".feature-project-copy")?.append(link("View project details", url.href));
      }
      if (selector === ".programme-card" && (custom || !card.dataset.pageLink))
        card.href = new URL("html/programmes.html#" + r.slug, root).href;
      if (selector === ".programme-detail") card.id = r.slug;
      if (kind === "slides") {
        card.classList.toggle("is-active", index === 0);
        card.dataset.headline = d.headline || "";
        card.dataset.body = d.body || "";
        card.dataset.label = d.label || "";
        card.dataset.url = safeUrl(d.url);
      }
      marker.before(card);
    }
  }
}
