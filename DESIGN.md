# DESIGN.md: RAANET Website Management System

> **Audience:** AI coding agents (Codex, Claude Code, etc.) and human contributors.
> **Status:** Living document. Read the "Agent Operating Rules" section first, and keep this file up to date as you work (see "Maintaining This Document").
> **Owner:** Masereka Benet
> **Live site:** https://masereka-benet.github.io/rwedi-website/

---

## 1. Goal

Turn the static RAANET (Rural Advancement Africa Network, Kasese District, Uganda) website into a **fully manageable site**. Authorised staff must be able to log in to an admin dashboard and change anything on the public site without touching code:

- **Whole pages:** create new pages; edit, rename, re-URL, reorder, hide or delete any page, including the existing ones (Home, About, Programmes, Projects, Contact)
- **Page content as blocks:** add, remove, reorder, hide and edit blocks on any page (text, images, galleries, cards, buttons, forms, embeds, collections)
- Hero slideshow images, headlines, subtext and buttons
- Site name, logo, contact details, working hours, WhatsApp number, footer text
- Programme areas, founders, projects and partners (add, edit, delete, reorder)
- **News and updates** (add, edit, delete, publish, unpublish, schedule)
- **Show or hide** any block, page, menu item or feature
- Upload and replace images
- Manage admin users and roles

The public site must stay fast, accessible and mobile-friendly. It must **keep working even if the backend is down**.

---

## 2. Current State (verify by auditing the repo first)

The repository contains six static public pages and an optional build pipeline. Render builds with Yarn and publishes `dist/`; Vercel also selects `dist/`. The local Express server serves that build. The listed GitHub Pages URL is the intended public origin; deployment of this checkpoint has not been verified.

```
/index.html
/html/about.html  /html/programmes.html  /html/projects.html  /html/news.html  /html/contact.html
/assets/...   (logo, hero images, programme images, founder photos, etc.)
/css/...  /js/...   (confirm actual structure)
```

Known content on the home page (confirm against the real HTML):

| Section | Content |
|---|---|
| Header | Logo, site name "Rural Advancement Africa Network (RAANET)", menu |
| Hero | Slideshow of 5 images (farmers planting, agriculture, youth, education, environment), headline "Together for a prosperous community", subtext, 2 buttons |
| Who we are | Intro text, link to About |
| Our purpose | Mission and Vision cards |
| Programme areas | 4 cards: Agriculture and Food Security; Youth Empowerment and Entrepreneurship; Education and Human Development; Environment and Community Resilience |
| Featured project | Kithoma Youth-Led Climate-Smart Farming Pilot (image, text, link) |
| Our commitment | Target groups text |
| Founders | 3 founder photos, link to About |
| Partnerships | Text and link to Contact |
| CTA | "Be part of community-led development" |
| Footer | Email, phone, working hours (Mon-Fri 8:00am-5:00pm, weekend closed), links, WhatsApp |

**Do not assume. Audit first** (Phase 0) and record real findings in Section 14.

---

## 3. Architecture

```
┌─────────────────────────┐         ┌──────────────────────────────┐
│ Public site             │  read   │ Neon Data API (PostgREST-ish)│
│ GitHub Pages (static)   │────────►│  - RLS: anon = visible rows  │──► Neon Postgres
│ index.html, /html/*.html│         │    only                      │
│ + content-loader JS     │         └──────────────────────────────┘
│ + static fallback HTML  │
└─────────────────────────┘
┌─────────────────────────┐  login  ┌──────────────────────────────┐
│ Admin dashboard         │────────►│ Neon Auth (Managed Better    │
│ /admin/ (static SPA)    │         │ Auth): email+password, roles │
│                         │  CRUD   ├──────────────────────────────┤
│                         │────────►│ Data API (RLS: admin/editor) │
│                         │ upload  ├──────────────────────────────┤
│                         │────────►│ Neon Function: signed upload │──► Neon Object Storage
└─────────────────────────┘         └──────────────────────────────┘
```

### Stack decisions

