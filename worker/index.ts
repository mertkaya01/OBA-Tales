/**
 * YAYIN İŞÇİSİ (Cloudflare Workers; wrangler.toml → main). Yalnızca eşleşen dosyası olmayan ve sayfa açışı
 * (Sec-Fetch-Mode: navigate) olmayan istekler buraya düşer: var olan her dosya ve sayfa açışları doğrudan statik dosya
 * olarak sunulur, işçi çalışmaz (compatibility_date ≥ 2025-04-01; ücretlendirilen istek de olmaz).
 *
 * Neden: tek sayfalık uygulama ayarı eksik her adrese index.html veriyordu. /assets altındaki dosyalar bir yıl
 * önbellekte kaldığı için (public/_headers), yayın anında yeni bir dosya her yere ulaşmadan onu isteyen tarayıcı CSS ya
 * da JS yerine bu HTML'i bir yıl saklıyor, site o tarayıcıda bozuk kalıyordu. Artık:
 *   · dosya isteği (/assets, /models, /data, /lisanslar ya da uzantılı yol): 404, önbelleğe girmez. Sayfa yeniden
 *     yüklenince yeni dosya gelir (src/lib/staleBuild.ts sayfayı kendisi de yeniler).
 *   · Sec-Fetch-Mode göndermeyen eski tarayıcıların ve bağlantı önizleme botlarının sayfa istekleri (/karakterler
 *     gibi): index.html.
 */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const FILE_PATH = /^\/(assets|models|data|lisanslar)\/|\.[a-z0-9]{1,8}$/i;

function notFound(): Response {
  return new Response("Bulunamadı", {
    status: 404,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if ((request.method !== "GET" && request.method !== "HEAD") || FILE_PATH.test(url.pathname)) return notFound();
    const page = await env.ASSETS.fetch(new Request(new URL("/", url), { method: request.method, headers: request.headers }));
    const response = new Response(page.body, page);
    response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    return response;
  },
};
