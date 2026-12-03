/**
 * OBA BÜYÜMESİNİN O ANKİ HÂLİ — takipçi sayısından ve world.json → growth kayıtlarından: her yapı yok mu, arsa mı,
 * yapımda mı, tamam mı; Kadim Kemer'in ne kadarı döşendi; yoldaş planına giden özet.
 *
 * Geliştirmede: ?buyume=30 takipçi sayısını 30 sayar (deneme yoldaşı eklemeden), ?buyume=simdi son açılan yapıyı
 * "az önce açıldı" sayar (yapım sahnesini görmek için); ikisi birlikte: ?buyume=30,simdi.
 */
import { bridgeProgress, followerCount, GROWTH_STAGES, stagePhase, type GrowthRecord, type GrowthStageId, type StagePhase } from "../../content/growth";
import type { Coordinates } from "../../types";
import type { YoldasGrowth } from "./yoldasLife";
import type { GrowthSites } from "./yoldasSites";

export interface GrowthView {
  count: number;
  phase: Readonly<Record<GrowthStageId, StagePhase>>;
  /** Kadim Kemer döşemesi (0–1); Pusluada açıksa 1. */
  bridge: number;
  pusluadaOpen: boolean;
  yoldas: YoldasGrowth;
}

export interface GrowthDev {
  count: number | null;
  justOpened: boolean;
}

/** Bir aşamanın arsasının yeri (sıradaki yapının kazıklı yeri; GrowthStructures aynı yere çizer). */
export function growthPlot(sites: GrowthSites | null, stage: GrowthStageId): Coordinates | null {
  if (!sites) return null;
  switch (stage) {
    case "kule":
      return sites.tower.center;
    case "demirci":
      return sites.smithy.forge;
    case "ikinci-ocak":
      return sites.camp2.fire;
    case "cadirlar":
      return sites.yurts[0]?.center ?? null;
    case "kemer-onarimi":
      return sites.bridge.head.at;
    case "pusluada":
      return null;
  }
}

export function parseGrowthDev(search: string): GrowthDev {
  const value = new URLSearchParams(search).get("buyume");
  if (!value) return { count: null, justOpened: false };
  const parts = value.split(",");
  const n = parts.map(Number).find((x) => Number.isFinite(x) && x >= 0);
  return { count: n ?? null, justOpened: parts.includes("simdi") };
}

export function growthView(
  characters: readonly { roleType: string }[],
  records: readonly GrowthRecord[],
  pusluadaOpen: boolean,
  now: number,
  dev: GrowthDev = { count: null, justOpened: false },
): GrowthView {
  const count = dev.count ?? followerCount(characters);
  const openedAt = new Map(records.map((r) => [r.stage, Date.parse(r.at)]));
  if (dev.justOpened) {
    const last = [...GROWTH_STAGES].reverse().find((s) => count >= s.threshold);
    if (last) openedAt.set(last.id, now - 3600_000);
  }
  const phase = Object.fromEntries(GROWTH_STAGES.map((s) => [s.id, stagePhase(s.id, count, openedAt.get(s.id) ?? null, now)])) as Record<GrowthStageId, StagePhase>;
  const open = new Set(GROWTH_STAGES.filter((s) => phase[s.id] === "yapim" || phase[s.id] === "tamam").map((s) => s.id));
  const building = new Set(GROWTH_STAGES.filter((s) => phase[s.id] === "yapim").map((s) => s.id));
  return {
    count,
    phase,
    bridge: pusluadaOpen ? 1 : bridgeProgress(count),
    pusluadaOpen,
    yoldas: { open, building, bridgeWork: open.has("kemer-onarimi") && !pusluadaOpen },
  };
}
