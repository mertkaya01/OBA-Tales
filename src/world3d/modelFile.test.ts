import { describe, expect, it } from "vitest";
import { gunzip, isGlb, isGzip } from "./modelFile";

/** Tarayıcıdaki (ve Node'daki) CompressionStream ile gzip: derlemedeki zlib çıktısıyla aynı biçim. */
const gzip = (data: Uint8Array) => new Response(new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();

/** Kahraman modeline benzer: "glTF" başlığı ve tekrar eden animasyon JSON'u. */
function fakeGlb(): Uint8Array {
  const json = new TextEncoder().encode(`{"accessors":[${'{"bufferView":1,"componentType":5126,"count":2,"type":"VEC4"},'.repeat(80)}{}]}`);
  const bytes = new Uint8Array(20 + json.length);
  bytes.set(new TextEncoder().encode("glTF"));
  bytes.set(json, 20);
  return bytes;
}

describe("model dosyaları: gzip'li kopya", () => {
  it("gzip'li kopya çok daha küçük ve açılınca aynı glTF", async () => {
    const glb = fakeGlb();
    const packed = await gzip(glb);
    expect(isGlb(glb.buffer as ArrayBuffer)).toBe(true);
    expect(isGzip(glb.buffer as ArrayBuffer)).toBe(false);
    expect(isGzip(packed)).toBe(true);
    expect(packed.byteLength).toBeLessThan(glb.byteLength / 4);
    const opened = await gunzip(packed);
    expect(isGlb(opened)).toBe(true);
    expect(new Uint8Array(opened)).toEqual(glb);
  });

  it("boş ya da kısa veri ne glTF ne gzip sayılır", () => {
    expect(isGlb(new ArrayBuffer(4))).toBe(false);
    expect(isGzip(new ArrayBuffer(1))).toBe(false);
  });
});
