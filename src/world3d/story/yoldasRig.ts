/**
 * YOLDAŞ ÇİZİMİ — iskeletli takipçileri binlerce kopya hâlinde çizen geometri ve malzeme.
 *
 *   · Bir sınıfın bir kademesi tek InstancedMesh: kademenin parçaları ve eldeki eşyalar (balta, odun bağı, testi,
 *     sepet, kepçe, kopuz, kemerde av) tek geometride birleşir. Parlayan parçalar ayrı (ışıktan etkilenmez).
 *   · Köşe, kemik dokusundan (yoldasModel.ts → bakeBones) okunan iki klip karesinin matrisleriyle bükülür; klipler
 *     arasında yumuşak geçiş olur. Kopya başına bilgi: klip kareleri (aAnimA, aAnimB), renk satırı ve eşya maskesi
 *     (aMeta).
 *   · Renk kopya başına bir renk dokusundan gelir: satır takipçi, sütun parça (yoldasPalette). Eşyaların rengi
 *     köşelerinde.
 *   · Eşya ve silah görünürlüğü maskeyle: aFlag > 0 olan köşe maskenin o biti açıksa görünür (eşya), < 0 olan biti
 *     açıksa gizlenir (balta tutarken kılıç ya da yay).
 */
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  FloatType,
  LatheGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  NearestFilter,
  OctahedronGeometry,
  Quaternion,
  RGBADepthPacking,
  RGBAFormat,
  Vector2,
  Vector3,
  type IUniform,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { FollowerTier } from "../characters/models/takipciler";
import { backBowMatrix, isBowString } from "./bowDraw";
import { BODY_SPECS, TEXELS_PER_BONE, type YoldasBody, type YoldasModel } from "./yoldasModel";

// ── Eşya maskesi ───────────────────────────────────────────────────

/** Maskenin bitleri: 0 silahı gizler; diğerleri o eşyayı gösterir. */
export const PROP_BIT = {
  silahYok: 0,
  balta: 1,
  odun: 2,
  testi: 3,
  sepet: 4,
  kepce: 5,
  kopuz: 6,
  tavsan: 7,
  kus: 8,
  sepetOt: 9,
  /** Kiriş çekili (yayın düz kirişi gizlenir; gerilen kiriş BowFx ile çizilir). 10: omuzda geyik (YoldasCrowd). */
  kirisCekili: 11,
  /** Çekiç (demirci örsü, köprü, yapı). */
  cekic: 12,
  /** Öbür eldeki eşya (Kalkaneri'nin kalkanı) bırakıldı: gövdeye gireceği günlük klipte gizlenir (weaponStow.ts). */
  kalkanYok: 13,
} as const;
export type PropName = Exclude<keyof typeof PROP_BIT, "silahYok" | "kirisCekili" | "kalkanYok">;
export const propMask = (...names: (keyof typeof PROP_BIT)[]) => names.reduce((m, n) => m | (1 << PROP_BIT[n]), 0);

/** Bu iş yapılırken elindeki silah görünmez (baltayla kılıç, testiyle asa üst üste binmesin). */
export const HIDES_WEAPON: ReadonlySet<PropName> = new Set(["balta", "odun", "testi", "kepce", "kopuz", "sepet", "sepetOt", "cekic"]);

/** Modelin elde tutulan silahı mı (parça kimliğinin başı; yoldasModel.ts → BODY_SPECS). */
export const isWeaponPart = (body: YoldasBody, id: string) => BODY_SPECS[body].weapon.some((p) => id.startsWith(p));
/** Öbür eldeki eşya mı (Kalkaneri'nin kalkanı)? */
export const isOffhandPart = (body: YoldasBody, id: string) => BODY_SPECS[body].offhand?.some((p) => id.startsWith(p)) ?? false;

// ── Eşyaların geometrisi (model uzayı, duruş pozu) ─────────────────

interface PropPiece {
  geometry: BufferGeometry;
  color: string;
}
interface PropSpec {
  name: PropName;
  bone: string;
  pieces: PropPiece[];
}

const LOG = () => new CylinderGeometry(0.17, 0.17, 1.6, 7).rotateZ(Math.PI / 2);

/** Kemiğin duruş pozundaki dünya yerine göre konum ve dönüş uygular. */
function placed(g: BufferGeometry, at: Vector3, rotation: Quaternion = new Quaternion()): BufferGeometry {
  return g.applyMatrix4(new Matrix4().compose(at, rotation, new Vector3(1, 1, 1)));
}

