import { blockTypes, el, fields, ordered, root, safeUrl } from "../js/cms.js";
import { blockFields, renderBlock, templates } from "../js/blocks.js";
import { demo, role } from "./store.js";
import { staffToken } from "../js/cms.js";
import { config } from "../js/config.js";
import { uploadImage } from "./media.js";
const dialog = document.querySelector("#editor"),
  form = document.querySelector("#edit-form"),
  body = document.querySelector("#edit-body"),
  status = document.querySelector("#form-status");
let uploading = false;
let dirty = false,
  onSave;
export function button(label, action, cls) {
  const b = el("button", label, cls);
  b.type = "button";
  b.onclick = async () => {
    try {
      await action();
    } catch (e) {
      (dialog.open ? status : document.querySelector("#notice")).textContent =
        e.message;
    }
  };
  return b;
}
function close() {
  if (uploading) return;
  if (!dirty || confirm("Discard unsaved changes?")) {
    dirty = false;
    dialog.close();
  }
}
dialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  close();
});
document.querySelector("#cancel").onclick = close;
window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
form.oninput = () => {
  dirty = true;
};
form.onsubmit = async (e) => {
  e.preventDefault();
  if (uploading) return;
  const submit = form.querySelector("[type=submit]");
  submit.disabled = true;
  try {
    await onSave();
    dirty = false;
    dialog.close();
  } catch (e) {
    status.textContent = e.message;
  } finally {
    submit.disabled = false;
  }
};
const names = {
  meta_title: "Search result title",
  og_image: "Social preview image",
  alt: "Image description",
  body: "Body text",
  url: "Link destination",
  image: "Image URL",
  nav: "Show in navigation",
  publish_at: "Publish at (local time)",
  label: "Button label",
  whatsapp: "WhatsApp number",
  src: "Image URL",
  href: "Link destination",
};
function field(parent, label, value, change, type = "text", options) {
  const wrap = el(
    "label",
    names[label] || label[0].toUpperCase() + label.slice(1),
  );
  const input = el(options ? "select" : type === "long" ? "textarea" : "input");
  if (options) {
    for (const option of options) input.append(new Option(option, option));
  } else if (type !== "long") input.type = type;
  if (type === "checkbox") input.checked = !!value;
  else input.value = value ?? "";
  input.oninput = () => {
    change(type === "checkbox" ? input.checked : input.value);
    dirty = true;
  };
  wrap.append(input);
  parent.append(wrap);
  return input;
}
function imageField(parent, label, current, setValue, rows) {
  const group = el("fieldset", null, "image-picker");
  const legend = el("legend", label);
  const thumbnail = el("img");
  thumbnail.alt = "Selected image";
  const fileLabel = el("label");
  const caption = el("span");
  const file = el("input");
  file.type = "file";
  file.accept = "image/jpeg,image/png,image/webp";
  fileLabel.append(caption, file);
  const feedback = el("small");
  feedback.setAttribute("role", "status");
  const library = el("select");
  library.setAttribute("aria-label", "Choose a saved image for " + label.toLowerCase());
  library.append(new Option("Choose from media library?", ""));
  for (const item of ordered(rows, "media")) {
    if (item.data.image) library.append(new Option(item.title, item.data.image));
  }
  library.hidden = library.options.length < 2;
  const remove = button("Remove image", () => update(""));
  function display(value) {
    const url = safeUrl(value, true);
    thumbnail.hidden = !url;
    if (url) thumbnail.src = url;
    else thumbnail.removeAttribute("src");
    caption.textContent = url ? "Replace image" : "Upload image";
    remove.hidden = !url;
    library.value = value || "";
    if (library.selectedIndex < 0) library.selectedIndex = 0;
  }
  function update(value) {
    setValue(value);
    dirty = true;
    display(value);
    group.dispatchEvent(new Event("input", { bubbles: true }));
    feedback.textContent = "Image selection updated. Save changes to apply it.";
  }
  library.onchange = () => { if (library.value) update(library.value); };
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected || uploading) return;
    uploading = true;
    body.inert = true;
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    feedback.textContent = "Uploading image?";
    try {
      const url = await uploadImage(selected);
      if (!safeUrl(url, true)) throw Error("The upload did not return an image.");
      update(url);
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      file.value = "";
      uploading = false;
      body.inert = false;
      submit.disabled = false;
      file.focus();
    }
  };
  group.append(legend, thumbnail, fileLabel, library, remove, feedback);
  parent.append(group);
  display(current);
}
function dataField(parent, obj, key, rows) {
  if (["image", "logo", "og_image"].includes(key)) {
    imageField(parent, {image:"Image", logo:"Site logo", og_image:"Social preview image"}[key],
      obj[key], value => { obj[key] = value; }, rows);
    return;
  }
  const input = field(
    parent,
    key,
    obj[key],
    (v) => (obj[key] = v),
    ["body", "description", "summary", "hours", "footer"].includes(key)
      ? "long"
      : "text",
    key === "location" ? ["header", "footer"] : undefined,
  );
  return input;
}
export async function editRecord(row, rows, save, isNew) {
  const draft = structuredClone(row),
    lib = await templates();
  dirty = false;
  status.textContent = "";
  body.replaceChildren(
    el(
      "h2",
      (isNew ? "Create " : "Edit ") +
        (row.kind === "pages" ? "page" : row.title || "item"),
    ),
  );
  const title = field(body, "Title", draft.title, (v) => (draft.title = v));
  title.required = true;
  title.maxLength = 300;
  if (!["settings", "flags"].includes(row.kind)) {
    const slug = field(body, "URL name", draft.slug, (v) => (draft.slug = v));
    slug.required = true;
    slug.pattern = "[a-z0-9]+(-[a-z0-9]+)*";
    slug.readOnly = row.kind === "pages" && row.slug === "home";
    let automaticSlug = isNew && !draft.slug;
    slug.addEventListener("input", () => {
      automaticSlug = false;
    });
    title.addEventListener("input", () => {
      if (automaticSlug) {
        draft.slug = title.value
          .toLowerCase()
          .normalize("NFKD")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        slug.value = draft.slug;
      }
    });
  }
  if (row.kind !== "settings")
    field(
      body,
      "Visible",
      draft.visible,
      (v) => (draft.visible = v),
      "checkbox",
    );
  if (["pages", "news"].includes(row.kind)) {
    const date = row.publish_at ? new Date(row.publish_at) : null;
    field(
      body,
      "publish_at",
      date
        ? new Date(date - date.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
        : "",
      (v) => (draft.publish_at = v ? new Date(v).toISOString() : null),
      "datetime-local",
    );
  }
  if (row.kind === "pages")
    field(body, "nav", draft.data.nav, (v) => (draft.data.nav = v), "checkbox");
  for (const key of fields[row.kind] || []) dataField(body, draft.data, key, rows);
  if (row.kind === "slides") dataField(body, draft.data, "headline", rows);
  if (row.kind === "pages") blockEditor(body, draft, rows, lib);
  if (row.kind === "news") {
    const details = el("details");
    details.append(el("summary", "Article preview"));
    const out = el("div");
    details.append(out);
    details.ontoggle = () => {
      if (details.open)
        out.replaceChildren(
          renderBlock(
            { type: "hero_simple", title: draft.title, ...draft.data },
            rows,
            lib,
          ),
        );
    };
    body.append(details);
  }
  onSave = async () => {
    if (draft.data.image && !draft.data.alt?.trim())
      throw Error("Add an image description before saving.");
    for (const key of ["url", "logo", "og_image", "image"])
      if (draft.data[key] && !safeUrl(draft.data[key], key !== "url"))
        throw Error("Enter a valid " + key + " address.");
    for (const b of draft.data.blocks || []) {
      if (b.image && !b.alt?.trim())
        throw Error("Add a description for the block image.");
      for (const item of b.items || [])
        if (item.image && !item.alt?.trim())
          throw Error("Add descriptions for gallery images.");
    }
    await save(draft);
  };
  dialog.showModal();
  title.focus();
}
function blockEditor(parent, draft, rows, lib) {
  const blocks = (draft.data.blocks ??= []),
    history = [],
    list = el("div"),
    controls = el("div", null, "tools");
  const select = el("select");
  select.setAttribute("aria-label", "Block type");
  for (const t of blockTypes.filter((t) => role === "admin" || t !== "embed"))
    select.append(new Option(t.replaceAll("_", " "), t));
  const preview = el("iframe");
  preview.title = "Page content preview";
  preview.setAttribute("sandbox", "allow-same-origin");
  const refreshPreview = () => {
    const doc = preview.contentDocument;
    if (!doc?.body) return;
    doc.body.replaceChildren(
      ...blocks
        .filter((b) => b.visible !== false)
        .map((b) => renderBlock(b, rows, lib)),
    );
    if (!doc.querySelector("link")) {
      const css = el("link");
      css.rel = "stylesheet";
      css.href = new URL("css/styles.css", root).href;
      doc.head.append(css);
    }
  };
  const change = (fn) => {
    history.push(structuredClone(blocks));
    fn();
    dirty = true;
    draw();
    refreshPreview();
  };
  controls.append(
    select,
    button("Add block", () =>
      change(() =>
        blocks.push({ type: select.value, title: "", visible: true }),
      ),
    ),
    button("Undo", () => {
      if (history.length) {
        blocks.splice(0, blocks.length, ...history.pop());
        dirty = true;
        draw();
        refreshPreview();
      }
    }),
  );
  const draw = () => {
    list.replaceChildren();
    blocks.forEach((b, i) => {
      const d = el("details"),
        summary = el("summary", b.title || b.type.replaceAll("_", " "));
      d.append(summary);
      list.append(d);
      const buttons = el("div", null, "compact");
      d.append(buttons);
      const move = (delta) => {
        const dest = i + delta;
        if (dest >= 0 && dest < blocks.length)
          change(() => {
            blocks.splice(dest, 0, blocks.splice(i, 1)[0]);
          });
      };
      buttons.append(
        button("Move up", () => move(-1)),
        button("Move down", () => move(1)),
        button("Duplicate", () =>
          change(() => blocks.splice(i + 1, 0, structuredClone(b))),
        ),
        button("Remove", () => {
          if (confirm("Remove this block?")) change(() => blocks.splice(i, 1));
        }),
      );
      d.draggable = true;
      summary.ondragstart = (e) =>
        e.dataTransfer.setData("text/plain", String(i));
      d.ondragstart = (e) => e.dataTransfer.setData("text/plain", String(i));
      d.ondragover = (e) => e.preventDefault();
      d.ondrop = (e) => {
        e.preventDefault();
        const s = e.dataTransfer.getData("text/plain");
        if (/^\d+$/.test(s) && blocks[+s])
          change(() => blocks.splice(i, 0, blocks.splice(+s, 1)[0]));
      };
      field(
        d,
        "Visible",
        b.visible !== false,
        (v) => (b.visible = v),
        "checkbox",
      );
      field(d, "Block title", b.title, (v) => {
        b.title = v;
        summary.textContent = v || b.type;
      });
      if (b.type === "template") {
        for (const [j, f] of (lib[b.template]?.fields || []).entries()) {
          if (f.type === "src") {
            imageField(d, f.label, b.values[j], value => { b.values[j] = value; }, rows);
            continue;
          }
          field(
            d,
            f.label,
            b.values[j],
            (v) => (b.values[j] = v),
            f.type === "text" ? "long" : "text",
          );
        }
      } else
        for (const k of blockFields[b.type] || []) {
          if (k !== "items") {
            dataField(d, b, k, rows);
            continue;
          }
          const entries = el("div");
          d.append(entries);
          const items = (b.items ??= []);
          b.items = items;
          function drawItems() {
            entries.replaceChildren();
            items.forEach((item, j) => {
              const box = el("fieldset");
              box.append(el("legend", "Item " + (j + 1)));
              for (const key of {
                gallery: ["image", "alt", "body"],
                cards: ["title", "body", "image", "alt"],
                button_row: ["title", "url"],
                faq: ["title", "body"],
                stats: ["title", "body"],
              }[b.type] || [])
                dataField(box, item, key, rows);
              box.append(
                button("Remove item", () => {
                  items.splice(j, 1);
                  dirty = true;
                  drawItems();
                  refreshPreview();
                }),
              );
              entries.append(box);
            });
          }
          drawItems();
          d.append(
            button("Add item", () => {
              items.push({});
              dirty = true;
              drawItems();
            }),
          );
        }
    });
  };
  const details = el("details");
  details.append(
    el("summary", "Page preview"),
    button("Mobile / desktop", () => preview.classList.toggle("preview-size")),
    preview,
  );
  details.ontoggle = () => {
    if (details.open) refreshPreview();
  };
  preview.onload = refreshPreview;
  parent.append(el("h3", "Page blocks"), list, controls, details);
  list.oninput = () => {
    if (details.open) refreshPreview();
  };
  draw();
}
export function editStaff(row, isNew, save) {
  dirty = false;
  status.textContent = "";
  const draft = { ...row };
  body.replaceChildren(
    el("h2", isNew ? "Grant staff access" : "Edit staff access"),
  );
  const id = field(
    body,
    "Staff email address",
    draft.email || "",
    (v) => (draft.email = v.trim()),
    "email",
  );
  id.required = isNew;
  id.readOnly = !isNew;
  field(body, "Role", draft.role, (v) => (draft.role = v), "text", [
    "editor",
    "admin",
  ]);
  field(body, "Enabled", draft.enabled, (v) => (draft.enabled = v), "checkbox");
  onSave = async () => {
    if (isNew && !draft.user_id) {
      if (demo) draft.user_id = crypto.randomUUID();
      else {
        const token = await staffToken();
        const result = await fetch(config.staffUrl, {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email: draft.email }),
        });
        const payload = await result.json();
        if (!result.ok)
          throw Error(payload.message || "Could not create staff identity.");
        draft.user_id = payload.user_id;
      }
    }
    await save(draft);
  };
  dialog.showModal();
  id.focus();
}
