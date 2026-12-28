import { AwsClient } from "aws4fetch";
import jpeg from "jpeg-js";
const bucket = "raanetmedia";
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
    const bearer = req.headers.get("authorization");
    if (!bearer?.startsWith("Bearer ")) return reply("Sign in to upload", 401);
    // The Data API verifies the bearer signature and the database resolves current staff membership.
    const check = await fetch(
      process.env.NEON_DATA_API_URL.replace(/\/$/, "") + "/rpc/cms_role",
      {
        method: "POST",
        headers: { authorization: bearer, "Content-Type": "application/json" },
        body: "{}",
      },
    );
    if (!check.ok || !["admin", "editor"].includes(await check.json()))
      return reply("Staff access required", 403);
    const limit = 5 * 1024 * 1024;
    if (
      req.headers.get("content-type") !== "image/jpeg" ||
      Number(req.headers.get("content-length")) > limit
    )
      return reply("Use JPEG under 5 MB", 400);
    const chunks = [];
    let length = 0;
    for await (const chunk of req.body || []) {
      length += chunk.length;
      if (length > limit) return reply("Image exceeds 5 MB", 413);
      chunks.push(chunk);
    }
    let clean;
    try {
      const decoded = jpeg.decode(Buffer.concat(chunks), {
        maxResolutionInMP: 4,
        maxMemoryUsageInMB: 96,
        tolerantDecoding: false,
      });
      clean = jpeg.encode(decoded, 82).data;
    } catch {
      return reply("Invalid JPEG image", 400);
    }
    const date = new Date().toISOString().slice(0, 7).replace("-", "/");
    const key = "uploads/" + date + "/" + crypto.randomUUID() + ".jpg";
    const url =
      process.env.AWS_ENDPOINT_URL_S3.replace(/\/$/, "") +
      "/" +
      bucket +
      "/" +
      key;
    const client = new AwsClient({
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      region: process.env.AWS_REGION,
      service: "s3",
    });
    const result = await client.fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: clean,
    });
    if (!result.ok) return reply("Storage did not accept the upload", 502);
    return Response.json({ url, key }, { headers });
  },
};