/** Sapı elden aşağı-öne uzanan eşyaların dönüşü (balta, kepçe): heroProps.ts ile aynı. */
function gripRotation(): Quaternion {
  const down = new Vector3(0, -1, 0.42).normalize();
  const y = down.clone().negate();
  const z = new Vector3(0, 0.42, 1).normalize();
  const x = new Vector3().crossVectors(y, z).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

/**
 * Eşyalar takipçi gövdesine göre yerleştirilmiştir (omuz 2,95, kalça 1,75). Başka ölçüdeki gövdede (BODY_SPECS.props)
 * göğse ve kalçaya bağlı olanlar kaydırılır; kalçadakiler x'te dışa doğru. Eldekiler elin kendi yerinden ölçülür.
 */
function shiftProps(specs: PropSpec[], body: YoldasBody): PropSpec[] {
  const shift = BODY_SPECS[body].props;
  if (!shift) return specs;
  const box = new Box3();
  const center = new Vector3();
  for (const spec of specs) {
    const offset = spec.bone === "chest" ? shift.chest : spec.bone === "hips" ? shift.hips : null;
    if (!offset) continue;
    for (const piece of spec.pieces) {
      piece.geometry.computeBoundingBox();
      box.copy(piece.geometry.boundingBox!).getCenter(center);
      const side = spec.bone === "hips" && Math.abs(center.x) > 0.2 ? Math.sign(center.x) : 0;
      piece.geometry.translate(offset[0] * side, offset[1], offset[2]);
    }
  }
  return specs;
}

function propSpecs(body: YoldasBody, handR: Vector3): PropSpec[] {
  return shiftProps(basePropSpecs(body, handR), body);
}

function basePropSpecs(body: YoldasBody, handR: Vector3): PropSpec[] {
  const grip = handR.clone().add(new Vector3(0, -0.24, 0.04));
  const rot = gripRotation();
  const jugProfile = [
    [0, 0],
    [0.18, 0.02],
    [0.27, 0.18],
    [0.25, 0.42],
    [0.12, 0.6],
    [0.1, 0.72],
    [0.14, 0.76],
    [0, 0.76],
  ].map(([a, b]) => new Vector2(a, b));
  // Sepet, toplayan elin karşı kalçasında (Okyeli sağ eliyle toplar → sol kalça; Ocakcan sol eliyle → sağ kalça).
  const side = BODY_SPECS[body].basketSide;
  const basket = (fill: string): PropPiece[] => [
    { geometry: new CylinderGeometry(0.3, 0.24, 0.42, 8).translate(0.66 * side, 1.92, 0.12), color: "#c19a5b" },
    { geometry: new CylinderGeometry(0.27, 0.27, 0.08, 8).translate(0.66 * side, 2.12, 0.12), color: fill },
  ];
  const woodTurn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.12);
  return [
    {
      name: "balta",
      bone: "handR",
      pieces: [
        { geometry: placed(new CylinderGeometry(0.065, 0.075, 1.4, 6).translate(0, -0.52, 0), grip, rot), color: "#7a4e2a" },
        { geometry: placed(new BoxGeometry(0.09, 0.34, 0.5).translate(0, -1.08, 0.2), grip, rot), color: "#a7b0ba" },
        { geometry: placed(new BoxGeometry(0.05, 0.46, 0.12).translate(0, -1.08, 0.47), grip, rot), color: "#c9d0d8" },
      ],
    },
    {
      // Çekiç: kısa sap, ağır demir baş (sapın ucunda, öne bakar).
      name: "cekic",
      bone: "handR",
      pieces: [
        { geometry: placed(new CylinderGeometry(0.06, 0.07, 1.1, 6).translate(0, -0.38, 0), grip, rot), color: "#7a4e2a" },
        { geometry: placed(new BoxGeometry(0.26, 0.26, 0.62).translate(0, -0.9, 0.08), grip, rot), color: "#6d737b" },
      ],
    },
    {
      name: "odun",
      bone: "chest",
      pieces: [
        { geometry: placed(LOG().translate(0, 0, -0.16), new Vector3(0, 3.36, -0.28), woodTurn), color: "#5d3b22" },
        { geometry: placed(LOG().translate(0.06, 0, 0.16), new Vector3(0, 3.36, -0.28), woodTurn), color: "#6b4528" },
        { geometry: placed(LOG().translate(-0.04, 0.27, 0), new Vector3(0, 3.36, -0.28), woodTurn), color: "#553620" },
      ],
    },
    {
      name: "testi",
      bone: "chest",
      pieces: [{ geometry: placed(new LatheGeometry(jugProfile, 8).translate(0, -0.38, 0), new Vector3(0.42, 3.2, -0.2), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.5)), color: "#b5653a" }],
    },
    { name: "sepet", bone: "hips", pieces: basket("#7b2d5b") },
    { name: "sepetOt", bone: "hips", pieces: basket("#5f8f3a") },
    {
      name: "kepce",
      bone: "handR",
      pieces: [
        { geometry: placed(new CylinderGeometry(0.045, 0.05, 1.7, 5).translate(0, -0.6, 0), grip, rot), color: "#8a5a32" },
        { geometry: placed(new CylinderGeometry(0.2, 0.12, 0.16, 7).translate(0, -1.46, 0.08), grip, rot), color: "#6d6f73" },
      ],
    },
    {
      name: "kopuz",
      bone: "chest",
      pieces: (() => {
        const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.75);
        const at = new Vector3(0.05, 2.3, 0.62);
        return [
          { geometry: placed(new OctahedronGeometry(0.34, 0).scale(1, 1.25, 0.45).translate(0, -0.15, 0), at, tilt), color: "#8a5a2b" },
          { geometry: placed(new BoxGeometry(0.1, 1.0, 0.08).translate(0, 0.62, 0), at, tilt), color: "#3d2a1a" },
          { geometry: placed(new BoxGeometry(0.16, 0.18, 0.1).translate(0, 1.15, 0), at, tilt), color: "#2b1d12" },
        ];
      })(),
    },
    {
      name: "tavsan",
      bone: "hips",
      pieces: [
        { geometry: new BoxGeometry(0.24, 0.5, 0.22).translate(-0.62 * side, 1.62, 0.05), color: "#b9a58c" },
        { geometry: new BoxGeometry(0.06, 0.3, 0.04).translate(-0.6 * side, 1.25, 0.05), color: "#8f7a62" },
      ],
    },
    {
      name: "kus",
      bone: "hips",
      pieces: [
        { geometry: new BoxGeometry(0.16, 0.3, 0.14).translate(-0.6 * side, 1.7, -0.12), color: "#5d6f8a" },
        { geometry: new BoxGeometry(0.1, 0.12, 0.1).translate(-0.6 * side, 1.5, -0.12), color: "#d98a52" },
      ],
    },
  ];
}

