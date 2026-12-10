/**
 * Karakter etiketleri:
 *   · kahramanların (Kaya, Tunce, Alev Hatun) başının üstünde hep duran ad etiketi: nadirliğinin renginde, kenarında
 *     dolaşan ışık; nadirlik taşı (Göksel yıldız, Ulu güneş, ötekiler elmas), adı ve kademesi ("Göksel · Gökeri").
 *     Uzaktan bakınca silinir (seçili ya da üzerine gelinmişse kalır), sinema sürerken görünmez. Kahramanlar yan
 *     yana durunca etiketler üst üste binmez: arkadakinin etiketi yukarı kayar.
 *   · seçili karakterin başının üstünde isim plakası (ad + nadirlik + sınıf; kahramanda yok, onun etiketi var),
 *   · üzerine gelinen karakterde küçük isim etiketi (kahramanda yok),
 *   · seslenilen karakterin (kahraman, yoldaş ya da takipçi) söylediği sözün balonu (kahramanda etiketinin üstünde).
 *
 * Etiketler tuvalin üstündeki React DOM'unda durur; sahnedeki CharacterLabelProjector her karede
 * onları karakterin ekran konumuna taşır (bölge etiketleriyle aynı yöntem).
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, type RefObject } from "react";
import { Vector3 } from "three";
import { CLASSES } from "../../content/classes";
import { ARRIVAL_ORDER } from "../../content/story";
import { RARITY_INFO } from "../../content/rarities";
import type { Terrain } from "../../game/terrain";
import { cn } from "../../lib/cn";
import { useAppStore } from "../../state/useAppStore";
import type { Character } from "../../types";
import { cameraWorldZoom } from "../cameraView";
import { currentPosition, type CharacterPlacement, type WorldPoint } from "../living/placement";
import { placeLabelBoxes, placeOverlay, type OverlayBox } from "../overlayPlacement";
import type { CharacterUniforms } from "./characterMaterials";

export interface CharacterLabelRefs {
  selected: HTMLDivElement | null;
  hovered: HTMLDivElement | null;
  /** Konuşma balonu (tıklanan karakter el sallarken). */
  speech?: HTMLDivElement | null;
  /** Kahramanların ad etiketleri (kimliğe göre). */
  heroes?: Map<string, HTMLDivElement>;
}

/** Kahraman etiketi bu yakınlıkta belirmeye başlar, HERO_TAG_FADE sonra tam görünür (Kutada'ya genel bakışta yok). */
const HERO_TAG_ZOOM = 3.2;
const HERO_TAG_FADE = 0.6;
/** Başın üstü (dünya birimi × karakter ölçeği): seçili plakayla aynı yükseklik. */
const HERO_TAG_LIFT = 6.2;
/** Etiketin alt ucu (CSS'te ::after) başın üstüne değsin diye etiket bu kadar yukarıda durur (piksel). */
const HERO_TAG_TIP = 9;

const HERO_TAG: Record<Character["rarity"], string> = {
  siradan: "kb-kahraman--siradan",
  nadir: "kb-kahraman--nadir",
  destansi: "kb-kahraman--destansi",
  efsanevi: "kb-kahraman--efsanevi",
  ulu: "kb-kahraman--ulu",
  goksel: "kb-kahraman--goksel",
};

const RARITY_PLATE: Record<Character["rarity"], string> = {
  siradan: "kb-plaka--siradan",
  nadir: "kb-plaka--nadir",
  destansi: "kb-plaka--destansi",
  efsanevi: "kb-plaka--efsanevi",
  ulu: "kb-plaka--ulu",
  goksel: "kb-plaka--goksel",
};

