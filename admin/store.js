import { api, auth, localKey, localState, preview } from "../js/cms.js";
import { config } from "../js/config.js";
export const demo =
  preview && new URLSearchParams(location.search).has("preview");
let state;
export let role = "",
  currentUserId = "",
  identity = "";
export async function connect() {
  if (demo) {
    role = "admin";
    identity = "Local preview";
    return true;
  }
  if (!config.authUrl || !config.dataApiUrl) return false;
  const client = await auth(),
    { data } = await client.getSession();
  if (!data?.user) return false;
  role = await api("rpc/cms_role", { method: "POST", body: {}, staff: true });
  identity = data.user.email;
  currentUserId = data.user.id;
  if (!["admin", "editor"].includes(role))
    throw Error("This account has no active staff access.");
  return true;
}
export async function read() {
  if (demo) return (state = await localState());
  const readAll = async (table, order, condition = "") => {
    const all = [];
    for (let offset = 0; ; offset += 200) {
      const part = await api(
        table + "?" + condition + "order=" + order + "&limit=200&offset=" + offset,
        { staff: true },
      );
      all.push(...part);
      if (part.length < 200) return all;
    }
  };
  const [records, staff, activity, inquiries, months] = await Promise.all([
    readAll("cms_content", "position,id"),
    role === "admin" ? readAll("cms_staff", "user_id") : [],
    role === "admin"
      ? api("cms_activity?order=id.desc&limit=100", { staff: true })
      : [],
    role === "admin" ? readAll("cms_inquiries", "received_at.desc,id", "reviewed=eq.false&").catch(() => null) : [],
    role === "admin" ? api("rpc/cms_update_months", {method:"POST", body:{}, staff:true}).catch(() => null) : [],
  ]);
  return (state = { records, staff, activity, inquiries, months });
}
export async function mutate(table, row, old, remove = false) {
  const name = table === "staff" ? "staff" : "records",
    key = table === "staff" ? "user_id" : "id";
  if (demo) {
    const next = await localState(),
      list = next[name],
      i = list.findIndex((r) => r[key] === row[key]);
    if (old && (i < 0 || JSON.stringify(old) !== JSON.stringify(list[i])))
      throw Error("This record changed. Reload before saving.");
    if (!old && i !== -1) throw Error("This record already exists.");
    if (
      name === "records" &&
      !remove &&
      list.some(
        (r) => r.id !== row.id && r.kind === row.kind && r.slug === row.slug,
      )
    )
      throw Error("This URL is already in use.");
    if (name === "records" && !remove) {
      row = {...row, updated_at: new Date().toISOString()};
      if (row.kind === "news" && row.visible && !row.first_published_at)
        row.first_published_at = row.publish_at || row.updated_at;
    }
    if (remove) list.splice(i, 1);
    else if (i >= 0) list[i] = row;
    else list.push(row);
    if (old && row.kind === "pages" && old.slug !== row.slug) {
      for (const k in next.redirects)
        if (next.redirects[k] === old.slug) next.redirects[k] = row.slug;
      next.redirects[old.slug] = row.slug;
    }
    next.activity.unshift({
      at: new Date().toISOString(),
      action: remove ? "DELETE" : old ? "UPDATE" : "INSERT",
      item: row.title || row.user_id,
      kind: row.kind || "staff",
      actor: "Local preview",
    });
    localStorage.setItem(localKey, JSON.stringify(next));
    state = next;
    return;
  }
  if (table === "staff" && remove) {
    const removed = await api("rpc/cms_remove_staff", {
      method: "POST", body: { target_id: row.user_id }, staff: true,
    });
    if (!removed) throw Error("This staff member was already removed. Refresh the page.");
    return;
  }
  let path = table === "staff" ? "cms_staff" : "cms_content";
  if (old) {
    path += "?" + key + "=eq." + encodeURIComponent(old[key]);
    if (old.updated_at)
      path += "&updated_at=eq." + encodeURIComponent(old.updated_at);
  }
  const payload = { ...row };
  delete payload.updated_at;
  const result = await api(path, {
    method: remove ? "DELETE" : old ? "PATCH" : "POST",
    body: remove ? undefined : payload,
    staff: true,
  });
  if (!result.length)
    throw Error("The record changed or access expired. Reload before saving.");
}
