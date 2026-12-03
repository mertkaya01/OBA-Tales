/**
 * KİŞİYE ÖZEL YOLDAŞ MODELİ — Blender'dan gelen OBJ'yi oyunun kod geometrisine çevirir: `npm run model:ozel [-- utkumataraci]`
 *
 * Girdi : modeller/kaynak/ozel/<model>.obj (+ .mtl) — Blender'ın dışa aktardığı model (karakter kitinin parçalarıyla kurulmuş)
 * Çıktı : src/world3d/characters/models/<model>.ts   — parça başına köşe, üçgen ve renk (characterKit.ts okur)
 *
 *   · Parça adı OBJ grubunun başıdır ("kalpak_kalpak.001" → kalpak). Blender'ın yazdığı "g off" satırları atlanır.
 *   · Ölçek ve yer: Blockbench kalıbından yapılan modeller 10 kat büyük ve yana kaymış olabilir; model 0,1 ile küçültülür
 *     ve gövdesi x = 0'a ortalanır. Ayak tabanı y = 0, yüz +z kalır.
 *   · Renk: .mtl'deki Kd Blender'ın doğrusal rengidir; Blender'da göründüğü gibi (sRGB) yazılır.
 *   · Yay: modeldeki elle yapılmış yay ("bow") yerine aynı kıvrımda temiz bir Türk yayı kurulur (gövde, kabza, uç
 *     kemikleri ve kiriş). Yay sol elde durur (öbür okçular gibi), kirişi dışa bakar: nişanda yayın sırtı hedefe döner.
 * Kaynak dosyaya dokunmaz. Çıktıyı elle düzenleme: modeli değiştirip komutu yeniden çalıştır.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { orientTriangles } from "./lib/objParse";

type V3 = [number, number, number];

const MODEL = process.argv[2] ?? "utkumataraci";
const SOURCE = resolve(`modeller/kaynak/ozel/${MODEL}.obj`);
const OUT = resolve(`src/world3d/characters/models/${MODEL}.ts`);
const SCALE = 0.1;
/** Modeldeki elle yapılmış yay (yerine kod yayı kurulur). */
const DROP = new Set(["bow"]);

// ── OBJ ve MTL ─────────────────────────────────────────────────────

const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const hex = (rgb: readonly number[]) =>
  `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, toSrgb(c))) * 255).toString(16).padStart(2, "0")).join("")}`;

function readMtl(file: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(file)) return out;
  let name = "";
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("newmtl ")) name = line.slice(7).trim();
    else if (line.startsWith("Kd ") && name) out.set(name, hex(line.slice(3).trim().split(/\s+/).map(Number)));
  }
  return out;
}

interface RawPart {
  tris: V3[][];
  material?: string;
}

function readObj(file: string): Map<string, RawPart> {
  const positions: V3[] = [];
  const parts = new Map<string, RawPart>();
  let current: RawPart | null = null;
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("v ")) positions.push(line.slice(2).trim().split(/\s+/).map(Number) as V3);
    else if (line.startsWith("g ") || line.startsWith("o ")) {
      const group = line.slice(2).trim();
      if (group === "off") continue;
      const name = group.split("_")[0];
      current = parts.get(name) ?? { tris: [] };
      parts.set(name, current);
    } else if (line.startsWith("usemtl ") && current) current.material ??= line.slice(7).trim();
    else if (line.startsWith("f ") && current) {
      const refs = line.slice(2).trim().split(/\s+/).map((t) => {
        const v = Number(t.split("/")[0]);
        return positions[v < 0 ? positions.length + v : v - 1];
      });
      for (let k = 1; k + 1 < refs.length; k++) current.tris.push([refs[0], refs[k], refs[k + 1]]);
    }
  }
  return parts;
}

// ── Parça biçimi ───────────────────────────────────────────────────

interface Part {
  p: number[];
  i: number[];
  c: string;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** Üçgenlerden parça: köşeler birleşir, yüzler dışa döner. */
function toPart(tris: readonly V3[][], color: string): Part {
  const verts: V3[] = [];
  const keys = new Map<string, number>();
  const index: number[] = [];
  for (const tri of tris) {
    const [a, b, c] = tri;
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-12) continue;
    for (const v of tri) {
      const r: V3 = [round(v[0]), round(v[1]), round(v[2])];
      const key = r.join(",");
      let id = keys.get(key);
      if (id === undefined) {
        id = verts.length;
        verts.push(r);
        keys.set(key, id);
      }
      index.push(id);
    }
  }
  orientTriangles(verts, index);
  return { p: verts.flat(), i: index, c: color };
}

