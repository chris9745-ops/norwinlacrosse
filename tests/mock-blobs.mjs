/* In-memory stand-in for Netlify Blobs, used only by the tests and the
   local preview server. Same method names as the real store. */
export function createMemoryBlobs() {
  const stores = new Map();
  let failing = false;
  const factory = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    const chk = () => { if (failing) throw new Error("storage down"); };
    return {
      async get(key, opts) {
        chk(); if (!m.has(key)) return null;
        const v = m.get(key).data;
        if (opts && opts.type === "json") return JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v));
        if (opts && opts.type === "arrayBuffer") return typeof v === "string" ? new TextEncoder().encode(v).buffer : v;
        return v;
      },
      async getWithMetadata(key, opts) { chk(); if (!m.has(key)) return null; return { data: await this.get(key, opts), metadata: m.get(key).metadata || {} }; },
      async getMetadata(key) { chk(); if (!m.has(key)) return null; return { metadata: m.get(key).metadata || {} }; },
      async setJSON(key, v) { chk(); m.set(key, { data: JSON.stringify(v) }); },
      async set(key, v, opts) { chk(); m.set(key, { data: v, metadata: opts && opts.metadata }); },
      async delete(key) { chk(); m.delete(key); },
      async list(opts) { chk(); const p = (opts && opts.prefix) || ""; return { blobs: [...m.keys()].filter((k) => k.startsWith(p)).map((key) => ({ key })) }; },
    };
  };
  return { factory, stores, setFailing: (f) => { failing = f; } };
}
