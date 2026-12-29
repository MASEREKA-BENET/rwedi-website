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
import { siteImages } from "./site-images.js";

function illustration(src, className) {
  const img = el("img", null, className);
  img.src = new URL(src, root).href;
  img.alt = "";
  img.loading = "lazy";
  return img;
}

function decorateTemplate(section, block) {
  const intro = section.querySelector(".intro-layout");
  if (intro) intro.prepend(illustration(siteImages.whoWeAre, "intro-photo"));
  if (block.template === "about-1")
    section.querySelector(".content-inner")?.append(illustration(siteImages.whoWeAre, "intro-photo"));
  if (block.template === "news-0" && !block.backgrounds) {
    section.classList.add("stories-hero");
    section.prepend(illustration(siteImages.stories, "page-hero-inline-image"));
  }
  const hero = section.querySelector(".hero-slideshow");
  if (hero && !hero.querySelector(".hero-slide"))
    hero.style.background = `center / cover url("${new URL(siteImages.hero, root)}")`;
  for (const img of section.querySelectorAll(".hero-slide img:not([src])")) {
    img.src = new URL(siteImages.hero, root).href;
    img.alt = "";
  }

  for (const card of section.querySelectorAll(".programme-card,.programme-detail")) {
    const slug = card.id || card.hash?.slice(1);
    const fallback = ["youth", "education"].includes(slug) ? siteImages.youth
      : ["agriculture", "environment"].includes(slug) ? siteImages.climate : siteImages.community;
    const img = card.querySelector("img");
    if (img && !img.hasAttribute("src")) {
      img.src = new URL(fallback, root).href;
      img.alt = "";
    }
    if (card.matches(".programme-card")) {
      card.classList.add("focus-card");
      const heading = card.querySelector("h3");
      if (heading) {
        const copy = el("div", null, "focus-card-copy");
        heading.replaceWith(copy);
        copy.append(heading);
      }
    }
    if (card.matches(".programme-detail")) {
      const head = card.querySelector(".programme-detail-head");
      const details = el("details", null, "programme-accordion");
      const summary = el("summary", "Programme details");
      details.append(summary);
      for (const child of [...card.children]) if (child !== head) details.append(child);
      card.append(details);
      details.open = location.hash === "#" + card.id;
    }
  }
  for (const img of section.querySelectorAll(".project-feature img:not([src]),.feature-project img:not([src])")) {
    img.src = new URL(siteImages.project, root).href;
    img.alt = "";
  }
}

function homeSections(fragment, fallback, page, rows, pages, lib, settings) {
  const mission = fragment.querySelector(".mission-section .mission-grid");
  const values = fallback.querySelector(".mission-grid article:last-child");
  if (values && mission) {
    const panel = values.cloneNode(true);
    panel.classList.add("core-values-card");
    mission.append(panel);
  }

  const partners = fragment.querySelector(".partners-layout");
  if (partners) {
    const copy = el("div");
    copy.append(...partners.children);
    partners.replaceChildren(illustration(siteImages.partnerships, "partnerships-photo"), copy);
    if (!page.data.blocks.some(b => b.type === "partners"))
      copy.append(renderBlock({type: "partners"}, rows, lib));
  }
  const focus = fragment.querySelector(".focus-layout");
  if (focus) {
    focus.closest("section").classList.add("impact-section");
    const copy = el("div");
    copy.append(...focus.children);
    const outcomes = fallback.querySelector(".impact-list");
    if (outcomes) copy.append(outcomes.cloneNode(true));
    focus.replaceChildren(copy, illustration(siteImages.community, "intro-photo"));
  }

  const archive = pages.find(p => p.slug === "news" || p.data.source === "news");
  if (!page.data.blocks.some(b => b.type === "news") && archive &&
      rows.some(r => r.kind === "flags" && r.slug === "news")) {
    const stories = fallback.querySelector(".stories-section")?.cloneNode(true);
    if (stories) {
      stories.querySelector(".text-link").href = pageUrl(archive);
      const list = stories.querySelector(".stories-list");
      const news = ordered(rows, "news").slice(0, 3);
      if (news.length) list.replaceChildren();
      for (const row of news) {
        const card = el("article", null, "story-card");
        const link = el("a", row.title);
        link.href = new URL("p/?article=" + encodeURIComponent(row.slug), root).href;
        card.append(link);
        if (row.data.summary) card.append(el("p", row.data.summary));
        list.append(card);
      }
      fragment.append(stories);
    }
  }
  const resources = fallback.querySelector(".resources-section");
  if (resources) {
    const profileLink = resources.querySelector(".resource-card a");
    const documentUrl = safeUrl(settings.profile_pdf_url, true);
    if (documentUrl) profileLink.href = documentUrl;
    fragment.append(resources);
  }
  // Keep the visitor's input and any pending submission during CMS loading.
  const newsletter = fallback.querySelector(".newsletter-section");
  if (newsletter) fragment.append(newsletter);
}