/** Tuvalin üstündeki etiket katmanı (Canvas dışında render edilir). */
export function CharacterLabelLayer({
  refs,
  characterById,
  visibleIds,
}: {
  refs: RefObject<CharacterLabelRefs>;
  characterById: ReadonlyMap<string, Character>;
  visibleIds: ReadonlySet<string>;
}) {
  const selectedId = useAppStore((s) => s.selectedId);
  const hoveredId = useAppStore((s) => s.hoveredId);
  const cinematic = useAppStore((s) => s.cinematic);
  const heroes = useMemo(() => [...characterById.values()].filter((c) => c.roleType === "hero"), [characterById]);
  // Kahramanın plakası ve üzerine gelince çıkan adı yok: kendi etiketi hep orada.
  const pick = (id: string | null) => {
    const c = id && visibleIds.has(id) ? characterById.get(id) : undefined;
    return c && c.roleType !== "hero" ? c : undefined;
  };
  const selected = pick(selectedId);
  const hovered = hoveredId !== selectedId ? pick(hoveredId) : undefined;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {!cinematic &&
        heroes.map((hero) => {
          if (!visibleIds.has(hero.id)) return null;
          const rarity = RARITY_INFO[hero.rarity];
          return (
            <div
              key={hero.id}
              ref={(el) => {
                const map = (refs.current.heroes ??= new Map());
                if (el) map.set(hero.id, el);
                else map.delete(hero.id);
              }}
              className={cn("kb-kahraman absolute left-0 top-0", HERO_TAG[hero.rarity], hero.id === selectedId && "is-secili")}
              style={{ visibility: "hidden" }}
            >
              <span className="kb-kahraman__tas" />
              <span className="kb-kahraman__metin">
                <span className="kb-kahraman__ad">{hero.displayName}</span>
                <span className="kb-kahraman__kademe">
                  {rarity.label} · {rarity.title}
                </span>
              </span>
            </div>
          );
        })}
      <div
        ref={(el) => {
          refs.current.selected = el;
        }}
        className={cn("kb-plaka absolute left-0 top-0", selected && RARITY_PLATE[selected.rarity])}
        style={{ visibility: "hidden" }}
      >
        {selected && (
          <>
            <span className="kb-plaka__ad">{selected.displayName}</span>
            <span className="kb-plaka__alt">
              {RARITY_INFO[selected.rarity].label} {CLASSES[selected.class.id].name}
            </span>
          </>
        )}
      </div>
      <div
        ref={(el) => {
          refs.current.hovered = el;
        }}
        className="kb-isim absolute left-0 top-0"
        style={{ visibility: "hidden" }}
      >
        {hovered?.displayName}
      </div>
      <div
        ref={(el) => {
          refs.current.speech = el;
        }}
        className="kb-balon absolute left-0 top-0"
        style={{ visibility: "hidden" }}
        role="status"
      />
    </div>
  );
}

/** Sahnenin içinde: kahraman etiketlerini, seçili ve üzerine gelinen karakterin etiketini başlarının üstüne taşır
 * (yürürken de). */
