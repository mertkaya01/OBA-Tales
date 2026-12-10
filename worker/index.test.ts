import { describe, expect, it } from "vitest";
import worker from "./index.ts";

const asked: string[] = [];
const env = {
  ASSETS: {
    fetch: async (request: Request) => {
      asked.push(new URL(request.url).pathname);
      return new Response("<!doctype html><title>OBA-Tales</title>", { headers: { "Content-Type": "text/html", "Cache-Control": "public, max-age=31536000, immutable" } });
    },
  },
};
const get = (path: string, method = "GET") => worker.fetch(new Request(`https://oba.test${path}`, { method }), env);

describe("yayın işçisi: eşleşen dosyası olmayan istekler", () => {
  it("eksik dosya 404 alır ve önbelleğe girmez (yayın anında index.html bir yıl saklanmasın)", async () => {
    for (const path of ["/assets/index-yeni1234.css", "/assets/MapPage-abc12345.js", "/models/karakter-kit.glb.gz", "/data/yok.json", "/favicon-yok.png"]) {
      const r = await get(path);
      expect(r.status, path).toBe(404);
      expect(r.headers.get("Cache-Control"), path).toBe("no-store");
    }
    expect(asked).toEqual([]);
  });

  it("Sec-Fetch-Mode göndermeyen eski tarayıcının sayfa isteği index.html alır, bir yıl saklanmaz", async () => {
    const r = await get("/karakterler");
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("OBA-Tales");
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
    expect(asked.at(-1)).toBe("/");
  });

  it("GET ve HEAD dışındakiler 404", async () => {
    expect((await get("/karakterler", "POST")).status).toBe(404);
  });
});
