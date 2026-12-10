import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { yonetimPlugin } from "./scripts/yonetimPlugin.ts";

const root = import.meta.dirname;

/**
 * public/_headers dosyasındaki "/*" bloğu (Cloudflare Pages başlıkları). `npm run preview` aynı başlıklarla
 * çalışsın diye okunur: CSP ve güvenlik başlıkları yayından önce yerelde denenebilir.
 */
function siteHeaders(): Record<string, string> {
  const file = resolve(root, "public/_headers");
  if (!existsSync(file)) return {};
  const headers: Record<string, string> = {};
  let inBlock = false;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (line.startsWith("#") || line.trim() === "") continue;
    if (!/^\s/.test(line)) {
      inBlock = line.trim() === "/*";
      continue;
    }
    const match = inBlock && /^\s+([^:]+):\s*(.+)$/.exec(line);
    if (match) headers[match[1].trim()] = match[2].trim();
  }
  return headers;
}

/**
 * Yayın hazırlığı:
 *   · vendor'daki pixelfx'in MIT lisansı ve atıfları dist/lisanslar/pixelfx.txt olarak yayınlanır
 *     (npm paketlerinin lisansları Vite'ın build.license çıktısında)
 *   · performans testi verisi (roster.stress.json) yayına girmez
 *   · her modelin (models/*.glb) yanına gzip'li kopyası yazılır: Cloudflare .glb'yi sıkıştırmadan gönderir, site .gz'yi
 *     indirip tarayıcıda açar (src/world3d/modelFile.ts). İlk açılış ~3 MB yerine ~0,8 MB model indirir.
 */
function obaTalesRelease(): Plugin {
  let outDir = "dist";
  return {
    name: "oba-tales-yayin",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    generateBundle() {
      const vendor = resolve(root, "src/vendor/pixelfx");
      const text = [
        "pixelfx — https://github.com/patch-gg/pixelfx (commit 5294518ce7c72e48b6100a744596e0acf57f2826)",
        "OBA-Tales sitesindeki piksel efektleri bu projeden alınmıştır.",
        "",
        readFileSync(resolve(vendor, "LICENSE"), "utf8").trim(),
        "",
        readFileSync(resolve(vendor, "NOTICE.md"), "utf8").trim(),
        "",
      ].join("\n");
      this.emitFile({ type: "asset", fileName: "lisanslar/pixelfx.txt", source: text });
    },
    closeBundle() {
      rmSync(resolve(outDir, "data/roster.stress.json"), { force: true });
      const models = resolve(outDir, "models");
      if (!existsSync(models)) return;
      for (const file of readdirSync(models)) {
        if (file.endsWith(".glb")) writeFileSync(resolve(models, `${file}.gz`), gzipSync(readFileSync(resolve(models, file)), { level: 9 }));
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), obaTalesRelease(), yonetimPlugin()],
  define: {
    // Blender kiti (public/models/karakter-kit.glb) isteğe bağlı: derlemede yoksa yayındaki site onu hiç istemez
    // (yoksa her açılışta konsola iki 404 düşer). Geliştirmede kit her zaman denenir (src/world3d/characters/useKitModel.ts).
    __KIT_MODEL__: JSON.stringify(existsSync(resolve(root, "public/models/karakter-kit.glb"))),
  },
  build: {
    // 3D dünya parçası (three + React Three Fiber + drei) ~1 MB; yalnızca Dünya görünümü açılınca yüklenir.
    chunkSizeWarningLimit: 1100,
    // Paketlenen bütün npm bağımlılıklarının lisans metinleri (MIT vb. lisanslar kopyalarda bulunmayı ister).
    license: { fileName: "lisanslar/ucuncu-taraf.txt" },
  },
  preview: {
    headers: siteHeaders(),
  },
  optimizeDeps: {
    // Ağır motorlar yalnızca harita/dünya açılınca yüklenir. Geliştirme sunucusu bunları açılışta
    // önceden paketlesin; yoksa ilk açılışta yeniden paketleme sırasında iki React kopyası karışabilir.
    include: [
      "three",
      "@react-three/fiber",
      "@react-three/drei",
      "leaflet",
      "react-leaflet",
      "leaflet.markercluster",
      "simplex-noise",
      "pixi.js",
    ],
  },
});
