/**
 * BÖLGE AÇILIŞI SAHNEDE — panelden açılan bölgenin (ilk: Pusluada) açılış sineması (akışı openingState.ts).
 *
 *   · RegionOpeningCinematic (DOM): sinema bantları, altyazı, Dede Toygar'ın kartı, "Atla"; kamera önce Kadim
 *     Kemer'e, sonra bütün adaya uçar.
 *   · RegionVeil (sahnede): sinema bitene kadar bölgenin üstünde koyu bir örtü ve yoğun kara bulutlar; sinemanın
 *     ortasında bulutlar yükselip incelir, örtü söner, ada ortaya çıkar.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { DoubleSide, IcosahedronGeometry, Matrix4, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Shape, ShapeGeometry, Vector2, Vector3, type InstancedMesh, type Mesh } from "three";
import { REGIONS } from "../../content/regions";
import { LANDMARKS } from "../../content/sites";
import type { Terrain } from "../../game/terrain";
import { pointInPolygon, polygonArea, randomPointInPolygon } from "../../lib/geometry";
import { createRng, seedFrom } from "../../lib/random";
import type { Bounds, Coordinates } from "../../types";
import type { CameraRigHandle } from "../CameraRig";
import { groundY } from "../worldScale";
import { OPENING_LENGTH, OPENING_TO_ISLAND, openingFrame, type OpeningRuntime } from "./openingState";

function boundsOf(points: readonly Coordinates[], pad: number): Bounds {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad };
}

interface CinematicProps {
  runtime: OpeningRuntime;
  rig: RefObject<CameraRigHandle | null>;
  reducedMotion: boolean;
  onDone: () => void;
}

export function RegionOpeningCinematic({ runtime, rig, reducedMotion, onDone }: CinematicProps) {
  const region = runtime.region;
  const [shown, setShown] = useState({ caption: null as string | null, card: false, letterbox: false });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  const skipRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!region) return;
    const polygon = REGIONS[region].polygon;
    const bridge = region === "pusluada" ? { x: (LANDMARKS.kadimKemer.from.x + LANDMARKS.kadimKemer.to.x) / 2, y: LANDMARKS.kadimKemer.from.y } : null;
    let start = -1;
    let raf = 0;
    let toIsland = false;
    let finished = false;
    // Hareket azaltılmışsa doğrudan kart (karartı hemen kalkar).
    const offset = reducedMotion ? OPENING_TO_ISLAND + 3.6 : 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      runtime.done = true;
      done.current();
    };
    const tick = () => {
      if (start < 0) {
        if (!rig.current) {
          raf = requestAnimationFrame(tick);
          return;
        }
        start = performance.now() - offset * 1000;
        if (bridge && !reducedMotion) rig.current.flyTo(bridge, 5.5);
        else rig.current.flyToBounds(boundsOf(polygon, 30));
      }
      const t = (performance.now() - start) / 1000;
      runtime.t = t;
      if (!toIsland && t >= OPENING_TO_ISLAND) {
        toIsland = true;
        if (bridge && !reducedMotion) rig.current?.flyToBounds(boundsOf([...polygon, LANDMARKS.kadimKemer.from], 30));
      }
      const frame = openingFrame(t);
      setShown((prev) => (prev.caption === frame.caption && prev.card === frame.card && prev.letterbox === frame.letterbox ? prev : { caption: frame.caption, card: frame.card, letterbox: frame.letterbox }));
      if (t >= OPENING_LENGTH) {
        finish();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    skipRef.current = finish;
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(raf);
    };
  }, [region, runtime, rig, reducedMotion]);

  if (!region) return null;
  const name = REGIONS[region].name;
  return (
    <div className="pointer-events-none absolute inset-0 z-30" aria-live="polite">
      <div className={`absolute inset-x-0 top-0 h-[9vh] bg-black/85 transition-transform duration-500 ${shown.letterbox ? "translate-y-0" : "-translate-y-full"}`} />
      <div className={`absolute inset-x-0 bottom-0 h-[9vh] bg-black/85 transition-transform duration-500 ${shown.letterbox ? "translate-y-0" : "translate-y-full"}`} />
      {shown.caption && (
        <p key={shown.caption} className="absolute inset-x-0 bottom-[14vh] px-4 text-center font-display text-2xl text-buz-50 drop-shadow-[0_2px_0_rgba(0,0,0,0.9)] motion-safe:animate-fade-in">
          {shown.caption}
        </p>
      )}
      {shown.card && (
        <div className="absolute inset-x-4 top-[16vh] mx-auto max-w-md rounded-2xl border border-gunozu-400/50 bg-gece-900/90 p-5 text-center shadow-2xl backdrop-blur motion-safe:animate-fade-in">
          <p className="text-xs uppercase tracking-[0.2em] text-buz-300">Dede Toygar · Anlatıcı</p>
          <p className="mt-1 font-display text-3xl text-gunozu-200 sm:text-4xl">{name} artık bizim!</p>
          <p className="mt-3 text-sm text-buz-100">
            {region === "pusluada"
              ? "Kadim Kemer onarıldı. Kutada'dan Pusluada'ya yol açıldı: iki obası ve kimin yaptığı bilinmeyen taş kemerleri artık haritada. Obamız büyüdükçe karanlıktaki öbür adalar da açılacak."
              : `${name} açıldı. Obamız büyüdükçe karanlıktaki öbür adalar da açılacak.`}
          </p>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex h-[9vh] items-center justify-center px-4">
        <button
          type="button"
          onClick={() => skipRef.current()}
          className="pointer-events-auto rounded-full border border-white/25 bg-black/70 px-3 py-1 text-xs text-buz-100 hover:bg-white/10"
        >
          Atla
        </button>
      </div>
    </div>
  );
}

// ── Karartı ve bulutlar (sahnede) ──────────────────────────────────

interface Puff {
  x: number;
  y: number;
  z: number;
  s: Vector3;
  phase: number;
}

export function RegionVeil({ terrain, seed, runtime }: { terrain: Terrain; seed: number; runtime: OpeningRuntime }) {
  const region = runtime.region;
  const built = useMemo(() => {
    if (!region) return null;
    const polygon = REGIONS[region].polygon;
    // Örtünün yüksekliği: bölgenin en yüksek yerinin biraz üstü (yukarıdan bakınca adayı kapatır).
    const box = boundsOf(polygon, 0);
    let top = 0;
    for (let x = box.minX; x <= box.maxX; x += 12) {
      for (let y = box.minY; y <= box.maxY; y += 12) {
        if (pointInPolygon({ x, y }, polygon)) top = Math.max(top, groundY(terrain, { x, y }));
      }
    }
    const shape = new Shape(polygon.map((p) => new Vector2(p.x, -p.y)));
    const lid = new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, top + 4, 0);
    const rng = createRng(seedFrom("acilis-bulutlari", seed, region));
    const puffs: Puff[] = [];
    const count = Math.max(8, Math.round(polygonArea(polygon) / 1400));
    for (let i = 0; i < count; i++) {
      const p = randomPointInPolygon(polygon, rng, { margin: 4 });
      puffs.push({ x: p.x, y: top + rng.float(6, 18), z: p.y, s: new Vector3(rng.float(14, 26), rng.float(5, 8), rng.float(12, 22)), phase: rng.float(0, Math.PI * 2) });
    }
    return { lid, puffs };
  }, [region, terrain, seed]);
  const m = useMemo(
    () => ({
      lid: new MeshBasicMaterial({ color: "#121a28", transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide }),
      cloud: new MeshLambertMaterial({ color: "#1e2a3d", transparent: true, opacity: 0.8, depthWrite: false, flatShading: true }),
      geometry: new IcosahedronGeometry(1, 1),
    }),
    [],
  );
  useEffect(
    () => () => {
      m.lid.dispose();
      m.cloud.dispose();
      m.geometry.dispose();
      built?.lid.dispose();
    },
    [m, built],
  );
  const lidRef = useRef<Mesh>(null);
  const cloudRef = useRef<InstancedMesh>(null);
  const scratch = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3() }), []);

  useFrame(({ clock }) => {
    if (!built) return;
    const veil = runtime.done ? 0 : openingFrame(runtime.t).veil;
    if (lidRef.current) lidRef.current.visible = veil > 0.01;
    m.lid.opacity = 0.9 * veil;
    const mesh = cloudRef.current;
    if (!mesh) return;
    mesh.visible = veil > 0.01;
    m.cloud.opacity = 0.8 * veil;
    const t = clock.elapsedTime;
    const lift = (1 - veil) * 26;
    const shrink = 0.45 + 0.55 * veil;
    built.puffs.forEach((puff, i) => {
      scratch.p.set(puff.x + Math.sin(t * 0.1 + puff.phase) * 5, puff.y + lift, puff.z);
      scratch.s.copy(puff.s).multiplyScalar(shrink);
      mesh.setMatrixAt(i, scratch.m.compose(scratch.p, scratch.q, scratch.s));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (!built) return null;
  return (
    <group>
      <mesh ref={lidRef} geometry={built.lid} material={m.lid} renderOrder={4} raycast={() => null} />
      <instancedMesh ref={cloudRef} args={[m.geometry, m.cloud, built.puffs.length]} frustumCulled={false} raycast={() => null} />
    </group>
  );
}