| Concern | Choice | Notes |
|---|---|---|
| Hosting (public + admin UI) | GitHub Pages | Static only. No server code and no secrets in the repo |
| Database | Neon Postgres | Source of truth for all content |
| Auth | Neon Auth (Managed Better Auth) | Email and password, roles via user role |
| API | Neon Data API with Row-Level Security | Browser talks to it with the user's auth token |
| Files | Neon Object Storage (S3-compatible) | Database stores URLs and keys only |
| Server logic | Neon Functions | Only where the browser cannot be trusted (signed uploads, any privileged action) |
| Frontend | Vanilla HTML/CSS/JS (ES modules) | Match the existing site. No framework unless the owner approves one |
| Admin UI | Single-page app under `/admin/` | Vanilla JS or a tiny lib. Keep it dependency-light |

> **Verify before implementing.** Neon's backend products (Auth, Data API, Object Storage, Functions) are recent. Before writing code, read the current docs (start at `https://neon.com/docs/llms.txt`) and confirm: how Auth roles map into Postgres roles or JWT claims for RLS, how the Data API is enabled and called from the browser (`@neondatabase/neon-js`), how signed or presigned uploads work, whether buckets can serve public files, and free-plan limits. **If the docs contradict this file, the docs win. Update this file** and log the change in Section 15.

---

## 4. Non-Negotiable Principles

1. **Public site must degrade gracefully.** Keep static fallback content in the HTML. If the API fails or times out (about 3 seconds), the page still shows meaningful content.
2. **No secrets in the repo or the browser.** Only public identifiers (project URL, publishable keys, bucket public URL) may be client-side. Database connection strings and service credentials never are. Use `.env` locally (gitignored) and Neon/hosting secrets for deployed functions.
3. **Security lives in the database (RLS) and server-side functions, never in front-end checks.** Hiding a button is not authorisation.
4. **Least privilege.** Anonymous visitors: read only visible or published rows. Editors: manage content. Admins: also manage settings, users and visibility of core sections.
5. **Sanitise everything.** News and rich text must be sanitised before rendering (no raw `innerHTML` of untrusted strings). Prefer plain text or Markdown with a safe renderer.
6. **Mobile-first, low-bandwidth.** Users are in rural Uganda. Lazy-load images, compress uploads client-side, keep JS small, avoid heavy libraries.
7. **Accessibility.** Semantic HTML, alt text for every image (required field in the admin), keyboard navigable, sufficient contrast.
8. **Never break the existing design.** Reuse existing CSS classes and layout. Visual changes need owner approval.
9. **Small, reversible steps.** One feature per commit/PR. Run the checks in Section 12 before finishing.

---

## 5. Data Model

Use migrations (`/db/migrations/NNN_name.sql`), never ad-hoc changes. Every table has `id uuid primary key default gen_random_uuid()`, `created_at`, `updated_at` (trigger-maintained). Content tables have `visible boolean default true` and `sort_order int default 0`.

### Tables

**`site_settings`** (single row, or key/value)
`site_name, tagline, logo_url, email, phone, whatsapp, address, working_hours (jsonb), footer_text, social_links (jsonb), meta_description`

**`pages`** (every page on the site, including the existing six)
`slug (unique), title, nav_label, meta_title, meta_description, og_image_url, template (default|landing|blank), status (draft|published), visible, show_in_nav, parent_id (nullable), is_system boolean, publish_at, sort_order`
- `is_system = true` for `home` (and optionally the original four pages): these can be edited and hidden but not deleted, and the home slug cannot change.
- Slugs: lowercase letters, digits, hyphens; unique; reserved words rejected (`admin`, `assets`, `api`, `js`, `css`, `db`, `p`).
- Changing a slug creates a row in `redirects` (below) so old links keep working.

**`page_blocks`** (the content of every page)
`page_id, type, data jsonb, visible, sort_order`
- `type` is one of the block types in Section 5A. `data` is validated against that type's schema (client side, and in the database where practical).

**`redirects`**
`from_path (unique), to_path, created_at`

**`hero_slides`**
`image_url, image_alt, headline, subtext, button1_label, button1_url, button2_label, button2_url, visible, sort_order`

**`programmes`**
`slug, title, summary, body, image_url, image_alt, visible, sort_order`

**`projects`**
`slug, title, status (proposed|active|completed), summary, body, image_url, image_alt, featured boolean, visible, sort_order`

**`founders`**
`name, role, bio, photo_url, photo_alt, visible, sort_order`

**`partners`** (optional)
`name, logo_url, url, visible, sort_order`

**`news`**
`slug, title, summary, body, cover_url, cover_alt, published boolean, publish_at timestamptz, author_id, tags text[]`
Public sees rows where `published = true AND publish_at <= now()`.