// ── Kademenin birleşik geometrisi ──────────────────────────────────

export interface TierGeometry {
  geometry: BufferGeometry;
  glow: boolean;
}

/**
 * Kademenin parçalarını (ve gövde ağında eşyaları) tek geometride birleştirir.
 * isGlow(id): parça kendi ışığıyla mı parlıyor (characterKit.ts → PartSpec.glow).
 */
export function tierGeometries(model: YoldasModel, tier: FollowerTier, isGlow: (id: string) => boolean): TierGeometry[] {
  const handR = new Vector3().setFromMatrixPosition(model.boneRest[model.boneIndex.get("handR") ?? 0] ?? new Matrix4());
  // Okçular: yay okçuluk kliplerinin dışında sırtta (elde gizlenen yayın göğse bağlı kopyası; bowDraw.ts).
  const backBow = BODY_SPECS[model.body].archer ? backBowTransform(model, tier) : null;
  const chest = model.boneIndex.get("chest");
  const out: TierGeometry[] = [];
  for (const glow of [false, true]) {
    const pieces: { geometry: BufferGeometry; slot: number; flag: number; color: Color | null; bone: number }[] = [];
    model.parts.forEach((part, slot) => {
      if (!part.tiers.has(tier) || isGlow(part.id) !== glow) return;
      const weapon = isWeaponPart(model.body, part.id);
      const offhand = !weapon && isOffhandPart(model.body, part.id);
      const flag = offhand ? -(PROP_BIT.kalkanYok + 1) : !weapon ? 0 : backBow && isBowString(part.id) ? -(PROP_BIT.kirisCekili + 1) : -(PROP_BIT.silahYok + 1);
      pieces.push({ geometry: part.geometry, slot, flag, color: null, bone: -1 });
      if (weapon && backBow && chest !== undefined) {
        const copy = part.geometry.clone();
        copy.deleteAttribute("aBones");
        copy.deleteAttribute("aWeights");
        copy.applyMatrix4(backBow);
        pieces.push({ geometry: copy, slot, flag: PROP_BIT.silahYok + 1, color: null, bone: chest });
      }
    });
    if (!glow) {
      for (const prop of propSpecs(model.body, handR)) {
        const bone = model.boneIndex.get(prop.bone);
        if (bone === undefined) continue;
        for (const piece of prop.pieces) {
          const g = piece.geometry.index ? piece.geometry.toNonIndexed() : piece.geometry;
          g.applyMatrix4(model.modelToGeometry);
          pieces.push({ geometry: g, slot: -1, flag: PROP_BIT[prop.name] + 1, color: new Color(piece.color), bone });
        }
      }
    }
    if (pieces.length === 0) continue;
    out.push({ geometry: mergePieces(pieces), glow });
  }
  return out;
}

