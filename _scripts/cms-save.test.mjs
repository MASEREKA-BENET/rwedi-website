import assert from "node:assert/strict";
import { mock, test } from "node:test";

const requests = [];
const responses = [];
function api(path, options) {
  requests.push({ path, ...structuredClone(options) });
  const result = responses.shift();
  if (result instanceof Error) throw result;
  return result;
}
mock.module("../js/cms.js", {
  namedExports: { api, auth() {}, localKey: "", localState() {}, preview: false },
});
const { mutate } = await import("../admin/store.js");
const collision = () => Object.assign(
  Error('duplicate key value violates unique constraint "cms_content_kind_slug_key"'),
  { code: "23505" },
);

test("new records retry a slug collision while keeping their own identity", async () => {
  for (const kind of ["pages", "slides", "programmes", "projects", "founders", "partners",
    "news", "navigation", "flags", "settings", "media", "activities"]) {
    const draft = { kind, id: crypto.randomUUID(), slug: "example", data: { image: "photo.jpg", body: "Biography" } };
    responses.push(collision(), collision(), [{ ...draft, slug: "example-3" }]);
    const saved = await mutate("content", draft, null);
    assert.equal(saved.slug, "example-3");
    assert.deepEqual(requests.splice(0).map(r => [r.method, r.path, r.body]), [
      ["POST", "cms_content", draft],
      ["POST", "cms_content", { ...draft, slug: "example-2" }],
      ["POST", "cms_content", { ...draft, slug: "example-3" }],
    ]);
  }
});

test("edits target the original UUID and version, including conflicts and stale edits", async () => {
  const old = { id: crypto.randomUUID(), kind: "founders", slug: "person", updated_at: "2026-01-01T00:00:00Z", data: { image: "photo.jpg", body: "Biography" } };
  const edited = { ...old, title: "Updated name" };
  responses.push([edited], collision(), []);
  assert.equal((await mutate("content", edited, old)).id, old.id);
  await assert.rejects(mutate("content", edited, old), /Choose another URL name/);
  await assert.rejects(mutate("content", edited, old), /record changed/);
  for (const r of requests.splice(0)) {
    assert.equal(r.method, "PATCH");
    assert.equal(r.path, "cms_content?id=eq." + old.id + "&updated_at=eq." + encodeURIComponent(old.updated_at));
    assert.deepEqual(r.body, { slug: "person", title: "Updated name", data: old.data });
  }
});