**`nav_items`**
`label, url, location (header|footer), visible, sort_order`

**`feature_flags`**
`key text unique, enabled boolean, description` (e.g. `news_section`, `whatsapp_button`, `donate_button`)

**`messages`** (optional, Phase 5: contact/partnership form submissions)
`name, email, phone, subject, message, type (contact|partner|volunteer), handled boolean`
Anonymous: INSERT only (rate-limited or validated). Admin/editor: read and update.

**`audit_log`**
`user_id, action, table_name, row_id, diff jsonb, created_at`, written by triggers.

### Row-Level Security (required on every table)

- `anon`: `SELECT` only where `visible = true` (and `published` rules for news). No writes (except `messages` INSERT if built).
- `editor`: `INSERT/UPDATE/DELETE` on content tables (news, programmes, projects, founders, partners, hero_slides).
- `admin`: everything, including `site_settings`, `sections`, `feature_flags`, `nav_items`, user roles and `audit_log` read.
- Write policies and tests for each. A table without RLS enabled is a **bug**.

Seed migration: import all current hard-coded content so the site looks identical after the switch.

---

## 5A. Page and Block System

Goal: **every page is data**, so staff can change or add anything from the dashboard without code. Each page is an ordered list of blocks. Structured collections (programmes, projects, founders, news, partners, hero slides) keep their own tables and are shown on pages through collection blocks.

### Block types (initial set)

| Type | Purpose | Key fields (in `data`) |
|---|---|---|
| `hero_slider` | Full-width slideshow | uses `hero_slides` rows (optional `slider_key`), overlay, autoplay |
| `hero_simple` | Page header with one image | eyebrow, heading, subtext, image, buttons |
| `rich_text` | Headings and paragraphs | Markdown (sanitised), alignment |
| `image` | Single image | url, alt, caption, link |
| `gallery` | Image grid or carousel | items[{url, alt, caption}], columns |
| `cards` | Icon/image cards (mission, vision, commitments) | items[{title, text, image, link}], columns |
| `two_column` | Text plus image side by side | eyebrow, title, text, image, side, buttons |
| `cta_banner` | Call to action | heading, text, button |
| `button_row` | One or more buttons | items[{label, url, style}] |
| `programmes_grid` | Collection block | which programmes, layout |
| `projects_featured` / `projects_list` | Collection block | featured only or all, layout |
| `founders_row` | Collection block | layout |
| `partners_logos` | Collection block | layout |
| `news_latest` / `news_list` | Collection block | count, tag filter |
| `contact_info` | Pulls from `site_settings` | which items to show |
| `contact_form` | Posts to `messages` (Phase 5) | form type, success text |
| `faq` | Accordion | items[{q, a}] |
| `stats` | Numbers/counters | items[{value, label}] |
| `embed` | Map, video, external widget | **admin only**, allow-listed domains, sandboxed iframe |
| `spacer` / `divider` | Layout | height or style |

### Rules
1. Each block type lives in `/js/blocks/<type>.js` exporting: `schema` (fields, types, required, limits), `render(data, ctx)` (returns DOM/HTML using **existing CSS classes**), and `defaults`.
2. The admin builds its edit form **from the schema**, so adding a block type does not need a custom form.
3. Public renderer and admin preview use the same `render` function, so the preview matches the live site.
4. Every text field is escaped or sanitised; every URL validated (`https:`, `mailto:`, `tel:`, or a site-relative path).
5. Images require `alt` (admin warns when missing).
6. Existing pages are migrated into blocks in the seed migration (Phase 1) so the site looks identical after the switch.
7. A page with zero visible blocks still renders header and footer, and does not error.

### Adding a block type (agents follow this checklist)
1. Create `/js/blocks/<type>.js` (schema, render, defaults).
2. Register it in `/js/blocks/index.js`.
3. Reuse existing CSS classes. If new CSS is needed, add a scoped class and tell the owner.
4. Add it to the table above and note it in Section 15.
5. Test: renders with defaults, with empty fields, with hostile input (`<script>`), and on a 360px screen.