/** Elde dik duran yayı (kademenin yay parçaları) geometri uzayında sırta taşıyan dönüşüm. */
function backBowTransform(model: YoldasModel, tier: FollowerTier): Matrix4 | null {
  const toModel = model.modelToGeometry.clone().invert();
  const box = new Box3();
  const v = new Vector3();
  for (const part of model.parts) {
    if (!part.tiers.has(tier) || !isWeaponPart(model.body, part.id)) continue;
    const pos = part.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(toModel));
  }
  if (box.isEmpty()) return null;
  const at = BODY_SPECS[model.body].backBow;
  return model.modelToGeometry.clone().multiply(backBowMatrix(box.getCenter(new Vector3()), at ? new Vector3(...at) : undefined)).multiply(toModel);
}

function mergePieces(pieces: { geometry: BufferGeometry; slot: number; flag: number; color: Color | null; bone: number }[]): BufferGeometry {
  let vertices = 0;
  let indices = 0;
  for (const p of pieces) {
    const n = p.geometry.getAttribute("position").count;
    vertices += n;
    indices += p.geometry.index ? p.geometry.index.count : n;
  }
  const position = new Float32Array(vertices * 3);
  const bones = new Float32Array(vertices * 4);
  const weights = new Float32Array(vertices * 4);
  const slot = new Float32Array(vertices);
  const flag = new Float32Array(vertices);
  const color = new Float32Array(vertices * 3);
  const index = new Uint32Array(indices);
  let v = 0;
  let i = 0;
  for (const p of pieces) {
    const pos = p.geometry.getAttribute("position");
    const b = p.geometry.getAttribute("aBones");
    const w = p.geometry.getAttribute("aWeights");
    const n = pos.count;
    for (let k = 0; k < n; k++) {
      position[(v + k) * 3] = pos.getX(k);
      position[(v + k) * 3 + 1] = pos.getY(k);
      position[(v + k) * 3 + 2] = pos.getZ(k);
      for (let c = 0; c < 4; c++) {
        bones[(v + k) * 4 + c] = b ? b.getComponent(k, c) : c === 0 ? p.bone : 0;
        weights[(v + k) * 4 + c] = w ? w.getComponent(k, c) : c === 0 ? 1 : 0;
      }
      slot[v + k] = p.slot;
      flag[v + k] = p.flag;
      if (p.color) {
        color[(v + k) * 3] = p.color.r;
        color[(v + k) * 3 + 1] = p.color.g;
        color[(v + k) * 3 + 2] = p.color.b;
      }
    }
    if (p.geometry.index) {
      const src = p.geometry.index;
      for (let k = 0; k < src.count; k++) index[i + k] = src.getX(k) + v;
      i += src.count;
    } else {
      for (let k = 0; k < n; k++) index[i + k] = v + k;
      i += n;
    }
    v += n;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(position, 3));
  g.setAttribute("aBones", new BufferAttribute(bones, 4));
  g.setAttribute("aWeights", new BufferAttribute(weights, 4));
  g.setAttribute("aSlot", new BufferAttribute(slot, 1));
  g.setAttribute("aFlag", new BufferAttribute(flag, 1));
  g.setAttribute("aColor", new BufferAttribute(color, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

// ── Renk dokusu ────────────────────────────────────────────────────

/** Satır başına bir takipçi, sütun başına bir parça; değerler doğrusal renk uzayında. */
export function yoldasPalette(columns: number, rows: readonly (readonly string[])[]): DataTexture {
  const height = Math.max(1, rows.length);
  const width = Math.max(1, columns);
  const data = new Float32Array(width * height * 4);
  const c = new Color();
  rows.forEach((row, r) => {
    row.forEach((hex, k) => {
      c.set(hex);
      const o = (r * width + k) * 4;
      data[o] = c.r;
      data[o + 1] = c.g;
      data[o + 2] = c.b;
      data[o + 3] = 1;
    });
  });
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

// ── Malzeme ────────────────────────────────────────────────────────

export interface YoldasUniforms {
  [name: string]: IUniform;
  uBones: IUniform<DataTexture>;
  uBoneWidth: IUniform<number>;
  uBoneCount: IUniform<number>;
  uPalette: IUniform<DataTexture>;
}

const SKIN_GLSL = /* glsl */ `
uniform highp sampler2D uBones;
uniform int uBoneWidth;
uniform int uBoneCount;
in vec4 aBones;
in vec4 aWeights;
in float aSlot;
in float aFlag;
in vec3 aColor;
in vec4 aAnimA;
in vec4 aAnimB;
in vec2 aMeta;

vec4 kbTexel( int i ) {
  return texelFetch( uBones, ivec2( i % uBoneWidth, i / uBoneWidth ), 0 );
}
mat4 kbBone( float frame, float bone ) {
  int i = ( int( frame + 0.5 ) * uBoneCount + int( bone + 0.5 ) ) * ${TEXELS_PER_BONE};
  vec4 r0 = kbTexel( i );
  vec4 r1 = kbTexel( i + 1 );
  vec4 r2 = kbTexel( i + 2 );
  return mat4( r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0 );
}
mat4 kbPose( float bone ) {
  mat4 a = kbBone( aAnimA.x, bone );
  if ( aAnimA.z > 0.001 ) a += ( kbBone( aAnimA.y, bone ) - a ) * aAnimA.z;
  if ( aAnimA.w > 0.001 ) {
    mat4 b = kbBone( aAnimB.x, bone );
    if ( aAnimB.z > 0.001 ) b += ( kbBone( aAnimB.y, bone ) - b ) * aAnimB.z;
    a += ( b - a ) * aAnimA.w;
  }
  return a;
}
vec3 kbSkin( vec3 p ) {
  vec4 v = vec4( p, 1.0 );
  vec4 s = kbPose( aBones.x ) * v * aWeights.x;
  if ( aWeights.y > 0.0 ) s += kbPose( aBones.y ) * v * aWeights.y;
  if ( aWeights.z > 0.0 ) s += kbPose( aBones.z ) * v * aWeights.z;
  if ( aWeights.w > 0.0 ) s += kbPose( aBones.w ) * v * aWeights.w;
  return s.xyz;
}
bool kbVisible() {
  int flag = int( aFlag + ( aFlag < 0.0 ? -0.5 : 0.5 ) );
  int mask = int( aMeta.y + 0.5 );
  if ( flag == 0 ) return true;
  if ( flag > 0 ) return ( ( mask >> ( flag - 1 ) ) & 1 ) == 1;
  return ( ( mask >> ( -flag - 1 ) ) & 1 ) == 0;
}
`;

const BEGIN = /* glsl */ `
vec3 transformed = kbSkin( position );
if ( !kbVisible() ) transformed = vec3( 0.0, -500.0, 0.0 );
`;

const PALETTE_GLSL = /* glsl */ `
uniform highp sampler2D uPalette;
`;

const COLOR = /* glsl */ `
vColor = vec4( aSlot < 0.0 ? aColor : texelFetch( uPalette, ivec2( int( aSlot + 0.5 ), int( aMeta.x + 0.5 ) ), 0 ).rgb, 1.0 );
`;

function inject(shader: WebGLProgramParametersWithUniforms, uniforms: YoldasUniforms, color: boolean): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${SKIN_GLSL}${color ? PALETTE_GLSL : ""}`)
    .replace("#include <begin_vertex>", BEGIN);
  if (color) shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", COLOR);
}

/** Gövde (köşeli, ışıktan etkilenen) ya da parlayan parçaların malzemesi. */
export function yoldasMaterial(uniforms: YoldasUniforms, glow: boolean): Material {
  const material = glow ? new MeshBasicMaterial({ vertexColors: true }) : new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  material.onBeforeCompile = (shader) => inject(shader, uniforms, true);
  material.customProgramCacheKey = () => `yoldas-${glow ? "parilti" : "govde"}`;
  return material;
}

/** Gölge için derinlik malzemesi (aynı bükme). */
export function yoldasDepthMaterial(uniforms: YoldasUniforms): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.onBeforeCompile = (shader) => inject(shader, uniforms, false);
  material.customProgramCacheKey = () => "yoldas-derinlik";
  return material;
}