interface Box {
  min: V3;
  max: V3;
}
function boxOf(tris: readonly V3[][], filter: (v: V3) => boolean = () => true): Box {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const tri of tris)
    for (const v of tri) {
      if (!filter(v)) continue;
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], v[k]);
        max[k] = Math.max(max[k], v[k]);
      }
    }
  return { min, max };
}
const center = (b: Box): V3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

// ── Türk yayı ──────────────────────────────────────────────────────

/** Kutu (eksenlere hizalı) üçgenleri. */
function boxTris(c: V3, size: V3): V3[][] {
  const [x, y, z] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const p: V3[] = [
    [c[0] - x, c[1] - y, c[2] - z], [c[0] + x, c[1] - y, c[2] - z], [c[0] + x, c[1] + y, c[2] - z], [c[0] - x, c[1] + y, c[2] - z],
    [c[0] - x, c[1] - y, c[2] + z], [c[0] + x, c[1] - y, c[2] + z], [c[0] + x, c[1] + y, c[2] + z], [c[0] - x, c[1] + y, c[2] + z],
  ];
  const t = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
  return t.map((tri) => tri.map((k) => p[k]));
}

/** Yayın ölçüleri (oyun birimi). Kabza elin ortasında; yay dik, kirişi dışa (+x) bakar. */
const BOW = {
  /** Kabzadan kirişin gerildiği uca (çentik). */
  nock: 1.12,
  /** Kabzadan kulak ucuna. */
  tip: 1.32,
  /** Kabzanın sırtından kirişe uzaklık (kıvrımın derinliği). */
  brace: 0.26,
  /** Kulakların hedefe doğru geri kıvrılması (Türk yayının "siyah"ı). */
  ear: 0.12,
};

/** Yayın orta çizgisi: kabzadan u kadar yukarıda (−: aşağıda) x sapması ve kesit ölçüleri (genişlik x, derinlik z). */
function limb(u: number): { x: number; w: number; h: number } {
  const a = Math.abs(u);
  if (a <= BOW.nock) {
    const k = a / BOW.nock;
    return { x: BOW.brace * Math.pow(k, 1.7), w: 0.13 + (0.065 - 0.13) * Math.pow(k, 0.8), h: 0.105 + (0.075 - 0.105) * k };
  }
  const k = (a - BOW.nock) / (BOW.tip - BOW.nock);
  return { x: BOW.brace - BOW.ear * Math.pow(k, 1.4), w: 0.065 - 0.015 * k, h: 0.075 - 0.02 * k };
}

/** Yayın gövdesi: orta çizgi boyunca dört köşeli kesit (köşeli, kutu karakterle aynı dil). */
function bowBody(grip: V3): V3[][] {
  const samples: number[] = [];
  const LIMB = 8;
  const EAR = 3;
  for (let k = -EAR; k < 0; k++) samples.push(-BOW.tip + ((BOW.tip - BOW.nock) * (k + EAR)) / EAR);
  for (let k = -LIMB; k <= LIMB; k++) samples.push((Math.sign(k) * BOW.nock * Math.pow(Math.abs(k) / LIMB, 1.15)));
  for (let k = 1; k <= EAR; k++) samples.push(BOW.nock + ((BOW.tip - BOW.nock) * k) / EAR);
  const at = (u: number): V3 => [grip[0] + limb(u).x, grip[1] + u, grip[2]];
  const rings = samples.map((u, k) => {
    const prev = at(samples[Math.max(0, k - 1)]);
    const next = at(samples[Math.min(samples.length - 1, k + 1)]);
    const t = [next[0] - prev[0], next[1] - prev[1]];
    const len = Math.hypot(t[0], t[1]) || 1;
    const n = [t[1] / len, -t[0] / len]; // düzlemde, yaya dik
    const c = at(u);
    const { w, h } = limb(u);
    return [
      [c[0] - n[0] * w / 2, c[1] - n[1] * w / 2, c[2] - h / 2],
      [c[0] + n[0] * w / 2, c[1] + n[1] * w / 2, c[2] - h / 2],
      [c[0] + n[0] * w / 2, c[1] + n[1] * w / 2, c[2] + h / 2],
      [c[0] - n[0] * w / 2, c[1] - n[1] * w / 2, c[2] + h / 2],
    ] as V3[];
  });
  const tris: V3[][] = [];
  for (let k = 0; k + 1 < rings.length; k++)
    for (let s = 0; s < 4; s++) {
      const [a, b, c, d] = [rings[k][s], rings[k][(s + 1) % 4], rings[k + 1][(s + 1) % 4], rings[k + 1][s]];
      tris.push([a, b, c], [a, c, d]);
    }
  const [first, last] = [rings[0], rings[rings.length - 1]];
  tris.push([first[0], first[2], first[1]], [first[0], first[3], first[2]], [last[0], last[1], last[2]], [last[0], last[2], last[3]]);
  return tris;
}

