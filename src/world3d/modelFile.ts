/**
 * MODEL DOSYALARI — public/models/*.glb (Blender hattı).
 *
 * Cloudflare .glb dosyalarını sıkıştırmadan gönderir (model/gltf-binary sıkıştırılan türlerden değil). Oysa bir
 * kahraman modelinin yarısından çoğu animasyonların JSON tanımıdır ve gzip ile dört kat küçülür (~760 KB → ~180 KB).
 * Bu yüzden derlemede her modelin yanına gzip'li kopyası yazılır (vite.config.ts → obaTalesRelease) ve yayında o
 * indirilir; tarayıcı DecompressionStream ile açar. Geliştirmede ham .glb okunur.
 *
 * Sunucu .gz dosyasını kendisi açıp gönderirse baytlar zaten glTF'tir (ilk iki bayta bakılır); .gz yoksa ya da
 * sunucu sayfa döndürürse ham dosyaya düşülür.
 */

/** glTF ikili dosyası mı (ilk dört bayt "glTF")? */
export const isGlb = (data: ArrayBuffer) =>
  data.byteLength > 20 && new TextDecoder().decode(new Uint8Array(data, 0, 4)) === "glTF";

/** Yayında gzip'li kopyalar indirilir. */
export const MODEL_GZIP = import.meta.env.PROD;

export function isGzip(data: ArrayBuffer): boolean {
  if (data.byteLength < 2) return false;
  const head = new Uint8Array(data, 0, 2);
  return head[0] === 0x1f && head[1] === 0x8b;
}

export async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

async function fetchGzipped(url: string, init?: RequestInit): Promise<ArrayBuffer | null> {
  try {
    const response = await fetch(`${url}.gz`, init);
    if (!response.ok || (response.headers.get("content-type") ?? "").includes("text/html")) return null;
    const data = await response.arrayBuffer();
    return isGzip(data) ? await gunzip(data) : data;
  } catch {
    return null;
  }
}

/** `models/<file>` dosyasını indirir; yoksa null. Ağ hatası fırlatılır (çağıran uyarır). */
export async function fetchModel(file: string, init?: RequestInit): Promise<ArrayBuffer | null> {
  const url = `${import.meta.env.BASE_URL}models/${file}`;
  if (MODEL_GZIP && typeof DecompressionStream !== "undefined") {
    const data = await fetchGzipped(url, init);
    if (data) return data;
  }
  const response = await fetch(url, init);
  return response.ok ? response.arrayBuffer() : null;
}
