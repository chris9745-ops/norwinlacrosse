/* ============================================================================
   /api/images : photos, logos and flyers uploaded from the admin panel

   GET  /api/images?id=abc123            the image (public, cached)
   POST (organizer)
     { action: "upload", dataUrl, name } -> { id, ref: "img:abc123" }
     { action: "list" }                  -> { images: [{ id, name, size, type, at }] }
     { action: "delete", id }
   Images are resized and compressed in the browser before upload. Only JPEG,
   PNG and WebP are accepted (checked by the file's actual bytes, not its
   name). SVG is refused because it can carry scripts.
   ========================================================================== */
import { store, reply, isAdmin, readBody, sleep } from "./lib/common.mjs";
import { newId } from "../../assets/core.mjs";

const MAX_BYTES = 3 * 1024 * 1024;
const ID_RE = /^[a-z0-9]{8,40}$/;

function sniff(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return "";
}

function decodeBase64(s) {
  if (typeof Buffer !== "undefined") { const b = Buffer.from(s, "base64"); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
  const bin = atob(s); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

export default async (req) => {
  try {
    const st = store("images");
    if (req.method === "GET" || req.method === "HEAD") {
      const id = new URL(req.url).searchParams.get("id") || "";
      if (!ID_RE.test(id)) return new Response("Not found", { status: 404 });
      const got = await st.getWithMetadata(id, { type: "arrayBuffer" });
      if (!got || !got.data) return new Response("Not found", { status: 404 });
      const type = sniff(got.data);
      if (!type) return new Response("Not found", { status: 404 });
      return new Response(req.method === "HEAD" ? null : got.data, {
        headers: {
          "content-type": type,
          "cache-control": "public, max-age=31536000, immutable",
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox",
        },
      });
    }
    if (req.method !== "POST") return reply({ ok: false, error: "Method not allowed." }, 405);
    if (!isAdmin(req)) { await sleep(600); return reply({ ok: false, error: "Organizer passcode required." }, 401); }

    let body;
    try { body = await readBody(req, Math.ceil(MAX_BYTES * 1.4) + 2000); }
    catch (e) { return reply({ ok: false, error: e.status === 413 ? "That image is too large even after shrinking. Try a smaller photo." : "Couldn't read that upload." }, e.status || 400); }

    if (body.action === "upload") {
      const m = String(body.dataUrl || "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return reply({ ok: false, error: "Only JPEG, PNG or WebP images can be uploaded." }, 400);
      const buf = decodeBase64(m[2]);
      if (buf.byteLength > MAX_BYTES) return reply({ ok: false, error: "That image is too large. Try a smaller photo." }, 413);
      const type = sniff(buf);
      if (!type) return reply({ ok: false, error: "That file isn't a JPEG, PNG or WebP image." }, 400);
      const id = newId("x").slice(2);
      const name = String(body.name || "image").replace(/[^\w .()-]/g, "").slice(0, 80) || "image";
      await st.set(id, buf, { metadata: { name, type, size: buf.byteLength, at: new Date().toISOString() } });
      return reply({ ok: true, id, ref: "img:" + id });
    }
    if (body.action === "list") {
      const { blobs } = await st.list();
      const images = [];
      for (const b of blobs.slice(0, 500)) {
        const meta = await st.getMetadata(b.key).catch(() => null);
        images.push(Object.assign({ id: b.key }, (meta && meta.metadata) || {}));
      }
      images.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
      return reply({ ok: true, images });
    }
    if (body.action === "delete") {
      const id = String(body.id || "");
      if (!ID_RE.test(id)) return reply({ ok: false, error: "Unknown image." }, 400);
      await st.delete(id);
      return reply({ ok: true });
    }
    return reply({ ok: false, error: "Unknown action." }, 400);
  } catch (err) {
    console.error("images function error:", err && err.message);
    return reply({ ok: false, error: "Image storage isn't responding. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/images" };
