import { config } from "../js/config.js";
import { auth } from "../js/cms.js";
export async function uploadImage(file) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  )
    throw Error("Choose a JPEG, PNG or WebP image under 20 MB.");
  if (!config.uploadUrl)
    throw Error("Configure the media function URL to enable uploads.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)),
    canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.82),
  );
  if (!blob || blob.size > 5 * 1024 * 1024)
    throw Error("Compressed image exceeds the 5 MB limit.");
  const { data } = await (await auth()).token();
  if (!data?.token) throw Error("Sign in again to upload.");
  const r = await fetch(config.uploadUrl, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + data.token,
      "Content-Type": "image/jpeg",
    },
    body: blob,
  });
  const payload = await r.json();
  if (!r.ok) throw Error(payload.message || "Upload failed.");
  return payload.url;
}
