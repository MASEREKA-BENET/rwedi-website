import { config } from "./config.js";
import {
  api,
  el,
  localKey,
  localState,
  ordered,
  pageUrl,
  preview,
  profilePages,
  published,
  root,
  safeUrl,
} from "./cms.js";
import { fillProfileCards, renderArticle, renderBlock, templates } from "./blocks.js";

export async function loadContent() {
  const local = preview && localStorage.getItem(localKey);
  if (!config.dataApiUrl && !local) return;
  const [snapshot, lib] = await Promise.all([
    local
      ? localState().then(published)
      : api("rpc/cms_published", {
          method: "POST",
          body: {},
          signal: AbortSignal.timeout(3000),
        }),
    templates(),
  ]);
  const rows = snapshot.records,
    pages = ordered(rows, "pages"),
    params = new URLSearchParams(location.search);
  const filename = location.pathname.split("/").pop();
  const generic = location.pathname.startsWith(new URL("p/", root).pathname);
  const slug = generic
    ? params.get("slug")
    : !filename || filename === "index.html"
      ? "home"
      : filename.replace(/\.html$/, "");
  const page = pages.find((r) => r.slug === slug),
    article = generic && params.get("article");
  const main = document.querySelector("main"),
    settings = rows.find((r) => r.kind === "settings")?.data || {};
  if (!page && !article && snapshot.redirects?.[slug]) {
    const next = pages.find((r) => r.slug === snapshot.redirects[slug]);
    if (next) {
      location.replace(pageUrl(next) + location.hash);
      return;
    }
  }
  const story =
    article &&
    rows.some((r) => r.kind === "flags" && r.slug === "news") &&
    rows.find((r) => r.kind === "news" && r.slug === article);
  if (story) {
    main.replaceChildren(renderArticle(story));
  } else if (main.hasAttribute("data-about-topic") && Object.hasOwn(profilePages, slug)) {
    fillProfileCards(main.querySelector(".founder-grid"),
      ordered(rows, "founders").filter(row => row.data.profilePage === slug));
  } else if (page) {
    const fragment = document.createDocumentFragment();
    for (const block of page.data.blocks || [])
      if (block.visible !== false)
        fragment.append(renderBlock(block, rows, lib));
    main.replaceChildren(fragment);
  } else if (!main.hasAttribute("data-about-topic")) {
    main.replaceChildren(el("h1", "Page unavailable", "section-heading"));
  }
  const staticTopic = main.hasAttribute("data-about-topic");
  document.title =
    story?.title || page?.data.meta_title || page?.title || (staticTopic ? document.title : "Page unavailable");
  const desc = story?.data?.summary || page?.data.description ||
    (staticTopic ? document.querySelector("meta[name=description]")?.content : "") || "";
  document
    .querySelector("meta[name=description]")
    ?.setAttribute("content", desc);
  for (const [prop, value] of Object.entries({
    "og:title": document.title,
    "og:description": desc,
    "og:image": safeUrl(page?.data.og_image || story?.data?.image, true),
  })) {
    if (!value) continue;
    const meta = el("meta");
    meta.setAttribute("property", prop);
    meta.content = value;
    document.head.append(meta);
  }
  return () => {
    const fill = (s, v) => {
      if (v != null)
        document.querySelectorAll(s).forEach((n) => (n.textContent = v));
    };
    fill(".brand-name,.footer-brand span", settings.name);
    fill(".footer-location", settings.address);
    fill(".footer-bottom > span:last-child", settings.footer);
    if (/^[1-9][0-9]{3}$/.test(settings.footer_year))
      fill("[data-current-year]", settings.footer_year);
    if (settings.logo)
      document
        .querySelectorAll(".brand img,.footer-brand img")
        .forEach((n) => {
          const src = safeUrl(settings.logo, true);
          if (src) n.src = src;
        });
    const icon = document.querySelector('link[rel="icon"]');
    if (icon && safeUrl(settings.logo, true)) {
      icon.href = safeUrl(settings.logo, true);
      icon.removeAttribute("type");
    }
    const hours = document.querySelector(".footer-hours");
    if (hours && settings.hours) {
      hours.querySelectorAll("p").forEach((p) => p.remove());
      for (const line of settings.hours.split("\n"))
        hours.append(el("p", line));
    }
    if (settings.email) {
      document.body.dataset.contactEmail = settings.email;
      document.querySelectorAll('a[href^="mailto:"]').forEach((n) => {
        n.href = "mailto:" + settings.email;
        n.textContent = settings.email;
      });
    }
    if (settings.phone)
      document.querySelectorAll('a[href^="tel:"]').forEach((n) => {
        n.href =
          "tel:" +
          (settings.phone.startsWith("0")
            ? "+256" + settings.phone.slice(1)
            : settings.phone
          ).replace(/\s/g, "");
        n.textContent = settings.phone;
      });
    document.querySelectorAll('a[href^="https://wa.me/"]').forEach((n) => {
      n.hidden = !rows.some((r) => r.kind === "flags" && r.slug === "whatsapp");
      if (settings.whatsapp)
        n.href = "https://wa.me/" + settings.whatsapp.replace(/\D/g, "");
    });
    const nav = document.querySelector(".site-nav"),
      footer = document.querySelector(".footer-nav");
    const pathSlug = (href) => {
      const u = new URL(href);
      if (u.origin !== root.origin || !u.pathname.startsWith(root.pathname))
        return null;
      return u.pathname
        .split("/")
        .pop()
        .replace(/\.html$/, "")
        .replace(/^index$/, "home");
    };
    // Retain the original dropdowns for existing pages while following CMS order and visibility.
    const original = [...nav.children];
    nav.replaceChildren();
    footer.replaceChildren();
    function add(parent, title, url, cls) {
      const a = el("a", title, cls);
      const href = safeUrl(url);
      if (!href) return;
      a.href = href;
      parent.append(a);
    }
    for (const p of pages.filter((r) => r.data.nav)) {
      const current = original.find((n) => {
        const a = n.querySelector("a");
        return a && !a.hash && pathSlug(a.href) === (p.data.source || p.slug);
      });
      if (current) {
        const a = current.querySelector("a");
        a.href = pageUrl(p);
        a.firstChild.textContent = p.title;
        nav.append(current);
      } else add(nav, p.title, pageUrl(p), "nav-link");
      add(footer, p.title, pageUrl(p));
    }
    for (const r of ordered(rows, "navigation")) {
      const href = safeUrl(r.data.url);
      if (!href) continue;
      const target = pathSlug(href);
      if (
        target &&
        ["home", "about", "projects", "programmes", "news", "contact"].includes(
          target,
        ) &&
        !pages.some((p) => p.slug === target)
      )
        continue;
      const n = original.find(
        (n) => n.querySelector("a")?.hash && n.querySelector("a").href === href,
      );
      if (n && r.data.location !== "footer") {
        const a = n.querySelector("a");
        a.firstChild.textContent = r.title;
        nav.append(n);
      } else
        add(
          r.data.location === "footer" ? footer : nav,
          r.title,
          href,
          "nav-link",
        );
    }
  };
}