export function CharacterLabelProjector({
  refs,
  terrain,
  placements,
  uniforms,
  visibleIds,
}: {
  refs: RefObject<CharacterLabelRefs>;
  terrain: Terrain;
  placements: ReadonlyMap<string, CharacterPlacement>;
  uniforms: CharacterUniforms;
  visibleIds: ReadonlySet<string>;
}) {
  const { camera, size } = useThree();
  const scratch = useMemo(() => new Vector3(), []);
  const point = useMemo<WorldPoint>(() => ({ x: 0, y: 0, z: 0 }), []);
  /** Bu karede görünen kahraman etiketlerinin üst kenarı (konuşma balonu bunun üstüne çıkar). */
  const tagTops = useMemo(() => new Map<string, number>(), []);
  const placed = useMemo<OverlayBox[]>(() => [], []);

  /** Kahraman etiketleri: yakınlığa göre solar; öndeki (ekranda aşağıdaki) yerinde kalır, arkadakiler ve yer adına
   * binenler yukarı kayar. */
  const heroTags = (selectedId: string | null, hoveredId: string | null) => {
    tagTops.clear();
    placed.length = 0;
    placed.push(...placeLabelBoxes);
    const tags = refs.current.heroes;
    if (!tags || tags.size === 0) return;
    const fade = Math.min(1, Math.max(0, (cameraWorldZoom(camera, size) - HERO_TAG_ZOOM) / HERO_TAG_FADE));
    const items: { id: string; el: HTMLDivElement; x: number; y: number; w: number; h: number; opacity: number }[] = [];
    for (const [id, el] of tags) {
      const opacity = id === selectedId || id === hoveredId ? 1 : fade;
      const placement = visibleIds.has(id) ? placements.get(id) : undefined;
      if (!placement || opacity <= 0.01) {
        placeOverlay(el, null, "alt");
        continue;
      }
      currentPosition(placement, terrain, uniforms.uTime.value, point);
      scratch.set(point.x, point.y + HERO_TAG_LIFT * placement.scale, point.z).project(camera);
      if (scratch.z > 1 || Math.abs(scratch.x) > 1.1 || Math.abs(scratch.y) > 1.1) {
        placeOverlay(el, null, "alt");
        continue;
      }
      const x = (scratch.x * 0.5 + 0.5) * size.width;
      const y = (-scratch.y * 0.5 + 0.5) * size.height - HERO_TAG_TIP;
      items.push({ id, el, x, y, w: el.offsetWidth, h: el.offsetHeight, opacity });
    }
    items.sort((a, b) => b.y - a.y);
    for (const item of items) {
      let bottom = item.y;
      for (let tries = 0; tries < placed.length; tries++) {
        const hit = placed.find((p) => Math.abs(p.x - item.x) < (p.w + item.w) / 2 + 4 && bottom > p.top - 4 && bottom - item.h < p.bottom + 4);
        if (!hit) break;
        bottom = hit.top - HERO_TAG_TIP - 2;
      }
      placed.push({ x: item.x, w: item.w, top: bottom - item.h, bottom: bottom + HERO_TAG_TIP });
      placeOverlay(item.el, { x: item.x, y: bottom }, "alt", item.opacity);
      if (item.opacity > 0.5) tagTops.set(item.id, bottom - item.h);
    }
  };

  const place = (el: HTMLDivElement | null, id: string | null, lift: number) => {
    if (!el) return;
    const placement = id && visibleIds.has(id) ? placements.get(id) : undefined;
    if (!placement) {
      placeOverlay(el, null, "alt");
      return;
    }
    currentPosition(placement, terrain, uniforms.uTime.value, point);
    scratch.set(point.x, point.y + lift * placement.scale, point.z).project(camera);
    const x = (scratch.x * 0.5 + 0.5) * size.width;
    const y = (-scratch.y * 0.5 + 0.5) * size.height;
    placeOverlay(el, { x, y }, "alt");
  };

  /** Sözü olanın başının üstüne balonu koyar (seçiliyse plakanın da üstüne). Önce seslenilen karakter (takipçi de
   * olabilir), sonra kahramanlar (obaya varışta konuşurlar); bütün kalabalığı taramaz. */
  const speak = (el: HTMLDivElement | null | undefined, selectedId: string | null, greetId: string | null) => {
    if (!el) return;
    let text: string | null = null;
    let speaker: CharacterPlacement | undefined;
    let speakerId: string | null = null;
    const consider = (id: string | null) => {
      if (text || !id) return;
      const placement = visibleIds.has(id) ? placements.get(id) : undefined;
      const speech = placement?.track?.active ? placement.track.speech : null;
      if (speech) {
        text = speech;
        speaker = placement;
        speakerId = id;
      }
    };
    consider(greetId);
    for (const id of ARRIVAL_ORDER) consider(id);
    if (!text || !speaker) {
      if (el.dataset.text) {
        el.dataset.text = "";
        el.textContent = "";
      }
      placeOverlay(el, null, "alt");
      return;
    }
    if (el.dataset.text !== text) {
      el.dataset.text = text;
      el.textContent = text;
    }
    currentPosition(speaker, terrain, uniforms.uTime.value, point);
    scratch.set(point.x, point.y + 6.2 * speaker.scale, point.z).project(camera);
    const x = (scratch.x * 0.5 + 0.5) * size.width;
    const head = (-scratch.y * 0.5 + 0.5) * size.height;
    const tagTop = speakerId ? tagTops.get(speakerId) : undefined;
    const y = tagTop !== undefined ? Math.min(head - 10, tagTop - 12) : head - (speakerId === selectedId ? 52 : 10);
    placeOverlay(el, { x, y }, "alt");
  };

  useFrame(() => {
    const { selectedId, hoveredId, greet } = useAppStore.getState();
    heroTags(selectedId, hoveredId);
    place(refs.current.selected, selectedId, 6.2);
    place(refs.current.hovered, hoveredId === selectedId ? null : hoveredId, 5.6);
    speak(refs.current.speech, selectedId, greet?.id ?? null);
  });

  return null;
}
