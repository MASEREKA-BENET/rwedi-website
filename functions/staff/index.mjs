const allowed = new Set([
  "https://masereka-benet.github.io",
  "https://rwedi-website.onrender.com",
  "http://localhost:10000",
  "http://127.0.0.1:10000",
  ...(process.env.SITE_ORIGINS || "").split(",").filter(Boolean),
]);
export default {
  async fetch(req) {
    const origin = req.headers.get("origin");
    if (origin && !allowed.has(origin))
      return new Response("Origin unavailable", { status: 403 });
    const headers = {
      "Access-Control-Allow-Origin": origin || "null",
      "Access-Control-Allow-Headers": "authorization,content-type",
      "Access-Control-Allow-Methods": "POST,OPTIONS",
      Vary: "Origin",
    };
    const reply = (message, status) =>
      Response.json({ message }, { status, headers });
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return reply("Use POST", 405);
    const token = req.headers.get("authorization");
    if (!token?.startsWith("Bearer ")) return reply("Sign in first", 401);
    const api = process.env.NEON_DATA_API_URL.replace(/\/$/, "");
    const rpc = (name, body) =>
      fetch(api + "/rpc/" + name, {
        method: "POST",
        headers: { authorization: token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const check = await rpc("cms_role", {});
    if (!check.ok || (await check.json()) !== "admin")
      return reply("Administrator access required", 403);
    const input = await req.json().catch(() => null),
      email = input?.email?.trim().toLowerCase();
    if (!email || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email))
      return reply("Enter a valid staff email address", 400);
    const lookup = () => rpc("cms_identity", { staff_email: email });
    const found = await lookup();
    if (!found.ok) return reply("Directory unavailable", 503);
    let id = await found.json();
    if (!id) {
      const create = await fetch(
        "https://console.neon.tech/api/v2/projects/" +
          process.env.PROJECT_ID +
          "/branches/" +
          process.env.NEON_BRANCH_ID +
          "/auth/users",
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + process.env.IDENTITY_PROVISIONING_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email, name: email }),
        },
      );
      if (create.ok) id = (await create.json()).id;
      else {
        const retry = await lookup();
        if (retry.ok) id = await retry.json();
      }
    }
    if (!id) return reply("Could not provision this identity. Try again.", 502);
    return Response.json({ user_id: id }, { headers });
  },
};