function storyArchive(block, rows) {
  const stories = ordered(rows, "news");
  const section = el("section", null, "content-section stories-archive");
  const inner = el("div", null, "content-inner");
  if (block.title) inner.append(el("h2", block.title, "section-heading"));
  if (stories.length) {
    const controls = el("div", null, "story-filters");
    const search = el("input");
    search.type = "search"; search.placeholder = "Search stories"; search.setAttribute("aria-label", "Search stories");
    const category = el("select"); category.setAttribute("aria-label", "Filter stories by category");
    category.append(new Option("All categories", "all"));
    const categories = [...new Set(stories.map((row) => row.data.category || "News and updates"))];
    for (const value of categories) category.append(new Option(value, value));
    controls.append(search, category);
    const grid = el("div", null, "story-archive-grid");
    const cards = stories.map((row) => {
      const card = el("article", null, "story-archive-card");
      card.dataset.searchText = (row.title + " " + (row.data.summary || "")).toLowerCase();
      card.dataset.category = row.data.category || "News and updates";
      const src = safeUrl(row.data.image, true);
      if (src) {
        const img = illustration(src);
        img.alt = row.data.alt || "";
        card.append(img);
      }
      card.append(el("p", card.dataset.category, "story-category"), el("h3", row.title));
      if (row.data.summary) card.append(el("p", row.data.summary));
      const link = el("a", "Read More →");
      link.href = new URL("p/?article=" + encodeURIComponent(row.slug), root).href;
      card.append(link);
      return card;
    });
    for (const card of cards) grid.append(card);
    const filter = () => {
      const query = search.value.trim().toLowerCase();
      for (const card of cards) card.hidden = !card.dataset.searchText.includes(query) || (category.value !== "all" && card.dataset.category !== category.value);
    };
    search.addEventListener("input", filter);
    category.addEventListener("change", filter);
    inner.append(controls, grid);
  } else inner.append(el("p", "RAANET stories and updates will appear here when they are published.", "empty-state"));
  section.append(inner);
  return section;
}

export async function loadContent() {
  const local = preview && localStorage.getItem(localKey);
  if (!config.dataApiUrl && !local) return;
  const [snapshot, lib] = await Promise.all([
    local
      ? localState().then(published)
      : api("rpc/cms_published", {
          method: "POST",
          body: {},
          // Both the anonymous token and snapshot use this deadline.
          signal: AbortSignal.timeout(12000),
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
  if (["our-founders", "our-team"].includes(slug)) {
    location.replace(new URL("html/about.html", root).href);
    return;
  }
  const page = pages.find((r) => r.slug === slug),
    article = generic && params.get("article");
  const main = document.querySelector("main"),
    settings = rows.find((r) => r.kind === "settings")?.data || {};
  if (generic && page?.slug === "home" && !article) {
    location.replace(pageUrl(page) + location.hash);
    return;
  }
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
  } else if (!page && main.hasAttribute("data-about-topic") && Object.hasOwn(profilePages, slug)) {
    fillProfileCards(main.querySelector(".founder-grid"),
      ordered(rows, "founders").filter(row => row.data.profilePage === slug));
  } else if (page && !article) {
    const fragment = document.createDocumentFragment();
    const blocks = page.data.blocks || [];
    for (const block of blocks) {
      if (block.visible === false) continue;
      if (block.type === "news" && page.data.source === "news" &&
          rows.some(r => r.kind === "flags" && r.slug === "news")) {
        fragment.append(storyArchive(block, rows));
        continue;
      }
      const section = renderBlock(block, rows, lib);
      if (block.type === "template" && lib[block.template]) decorateTemplate(section, block);
      fragment.append(section);
    }
    if (page.slug === "home" && blocks.some(b => b.visible !== false && b.template?.startsWith("home-")))
      homeSections(fragment, main, page, rows, pages, lib, settings);
    main.replaceChildren(fragment);
  } else if (main.hasAttribute("data-about-topic") && slug === "our-networks") {
    main.append(renderBlock({ type: "partners", title: "Our partners" }, rows, lib));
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
    const meta = document.head.querySelector(`meta[property="${prop}"]`) || el("meta");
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
      document.querySelectorAll('.footer-contact a[href^="mailto:"],.contact-details a[href^="mailto:"]').forEach((n) => {
        n.href = "mailto:" + settings.email;
        n.textContent = settings.email;
      });
    }
    if (settings.phone)
      document.querySelectorAll('.footer-contact a[href^="tel:"],.contact-details a[href^="tel:"]').forEach((n) => {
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
    for (const p of pages.filter((r) => r.data.nav && !["our-founders", "our-team"].includes(r.slug))) {
      const current = original.find((n) => {
        const a = n.querySelector("a");
        return a && !a.hash && pathSlug(a.href) === p.slug;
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
      const url = new URL(href);
      const target = pathSlug(href) || (
        url.origin === root.origin && url.pathname.startsWith(new URL("p/", root).pathname)
          ? url.searchParams.get("slug")
          : null
      );
      if (["our-founders", "our-team"].includes(target) || /^(our\s+)?(founders|team)$/i.test(r.title.trim())) continue;
      if (
        target &&
        ["home", "about", "projects", "programmes", "news", "contact"].includes(
          target,
        ) &&
        !pages.some((p) => p.slug === target)
      )
        continue;
      const aboutDropdown = nav.querySelector('.has-dropdown .nav-dropdown');
      if (r.slug === "partners" && r.data.location !== "footer" && aboutDropdown) {
        add(aboutDropdown, r.title, href);
        continue;
      }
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
          r.slug === "support" ? "nav-link nav-cta" : "nav-link",
        );
    }
    if (pages.some(p => p.slug === "home" && p.data.blocks.some(b => b.template?.startsWith("home-"))) &&
        ![...nav.querySelectorAll("a")].some(a => a.hash === "#resources"))
      add(nav, "Resources", new URL("index.html#resources", root).href, "nav-link");
  };
}