### URLs and routing (GitHub Pages is static)
- **Existing pages keep working at their current URLs.** `index.html` and `/html/*.html` stay as thin shells that load their page by slug, with the original static content kept as fallback.
- **New pages** are served by one generic shell at `/p/index.html`, with the slug passed as `/p/?slug=my-page` (works everywhere on GitHub Pages).
- Nicer URLs (`/my-page`) via a `404.html` fallback are possible, but GitHub Pages returns HTTP 404 for those, which is bad for search engines. Do not adopt it without owner approval.
- **SEO caveat:** client-rendered pages are indexed less reliably than static HTML. The recommended fix is **static export** (Phase 7, owner decision): a Neon Function triggers a GitHub Action on publish that regenerates static HTML for all published pages and commits it. Until then set a unique `<title>`, meta description and Open Graph tags from the `pages` row on load, and keep the main pages' static fallbacks.
- Navigation (header and footer) is generated from `pages` (`show_in_nav`, `nav_order`, `parent_id`) plus any custom `nav_items` (external links). Hidden or draft pages are never listed and show a friendly "page unavailable" view to the public.

---

## 6. Public Site: Content Loader

- Add `/js/content.js` (ES module). On load: fetch needed content (settings, sections, slides, etc.) in as few requests as possible, render into elements marked with data attributes.
- Pages and their blocks are rendered by the block renderer (Section 5A). The `data-*` markup below is used for site-wide items (settings, nav, footer, feature flags) and for static fallbacks.
- Markup convention:
  - `data-content="settings.site_name"` for text
  - `data-content-img="hero_slides"` for repeaters, with a `<template>` child
  - `data-section="home.founders"` wrapper, hidden when `visible = false`
  - `data-flag="whatsapp_button"` wrapper, hidden when the flag is off
- **Keep the original static HTML as the fallback.** The loader replaces content only after a successful fetch. Avoid layout flash: do not blank content while loading.
- Cache the last good response in `sessionStorage` (short TTL) for speed and resilience.
- News: add a news list (home teaser, full `/html/news.html`) and a single-article view (`/html/news-article.html?slug=...`). Each needs a proper title and meta description.
- Escape or sanitise all rendered text. Validate URLs (`https:`, `mailto:`, `tel:` only).

---

## 7. Admin Dashboard (`/admin/`)

Static SPA, same repo. Not linked from the public menu. Add `<meta name="robots" content="noindex">`.

### Screens

1. **Login** (email and password, forgot password flow if Neon Auth supports it)
2. **Overview** (counts, recent changes, quick links, "View site")
3. **Site settings** (name, logo, contact, hours, social, footer)
4. **Hero slides** (list, drag-reorder, edit, upload image, toggle visible)
5. **Pages** (list of all pages; create, duplicate, rename, change slug with automatic redirect, SEO fields, show/hide in menu, draft/publish/schedule, delete non-system pages) with a **block editor**: add a block from a picker, edit it in a form generated from its schema, drag to reorder, toggle visibility, duplicate or delete blocks, undo, and a live preview using the real renderer at mobile and desktop widths
6. **Programmes / Projects / Founders / Partners** (CRUD, reorder, image upload)
7. **News** (list with filters, editor with cover image, publish/unpublish/schedule, preview)
8. **Navigation and feature flags** (reorder menu, nested items, external links, footer links; toggle features)
9. **Media library** (browse, upload, copy URL, delete unused)
10. **Users** (admin only: invite or create, set role, disable)
11. **Messages** (Phase 5)
12. **Activity log** (admin only)

### UX requirements

- Works well on a phone. Large touch targets and no horizontal scroll.
- Client-side image compression and resize before upload (for example max 1600px wide, WebP or JPEG about 80%).
- Required `alt` text on images. Warn on missing.
- Unsaved-changes warning, clear success and error messages, confirm before delete.
- Optimistic UI is optional. Correctness first.
- Role-aware UI (hide admin-only screens from editors), but **RLS is the real gate**.
- Loading and empty states for every list.

---

## 8. Image / File Handling

