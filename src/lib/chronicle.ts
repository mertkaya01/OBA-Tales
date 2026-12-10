/**
 * KARAKTERİN HİKÂYESİ — karakter kartındaki "Hikâyesi" bölümünün satırları; eldeki verilerden kendiliğinden çıkar
 * (saf, testli).
 *
 *   · Doğuş: takipçide Kut Kapısı'ndan doğduğu gün (joinedDay; eski kayıtlarda günsüz), kahramanda geliş sırası
 *   · Ad koyduğu yerler (world.json → namedPlaces)
 *   · Sahibi olduğu günün izleri (world.json → dayMarks)
 *
 * Doğuş hep ilk satırdır; ötekiler güne göre sıralanır, günü bilinmeyenler sona.
 */
import type { Character, DayMark, PlaceId, WorldState } from "../types";

export type ChronicleKind = "dogus" | "ad" | "iz";

export interface ChronicleLine {
  key: string;
  kind: ChronicleKind;
  /** Hikâye günü; bilinmiyorsa null. */
  day: number | null;
  text: string;
}

type ChronicleWorld = Pick<WorldState, "namedPlaces" | "dayMarks" | "story">;

export function chronicleOf(c: Pick<Character, "id" | "roleType" | "joinedDay">, world: ChronicleWorld): ChronicleLine[] {
  const lines: ChronicleLine[] = [];
  const arrival = world.story.arrivals.findIndex((a) => a.id === c.id);
  if (arrival >= 0) lines.push({ key: "dogus", kind: "dogus", day: null, text: `Kut Kapısı'ndan geçen ${arrival + 1}. kahraman` });
  else if (c.roleType === "follower") lines.push({ key: "dogus", kind: "dogus", day: c.joinedDay ?? null, text: "Kut Kapısı'ndan doğdu" });

  const rest: ChronicleLine[] = [];
  for (const p of world.namedPlaces) {
    if (p.namedBy === c.id) rest.push({ key: `ad:${p.place}`, kind: "ad", day: p.day ?? null, text: `${p.name} adını koydu` });
  }
  for (const m of world.dayMarks) {
    if (m.by === c.id) rest.push({ key: `iz:${m.day}:${m.place}`, kind: "iz", day: m.day, text: m.text });
  }

  rest.sort((a, b) => (a.day ?? Number.POSITIVE_INFINITY) - (b.day ?? Number.POSITIVE_INFINITY));
  return [...lines, ...rest];
}

/** Her yerin en yeni izi (aynı gün iki iz düşülemez; şema denetler). Haritada yalnızca bu görünür. */
export function latestMarks(marks: readonly DayMark[]): Map<PlaceId, DayMark> {
  const latest = new Map<PlaceId, DayMark>();
  for (const m of marks) {
    const prev = latest.get(m.place);
    if (!prev || m.day >= prev.day) latest.set(m.place, m);
  }
  return latest;
}