// ── Çeviri ─────────────────────────────────────────────────────────

const raw = readObj(SOURCE);
const materials = readMtl(SOURCE.replace(/\.obj$/i, ".mtl"));
const kept = [...raw].filter(([name, part]) => !DROP.has(name) && part.tris.length > 0);
const all = boxOf(kept.flatMap(([, part]) => part.tris));
const offsetX = (all.min[0] + all.max[0]) / 2;
const map = (v: V3): V3 => [(v[0] - offsetX) * SCALE, v[1] * SCALE, v[2] * SCALE];

const parts = new Map<string, Part>();
const trisOf = new Map<string, V3[][]>();
for (const [name, part] of kept) {
  const tris = part.tris.map((tri) => tri.map(map));
  trisOf.set(name, tris);
  parts.set(name, toPart(tris, materials.get(part.material ?? "") ?? "#888888"));
}

// Yay: kabza sol elin ortasında.
const hands = trisOf.get("eller");
if (!hands) throw new Error(`${MODEL}: "eller" parçası yok, yayın yeri bulunamadı.`);
const grip = center(boxOf(hands, (v) => v[0] > 0));
const nockTop: V3 = [grip[0] + BOW.brace, grip[1] + BOW.nock, grip[2]];
const nockBottom: V3 = [grip[0] + BOW.brace, grip[1] - BOW.nock, grip[2]];
parts.set("yay", toPart(bowBody(grip), "#4b2a17"));
parts.set("yay-kabzasi", toPart(boxTris([grip[0] + 0.005, grip[1], grip[2]], [0.17, 0.34, 0.135]), "#8a2a1b"));
parts.set("yay-uclari", toPart([...boxTris([nockTop[0] - 0.01, nockTop[1], nockTop[2]], [0.09, 0.1, 0.095]), ...boxTris([nockBottom[0] - 0.01, nockBottom[1], nockBottom[2]], [0.09, 0.1, 0.095])], "#d9b35a"));
parts.set("yay-kirisi", toPart(boxTris([nockTop[0] + 0.02, grip[1], grip[2]], [0.024, BOW.nock * 2, 0.024]), "#efe8d6"));

// Ölçüler (iskelet için): her parçanın kutusu.
const report: string[] = [];
for (const [name, tris] of trisOf) {
  const b = boxOf(tris);
  report.push(`  ${name.padEnd(18)} x ${b.min[0].toFixed(2)}…${b.max[0].toFixed(2)}  y ${b.min[1].toFixed(2)}…${b.max[1].toFixed(2)}  z ${b.min[2].toFixed(2)}…${b.max[2].toFixed(2)}`);
}
for (const name of ["kollar", "eller", "bacaklar"]) {
  const tris = trisOf.get(name);
  if (!tris) continue;
  const left = boxOf(tris, (v) => v[0] > 0);
  report.push(`  ${`${name} (sol)`.padEnd(18)} x ${left.min[0].toFixed(2)}…${left.max[0].toFixed(2)}  y ${left.min[1].toFixed(2)}…${left.max[1].toFixed(2)}  z ${left.min[2].toFixed(2)}…${left.max[2].toFixed(2)}`);
}

const rel = relative(process.cwd(), SOURCE).replaceAll("\\", "/");
const lines = [
  "/**",
  ` * ${MODEL} — ${rel} modelinden üretildi (kişiye özel yoldaş). Elle düzenleme:`,
  ` *   npm run model:ozel -- ${MODEL}`,
  " * Oyun birimi: ayak tabanı y = 0, yüz +z. Her parça: köşe konumları (x, y, z sırayla), üçgen indeksleri ve modeldeki renk.",
  " * Yay (yay, yay-kabzasi, yay-uclari, yay-kirisi) betikte kurulur; sol elde, kirişi dışa bakar.",
  " */",
  'import type { ModelPart } from "./alevKadini";',
  "",
  `export const ${MODEL}: Readonly<Record<string, ModelPart>> = {`,
];
let triangles = 0;
for (const [id, part] of parts) {
  triangles += part.i.length / 3;
  lines.push(`  ${JSON.stringify(id)}: {`, `    p: [${part.p.join(",")}],`, `    i: [${part.i.join(",")}],`, `    c: "${part.c}",`, "  },");
}
lines.push("};", "");
writeFileSync(OUT, lines.join("\n"), "utf8");
console.log(`${rel} → ${relative(process.cwd(), OUT).replaceAll("\\", "/")}: ${parts.size} parça, ${triangles} üçgen (x kayması ${offsetX.toFixed(3)}).`);
console.log(`Yay kabzası (sol el): ${grip.map((v) => v.toFixed(3)).join(", ")}`);
console.log(report.join("\n"));