- Upload flow: browser requests a signed upload from a **Neon Function** (function verifies the user's auth token and role) → uploads directly to Object Storage → saves the resulting URL in the content row.
- Validate type (jpeg/png/webp/svg-sanitised only), size limit (for example 5 MB, after compression), and generate unique keys (`uploads/{yyyy}/{mm}/{uuid}.{ext}`).
- Never trust client-provided filenames or MIME types.
- Orphaned files: provide a cleanup tool in the media library (admin only).
- Keep existing `/assets/*` images working. Seed rows may point to them. The admin may later replace them with uploads.

---

## 9. Auth & Roles

- Roles: `admin`, `editor` (and implicit `anon`).
- First admin is created via CLI or console, never via a public signup page. **Disable public sign-up.**
- Session handling via Neon Auth client. Handle expiry by redirecting to login.
- Add rate limiting or lockout if available. Enforce strong passwords.
- Document the "how to add an admin" and "how to reset access" procedures in `/docs/RUNBOOK.md`.

---

## 10. Repo Layout (target)

```
/
├─ index.html, /html/*.html        public pages
├─ /admin/                         admin SPA (index.html, admin.js, admin.css, /views)
├─ /js/                            content.js, api.js (shared client), utils.js
│   └─ blocks/                     one file per block type + index.js registry
├─ /p/index.html                   generic shell for pages created in the dashboard
├─ /css/
├─ /assets/                        legacy/static images
├─ /db/
│   ├─ migrations/                 numbered SQL
│   ├─ seed/                       seed from current static content
│   └─ policies/                   RLS notes/tests
├─ /functions/                     Neon Functions (upload signing, etc.)
├─ /docs/                          RUNBOOK.md, CONTENT-GUIDE.md, TESTING.md
├─ .env.example                    names only, no values
├─ .gitignore
└─ DESIGN.md                       this file
```

Adjust to match the real repo. Record deviations in Section 14.

---

## 11. Implementation Plan

Work in order. Each phase ends with its acceptance checks passing, an updated DESIGN.md, and a commit.

### Phase 0: Audit and setup
- [ ] Inventory every page, section, image, link, form and script. Record in Section 14.
- [ ] Confirm hosting, branch used for Pages, and any existing build steps.
- [ ] Read current Neon docs (Section 3 note). Record confirmed facts and API shapes in Section 14.
- [ ] Add `.gitignore`, `.env.example`, `/docs` skeleton.
- **Accept:** audit table complete; no code behaviour changed.

### Phase 1: Database and content seed
- [ ] Write migrations for all tables, triggers (`updated_at`, audit), RLS policies.
- [ ] Seed script reproducing today's content exactly, including all six existing pages expressed as `pages` and `page_blocks` rows (Section 5A).
- [ ] RLS tests: anon cannot write, anon cannot see hidden or unpublished rows, editor and admin permissions as specified.
- **Accept:** policy tests pass; seeded data matches the live site.

### Phase 2: Public content loader
- [ ] `api.js` shared client with timeout, error handling and caching.
- [ ] Add `data-*` attributes for site-wide items (settings, nav, footer, flags) without changing visuals.
- [ ] Build the block renderer and the block types needed to reproduce Home, About, Programmes, Projects and Contact exactly (Section 5A). Existing HTML stays as fallback inside each shell.
- [ ] `content.js` renders settings, nav, flags, and every page via the block renderer.
- [ ] Verify fallback works with the network blocked.
- **Accept:** all six existing pages look identical; editing a block or row in the database changes the site; a test page created directly in the database renders at `/p/?slug=...`; offline/blocked API still shows static content.

### Phase 3: Auth and admin shell
- [ ] Enable Neon Auth, create first admin, disable public signup.
- [ ] Login, logout, session guard, role-aware navigation.
- **Accept:** unauthenticated users cannot reach admin data; editors cannot hit admin-only endpoints (verified by direct API tests, not just UI).

### Phase 4: Content management screens
- [ ] Settings, hero slides, programmes, projects, founders, partners, nav, flags.
- [ ] Reordering, visibility toggles, validation, audit entries.
- **Accept:** every item in Section 1 except pages and blocks (Phase 4B) is editable from the dashboard and reflected on the public site.

### Phase 4B: Page builder (whole-site management)
- [ ] Pages screen: create, duplicate, rename, slug change with redirect, SEO fields, nav toggles, draft/publish/schedule, hide, delete (non-system only).
- [ ] Block editor: picker, schema-generated forms, reorder, show/hide, duplicate, delete, undo, live preview (mobile/desktop).
- [ ] Implement all block types in Section 5A (`embed` admin-only with domain allow-list).
- [ ] Public navigation generated from `pages`; hidden and draft pages inaccessible; redirects honoured.
- **Accept:** an editor can create a brand-new page with several blocks, add it to the menu, publish it, edit it, hide it and delete it, all without code; existing pages can be fully restructured; hostile input in any field is rendered harmless.

### Phase 5: Media and news
- [ ] Upload function, media library, client-side compression.
- [ ] News CRUD with publish/schedule, news list and article pages, preview.
- [ ] (Optional) contact form → `messages` table, admin inbox.
- **Accept:** upload works on a slow mobile connection; scheduled posts appear only at the right time.

### Phase 6: Hardening and handover
- [ ] Security review (Section 13), accessibility pass, performance pass (Lighthouse).
- [ ] Backup/restore plan (Neon branching or point-in-time restore) documented.
- [ ] `RUNBOOK.md` (deploy, add user, restore, rotate keys) and `CONTENT-GUIDE.md` (plain-language guide for non-technical staff).
- **Accept:** a non-technical staff member can complete the tasks in `CONTENT-GUIDE.md` unaided.

### Phase 7 (optional, needs owner approval): Static export for SEO
- [ ] Neon Function triggers a GitHub Action on publish; the Action generates static HTML for all published pages and commits it.
- [ ] Clean URLs, sitemap.xml and robots.txt generated from `pages`.
- **Accept:** published pages are present as static HTML; search-engine preview tools show full content; a failed export never takes the live site down.

---

## 12. Definition of Done (every change)

- [ ] Works on mobile width (about 360px) and desktop
- [ ] Public pages still render with the API unreachable
- [ ] No secrets or personal data committed (run a secret scan)
- [ ] RLS verified for any new or changed table
- [ ] Inputs validated and outputs escaped
- [ ] No console errors; links checked
- [ ] Images have alt text; keyboard navigation works
- [ ] DESIGN.md updated (Sections 14 and 15 at minimum)
- [ ] Clear commit message: `feat(admin): add news scheduling`

---

## 13. Security Checklist

- RLS enabled and tested on all tables; default deny
- Public signup disabled; strong password policy
- Upload function checks auth, role, type and size
- `embed` blocks admin-only, allow-listed domains, sandboxed iframes; no arbitrary script blocks
- Rich text sanitised; URLs validated; no `eval` and no inline event handlers from data
- CORS and allowed origins limited to the live domain and local dev
- Content Security Policy via `<meta>` where practical
- Audit log on all writes
- No secrets in client code; rotate keys if ever exposed
- Admin pages `noindex`
- Dependencies pinned, minimal, from trusted CDNs or vendored

---

## 14. Discovery Notes (agents: fill this in)

### Implemented checkpoint

- The existing site settings record supports an optional `profile_pdf_url` for the homepage resource. The bundled organisational profile remains the default. Our Networks uses the published partners collection. Newsletter requests use the existing inquiry RPC and administrator inbox. Duplicate prevention lasts for the open page. Mailing-list membership and delivery require separate capabilities.

- Public pages render the ordered blocks from the published snapshot. The redesign adds presentation to the existing templates. Published record images take priority over temporary artwork. Static navigation and form submissions initialize while the anonymous token and snapshot load, with a combined 12-second deadline. Community activities remain staff-only.

- The organizational overview reads the existing staff-authorized snapshot. Community activities are private CMS records. Migration 004 adds an administrator inbox, classified audit entries, publication timestamps and monthly update totals. Public contact forms support direct submission alongside Gmail drafts. The browser checks the public homepage before reporting availability. Earlier audit rows retain their original labels.

- Six public routes were inventoried. Home contains nine sections, About five, and Programmes, Projects, News and Contact two each. The original HTML remains the outage fallback. The seed generator inventories text, image and link fields from those sections. The original contact flow opens a Gmail draft.
- The working admin SPA is under `admin/`. The public loader is `js/content.js`, the shared block renderer is `js/blocks.js`, and uploaded images use the `media` Neon Function. New public pages and articles use `p/?slug=?` and `p/?article=?`. Static export remains optional.
- The data model in Section 5 describes the original proposal. The implementation uses typed `cms_content` records, ordered blocks in page JSON, a separate `cms_staff` table, private redirects, and an append-only activity table. Page saves are atomic. Content updates guard against stale timestamps. Original layouts are trusted source-controlled templates. Editable values enter DOM text nodes and validated URL attributes.
- Neon project `autumn-frost-82223133`, PostgreSQL 17 database `raanet`, Frankfurt, development branch `br-odd-moon-bgoj71gj`. The development database contains six pages, five hero slides, four programmes, three founders, one project, settings, two feature flags and two navigation entries. See `docs/RUNBOOK.md` for deployment and recovery.
- Browser requests use a Neon Auth JWT for PostgREST. Public reads use a short-lived anonymous JWT and the `cms_published` RPC. Staff privileges resolve server-side using `auth.user_id()` and current membership. Public signup is disabled. The shared email provider uses OTP for first-time password setup and recovery.
- Media uploads pass through a staff-authorised Function that validates and re-encodes JPEGs before writing to a public-read bucket. The documented Free plan allowance is 5 GB of object storage per project. [Storage reference](https://neon.com/docs/storage/overview)
- Verified against Neon: seeded counts, successful anonymous HTTP publication read, blocked anonymous base-table access, exclusion of scheduled and hidden content, and administrator membership. Verified in Chrome against isolated preview data: mobile layout, creating, editing, publishing, renaming, hiding and deleting a page, collection rendering, and static fallback.
- Release checks still open: complete an owner mailbox OTP sign-in, verify authenticated upload and account provisioning from the deployed UI, run editor/admin live session checks, and review production hosting and accessibility. Static export, automatic object cleanup and full navigation hierarchy remain open.


---

## 15. Change Log / Decisions

| Date | Change | Reason | By |
|---|---|---|---|
| 2026-12-27 | Connected profile links, published partners and newsletter intake to the existing CMS | Keep one settings record and reuse the staff inbox without a database migration | Codex |
| 2026-12-27 | Integrated the public redesign with published page blocks and collection records | Preserve dashboard edits, publication controls and existing media across the public site | Codex |
| 2026-12-16 | Added the organizational workspace, private community activities and inquiry notifications | Give staff operational reporting using the existing Neon backend and permissions | Codex |
| 2026-12-10 | Added per-page background management, direct compressed image replacement, and structured article composition with shared preview and public rendering | Staff can update individual placements and write illustrated stories from the dashboard | Codex |
| 2026-12-10 | Implemented a six-page CMS checkpoint and provisioned the development backend; see Section 14 for verified scope | Reconcile the original proposal with the repository and record live release checks | Codex |
| 2026-12-10 | Added page/block system so whole pages and content can be created and managed from the dashboard (Section 5A, Phase 4B, optional Phase 7) | Owner requires entire-site management, not just fixed sections | Owner + Claude |
| 2026-12-10 | Initial design. Chose Neon (Postgres, Auth, Data API, Object Storage, Functions) over Supabase | Owner preference; Neon now provides auth and storage | Owner + Claude |

---

## 16. Maintaining This Document

This file is the single source of truth. **Agents must keep it accurate.**

- **Update it in the same commit** as any change that affects architecture, schema, roles, endpoints, folder layout, or process.
- Add a row to Section 15 for every meaningful decision, with a one-line reason.
- Fill in Section 14 as you verify things. Replace "pending" with facts.
- If you find this document wrong, outdated, or ambiguous, **fix it** rather than working around it. If the fix changes the owner's intent (scope, security model, stack), propose it in the PR description and wait for approval.
- When adding a feature, add: purpose, tables/endpoints touched, roles allowed, and acceptance checks.
- Tick checklist items as phases complete. Do not tick what you haven't verified.
- You may improve structure, add missing sections (testing strategy, troubleshooting, glossary), and remove stale content, as long as the principles in Section 4 stay intact.

---

## 17. Agent Operating Rules

1. **Read this whole file, then audit the repo, before editing anything.**
2. Work phase by phase. Do not start a later phase with an earlier one failing its acceptance checks.
3. Prefer the smallest change that meets the requirement. Do not refactor unrelated code.
4. **Ask the owner before:** changing visual design, adding a framework or paid service, changing the data model in a breaking way, deleting data, or loosening any security rule.
5. Never invent API behaviour. Check the docs or test it, then record the result in Section 14.
6. Never commit secrets. If you see one, stop and tell the owner.
7. Write migrations and tests, not manual database edits.
8. After each task, summarise: what changed, how you verified it, what's next, and any DESIGN.md updates.
9. If blocked or uncertain, state the question and your recommended default rather than guessing silently.

---

## 18. Glossary

- **RLS:** Row-Level Security, Postgres rules deciding which rows each role can read or write.
- **Data API:** Neon's HTTP interface for querying Postgres from the browser.
- **Neon Auth:** Managed authentication (built on Better Auth) tied to the Neon branch.
- **Neon Function:** Server-side code deployed beside the database, used for privileged tasks.
- **Fallback content:** Static HTML shown when live content cannot be loaded.
