"""
KAHRAMAN İSKELETİ VE ANİMASYONLARI — Blender'da (arka planda) çalışır: npm run blender:kahramanlar

Girdi : modeller/referans/kadro-<kimlik>.obj (+ .mtl)  — oyundaki modelin parça adlı kopyası (npm run modeller)
Çıktı : public/models/kahraman-<kimlik>.glb          — iskeletli (skinned) model ve 39 animasyon klibi (her modelde aynı)
        modeller/kahramanlar/<kimlik>-onizleme.png    — kliplerden kareler (göz kontrolü için)

Yöntem
  1. OBJ içe alınır; uzak görünüm siluetleri ("-uzak-") atılır, parçalar tek ağda birleşir (malzeme adı = parça kimliği).
  2. İskelet: kök → kalça → bel → göğüs → boyun → kafa; omuz-üst kol-ön kol-el; uyluk-baldır-ayak; pelerin zinciri.
     Eklem yerleri kahramanın gövdesinden (takipçi gövdesi ya da BinTaş) ölçülmüştür.
  3. Bağlama: parça adına göre sınıf (kafa, gövde, kol, bacak, eldeki eşya, pelerin, etek); her köşe sınıfındaki en
     yakın kemik parçasına bağlanır, eklem çevresinde iki kemik arasında yumuşak geçiş (bükülünce yarık açılmasın).
  4. Klipler kodla anahtar karelerle yazılır (30 kare/sn, yerinde): bosta, yuru, kos, balta, yay, topla, tasi, otur,
     sohbet, selam, esne, cadir, yika; dövüş ve av: hazir, sinsi, kacis, zafer, saldiri1, saldiri2, yetenek, koruma
     (kahramanın donanımına göre: kılıç, yay, ateş, asa); boş vakit: isinma, bileme, gozlem, alev-dansi; kamp: uyu,
     kazan, kopuz, nobet, tuzak, cekic; av: iz, pusu, diz-nisan, gok-nisan, cabuk-atis, saygi, sirtla, as.
     Her model (kahraman, kişiye özel yoldaş, takipçi) bütün klipleri taşır: günlük hareketlerin hepsi herkeste.
     Zamanlar oyunda story/clips.ts ve combat.ts ile aynı.
     Dönüşler anlamlı eksenlerle verilir: "öne salla" (pitch), "yana kaldır" (side), "kendi ekseninde çevir" (twist);
     betik bunları her kemiğin kendi eksenine çevirir.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ARGV = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OBJ_DIR = ARGV[0] if len(ARGV) > 0 else "modeller/referans"
OUT_DIR = ARGV[1] if len(ARGV) > 1 else "public/models"
PREVIEW_DIR = ARGV[2] if len(ARGV) > 2 else "modeller/kahramanlar"
ONLY = ARGV[3].split(",") if len(ARGV) > 3 and ARGV[3] else None
# "kahraman": kadro-<kimlik>.obj → kahraman-<kimlik>.glb · "yoldas": yoldas-<sinif>.obj → yoldas-<sinif>.glb
MODE = ARGV[4] if len(ARGV) > 4 and ARGV[4] else "kahraman"

FPS = 30

# ── Kahramanlar ────────────────────────────────────────────────────
# wave: el sallayan kol (eli boş olan), tool: baltayı/kılıcı tutan kol, bow: yayı tutan kol (L = +x yanı, R = -x yanı)
# kit: dövüş donanımı — kilic (egetunce: sağda Gün Kılıcı, solda lavanta), yay (mhellingtr: solda Yıldız Yayı),
# ates (BinTaş: sol avucunda ateş küresi, sağ eli boş)
# hold: yönü elde korunan eşyalar (silah açıklığı): yan → duruştaki ekseni (oyun) ya da "sword" (kılıcın ekseni).
HEROES = {
    "mhellingtr": {"rig": "takipci", "wave": "R", "tool": "R", "bow": "L", "kit": "yay"},
    "egetunce": {"rig": "takipci", "wave": "L", "tool": "R", "bow": "L", "kit": "kilic", "hold": {"R": "sword", "L": (0.0, 1.0, 0.0)}},
    "bintas": {"rig": "bintas", "wave": "R", "tool": "R", "bow": "L", "kit": "ates"},
}

# Yoldaşlar (takipçiler): sınıf başına bütün kademeler tek dosyada (oyun kademesinin parçalarını açar). Kalkaneri'nin
# kılıcı sağ elde, kalkanı sol kolda; kılıcın ağzı elden aşağı bakar (sword_axis). Okyeli'nin yayı solda, Ocakcan'ın
# ve büyücü-şifacının asası sağda; asalar duruşta yere dik (sword_axis yukarı).
YOLDASLAR = {
    "kalkaneri": {"rig": "takipci", "wave": "L", "tool": "R", "bow": "L", "kit": "kilic", "sword_axis": (0.0, -1.0, 0.0), "hold": {"R": "sword"}},
    "okyeli": {"rig": "takipci", "wave": "R", "tool": "R", "bow": "L", "kit": "yay"},
    "ocakcan": {"rig": "takipci", "wave": "L", "tool": "R", "bow": "L", "kit": "asa", "sword_axis": (0.0, 1.0, 0.0), "hold": {"R": "sword"}},
    "buyucu": {"rig": "takipci", "wave": "L", "tool": "R", "bow": "L", "kit": "asa", "sword_axis": (0.0, 1.0, 0.0), "hold": {"R": "sword"}},
    # Kişiye özel yoldaş (content/specialFollowers.ts): utkumataraci kutu gövdeli (kısa bacak, iri kafa); yayı sol elinde.
    # parts: parça adı → sınıf (fener kemerde asılı, sırttaki davul ve tokmakları göğse bağlı). loc_scale: oturma, diz
    # çökme gibi kök kaymaları kısa bacağa göre küçülür. guard_aim: dövüşe hazır yay daha az aşağıda (kısa gövdede -55
    # dereceyle yayın alt kolu kemerdeki fenere girer).
    "utkumataraci": {"rig": "kutu", "wave": "R", "tool": "R", "bow": "L", "kit": "yay", "loc_scale": 0.64, "guard_aim": (-40, 0),
                     "parts": {"fener": "hips", "davul": "chest", "madalyon": "chest", "kalpak": "head"}},
}


def mirror(rig):
    """.L kemiklerinin x'i ters çevrilmiş .R eşlerini ekler."""
    out = dict(rig)
    for name, (a, b) in rig.items():
        if name.endswith(".L") and name[:-2] + ".R" not in rig:
            out[name[:-2] + ".R"] = ((-a[0], a[1], a[2]), (-b[0], b[1], b[2]))
    return out


# Eklemler oyun biriminde (x sağ-sol, y yukarı, z ön). Takipçi gövdesi: omuz (±0,55; 2,95), eller (±0,92; 1,78).
RIGS = {
    "takipci": mirror(
        {
            "root": ((0, 0, 0), (0, 0.6, 0)),
            "hips": ((0, 1.75, 0), (0, 2.1, 0)),
            "spine": ((0, 2.1, 0), (0, 2.55, 0)),
            "chest": ((0, 2.55, 0), (0, 2.95, 0)),
            "neck": ((0, 2.95, 0), (0, 3.15, 0)),
            "head": ((0, 3.15, 0), (0, 4.0, 0)),
            "upper_arm.L": ((0.55, 2.95, 0), (0.76, 2.4, 0)),
            "forearm.L": ((0.76, 2.4, 0), (0.91, 1.95, 0.02)),
            "hand.L": ((0.91, 1.95, 0.02), (0.93, 1.6, 0.05)),
            "thigh.L": ((0.3, 1.85, 0), (0.3, 1.1, 0)),
            "shin.L": ((0.3, 1.1, 0), (0.3, 0.33, 0)),
            "foot.L": ((0.3, 0.33, 0), (0.3, 0.05, 0.38)),
            "cape.1": ((0, 3.0, -0.62), (0, 1.9, -0.66)),
            "cape.2": ((0, 1.9, -0.66), (0, 0.8, -0.74)),
        }
    ),
    # Kutu gövde (karakter kitinin ortak gövdesi, utkumataraci): bacaklar 0–1,0, gövde 1,0–2,75, kollar dışta
    # (x 0,77–1,13, omuz 2,63, bilek 1,58), eller 1,28–1,58, kafa 2,95–3,95; pelerin sırtta eğik (z −0,5 → −1,1).
    "kutu": mirror(
        {
            "root": ((0, 0, 0), (0, 0.6, 0)),
            "hips": ((0, 1.0, 0), (0, 1.42, 0)),
            "spine": ((0, 1.42, 0), (0, 2.08, 0)),
            "chest": ((0, 2.08, 0), (0, 2.75, 0)),
            "neck": ((0, 2.75, 0), (0, 2.95, 0)),
            "head": ((0, 2.95, 0), (0, 3.95, 0)),
            "upper_arm.L": ((0.93, 2.52, 0), (0.95, 2.08, 0)),
            "forearm.L": ((0.95, 2.08, 0), (0.95, 1.6, 0.01)),
            "hand.L": ((0.95, 1.6, 0.01), (0.95, 1.28, 0.03)),
            "thigh.L": ((0.3, 1.0, 0), (0.3, 0.52, 0)),
            "shin.L": ((0.3, 0.52, 0), (0.3, 0.14, 0)),
            "foot.L": ((0.3, 0.14, 0), (0.3, 0.03, 0.34)),
            "cape.1": ((0, 3.1, -0.53), (0, 1.85, -0.8)),
            "cape.2": ((0, 1.85, -0.8), (0, 0.52, -1.09)),
        }
    ),
    # BinTaş: elbiseli, beli yüksek; sağ (+x) kolu dirsekten yukarı kalkık, avucunda ateş küresi.
    "bintas": {
        "root": ((0, 0, 0), (0, 0.6, 0)),
        "hips": ((0, 1.2, 0), (0, 1.85, 0)),
        "spine": ((0, 1.85, 0), (0, 2.4, 0)),
        "chest": ((0, 2.4, 0), (0, 2.85, 0)),
        "neck": ((0, 2.85, 0), (0, 3.14, 0)),
        "head": ((0, 3.14, 0), (0, 4.0, 0)),
        "upper_arm.L": ((0.72, 2.82, 0.0), (1.0, 2.25, 0.3)),
        "forearm.L": ((1.0, 2.25, 0.3), (1.1, 2.68, 0.62)),
        "hand.L": ((1.1, 2.68, 0.62), (1.12, 2.86, 0.7)),
        "upper_arm.R": ((-0.72, 2.8, 0.0), (-0.86, 2.1, 0.08)),
        "forearm.R": ((-0.86, 2.1, 0.08), (-1.0, 1.58, 0.22)),
        "hand.R": ((-1.0, 1.58, 0.22), (-1.0, 1.33, 0.28)),
        "thigh.L": ((0.3, 1.22, 0), (0.3, 0.66, 0)),
        "shin.L": ((0.3, 0.66, 0), (0.3, 0.25, 0)),
        "foot.L": ((0.3, 0.25, 0), (0.3, 0.03, 0.35)),
        "thigh.R": ((-0.3, 1.22, 0), (-0.3, 0.66, 0)),
        "shin.R": ((-0.3, 0.66, 0), (-0.3, 0.25, 0)),
        "foot.R": ((-0.3, 0.25, 0), (-0.3, 0.03, 0.35)),
        "cape.1": ((0, 3.0, -0.78), (0, 2.6, -0.8)),
        "cape.2": ((0, 2.6, -0.8), (0, 2.1, -0.82)),
    },
}

PARENTS = {
    "hips": "root",
    "spine": "hips",
    "chest": "spine",
    "neck": "chest",
    "head": "neck",
    "upper_arm.L": "chest",
    "forearm.L": "upper_arm.L",
    "hand.L": "forearm.L",
    "upper_arm.R": "chest",
    "forearm.R": "upper_arm.R",
    "hand.R": "forearm.R",
    "thigh.L": "hips",
    "shin.L": "thigh.L",
    "foot.L": "shin.L",
    "thigh.R": "hips",
    "shin.R": "thigh.R",
    "foot.R": "shin.R",
    "cape.1": "chest",
    "cape.2": "cape.1",
}


def g2b(p):
    """Oyun (x, y yukarı, z ön) → Blender (x, -z, y). OBJ içe alımı da aynı dönüşümü yapar."""
    return Vector((p[0], -p[2], p[1]))


def b2g(v):
    return (v.x, v.z, -v.y)


# ── Parça sınıfları ────────────────────────────────────────────────

# Profilin kendi parça sınıfları (main() doldurur): parça adı (öneksiz) → sınıf.
PART_OVERRIDES = [{}]


def part_class(name):
    n = name
    for prefix in ("okyeli-", "kalkaneri-", "ocakcan-", "bintas-", "mhellingtr-", "egetunce-", "buyucu-", "utkumataraci-"):
        if n.startswith(prefix):
            n = n[len(prefix) :]
            break
    if n in PART_OVERRIDES[0]:
        return PART_OVERRIDES[0][n]
    def has(*keys):
        return any(k in n for k in keys)

    if has("uzak-"):
        return "skip"
    # Pelerin (egetunce'nin uzun pelerini dahil) pelerin kemiklerine: yürürken arkada dalgalanır.
    if has("uzun-pelerin", "pelerin", "takimyildiz"):
        return "cape"
    if has("kilic", "lavanta", "yay", "kalkan", "asa", "alev-kuresi", "kure-cekirdegi", "kor-parcalari", "fener", "kopuz", "parcacik"):
        return "held"
    # Sadaktaki okların tüyü sırtta kalır (başlıktaki tüyden önce bakılır).
    if has("ok-tuyu", "ok-kristal"):
        return "chest"
    if has("kafa", "sac", "goz", "kaslar", "burun", "agiz", "dudak", "kulak", "kupe", "sakal", "biyik", "sapka", "kapuson",
           "tolga", "hale", "tac", "kahkul", "alev-uclari", "tuy", "kartal", "kalpak"):
        return "head"
    if has("kalca"):
        return "hips"
    if has("boyun"):
        return "neck"
    if has("sadak", "oklar", "ok-tuyu", "ok-kristal", "kanat", "omuz"):
        return "chest"
    if has("kollar", "eller", "bilek", "bilezik", "kol-"):
        return "arm"
    if has("bacak", "cizme"):
        return "leg"
    if has("etek", "alev-dilleri", "tabard"):
        return "hips"
    return "torso"


def seg_distance(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-9, ab.length_squared)))
    return (a + ab * t - p).length


BLEND = 0.12  # eklemde iki kemik arasındaki geçiş genişliği (dünya birimi)


def weights_for(p_game, cls, rig, side, held_side):
    """Köşenin (oyun koordinatı) kemik ağırlıkları: [(kemik, ağırlık)]."""
    p = Vector(p_game)

    def seg(name):
        a, b = rig[name]
        return seg_distance(p, Vector(a), Vector(b))

    if cls == "head":
        names = ["head", "neck"]
    elif cls == "neck":
        names = ["neck", "head", "chest"]
    elif cls == "torso":
        names = ["hips", "spine", "chest"]
    elif cls == "hips":
        return [("hips", 1.0)]
    elif cls == "chest":
        return [("chest", 1.0)]
    elif cls == "cape":
        names = ["cape.1", "cape.2"]
    elif cls == "held":
        return [("hand." + held_side, 1.0)]
    elif cls == "arm":
        names = ["upper_arm." + side, "forearm." + side, "hand." + side, "chest"]
    elif cls == "leg":
        names = ["thigh." + side, "shin." + side, "foot." + side, "hips"]
    else:
        names = ["spine"]
    ranked = sorted(((seg(n), n) for n in names if n in rig))
    (d1, n1) = ranked[0]
    if len(ranked) > 1:
        (d2, n2) = ranked[1]
        # Yalnızca birbirine bağlı kemikler arasında geçiş (dirsek, diz, omuz, kalça, boyun).
        linked = PARENTS.get(n1) == n2 or PARENTS.get(n2) == n1
        if linked and d2 - d1 < BLEND:
            w1 = 0.5 + 0.5 * (d2 - d1) / BLEND
            return [(n1, w1), (n2, 1.0 - w1)]
    return [(n1, 1.0)]


# ── Sahne kurulumu ─────────────────────────────────────────────────

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_hero(path):
    bpy.ops.wm.obj_import(filepath=path, forward_axis="NEGATIVE_Z", up_axis="Y")
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    keep = []
    for o in meshes:
        if part_class(o.name) == "skip":
            bpy.data.objects.remove(o, do_unlink=True)
        else:
            keep.append(o)
    # OBJ indekssiz gelir (her üçgenin kendi köşeleri). Parça içinde çakışan köşeler kaynaştırılır: oyunda malzeme
    # zaten köşeli (flatShading), dosya küçülür. Yüzler düz kalır ki önizleme de köşeli görünsün.
    for o in keep:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(o.data)
        bm.free()
        for p in o.data.polygons:
            p.use_smooth = False
    return keep


def build_armature(rig):
    data = bpy.data.armatures.new("iskelet")
    arm = bpy.data.objects.new("iskelet", data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (a, b) in rig.items():
        eb = data.edit_bones.new(name)
        eb.head = g2b(a)
        eb.tail = g2b(b)
        # Yerel Z ekseni öne (Blender -Y) baksın; ayakta yukarı.
        eb.align_roll(Vector((0, 0, 1)) if name.startswith("foot") else Vector((0, -1, 0)))
    for name, parent in PARENTS.items():
        if name in data.edit_bones and parent in data.edit_bones:
            data.edit_bones[name].parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def bind(meshes, arm, rig, hero):
    for o in meshes:
        cls = part_class(o.name)
        # Eldeki eşyanın yanı: parçanın ortalama x'i.
        mean_x = sum((o.matrix_world @ v.co).x for v in o.data.vertices) / max(1, len(o.data.vertices))
        held_side = "L" if mean_x >= 0 else "R"
        groups = {}
        for v in o.data.vertices:
            g = b2g(o.matrix_world @ v.co)
            side = "L" if g[0] >= 0 else "R"
            for bone, w in weights_for(g, cls, rig, side, held_side):
                if bone not in groups:
                    groups[bone] = o.vertex_groups.new(name=bone)
                groups[bone].add([v.index], w, "REPLACE")
    # Tek ağ: malzemeler (parça kimlikleri) korunur.
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = "govde"
    body.data.name = "govde"
    for poly in body.data.polygons:
        poly.use_smooth = False
    mod = body.modifiers.new("iskelet", "ARMATURE")
    mod.object = arm
    body.parent = arm
    return body


# ── Poz yardımcıları ───────────────────────────────────────────────

FORWARD = Vector((0, -1, 0))


def pose_rotation(pb, pitch=0.0, side=0.0, twist=0.0):
    """Anlamlı eksenler (derece) → kemiğin yerel dönüşü.
    pitch: kemiğin ucu öne gider · side: uç kendi yanına (dışa) kalkar · twist: kemik kendi ekseninde döner."""
    rest = pb.bone.matrix_local.to_3x3()
    d = (rest @ Vector((0, 1, 0))).normalized()
    s = 1.0 if pb.name.endswith(".L") else (-1.0 if pb.name.endswith(".R") else 1.0)
    axis_p = d.cross(FORWARD)
    if axis_p.length < 1e-4:
        axis_p = Vector((1, 0, 0))
    axis_s = d.cross(Vector((s, 0, 0)))
    if axis_s.length < 1e-4:
        axis_s = Vector((0, -1, 0))
    r = Matrix.Rotation(math.radians(pitch), 3, axis_p.normalized())
    r = r @ Matrix.Rotation(math.radians(side), 3, axis_s.normalized())
    r = r @ Matrix.Rotation(math.radians(twist), 3, d)
    return (rest.inverted() @ r @ rest).to_quaternion()


# Gün Kılıcı oyundaki yerinde (characterKit.ts → SUN_SWORD_SPEC): kabza sağ elin içinden geçer, kılıç yukarı ve dışa
# 0,24 radyan eğik. Dövüş kliplerinde pozun "sword" anahtarı kılıcın yönünü verir; bilek oraya döner (kılıç kolun
# devamı gibi geriye kaçmaz, vuruşun yönüne bakar).
SWORD_TILT = 0.24
SWORD_HAND = "hand.R"
# Kılıcın elin içindeki yönü (oyun koordinatı, duruş pozunda). Kahramanlarda Gün Kılıcı yukarı ve dışa eğik; yoldaş
# Kalkaneri'nin kılıcının ağzı aşağı bakar (main her model için ayarlar).
SWORD_AXIS = [(-math.sin(SWORD_TILT), math.cos(SWORD_TILT), 0.0)]


def sword_direction(theta, phi):
    """Kahramanın yerel yönü (oyun): theta yükseliş (öne 0, göğe 90, başın arkasına >90), phi sola dönüş (derece)."""
    t, f = math.radians(theta), math.radians(phi)
    return (math.cos(t) * math.sin(f), math.sin(t), math.cos(t) * math.cos(f))


def aim_sword(arm, theta, phi):
    bpy.context.view_layer.update()
    pb = arm.pose.bones.get(SWORD_HAND)
    if pb is None:
        return
    axis = g2b(SWORD_AXIS[0]).normalized()
    local = pb.bone.matrix_local.to_3x3().inverted() @ axis
    m = pb.matrix.copy()
    current = (m.to_3x3() @ local).normalized()
    target = g2b(sword_direction(theta, phi)).normalized()
    q = current.rotation_difference(target)
    loc = m.to_translation()
    pb.matrix = Matrix.Translation(loc) @ q.to_matrix().to_4x4() @ Matrix.Translation(-loc) @ m
    pb.scale = (1, 1, 1)


# ── Okçu nişanı (ters kinematik) ───────────────────────────────────
# Yay elde kılıç gibi durmasın diye nişan pozları açılarla değil hedefle kurulur: yay kolu omuzdan hedefe dümdüz
# uzanır, yay dikilir (karnı hedefe, kirişi okçuya bakar, üst ucu çeken yana hafif yatık), çeken el kirişi yayın
# önünden çenenin altına çeker. Pozun "bow_aim" anahtarı: (yükseliş, sola dönüş, çekiş, ağırlık); çekiş 0 = ok yayda,
# 1 = çenede, 1'den büyük = bıraktıktan sonra elin geriye savruluşu. Ağırlık açılarla kurulan pozla karıştırır.
BOW_SIDE = ["L"]
# Kök kaymalarının (oturma, diz çökme, uzanma) ölçeği: bacağı kısa gövdelerde küçük (profilin loc_scale'i).
LOC_SCALE = [1.0]
BOW_CANT = math.radians(8)
UP = Vector((0, 0, 1))


def _update():
    bpy.context.view_layer.update()


def point_bone(arm, name, direction):
    """Kemiği (başı yerinde) en kısa dönüşle verilen yöne çevirir (Blender ekseni)."""
    _update()
    pb = arm.pose.bones[name]
    m = pb.matrix.copy()
    current = (m.to_3x3() @ Vector((0, 1, 0))).normalized()
    q = current.rotation_difference(direction.normalized())
    loc = m.to_translation()
    pb.matrix = Matrix.Translation(loc) @ q.to_matrix().to_4x4() @ Matrix.Translation(-loc) @ m


def orient_bone(arm, name, rotation):
    """Kemiğin duruş pozundaki yönelimini rotation ile döndürür (başı bulunduğu yerde kalır)."""
    _update()
    pb = arm.pose.bones[name]
    m = (rotation @ pb.bone.matrix_local.to_3x3()).to_4x4()
    m.translation = pb.matrix.to_translation()
    pb.matrix = m


def _basis(a, b):
    return Matrix((a, b, a.cross(b))).transposed()


def _two_bone(s, w, l1, l2, pole):
    """İki kemikli kol: omuz s, bilek w; dirseğin yeri (pole yönüne bükülür)."""
    v = w - s
    d = max(1e-4, min(v.length, l1 + l2 - 1e-3))
    u = v.normalized()
    a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    h = math.sqrt(max(0.0, l1 * l1 - a * a))
    p = pole - u * pole.dot(u)
    p = p.normalized() if p.length > 1e-5 else Vector((0, 0, 1))
    return s + u * a + p * h


def aim_bow(arm, elev, turn, draw, weight):
    bow = BOW_SIDE[0]
    pull = other(bow)
    s = 1.0 if bow == "L" else -1.0
    names = [n + bow for n in ("upper_arm.", "forearm.", "hand.")] + [n + pull for n in ("upper_arm.", "forearm.", "hand.")]
    bones = arm.pose.bones
    fk = {n: bones[n].rotation_quaternion.copy() for n in names}
    d = g2b(sword_direction(elev, turn)).normalized()
    side = d.cross(UP)
    side = side.normalized() if side.length > 1e-4 else Vector((-1, 0, 0))
    draw_dir = side * s  # çeken kolun yanı
    # 1) Yay kolu omuzdan hedefe.
    point_bone(arm, "upper_arm." + bow, d)
    point_bone(arm, "forearm." + bow, d)
    # 2) Yay dik: yayın ekseni el kemiği boyunca (duruşta aşağı), sırtı hedefe (avuç hedefe bakar, kiriş okçuya).
    hb = bones["hand." + bow]
    l3 = hb.bone.matrix_local.to_3x3()
    a_rest = (l3 @ Vector((0, 1, 0))).normalized()
    # Duruşta yayın sırtı gövdeye (−x sol yanda), kirişi dışa bakar: nişanda sırt hedefe, kiriş okçuya döner.
    b_rest = Vector((-s, 0, 0))
    b_rest = (b_rest - a_rest * b_rest.dot(a_rest)).normalized()
    upp = UP - d * UP.dot(d)
    upp = upp.normalized() if upp.length > 1e-4 else -Vector((0, -1, 0))
    top = (upp * math.cos(BOW_CANT) + draw_dir * math.sin(BOW_CANT)).normalized()
    a_t = -top
    b_t = (d - a_t * d.dot(a_t)).normalized()
    orient_bone(arm, "hand." + bow, _basis(a_t, b_t) @ _basis(a_rest, b_rest).inverted())
    # 3) Çeken kol: parmaklar ok çizgisinde, yayın önünden çenenin altına.
    _update()
    grip = hb.head + a_t * 0.16
    head = bones["head"].head
    face = head + UP * 0.22
    anchor = grip + d * (face - grip).dot(d) + draw_dir * 0.08
    near = grip - d * 0.32
    if draw <= 1.0:
        target = near.lerp(anchor, max(0.0, draw))
    else:
        k = draw - 1.0
        target = anchor - d * (0.7 * k) + draw_dir * (0.45 * k)
    hand = bones["hand." + pull]
    upper = bones["upper_arm." + pull]
    fore = bones["forearm." + pull]
    hand_len = hand.bone.length
    wrist = target - d * hand_len * 0.75
    shoulder = upper.head
    pole = draw_dir * 1.0 - d * 0.7 + UP * 0.2
    elbow = _two_bone(shoulder, wrist, upper.bone.length, fore.bone.length, pole)
    point_bone(arm, "upper_arm." + pull, elbow - shoulder)
    point_bone(arm, "forearm." + pull, wrist - elbow)
    point_bone(arm, "hand." + pull, d if draw <= 1.0 else (d + draw_dir * 0.6))
    # 4) Açılarla kurulan pozla karıştır.
    if weight < 0.999:
        for n in names:
            bones[n].rotation_quaternion = fk[n].slerp(bones[n].rotation_quaternion.copy(), max(0.0, weight))


def aim_key(base, elev, draw, weight=1.0, turn=0.0, twist=1.0):
    """Nişan anahtar pozu: gövde yay omzu hedefe dönük (bel, göğüs), baş hedefe bakar; kollar aim_bow ile."""
    s = 1.0 if BOW_SIDE[0] == "L" else -1.0
    p = dict(base)
    for name, amount in (("hips", -8), ("spine", -18), ("chest", -28), ("neck", 8), ("head", 46)):
        pitch, side, _ = p.get(name, (0, 0, 0))
        p[name] = (pitch, side, amount * s * twist + (turn if name == "head" else 0))
    p["bow_aim"] = (elev, turn, draw, weight)
    return p


def apply_pose(arm, pose):
    """pose: {kemik: (pitch, side, twist)}, isteğe bağlı "root_loc": (yukarı, öne), "sword": (yükseliş, sola) ve
    "bow_aim": (yükseliş, sola, çekiş, ağırlık)."""
    pose = dict(pose)
    # Pelerin yerçekimiyle sarkar: gövde öne eğilince (bel + göğüs) pelerin aynı açıyla geri döner, sırttan tahta gibi
    # kalkmaz. Klipteki pelerin açısı (yürürken arkada uçuşması) bunun üstüne eklenir.
    lean = pose.get("spine", (0, 0, 0))[0] + pose.get("chest", (0, 0, 0))[0] + pose.get("hips", (0, 0, 0))[0]
    cape = pose.get("cape.1", (0, 0, 0))
    pose["cape.1"] = (cape[0] + lean, cape[1], cape[2])
    aim = pose.pop("bow_aim", None)
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        p = pose.get(pb.name, (0, 0, 0))
        pb.rotation_quaternion = pose_rotation(pb, *p)
        pb.location = (0, 0, 0)
        # Bileği çeviren matris atamaları (aim_*) yuvarlama hatasıyla ölçek bırakır: her pozda sıfırlanır, birikmez.
        pb.scale = (1, 1, 1)
    up, fwd = pose.get("root_loc", (0.0, 0.0))
    up, fwd = up * LOC_SCALE[0], fwd * LOC_SCALE[0]
    root = arm.pose.bones["root"]
    # Kökün yerel Y'si yukarı, yerel Z'si öne.
    root.location = (0, up, fwd)
    if "sword" in pose:
        aim_sword(arm, pose["sword"][0], pose["sword"][1])
    # Eşyanın yönünü koruyan eller (silah açıklığı: HOLD); kılıcı dövüşte yönlenen el hariç.
    for side, axis in HOLD[0]:
        if side in pose.get("hold", ()) and not ("sword" in pose and "hand." + side == SWORD_HAND):
            aim_hold(arm, side, axis)
    if aim and aim[3] > 0.001:
        aim_bow(arm, *aim)
        for pb in arm.pose.bones:
            if pb.name != "root":
                pb.location = (0, 0, 0)


def key_all(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if pb.name == "root":
            pb.keyframe_insert("location", frame=frame)


# ── Klipler ────────────────────────────────────────────────────────
# Her klip: (süre sn, döngü mü, poz(t) → dict). Pozlar kahramanın kollarına göre (wave/tool/bow) kurulur.

def smooth(a, b, k):
    k = max(0.0, min(1.0, k))
    k = k * k * (3 - 2 * k)
    return a + (b - a) * k


def blend_poses(keys, t):
    """keys: [(zaman, poz)] — aradaki poz yumuşak geçişle."""
    for i in range(len(keys) - 1):
        t0, p0 = keys[i]
        t1, p1 = keys[i + 1]
        if t0 <= t <= t1:
            k = (t - t0) / max(1e-6, t1 - t0)
            out = {}
            for name in set(p0) | set(p1):
                if name == "bow_aim":
                    # Nişanı olmayan pozda ağırlık 0 (öbür pozun hedefiyle karışır).
                    other_aim = p0.get(name) or p1.get(name)
                    a = p0.get(name, (*other_aim[:3], 0.0))
                    b = p1.get(name, (*other_aim[:3], 0.0))
                    out[name] = tuple(smooth(x, y, k) for x, y in zip(a, b))
                    continue
                a = p0.get(name, (0, 0, 0) if name != "root_loc" else (0, 0))
                b = p1.get(name, (0, 0, 0) if name != "root_loc" else (0, 0))
                out[name] = tuple(smooth(x, y, k) for x, y in zip(a, b))
            return out
    return keys[-1][1]


def other(side):
    return "R" if side == "L" else "L"


def walk_legs(phi, amp=24.0, knee=32.0, center=0.0):
    pose = {}
    for side, off in (("L", 0.0), ("R", math.pi)):
        ph = phi + off
        pose["thigh." + side] = (center + amp * math.sin(ph), 0, 0)
        pose["shin." + side] = (-(5 + knee * max(0.0, math.cos(ph))), 0, 0)
        pose["foot." + side] = (8 * max(0.0, math.sin(ph)) - 6 * max(0.0, -math.sin(ph)), 0, 0)
    return pose


def clip_bosta(hero):
    def pose(t):
        phi = 2 * math.pi * t / 2.4
        return {
            "chest": (1.5 * math.sin(phi), 0, 0),
            "upper_arm.L": (2 * math.sin(phi), 3, 0),
            "upper_arm.R": (2 * math.sin(phi + 0.6), 3, 0),
            "forearm.L": (6, 0, 0),
            "forearm.R": (6, 0, 0),
            "head": (0, 0, 5 * math.sin(phi)),
            "root_loc": (0.008 * math.sin(2 * phi), 0),
        }
    return 2.4, True, pose


def clip_yuru(hero):
    def pose(t):
        phi = 2 * math.pi * t / 1.0
        p = walk_legs(phi)
        p.update({
            "upper_arm.L": (-18 * math.sin(phi), 4, 0),
            "upper_arm.R": (-18 * math.sin(phi + math.pi), 4, 0),
            "forearm.L": (12 + 10 * max(0.0, -math.sin(phi)), 0, 0),
            "forearm.R": (12 + 10 * max(0.0, math.sin(phi)), 0, 0),
            "hips": (0, 2.5 * math.sin(phi), 5 * math.sin(phi)),
            "spine": (3, 0, 0),
            "chest": (0, 0, -7 * math.sin(phi)),
            "head": (0, 0, 3 * math.sin(phi)),
            "cape.1": (-6 - 3 * math.cos(2 * phi), 0, 0),
            "cape.2": (-4 - 4 * math.cos(2 * phi + 0.6), 0, 0),
            "root_loc": (0.035 * math.cos(2 * phi), 0),
        })
        return p
    return 1.0, True, pose


def clip_kos(hero):
    def pose(t):
        phi = 2 * math.pi * t / 0.62
        p = walk_legs(phi, amp=40, knee=80, center=15)
        p.update({
            "upper_arm.L": (10 - 35 * math.sin(phi), 6, 0),
            "upper_arm.R": (10 - 35 * math.sin(phi + math.pi), 6, 0),
            "forearm.L": (75, 0, 0),
            "forearm.R": (75, 0, 0),
            "hips": (0, 2, 7 * math.sin(phi)),
            "spine": (12, 0, 0),
            "chest": (2, 0, -10 * math.sin(phi)),
            "head": (-8, 0, 4 * math.sin(phi)),
            "cape.1": (-25 - 6 * math.cos(2 * phi), 0, 0),
            "cape.2": (-15 - 8 * math.cos(2 * phi + 0.6), 0, 0),
            "root_loc": (0.07 * math.cos(2 * phi) - 0.03, 0),
        })
        return p
    return 0.62, True, pose


def clip_balta(hero):
    ready = {"upper_arm.L": (50, -10, 0), "upper_arm.R": (50, -10, 0), "forearm.L": (40, 0, 0), "forearm.R": (40, 0, 0), "spine": (5, 0, 0),
             "thigh.L": (8, 0, 0), "thigh.R": (-6, 0, 0), "shin.L": (-10, 0, 0), "shin.R": (-6, 0, 0)}
    windup = {"upper_arm.L": (170, 8, 0), "upper_arm.R": (170, 8, 0), "forearm.L": (35, 0, 0), "forearm.R": (35, 0, 0),
              "spine": (-8, 0, 0), "chest": (-8, 0, 0), "head": (-6, 0, 0), "thigh.L": (8, 0, 0), "thigh.R": (-6, 0, 0),
              "shin.L": (-8, 0, 0), "shin.R": (-6, 0, 0), "root_loc": (0.03, 0)}
    impact = {"upper_arm.L": (70, -12, 0), "upper_arm.R": (70, -12, 0), "forearm.L": (12, 0, 0), "forearm.R": (12, 0, 0),
              "spine": (24, 0, 0), "chest": (10, 0, 0), "head": (8, 0, 0), "thigh.L": (18, 0, 0), "thigh.R": (-4, 0, 0),
              "shin.L": (-26, 0, 0), "shin.R": (-18, 0, 0), "root_loc": (-0.09, 0)}
    follow = {**impact, "upper_arm.L": (55, -12, 0), "upper_arm.R": (55, -12, 0), "forearm.L": (25, 0, 0), "forearm.R": (25, 0, 0), "spine": (18, 0, 0)}
    keys = [(0.0, ready), (0.45, windup), (0.62, impact), (0.8, follow), (1.3, ready)]
    return 1.3, True, lambda t: blend_poses(keys, t)


CROUCH = {"thigh.L": (75, 4, 0), "thigh.R": (70, 4, 0), "shin.L": (-112, 0, 0), "shin.R": (-108, 0, 0), "foot.L": (36, 0, 0), "foot.R": (34, 0, 0),
          "spine": (30, 0, 0), "chest": (14, 0, 0), "neck": (8, 0, 0), "root_loc": (-0.55, 0.05)}


def clip_topla(hero):
    hand = hero["wave"]
    rest_hand = other(hand)
    reach = {**CROUCH, "upper_arm." + hand: (58, -6, 0), "forearm." + hand: (10, 0, 0), "upper_arm." + rest_hand: (35, 4, 0), "forearm." + rest_hand: (40, 0, 0)}
    pick = {**reach, "forearm." + hand: (28, 0, 0), "hand." + hand: (20, 0, 0)}
    lift = {**reach, "upper_arm." + hand: (42, -4, 0), "forearm." + hand: (105, 0, 0)}
    keys = [(0.0, reach), (0.6, pick), (0.9, reach), (1.2, pick), (1.6, lift), (2.2, reach)]
    return 2.2, True, lambda t: blend_poses(keys, t)


def clip_tasi(hero):
    def pose(t):
        phi = 2 * math.pi * t / 1.1
        p = walk_legs(phi, amp=20, knee=26)
        p.update({
            "upper_arm.L": (28, 18, 0),
            "upper_arm.R": (28, 18, 0),
            "forearm.L": (120, 0, 0),
            "forearm.R": (120, 0, 0),
            "spine": (8, 0, 0),
            "chest": (0, 0, -4 * math.sin(phi)),
            "head": (4, 0, 2 * math.sin(phi)),
            "root_loc": (0.03 * math.cos(2 * phi) - 0.02, 0),
        })
        return p
    return 1.1, True, pose


SIT = {"thigh.L": (88, 6, 0), "thigh.R": (88, 6, 0), "shin.L": (-90, 0, 0), "shin.R": (-90, 0, 0), "spine": (6, 0, 0),
       "upper_arm.L": (32, 0, 0), "upper_arm.R": (32, 0, 0), "forearm.L": (38, 0, 0), "forearm.R": (38, 0, 0), "root_loc": (-0.75, 0.0)}


def clip_otur(hero):
    def pose(t):
        phi = 2 * math.pi * t / 3.0
        p = dict(SIT)
        p["chest"] = (2 * math.sin(phi), 0, 0)
        p["head"] = (2, 0, 6 * math.sin(phi))
        return p
    return 3.0, True, pose


def clip_sohbet(hero):
    hand = hero["wave"]
    def pose(t):
        phi = 2 * math.pi * t / 3.0
        p = dict(SIT)
        p["upper_arm." + hand] = (45 + 10 * math.sin(2 * phi), -10, 0)
        p["forearm." + hand] = (70 + 25 * math.sin(2 * phi), 0, 15 * math.sin(phi))
        p["chest"] = (3, 0, 8 * math.sin(phi))
        p["head"] = (4 + 4 * math.sin(2 * phi), 6 * math.sin(phi), 0)
        return p
    return 3.0, True, pose


def clip_selam(hero):
    hand = hero["wave"]
    def pose(t):
        phi = 2 * math.pi * t / 1.8
        return {
            "upper_arm." + hand: (12, 158, 0),
            "forearm." + hand: (14, 25 * math.sin(2 * phi), 0),
            "hand." + hand: (0, 10 * math.sin(2 * phi), 0),
            "upper_arm." + other(hand): (4, 4, 0),
            "forearm." + other(hand): (8, 0, 0),
            "head": (0, 7 if hand == "L" else -7, 0),
            "chest": (0, -3 if hand == "L" else 3, 0),
            "root_loc": (0.01 * math.sin(2 * phi), 0),
        }
    return 1.8, True, pose


def clip_esne(hero):
    rest = {}
    up = {"upper_arm.L": (168, 14, 0), "upper_arm.R": (168, 14, 0), "forearm.L": (20, 0, 0), "forearm.R": (20, 0, 0),
          "spine": (-6, 0, 0), "chest": (-12, 0, 0), "head": (-16, 0, 0), "root_loc": (0.04, 0)}
    keys = [(0.0, rest), (1.0, up), (2.0, up), (3.0, rest)]
    return 3.0, False, lambda t: blend_poses(keys, t)


def clip_cadir(hero):
    def pose(t):
        phi = 2 * math.pi * t / 1.6
        p = {
            "thigh.L": (45 + 12 * math.sin(phi), 0, 0),
            "thigh.R": (45 - 12 * math.sin(phi), 0, 0),
            "shin.L": (-72, 0, 0),
            "shin.R": (-72, 0, 0),
            "foot.L": (25, 0, 0),
            "foot.R": (25, 0, 0),
            "spine": (42, 0, 0),
            "chest": (10, 0, 0),
            "head": (-14, 0, 0),
            "upper_arm.L": (30, 6, 0),
            "upper_arm.R": (30, 6, 0),
            "forearm.L": (30, 0, 0),
            "forearm.R": (30, 0, 0),
            "root_loc": (-0.45, 0.0),
        }
        return p
    return 1.6, True, pose


def clip_yika(hero):
    down = {**CROUCH, "upper_arm.L": (70, -8, 0), "upper_arm.R": (70, -8, 0), "forearm.L": (14, 0, 0), "forearm.R": (14, 0, 0), "head": (16, 0, 0)}
    cup = {**down, "hand.L": (25, 0, 0), "hand.R": (25, 0, 0)}
    face = {**CROUCH, "upper_arm.L": (44, -14, 0), "upper_arm.R": (44, -14, 0), "forearm.L": (128, 0, 0), "forearm.R": (128, 0, 0), "head": (22, 0, 0)}
    keys = [(0.0, down), (0.8, cup), (1.3, face), (1.9, face), (2.6, down)]
    return 2.6, True, lambda t: blend_poses(keys, t)


def clip_yay(hero):
    """Av atışı, okçuluk evreleriyle: sırttaki sadaktan ok al, yaya yerleştir, yayı kaldır, çek, çeneye sabitle, nişan
    al, bırak; bıraktıktan sonra yay kolu bir an uzalı kalır, çeken el omza doğru savrulur, sonra gevşer.
    Okun bırakıldığı an oyunda BOW_RELEASE (1,85 sn)."""
    bow, draw = hero["bow"], other(hero["bow"])
    turn = 25 if bow == "L" else -25
    rest = {"upper_arm." + bow: (10, 4, 0), "upper_arm." + draw: (10, 4, 0), "forearm." + bow: (8, 0, 0), "forearm." + draw: (8, 0, 0)}
    feet = {"thigh.L": (6, 4, 0), "thigh.R": (-6, 4, 0), "shin.L": (-6, 0, 0), "shin.R": (-4, 0, 0)}
    quiver = {**rest, **feet, "upper_arm." + draw: (158, 22, 0), "forearm." + draw: (118, 0, 0), "head": (0, 0, turn * 0.5)}
    nock = aim_key(feet, -30, 0.0, twist=0.6)
    raise_ = aim_key(feet, -4, 0.45, twist=0.9)
    anchor = aim_key(feet, 0, 1.0)
    aim = aim_key({**feet, "spine": (1, 0, 0)}, 0, 1.0)
    loose = aim_key(feet, 0, 1.45)
    follow = aim_key(feet, 2, 1.5)
    keys = [(0.0, rest), (0.32, quiver), (0.62, nock), (0.98, raise_), (1.45, anchor), (1.83, aim), (1.87, loose), (2.12, follow), (2.6, rest)]
    return 2.6, True, lambda t: blend_poses(keys, t)


# ── Dövüş ve av klipleri ───────────────────────────────────────────
# Zamanlama ilkesi: hazırlık → vuruş → toparlanma. Hazırlık ve toparlanma kısa (hantal durmasın), vuruşta iki karelik
# duraksama (darbe hissi). Her kahraman kendi donanımıyla: egetunce kılıç (sağ) ve lavanta (sol), mhellingtr yay (sol),
# BinTaş sol avucunda ateş küresi, sağ eli boş. Oyunda zamanlar: story/combat.ts (aynı sayılar).

STANCE = {"thigh.L": (18, 6, 0), "thigh.R": (-10, 6, 0), "shin.L": (-22, 0, 0), "shin.R": (-16, 0, 0), "foot.L": (4, 0, 0), "foot.R": (10, 0, 0),
          "spine": (8, 0, 0), "head": (0, 0, -12), "root_loc": (-0.08, 0)}
WIDE = {"thigh.L": (14, 12, 0), "thigh.R": (-8, 12, 0), "shin.L": (-14, 0, 0), "shin.R": (-12, 0, 0), "foot.L": (2, 0, 0), "foot.R": (6, 0, 0)}
LUNGE = {"thigh.L": (40, 6, 0), "thigh.R": (-20, 6, 0), "shin.L": (-42, 0, 0), "shin.R": (-26, 0, 0), "foot.L": (6, 0, 0), "foot.R": (16, 0, 0)}


def guard(hero):
    """Dövüşe hazır kollar."""
    k = hero["kit"]
    if k == "kilic":
        # Yüksek muhafaza: kılıç önde, ucu yukarı ve biraz içe.
        return {"upper_arm.R": (55, -8, 10), "forearm.R": (65, 0, 0), "upper_arm.L": (30, 12, 0), "forearm.L": (75, 0, 0), "sword": (52, 12)}
    if k == "yay":
        # Yay önde aşağıda, ok yayda, kiriş az gergin: hazır okçu. guard_aim: (yükseliş, sola dönüş).
        elev, turn = hero.get("guard_aim", (-55, 0))
        return aim_key({}, elev, 0.12, turn=turn, twist=0.35)
    return {"upper_arm.L": (12, 4, 0), "upper_arm.R": (45, 14, 0), "forearm.R": (55, 0, 0), "hand.R": (-20, 0, 0)}


def ready(hero):
    return {**STANCE, "chest": (0, 0, 14), **guard(hero)}


def clip_hazir(hero):
    arms = guard(hero)
    def pose(t):
        phi = 2 * math.pi * t / 1.6
        p = {**STANCE, **arms}
        p["chest"] = (2 * math.sin(phi), 0, 14)
        p["shin.L"] = (-22 - 4 * math.sin(2 * phi), 0, 0)
        p["shin.R"] = (-16 - 4 * math.sin(2 * phi), 0, 0)
        p["root_loc"] = (-0.08 + 0.025 * math.sin(2 * phi), 0)
        p["cape.1"] = (-3 - 2 * math.sin(phi), 0, 0)
        return p
    return 1.6, True, pose


def clip_sinsi(hero):
    """Avda gizli yürüyüş: dizler bükük, gövde öne eğik, baş av yönüne kalkık, ayaklar yavaş ve dikkatli."""
    k = hero["kit"]
    if k == "yay":
        # Sinsi yürürken yay önde aşağıda, ok yayda.
        arms = {"bow_aim": (-50, 0, 0.1, 1.0)}
    elif k == "kilic":
        arms = {"upper_arm.R": (25, 6, 0), "forearm.R": (35, 0, 0), "upper_arm.L": (25, 8, 0), "forearm.L": (50, 0, 0), "sword": (-25, 8)}
    else:
        arms = {"upper_arm.L": (8, 4, 0), "upper_arm.R": (25, 10, 0), "forearm.R": (40, 0, 0)}
    def pose(t):
        phi = 2 * math.pi * t / 1.6
        p = walk_legs(phi, amp=18, knee=30, center=30)
        for s in ("L", "R"):
            p["shin." + s] = (p["shin." + s][0] - 38, 0, 0)
            p["foot." + s] = (p["foot." + s][0] + 16, 0, 0)
        p.update(arms)
        p.update({
            "spine": (26, 0, 0),
            "chest": (8, 0, -4 * math.sin(phi)),
            "neck": (4, 0, 0),
            "head": (-24, 0, 2 * math.sin(phi)),
            "hips": (0, 2 * math.sin(phi), 4 * math.sin(phi)),
            "cape.1": (-4, 0, 0),
            "root_loc": (-0.4 + 0.02 * math.cos(2 * phi), 0),
        })
        return p
    return 1.6, True, pose


def clip_kacis(hero):
    """Geri sıçrayarak kaçış: çömel, geri zıpla, kollar açılır, kon, toparlan."""
    r = ready(hero)
    crouch = {**r, "shin.L": (-46, 0, 0), "shin.R": (-40, 0, 0), "thigh.L": (34, 6, 0), "thigh.R": (6, 6, 0), "spine": (16, 0, 0), "root_loc": (-0.24, 0)}
    air = {**r, "thigh.L": (-10, 8, 0), "thigh.R": (-24, 8, 0), "shin.L": (-34, 0, 0), "shin.R": (-26, 0, 0), "spine": (-14, 0, 0), "chest": (-6, 0, 10),
           "head": (8, 0, -10), "cape.1": (30, 0, 0), "cape.2": (14, 0, 0), "root_loc": (0.24, -0.5)}
    if hero["kit"] == "kilic":
        air.update({"upper_arm.R": (40, 45, 0), "upper_arm.L": (40, 40, 0)})
    land = {**crouch, "root_loc": (-0.26, -0.62), "spine": (12, 0, 0)}
    keys = [(0.0, r), (0.12, crouch), (0.32, air), (0.5, land), (0.92, r)]
    return 0.92, False, lambda t: blend_poses(keys, t)


def clip_zafer(hero):
    """Zafer: çömel, zıpla, silah ya da kollar havada; inip öyle kalır."""
    k = hero["kit"]
    r = ready(hero)
    crouch = {**r, "shin.L": (-40, 0, 0), "shin.R": (-36, 0, 0), "thigh.L": (30, 6, 0), "thigh.R": (10, 6, 0), "spine": (14, 0, 0), "root_loc": (-0.2, 0)}
    if k == "kilic":
        up = {"upper_arm.R": (172, 6, 0), "forearm.R": (6, 0, 0), "upper_arm.L": (120, 40, 0), "forearm.L": (40, 0, 0), "sword": (82, -4)}
    elif k == "yay":
        up = {"upper_arm.L": (170, 8, 0), "forearm.L": (6, 0, 0), "hand.L": (0, 0, 0), "upper_arm.R": (120, 40, 0), "forearm.R": (60, 0, 0)}
    else:
        up = {"upper_arm.L": (40, 20, 0), "upper_arm.R": (160, 40, 0), "forearm.R": (10, 0, 0)}
    jump = {**WIDE, **up, "spine": (-6, 0, 0), "chest": (-10, 0, 0), "head": (-20, 0, 0), "cape.1": (20, 0, 0), "root_loc": (0.28, 0)}
    hold = {**WIDE, **up, "spine": (-4, 0, 0), "chest": (-8, 0, 0), "head": (-18, 0, 0), "root_loc": (0.0, 0)}
    keys = [(0.0, r), (0.22, crouch), (0.45, jump), (0.68, hold), (2.0, hold)]
    return 2.0, False, lambda t: blend_poses(keys, t)


def clip_saldiri1(hero):
    """Hızlı vuruş. Kılıç: yatay kesik · yay: hızlı atış (bırakış 0,42 sn) · ateş: sağ avuçtan kor (0,4 sn)."""
    k = hero["kit"]
    r = ready(hero)
    if k == "kilic":
        # Kılıç sağ arkadan önden geçip sola savrulur (yatay kesik).
        wind = {**r, "upper_arm.R": (75, 55, -40), "forearm.R": (95, 0, 0), "chest": (0, 0, -34), "spine": (6, 0, 0), "head": (0, 0, 20), "sword": (10, -135)}
        strike = {**r, **LUNGE, "upper_arm.R": (85, -35, 30), "forearm.R": (15, 0, 0), "chest": (0, 0, 38), "spine": (14, 0, 0), "head": (0, 0, -20), "root_loc": (-0.14, 0.28), "sword": (2, 10)}
        follow = {**strike, "upper_arm.R": (70, -55, 35), "forearm.R": (30, 0, 0), "chest": (0, 0, 44), "sword": (-6, 72)}
        keys = [(0.0, r), (0.2, wind), (0.32, strike), (0.38, strike), (0.54, follow), (0.95, r)]
        return 0.95, False, lambda t: blend_poses(keys, t)
    if k == "yay":
        lift = aim_key(STANCE, -6, 0.4, twist=0.8)
        anchor = aim_key(STANCE, 0, 1.0)
        loose = aim_key(STANCE, 0, 1.45)
        follow = aim_key(STANCE, 1, 1.5)
        keys = [(0.0, r), (0.18, lift), (0.38, anchor), (0.43, loose), (0.62, follow), (1.0, r)]
        return 1.0, False, lambda t: blend_poses(keys, t)
    wind = {**r, "upper_arm.R": (-20, 30, 0), "forearm.R": (105, 0, 0), "chest": (0, 0, -26), "head": (0, 0, 14)}
    push = {**r, **LUNGE, "upper_arm.R": (88, -6, 0), "forearm.R": (4, 0, 0), "hand.R": (-40, 0, 0), "chest": (0, 0, 22), "spine": (12, 0, 0), "root_loc": (-0.12, 0.22)}
    keys = [(0.0, r), (0.22, wind), (0.4, push), (0.47, push), (1.0, r)]
    return 1.0, False, lambda t: blend_poses(keys, t)


def clip_saldiri2(hero):
    """Ağır vuruş. Kılıç: tepeden iniş (darbe 0,5) · yay: güçlü atış (çömel, tam çek, bekle, bırak 1,3) ·
    ateş: iki elle ateş küresi (fırlatış 0,85)."""
    k = hero["kit"]
    r = ready(hero)
    if k == "kilic":
        # Kılıç başın arkasından tepeden geçip öne-aşağı iner.
        wind = {**r, "upper_arm.R": (175, 12, 0), "forearm.R": (70, 0, 0), "upper_arm.L": (60, 20, 0), "spine": (-10, 0, 0), "chest": (-10, 0, 0),
                "head": (-10, 0, 0), "root_loc": (0.05, -0.05), "sword": (150, 0)}
        strike = {**r, **LUNGE, "upper_arm.R": (62, -6, 0), "forearm.R": (4, 0, 0), "upper_arm.L": (40, 30, 0), "spine": (32, 0, 0), "chest": (12, 0, 0),
                  "head": (10, 0, 0), "thigh.L": (42, 6, 0), "shin.L": (-44, 0, 0), "root_loc": (-0.2, 0.38), "sword": (-26, 4)}
        follow = {**strike, "upper_arm.R": (50, -6, 0), "spine": (28, 0, 0), "sword": (-42, 4)}
        keys = [(0.0, r), (0.38, wind), (0.5, strike), (0.58, strike), (0.74, follow), (1.25, r)]
        return 1.25, False, lambda t: blend_poses(keys, t)
    if k == "yay":
        low = {**STANCE, "thigh.L": (25, 10, 0), "thigh.R": (-15, 10, 0), "shin.L": (-36, 0, 0), "shin.R": (-26, 0, 0), "root_loc": (-0.18, 0)}
        lift = aim_key(low, -8, 0.3, twist=0.8)
        anchor = aim_key({**low, "chest": (-6, 0, 0)}, 2, 1.0)
        loose = aim_key({**low, "chest": (-6, 0, 0), "root_loc": (-0.16, -0.14)}, 3, 1.5)
        follow = aim_key({**low, "root_loc": (-0.16, -0.14)}, 2, 1.55)
        keys = [(0.0, r), (0.35, lift), (0.8, anchor), (1.26, anchor), (1.31, loose), (1.52, follow), (1.9, r)]
        return 1.9, False, lambda t: blend_poses(keys, t)
    gather = {**r, **WIDE, "upper_arm.R": (160, 22, 0), "forearm.R": (58, 0, 0), "upper_arm.L": (50, 10, 0), "chest": (-8, 0, 0), "head": (-15, 0, 0),
              "root_loc": (0.04, 0)}
    throw = {**r, **LUNGE, "upper_arm.R": (95, -8, 0), "forearm.R": (8, 0, 0), "hand.R": (-30, 0, 0), "upper_arm.L": (70, -10, 0), "spine": (18, 0, 0),
             "chest": (6, 0, 0), "root_loc": (-0.14, 0.3)}
    keys = [(0.0, r), (0.65, gather), (0.85, throw), (0.93, throw), (1.7, r)]
    return 1.7, False, lambda t: blend_poses(keys, t)


def clip_yetenek(hero):
    """İmza yeteneği. egetunce Gün Kılıcı: kılıç göğe, ışık toplanır, yere iner (darbe 1,72) ·
    mhellingtr Takımyıldız Atışı: göğe nişan, bırak (1,75) · BinTaş Bin Taş Ocağı: avuçlar yere (kor 0,55), kalkar,
    kollar açılır, kanatlar parlar (1,5)."""
    k = hero["kit"]
    r = ready(hero)
    if k == "kilic":
        # Kılıç dimdik göğe, sonra başın arkasına yüklenir, tepeden geçip yere iner.
        up = {**WIDE, "upper_arm.R": (172, 4, 0), "forearm.R": (4, 0, 0), "upper_arm.L": (40, 20, 0), "forearm.L": (60, 0, 0),
              "chest": (-8, 0, 0), "head": (-24, 0, 0), "root_loc": (-0.04, 0), "sword": (86, 0)}
        hold = {**up, "chest": (-10, 0, 0), "head": (-26, 0, 0), "sword": (88, 0)}
        load = {**hold, "shin.L": (-40, 0, 0), "shin.R": (-36, 0, 0), "thigh.L": (30, 12, 0), "thigh.R": (8, 12, 0), "spine": (6, 0, 0), "root_loc": (-0.18, 0),
                "upper_arm.R": (178, 4, 0), "forearm.R": (60, 0, 0), "sword": (148, 0)}
        slam = {**r, **LUNGE, "upper_arm.R": (55, -4, 0), "forearm.R": (0, 0, 0), "upper_arm.L": (50, 40, 0), "spine": (36, 0, 0), "chest": (14, 0, 0),
                "head": (12, 0, 0), "thigh.L": (40, 6, 0), "shin.L": (-46, 0, 0), "thigh.R": (-18, 6, 0), "shin.R": (-30, 0, 0), "root_loc": (-0.26, 0.34),
                "sword": (-46, 2)}
        keys = [(0.0, r), (0.45, up), (1.35, hold), (1.55, load), (1.72, slam), (1.8, slam), (2.0, {**slam, "spine": (30, 0, 0), "sword": (-52, 2)}), (2.6, r)]
        return 2.6, False, lambda t: blend_poses(keys, t)
    if k == "yay":
        draw = "R"
        quiver = {**WIDE, "upper_arm." + draw: (165, 25, 0), "forearm." + draw: (120, 0, 0), "head": (0, 0, 15), "bow_aim": (-55, 0, 0.0, 0.6)}
        nock = aim_key({**WIDE, "chest": (-8, 0, 0), "head": (-20, 0, 0)}, 45, 0.0, twist=0.6)
        drawn = aim_key({**WIDE, "chest": (-14, 0, 0), "spine": (-8, 0, 0), "head": (-30, 0, 0)}, 68, 1.0)
        loose = aim_key({**WIDE, "chest": (-14, 0, 0), "spine": (-8, 0, 0), "head": (-32, 0, 0)}, 68, 1.5)
        watch = aim_key({**WIDE, "chest": (-14, 0, 0), "spine": (-8, 0, 0), "head": (-40, 0, 0)}, 70, 1.55)
        keys = [(0.0, r), (0.35, quiver), (0.65, nock), (1.2, drawn), (1.72, drawn), (1.77, loose), (2.15, watch), (2.9, r)]
        return 2.9, False, lambda t: blend_poses(keys, t)
    down = {**CROUCH, "upper_arm.R": (62, -8, 0), "forearm.R": (12, 0, 0), "hand.R": (30, 0, 0), "upper_arm.L": (40, -10, 0), "spine": (38, 0, 0),
            "chest": (12, 0, 0), "head": (10, 0, 0)}
    rise = {**WIDE, "upper_arm.R": (150, 70, 0), "forearm.R": (10, 0, 0), "upper_arm.L": (60, 50, 0), "chest": (-10, 0, 0), "head": (-18, 0, 0),
            "cape.1": (16, 0, 0), "root_loc": (0.04, 0)}
    keys = [(0.0, r), (0.45, down), (1.2, down), (1.55, rise), (2.3, rise), (2.9, r)]
    return 2.9, False, lambda t: blend_poses(keys, t)


def clip_koruma(hero):
    """Savunma yeteneği. egetunce Lavanta Kalkanı: demet öne-yukarı (kubbe 0,4) · mhellingtr Gök Kubbe: yay iki elle
    başın üstünde (kubbe 0,45) · BinTaş Alev Kanatları: kollar göğüste çapraz, sonra iki yana açılır (0,6)."""
    k = hero["kit"]
    r = ready(hero)
    if k == "kilic":
        raise_ = {**r, "upper_arm.L": (120, 14, 0), "forearm.L": (25, 0, 0), "hand.L": (-20, 0, 0), "upper_arm.R": (45, -25, 0), "forearm.R": (70, 0, 0),
                  "chest": (0, 0, -10), "head": (-8, 0, 0), "sword": (-12, 28)}
        breathe = {**raise_, "upper_arm.L": (124, 14, 0), "chest": (-2, 0, -10)}
        keys = [(0.0, r), (0.35, raise_), (1.1, breathe), (1.9, raise_), (2.3, r)]
        return 2.3, False, lambda t: blend_poses(keys, t)
    if k == "yay":
        up = {**r, **WIDE, "upper_arm.L": (165, 25, 0), "forearm.L": (25, 0, 0), "hand.L": (0, 0, 90), "upper_arm.R": (165, 25, 0), "forearm.R": (25, 0, 0),
              "chest": (-6, 0, 0), "head": (-25, 0, 0), "root_loc": (0.0, 0)}
        keys = [(0.0, r), (0.4, up), (2.0, up), (2.4, r)]
        return 2.4, False, lambda t: blend_poses(keys, t)
    cross = {**r, "upper_arm.R": (85, -35, 0), "forearm.R": (95, 0, 0), "upper_arm.L": (30, -20, 0), "chest": (6, 0, 0), "spine": (12, 0, 0), "head": (8, 0, 0)}
    spread = {**r, **WIDE, "upper_arm.R": (110, 75, 0), "forearm.R": (5, 0, 0), "upper_arm.L": (50, 45, 0), "chest": (-10, 0, 0), "head": (-12, 0, 0),
              "cape.1": (14, 0, 0), "root_loc": (0.05, 0)}
    keys = [(0.0, r), (0.3, cross), (0.6, spread), (1.9, spread), (2.3, r)]
    return 2.3, False, lambda t: blend_poses(keys, t)


# ── Boş vakit klipleri ─────────────────────────────────────────────
# Talimden önce ısınma (herkes), ateş başında kılıç bakımı (egetunce), gece yıldız gözlemi (mhellingtr), ocak başında
# alev dansı (BinTaş). Hepsi döngü; gün düzeni (daySchedule.ts) uzunluklarını CLIP_LENGTH'te bilir.

def clip_isinma(hero):
    """Isınma: kollar iki yana çember çizer, gövde sağa sola esner, iki kez çömelip kalkar."""
    k = hero["kit"]
    def pose(t):
        phi = 2 * math.pi * t / 3.2
        squat = (1 - math.cos(2 * phi)) / 2
        p = dict(WIDE)
        p["thigh.L"] = (14 + 22 * squat, 12, 0)
        p["thigh.R"] = (-8 + 26 * squat, 12, 0)
        p["shin.L"] = (-14 - 34 * squat, 0, 0)
        p["shin.R"] = (-12 - 34 * squat, 0, 0)
        p["foot.L"] = (2 + 10 * squat, 0, 0)
        p["foot.R"] = (6 + 10 * squat, 0, 0)
        p["upper_arm.L"] = (80 + 55 * math.sin(2 * phi), 70, 0)
        p["upper_arm.R"] = (80 + 55 * math.sin(2 * phi + math.pi), 70, 0)
        p["forearm.L"] = (12, 0, 0)
        p["forearm.R"] = (12, 0, 0)
        p["spine"] = (4 + 10 * squat, 9 * math.sin(phi), 0)
        p["chest"] = (0, 12 * math.sin(phi), 0)
        p["head"] = (0, -6 * math.sin(phi), 0)
        p["root_loc"] = (-0.32 * squat, 0)
        if k == "kilic":
            p["sword"] = (70, -40 + 20 * math.sin(2 * phi))
        return p
    return 3.2, True, pose


def clip_bileme(hero):
    """Kılıç bakımı: oturur, kılıcı önünde dik tutar, öbür eliyle ağzını siler; kılıcı çevirip bakar."""
    tool, other_hand = hero["tool"], other(hero["tool"])
    def pose(t):
        phi = 2 * math.pi * t / 4.0
        stroke = math.sin(2 * phi)
        p = dict(SIT)
        p["upper_arm." + tool] = (42, -12, 0)
        p["forearm." + tool] = (78, 0, 0)
        p["upper_arm." + other_hand] = (50 + 8 * stroke, -22, 0)
        p["forearm." + other_hand] = (92 + 18 * stroke, 0, 0)
        p["spine"] = (10, 0, 0)
        p["chest"] = (4, 0, 6 * math.sin(phi))
        p["head"] = (16, 0, 8 * math.sin(phi))
        p["sword"] = (84, 6 + 16 * math.sin(phi))
        return p
    return 4.0, True, pose


def clip_gozlem(hero):
    """Yıldız gözlemi: oturur, geriye yaslanır, bir eliyle göğü gösterir, başı yıldızdan yıldıza gezer."""
    hand = hero["wave"]
    support = other(hand)
    def pose(t):
        phi = 2 * math.pi * t / 4.0
        p = dict(SIT)
        p["spine"] = (-10, 0, 0)
        p["chest"] = (-8, 0, 10 * math.sin(phi))
        p["neck"] = (-8, 0, 0)
        p["head"] = (-30 + 4 * math.sin(2 * phi), 0, 16 * math.sin(phi))
        p["upper_arm." + hand] = (150 + 10 * math.sin(phi), 14 + 10 * math.cos(phi), 0)
        p["forearm." + hand] = (8, 0, 0)
        p["upper_arm." + support] = (-30, 18, 0)
        p["forearm." + support] = (6, 0, 0)
        return p
    return 4.0, True, pose


def clip_alev_dansi(hero):
    """Alev dansı: ocak başında ağır ağır döner, kollar başının üstünde çember çizer, kalça sağa sola salınır."""
    def pose(t):
        phi = 2 * math.pi * t / 3.6
        p = dict(WIDE)
        p["thigh.L"] = (10 + 8 * math.sin(phi), 10, 0)
        p["thigh.R"] = (-6 - 8 * math.sin(phi), 10, 0)
        p["shin.L"] = (-14 - 8 * max(0.0, math.sin(phi)), 0, 0)
        p["shin.R"] = (-12 - 8 * max(0.0, -math.sin(phi)), 0, 0)
        p["hips"] = (0, 7 * math.sin(phi), 10 * math.sin(phi))
        p["spine"] = (0, -5 * math.sin(phi), 0)
        p["chest"] = (-4, 0, -18 * math.sin(phi))
        p["head"] = (-10, 0, 10 * math.sin(phi + 0.6))
        p["upper_arm.L"] = (140 + 25 * math.sin(phi), 40 + 18 * math.cos(phi), 0)
        p["forearm.L"] = (30 + 15 * math.sin(phi + 1), 0, 0)
        p["upper_arm.R"] = (120 + 25 * math.sin(phi + math.pi), 45 + 18 * math.cos(phi + math.pi), 0)
        p["forearm.R"] = (45 + 15 * math.sin(phi + 2), 0, 0)
        p["cape.1"] = (8 * math.sin(phi), 0, 0)
        p["root_loc"] = (0.04 * math.sin(2 * phi), 0)
        return p
    return 3.6, True, pose


# ── Av klipleri ────────────────────────────────────────────────────
# Geyik, tavşan ve kuş avının evreleri (oyunda story/huntScenes.ts): iz sürme, diz çöküp nişan, göğe nişan, hızlı atış,
# avın başında saygı, sırtlama ve asacağa asma. Okun bırakıldığı anlar oyunda aynı sayılarla (HUNT_RELEASE).

# Diz çökme: sağ diz yerde, sol ayak önde basar; kalça shin boyu kadar yukarıda.
KNEEL = {"thigh.L": (88, 6, 0), "shin.L": (-88, 0, 0), "foot.L": (0, 0, 0), "thigh.R": (-4, 6, 0), "shin.R": (-86, 0, 0), "foot.R": (40, 0, 0),
         "spine": (4, 0, 0), "root_loc": (-0.76, 0.0)}


def clip_iz(hero):
    """İz sürme: çömelir, ize dokunur, toprağı parmaklarında ezer, izin gittiği yöne bakar, eliyle rüzgârı yoklar."""
    hand = hero["wave"]
    rest_hand = other(hand)
    turn = 16 if hand == "L" else -16
    low = {**CROUCH, "root_loc": (-0.5, 0.05)}
    touch = {**low, "upper_arm." + hand: (62, -4, 0), "forearm." + hand: (12, 0, 0), "hand." + hand: (25, 0, 0),
             "upper_arm." + rest_hand: (30, 6, 0), "forearm." + rest_hand: (50, 0, 0), "head": (18, 0, 0)}
    rub = {**touch, "forearm." + hand: (42, 0, 0), "hand." + hand: (8, 0, 0), "head": (14, 0, 0)}
    look = {**low, "upper_arm." + hand: (30, 6, 0), "forearm." + hand: (60, 0, 0), "upper_arm." + rest_hand: (30, 6, 0),
            "forearm." + rest_hand: (50, 0, 0), "spine": (18, 0, 0), "neck": (-6, 0, 0), "head": (-14, 0, 0), "chest": (6, 0, turn)}
    wind = {**look, "upper_arm." + rest_hand: (128, 22, 0), "forearm." + rest_hand: (18, 0, 0), "hand." + rest_hand: (0, 0, 30), "head": (-20, 0, 0)}
    keys = [(0.0, touch), (0.6, rub), (1.0, touch), (1.6, look), (2.3, wind), (3.1, wind), (3.6, look), (4.0, touch)]
    return 4.0, True, lambda t: blend_poses(keys, t)


def clip_diz_nisan(hero):
    """Diz çöküp nişan (geyik): sadaktan ok, yaya yerleştir, kaldır, çek, nefesi tut, bırak (2,6 sn)."""
    bow, draw = hero["bow"], other(hero["bow"])
    turn = 25 if bow == "L" else -25
    rest = {**KNEEL, "upper_arm." + bow: (30, 6, 0), "forearm." + bow: (20, 0, 0), "hand." + bow: (-30, 0, 0),
            "upper_arm." + draw: (20, 4, 0), "forearm." + draw: (40, 0, 0)}
    quiver = {**rest, "upper_arm." + draw: (158, 22, 0), "forearm." + draw: (118, 0, 0), "head": (0, 0, turn * 0.5)}
    nock = aim_key(KNEEL, -25, 0.0, twist=0.6)
    raise_ = aim_key(KNEEL, -2, 0.4, twist=0.9)
    anchor = aim_key(KNEEL, 1, 1.0)
    breathe = aim_key({**KNEEL, "spine": (7, 0, 0), "chest": (-2, 0, 0)}, 1, 1.0)
    loose = aim_key(KNEEL, 1, 1.45)
    follow = aim_key(KNEEL, 2, 1.5)
    keys = [(0.0, rest), (0.4, quiver), (0.8, nock), (1.25, raise_), (1.75, anchor), (2.25, breathe), (2.58, anchor), (2.62, loose),
            (2.95, follow), (3.6, rest)]
    return 3.6, True, lambda t: blend_poses(keys, t)


def clip_gok_nisan(hero):
    """Göğe nişan (kuş): yay başın üstüne kalkar, gövde uçan kuşu izleyerek döner, bırak (1,95 sn), okun ardından bakar."""
    bow, draw = hero["bow"], other(hero["bow"])
    s = 1 if bow == "L" else -1
    rest = {**WIDE, "upper_arm." + bow: (20, 6, 0), "forearm." + bow: (10, 0, 0), "upper_arm." + draw: (14, 4, 0), "forearm." + draw: (20, 0, 0),
            "head": (-20, 0, 0)}
    quiver = {**rest, "upper_arm." + draw: (160, 22, 0), "forearm." + draw: (118, 0, 0), "head": (-28, 0, 0)}
    lean = {**WIDE, "chest": (-6, 0, 0), "head": (-22, 0, 0)}
    back = {**WIDE, "chest": (-12, 0, 0), "spine": (-8, 0, 0), "head": (-30, 0, 0)}
    nock = aim_key(lean, 35, 0.0, twist=0.6)
    drawn = aim_key(back, 52, 1.0)
    # Uçan kuşu izler: nişan yana kayar (gövde ve baş onunla döner).
    track = aim_key({**back, "hips": (0, 0, 8 * s)}, 56, 1.0, turn=14 * s)
    loose = aim_key({**back, "hips": (0, 0, 8 * s)}, 56, 1.45, turn=14 * s)
    watch = aim_key({**back, "head": (-38, 0, 0)}, 58, 1.5, turn=10 * s)
    keys = [(0.0, rest), (0.28, quiver), (0.55, nock), (1.0, drawn), (1.9, track), (1.95, loose), (2.3, watch), (2.8, rest)]
    return 2.8, True, lambda t: blend_poses(keys, t)


def clip_cabuk_atis(hero):
    """Hızlı atış (tavşan): sadaktan kap, kaldırırken çek, kısa nişan, bırak (0,66 sn)."""
    bow, draw = hero["bow"], other(hero["bow"])
    turn = 25 if bow == "L" else -25
    feet = {"thigh.L": (12, 6, 0), "thigh.R": (-8, 6, 0), "shin.L": (-16, 0, 0), "shin.R": (-10, 0, 0), "spine": (6, 0, 0)}
    rest = {**feet, "upper_arm." + bow: (24, 6, 0), "forearm." + bow: (14, 0, 0), "upper_arm." + draw: (14, 4, 0), "forearm." + draw: (24, 0, 0)}
    grab = {**rest, "upper_arm." + draw: (150, 22, 0), "forearm." + draw: (110, 0, 0)}
    lift = aim_key(feet, -6, 0.5, twist=0.8)
    anchor = aim_key(feet, -8, 1.0)
    loose = aim_key(feet, -8, 1.45)
    follow = aim_key(feet, -6, 1.5)
    keys = [(0.0, rest), (0.18, grab), (0.4, lift), (0.6, anchor), (0.66, loose), (0.86, follow), (1.3, rest)]
    return 1.3, True, lambda t: blend_poses(keys, t)


def clip_pusu(hero):
    """Pusu: çömelmiş, kıpırdamadan bekler (av başını kaldırınca); ok yayda, yay önde aşağıda; yalnızca nefes ve göz
    ucuyla bakış."""
    def pose(t):
        phi = 2 * math.pi * t / 2.4
        p = {**CROUCH, "root_loc": (-0.5, 0.0), "spine": (24, 0, 0), "chest": (6 + 1.2 * math.sin(phi), 0, 0), "neck": (2, 0, 0),
             "head": (-22, 0, 4 * math.sin(phi * 0.5)), "bow_aim": (-45, 0, 0.12, 1.0)}
        return p
    return 2.4, True, pose


def clip_saygi(hero):
    """Avın başında saygı: diz çöker, eli hayvanın üstünde, başı eğik; yavaşça okşar."""
    hand = hero["wave"]
    rest_hand = other(hand)
    def pose(t):
        phi = 2 * math.pi * t / 3.0
        p = dict(KNEEL)
        p.update({
            "spine": (22, 0, 0),
            "chest": (8 + 1.5 * math.sin(phi), 0, 0),
            "head": (24 + 3 * math.sin(phi), 0, 0),
            "upper_arm." + hand: (64, -4, 0),
            "forearm." + hand: (14 + 8 * math.sin(phi), 0, 0),
            "hand." + hand: (20, 0, 0),
            "upper_arm." + rest_hand: (26, 4, 0),
            "forearm." + rest_hand: (64, 0, 0),
        })
        return p
    return 3.0, True, pose


def clip_sirtla(hero):
    """Sırtlama: çömelir, iki eliyle kavrar (1,1 sn), göğsüne kaldırır, doğrulup omzuna alır; taşıma kollarıyla biter."""
    both = lambda pitch, side, fore: {"upper_arm.L": (pitch, side, 0), "upper_arm.R": (pitch, side, 0), "forearm.L": (fore, 0, 0), "forearm.R": (fore, 0, 0)}
    reach = {**CROUCH, **both(68, -10, 18), "head": (14, 0, 0)}
    grab = {**reach, **both(66, -10, 34), "hand.L": (20, 0, 0), "hand.R": (20, 0, 0)}
    heave = {**CROUCH, **both(40, 10, 110), "root_loc": (-0.4, 0.0), "spine": (16, 0, 0), "head": (4, 0, 0)}
    carry = {**both(28, 18, 120), "spine": (8, 0, 0), "head": (4, 0, 0)}
    keys = [(0.0, reach), (0.7, grab), (1.1, grab), (1.7, heave), (2.4, carry)]
    return 2.4, False, lambda t: blend_poses(keys, t)


def clip_as(hero):
    """Asacağa asma: omzundaki avı iki eliyle başının üstüne kaldırır, direğe asar (1,2 sn), kollarını indirir."""
    both = lambda pitch, side, fore: {"upper_arm.L": (pitch, side, 0), "upper_arm.R": (pitch, side, 0), "forearm.L": (fore, 0, 0), "forearm.R": (fore, 0, 0)}
    carry = {**both(28, 18, 120), "spine": (8, 0, 0), "head": (4, 0, 0)}
    lift = {**both(150, 12, 40), "spine": (-6, 0, 0), "head": (-14, 0, 0), "root_loc": (0.04, 0)}
    hang = {**both(156, 10, 24), "spine": (-4, 0, 0), "head": (-16, 0, 0), "root_loc": (0.05, 0)}
    down = {**both(40, 8, 40), "head": (-4, 0, 0)}
    keys = [(0.0, carry), (0.7, lift), (1.2, hang), (1.6, down), (2.2, {})]
    return 2.2, False, lambda t: blend_poses(keys, t)


# ── Yoldaş klipleri ────────────────────────────────────────────────
# Takipçilerin kamp işleri: yatağında uyku, kazan başı, ateş başında kopuz, nöbet, tavşan tuzağı.

def clip_uyu(hero):
    """Uyku: sırtüstü yatar (kök geriye devrilir, ayaklar dönüş noktası), bir dizi kalkık, eli göğsünde, başı yana dönük;
    göğüs ağır ağır inip kalkar."""
    def pose(t):
        phi = 2 * math.pi * t / 4.5
        b = math.sin(phi)
        return {
            "root": (-88, 0, 0),
            "root_loc": (0.0, 0.34),
            "thigh.L": (38, 6, 0),
            "shin.L": (-74, 0, 0),
            "foot.L": (20, 0, 0),
            "thigh.R": (6, 8, 0),
            "shin.R": (-12, 0, 0),
            "foot.R": (30, 0, 0),
            "upper_arm.L": (24, 30, 0),
            "forearm.L": (104, 0, 0),
            "upper_arm.R": (6, 18, 0),
            "forearm.R": (24, 0, 0),
            "spine": (0.8 * b, 0, 0),
            "chest": (1.8 * b, 0, 0),
            "neck": (4, 0, 0),
            "head": (6, 0, 28),
            "cape.1": (16, 0, 0),
        }
    return 4.5, True, pose


def clip_kazan(hero):
    """Kazan başı: iki eliyle kepçeyi tutar, kazanı çember çizerek karıştırır, başı kazana eğik."""
    def pose(t):
        phi = 2 * math.pi * t / 2.4
        c, s = math.cos(phi), math.sin(phi)
        return {
            "thigh.L": (6, 4, 0), "thigh.R": (-4, 4, 0), "shin.L": (-8, 0, 0), "shin.R": (-6, 0, 0),
            "spine": (16, 0, 0), "chest": (4, 0, 8 * s), "head": (20, 0, 6 * s),
            "upper_arm.R": (58 + 10 * s, -8 + 10 * c, 0), "forearm.R": (46 + 8 * c, 0, 0),
            "upper_arm.L": (62 + 10 * s, -16 + 10 * c, 0), "forearm.L": (40 + 8 * c, 0, 0),
            "root_loc": (0.01 * s, 0),
        }
    return 2.4, True, pose


def clip_kopuz(hero):
    """Kopuz: oturur, sol eli sapta, sağ eli tellere vurur; başı ve gövdesi ezgiyle sallanır."""
    def pose(t):
        phi = 2 * math.pi * t / 2.0
        strum = math.sin(4 * phi)
        p = dict(SIT)
        p.update({
            "upper_arm.L": (48, 34, 0), "forearm.L": (88, 0, 0), "hand.L": (0, 0, 10 * math.sin(2 * phi)),
            "upper_arm.R": (34, -8, 0), "forearm.R": (82 + 8 * strum, 0, 0), "hand.R": (14 * strum, 0, 0),
            "spine": (8 + 2 * math.sin(2 * phi), 0, 0), "chest": (4, 0, 6 * math.sin(phi)),
            "head": (12 + 3 * math.sin(2 * phi), 0, 8 * math.sin(phi)),
        })
        return p
    return 2.0, True, pose


def clip_nobet(hero):
    """Nöbet: ayakları açık, kalkan kolu önde, kılıç aşağıda; başı ağır ağır sağa sola bakınır, ağırlık ayaktan ayağa."""
    shield, blade = other(hero["tool"]), hero["tool"]
    def pose(t):
        phi = 2 * math.pi * t / 6.0
        look = math.sin(phi)
        return {
            "thigh.L": (4, 8, 0), "thigh.R": (-4, 8, 0), "shin.L": (-6, 0, 0), "shin.R": (-6, 0, 0),
            "upper_arm." + shield: (34, 10, 0), "forearm." + shield: (78, 0, 0),
            "upper_arm." + blade: (12, 6, 0), "forearm." + blade: (20, 0, 0),
            "spine": (2, 0, 0), "chest": (0, 0, 14 * look), "neck": (0, 0, 8 * look), "head": (-4, 0, 28 * look),
            "hips": (0, 1.5 * math.sin(2 * phi), 0),
            "cape.1": (-2 - 2 * math.sin(2 * phi), 0, 0),
            "root_loc": (0.006 * math.sin(2 * phi), 0),
        }
    return 6.0, True, pose


def clip_tuzak(hero):
    """Tuzak kurmak: çömelir, iki eliyle ilmeği yere yerleştirir, ipi çekip gerer, düğümler."""
    base = {**CROUCH, "head": (22, 0, 0)}
    lay = {**base, "upper_arm.L": (66, -8, 0), "forearm.L": (16, 0, 0), "hand.L": (20, 0, 0), "upper_arm.R": (64, 8, 0), "forearm.R": (20, 0, 0),
           "hand.R": (24, 0, 0)}
    pull = {**lay, "upper_arm.R": (50, 18, 0), "forearm.R": (60, 0, 0)}
    tie = {**lay, "hand.L": (40, 0, 0), "hand.R": (40, 0, 0), "forearm.L": (26, 0, 0)}
    keys = [(0.0, lay), (0.6, pull), (1.0, lay), (1.6, tie), (2.0, lay), (2.4, lay)]
    return 2.4, True, lambda t: blend_poses(keys, t)


def clip_cekic(hero):
    """Çekiç (demirci örsü, köprü kalası, yapı iskelesi): sol el işi tutar, sağ el çekici başının üstüne kaldırıp
    önüne, bel hizasına indirir; vuruşta kısa duraksama (darbe), gövde vuruşla öne eğilir. Döngü 1,1 sn."""
    tool = hero["tool"]
    hold = other(tool)
    legs = {"thigh.L": (10, 6, 0), "thigh.R": (-6, 6, 0), "shin.L": (-14, 0, 0), "shin.R": (-10, 0, 0), "root_loc": (-0.06, 0)}
    steady = {"upper_arm." + hold: (48, -6, 0), "forearm." + hold: (40, 0, 0), "hand." + hold: (10, 0, 0)}
    up = {**legs, **steady, "spine": (4, 0, 0), "chest": (-4, 0, 0), "head": (14, 0, 0),
          "upper_arm." + tool: (158, 10, 0), "forearm." + tool: (70, 0, 0), "hand." + tool: (-20, 0, 0)}
    hit = {**legs, **steady, "spine": (16, 0, 0), "chest": (6, 0, 0), "head": (22, 0, 0),
           "upper_arm." + tool: (52, -4, 0), "forearm." + tool: (28, 0, 0), "hand." + tool: (24, 0, 0), "root_loc": (-0.1, 0)}
    keys = [(0.0, up), (0.34, hit), (0.42, hit), (0.75, {**up, "upper_arm." + tool: (120, 8, 0), "forearm." + tool: (80, 0, 0)}), (1.1, up)]
    return 1.1, True, lambda t: blend_poses(keys, t)


CLIPS = {
    "bosta": clip_bosta,
    "yuru": clip_yuru,
    "kos": clip_kos,
    "balta": clip_balta,
    "yay": clip_yay,
    "topla": clip_topla,
    "tasi": clip_tasi,
    "otur": clip_otur,
    "sohbet": clip_sohbet,
    "selam": clip_selam,
    "esne": clip_esne,
    "cadir": clip_cadir,
    "yika": clip_yika,
    "hazir": clip_hazir,
    "sinsi": clip_sinsi,
    "kacis": clip_kacis,
    "zafer": clip_zafer,
    "saldiri1": clip_saldiri1,
    "saldiri2": clip_saldiri2,
    "yetenek": clip_yetenek,
    "koruma": clip_koruma,
    "isinma": clip_isinma,
    "bileme": clip_bileme,
    "gozlem": clip_gozlem,
    "alev-dansi": clip_alev_dansi,
    "iz": clip_iz,
    "diz-nisan": clip_diz_nisan,
    "gok-nisan": clip_gok_nisan,
    "cabuk-atis": clip_cabuk_atis,
    "pusu": clip_pusu,
    "saygi": clip_saygi,
    "sirtla": clip_sirtla,
    "as": clip_as,
    "uyu": clip_uyu,
    "kazan": clip_kazan,
    "kopuz": clip_kopuz,
    "nobet": clip_nobet,
    "tuzak": clip_tuzak,
    "cekic": clip_cekic,
}

def clips_for(mode, hero=None):
    """Bütün klipler: kahraman, kişiye özel yoldaş ya da takipçi, herkes aynı repertuvarı taşır (oyunda story/clips.ts)."""
    return dict(CLIPS)


# ── Silah açıklığı ─────────────────────────────────────────────────
# Eldeki eşya (kılıç, kalkan, asa, lavanta, ateş küresi) kendi gövdesine girmesin. Üç adım, her klipte her el için:
#   1. Tutuş: asa, kılıç ve lavanta elde duruştaki yönünü korur (HOLD) — kol sallanınca eşya dönüp başa, bacağa
#      girmez, elle birlikte gider. Dövüş kliplerinde pozun "sword" yönü geçerli.
#   2. Açıklık: her anahtar karede eşyanın köşeleri gövdenin yüzeyine göre ölçülür (tutan kol hariç: kabza ele, kalkan
#      ön kola zaten değer). Gömülüyorsa o yanın kolu omuzdan dışa açılır (pozun "side"ı). Açı klip boyunca en az açı
#      ve en az gömülmeyle seçilir (dinamik programlama), anahtar başına en çok CLEAR_STEP değişir: kol sıçramaz.
#   3. Bırakma: açıklık yetmeyen günlük klipte o eldeki eşya bırakılır (oyunda gizlenir; weaponStow.ts). Dövüş,
#      talim ve nöbet kliplerinde eşya hiç bırakılmaz (yeteneğin kendisi).
# Aynı ölçüm oyunun tarafında da var (story/weaponClearance.test.ts): pişmiş modelde de görünen silah gövdeye girmez.
CLEAR_DEPTH = 0.04  # bu kadar gömülme görünmez (model birimi)
STOW_DEPTH = 0.12  # açıklıktan sonra bundan derin kalan günlük klipte eşya bırakılır
CLEAR_REACH = 0.8  # yüzeye bundan uzak köşe ölçülmez
CLEAR_STEP = 3.0  # derece (anahtar başına en çok bu kadar değişir)
CLEAR_MAX = 36.0
CLEAR_DEPTH_COST = 200.0  # gömülmenin (CLEAR_DEPTH'in üstü, model birimi) bedeli
CLEAR_ANGLE_COST = 0.5  # kolu açmanın derece başına bedeli: 10 derece ≈ 0,025 gömülme
# Eşyanın oyunda elde görünmediği klipler (balta, kopuz, çekiç, kepçe tutarken silah gizlenir: heroProps.ts,
# yoldasRig.ts → HIDES_WEAPON).
CLEAR_SKIP = {"balta", "kopuz", "cekic", "kazan"}
# Okçunun yayı yalnızca bu kliplerde elde, öbür vakit sırtta (bowDraw.ts → BOW_IN_HAND). Nişan karelerinde (ters
# kinematik) kolla birlikte nişan da yukarı kalkar (Clearance.posed).
BOW_IN_HAND = {"yay", "diz-nisan", "gok-nisan", "cabuk-atis", "saldiri1", "saldiri2", "yetenek", "hazir", "sinsi", "pusu",
               "zafer", "koruma", "kacis"}
# Yalnızca okçuların oynadığı av ve okçuluk klipleri (lib/yoldasJobs.ts → Okyeli'nin işleri, kişiye özel okçular;
# daySchedule.ts → mhellingtr'nin avı): öbür modellerde pişer ama oynamaz, ölçülmez.
ARCHERY_ONLY = {"yay", "diz-nisan", "gok-nisan", "cabuk-atis", "pusu"}
# Eşyanın hiç bırakılmadığı klipler: duruş, yürüyüş ve koşu (eşya yolda elden düşüp dönmesin), dövüş (yeteneklerin
# klipleri), talim, nöbet; kılıç bakımında kılıç. Okçunun yayı da elde göründüğü hiçbir klipte bırakılmaz.
NEVER_STOW = {"bosta", "yuru", "kos", "hazir", "sinsi", "kacis", "zafer", "saldiri1", "saldiri2", "yetenek", "koruma", "isinma", "nobet"}
ARM_CHAIN = ("upper_arm.", "forearm.", "hand.")
# İçeride görünen köşenin doğrulanması: altı yöne ışın, en az RAY_BACK tanesi bir yüzün arkasına çarpmalı.
RAYS = [Vector(d) for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
RAY_REACH = 4.0
RAY_BACK = 4
# Elde yönü korunan eşyalar (main her model için doldurur): [(yan, duruştaki ekseni (oyun))].
HOLD = [[]]
# Bırakılan eşyaların tablosu (oyun okur).
STOW_FILE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "world3d", "story", "weaponStow.ts"))


def weapon_hand(hero):
    """Silahın (kılıç, asa, yay) eli; ateş kitinde silah yok. Öbür eldeki eşya (kalkan, lavanta, ateş küresi) ikinci eldir."""
    k = hero["kit"]
    return hero["bow"] if k == "yay" else hero["tool"] if k in ("kilic", "asa") else None


def clears(name, hero, side):
    """Bu klipte o eldeki eşya oyunda görünür mü (açıklığı ölçülür mü)? Silah, alet tutulan kliplerde gizlenir; okçunun
    yayı yalnızca BOW_IN_HAND kliplerinde eldedir. İkinci eldeki eşya her klipte görünür. Okçu olmayan okçuluk kliplerini
    oynamaz."""
    if hero["kit"] != "yay" and name in ARCHERY_ONLY:
        return False
    if side != weapon_hand(hero):
        return True
    if name in CLEAR_SKIP:
        return False
    return hero["kit"] != "yay" or name in BOW_IN_HAND


def never_stow(name, hero, side):
    """Bırakılmayan eşya: NEVER_STOW kliplerinde hepsi; okçunun yayı hiçbir klipte; kılıç bakımında kılıç."""
    if name in NEVER_STOW:
        return True
    if side == weapon_hand(hero) and hero["kit"] == "yay":
        return True
    return name == "bileme" and side == hero["tool"]


def aim_hold(arm, side, axis):
    """Eldeki eşyanın eksenini duruştaki yönüne çevirir (bilek döner, el yerinde kalır)."""
    _update()
    pb = arm.pose.bones["hand." + side]
    target = g2b(axis).normalized()
    local = pb.bone.matrix_local.to_3x3().inverted() @ target
    m = pb.matrix.copy()
    current = (m.to_3x3() @ local).normalized()
    q = current.rotation_difference(target)
    loc = m.to_translation()
    pb.matrix = Matrix.Translation(loc) @ q.to_matrix().to_4x4() @ Matrix.Translation(-loc) @ m
    pb.scale = (1, 1, 1)


class Clearance:
    """Gövde ağı üstünde eşyanın gömülmesini ölçer; kolu dışa açarak giderir, gidermezse eşyayı bıraktırır."""

    def __init__(self, arm, body, hero):
        self.arm, self.body, self.hero = arm, body, hero
        me = body.data
        self.mat_names = [m.name if m else "" for m in me.materials]
        held_mat = [part_class(n) == "held" for n in self.mat_names]
        # Eşyanın yanı: parçanın (malzemenin) duruştaki ortalama x'i (bind ile aynı kural).
        sums = {}
        for poly in me.polygons:
            if held_mat[poly.material_index]:
                s = sums.setdefault(poly.material_index, [0.0, 0])
                for vi in poly.vertices:
                    s[0] += me.vertices[vi].co.x
                    s[1] += 1
        side_of = {mi: ("L" if s[0] / max(1, s[1]) >= 0 else "R") for mi, s in sums.items()}
        groups = {g.index: g.name for g in body.vertex_groups}
        top = []
        for v in me.vertices:
            best = max(v.groups, key=lambda g: g.weight, default=None)
            top.append(groups.get(best.group, "") if best else "")
        chain = {s: {c + s for c in ARM_CHAIN} for s in ("L", "R")}
        held = {"L": set(), "R": set()}
        self.polys = {"L": [], "R": []}
        self.poly_mat = {"L": [], "R": []}
        self.held_mat = {"L": {}, "R": {}}
        for poly in me.polygons:
            verts = tuple(poly.vertices)
            if held_mat[poly.material_index]:
                s = side_of[poly.material_index]
                held[s].update(verts)
                for vi in verts:
                    self.held_mat[s][vi] = poly.material_index
                continue
            for s in ("L", "R"):
                # Tutan kolun kendisi (üst kol, ön kol, el) ölçülmez.
                if not any(top[vi] in chain[s] for vi in verts):
                    self.polys[s].append(verts)
                    self.poly_mat[s].append(poly.material_index)
        self.held = {s: sorted(v) for s, v in held.items()}
        self.sides = [s for s in ("L", "R") if self.held[s]]
        # Elin kemiğine sıkı bağlı köşelerin duruştaki yeri (gövde nesnesinin uzayında, türdeş).
        self.rest = {s: np.array([(*me.vertices[vi].co, 1.0) for vi in self.held[s]], dtype=np.float64) for s in self.sides}
        self.hold = {s for s, _ in HOLD[0]} & set(self.sides)
        self.plans = {}
        self.report = []

    # Ölçüm ------------------------------------------------------------

    def coords(self):
        # Pozun son değişikliği (bileğin yönü) sahneye işlensin: yoksa ağ bir önceki pozdan okunur.
        _update()
        deps = bpy.context.evaluated_depsgraph_get()
        ev = self.body.evaluated_get(deps)
        me = ev.to_mesh()
        arr = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", arr)
        ev.to_mesh_clear()
        return arr.reshape(-1, 3).tolist()

    def trees(self, sides):
        verts = self.coords()
        return {s: BVHTree.FromPolygons(verts, self.polys[s]) for s in sides}, verts

    def held_now(self, s):
        """Eşyanın şu anki köşeleri: el kemiğinin matrisinden (eşya ele sıkı bağlı)."""
        _update()
        pb = self.arm.pose.bones["hand." + s]
        to_body = self.body.matrix_world.inverted() @ self.arm.matrix_world
        m = to_body @ pb.matrix @ pb.bone.matrix_local.inverted() @ to_body.inverted()
        return (self.rest[s] @ np.array(m, dtype=np.float64).T)[:, :3].tolist()

    @staticmethod
    def inside(tree, v):
        """Köşenin yüzeyin altındaki derinliği (dışındaysa ≤ 0) ve en yakın yüzün sırası.
          · En yakın nokta iki yüzün kenarındaysa eşit uzaklıktaki bütün yüzlere bakılır: biri bile "dışarıda" diyorsa
            köşe dışarıdadır (tek yüzün normaline bakmak kenarın dışındaki köşeyi içeride sayabilir).
          · İçeride görünen köşe altı yöne ışınla doğrulanır: kapalı bir parçanın içindeki köşeden çıkan ışınların çoğu
            ilk önce bir yüzün arkasına çarpar; ince ya da açık bir yüzeyin arkasındaki köşeden çıkanlar boşluğa gider."""
        loc, normal, index, dist = tree.find_nearest(v, CLEAR_REACH)
        if loc is None:
            return 0.0, None
        d = (loc - v).dot(normal)
        if d <= 0.0:
            return d, index
        for loc2, normal2, _, _ in tree.find_nearest_range(v, dist + 1e-4):
            d = min(d, (loc2 - v).dot(normal2))
            if d <= 0.0:
                return d, index
        if d > CLEAR_DEPTH * 0.5:
            back = 0
            for ray in RAYS:
                hit, n2, _, _ = tree.ray_cast(v, ray, RAY_REACH)
                if hit is not None and n2.dot(ray) > 0.0:
                    back += 1
            if back < RAY_BACK:
                return 0.0, index
        return d, index

    def sink(self, tree, pts, s=None, why=None):
        """En derin gömülme; why verilirse en derin köşenin değdiği parça ve eşyanın parçası yazılır."""
        worst = 0.0
        for k, p in enumerate(pts):
            d, index = self.inside(tree, Vector(p))
            if d > worst:
                worst = d
                if why is not None:
                    why[:] = [self.mat_names[self.poly_mat[s][index]], self.mat_names[self.held_mat[s][self.held[s][k]]]]
        return worst

    def depth(self, sides, why=None):
        """Şu anki pozda her yanın eşyasının gövdeye en derin gömülmesi (tam ağ değerlendirmesiyle)."""
        trees, verts = self.trees(sides)
        out = {}
        for s in sides:
            w = []
            out[s] = self.sink(trees[s], [verts[vi] for vi in self.held[s]], s, w)
            if why is not None:
                why[s] = w
        return out

    # Poz --------------------------------------------------------------

    @staticmethod
    def posed(pose, extra=None, hold=()):
        """Pozun açıklıklı hâli: extra {yan: derece} kolu dışa açar, hold'daki eller eşyanın yönünü korur. Nişanda yay kolu
        hedefe uzandığından (ters kinematik) yay yanında nişan da aynı açıyla yukarı kalkar (yayın alt kolu gövdeden,
        kemerden uzaklaşır)."""
        if not extra and not hold:
            return pose
        p = dict(pose)
        aim = p.get("bow_aim")
        for s, a in (extra or {}).items():
            if a > 0:
                pitch, side, twist = p.get("upper_arm." + s, (0, 0, 0))
                p["upper_arm." + s] = (pitch, side + a, twist)
                if aim and aim[3] > 0.001 and s == BOW_SIDE[0]:
                    p["bow_aim"] = (aim[0] + a, aim[1], aim[2], aim[3])
        if hold:
            p["hold"] = tuple(hold)
        return p

    # Plan -------------------------------------------------------------

    def plan(self, name, poses, loop):
        """Klibin planı: {"extra": {yan: [derece]}, "hold": {yan}, "stow": {yan}} ya da None (dokunulmaz)."""
        sides = [s for s in self.sides if clears(name, self.hero, s)]
        if not sides:
            return None
        n = len(poses) - 1 if loop else len(poses)
        hold = self.hold & set(sides)
        held = [self.posed(p, hold=hold) for p in poses[:n]]
        steps = int(round(CLEAR_MAX / CLEAR_STEP))
        # Her anahtarda gövde ağacı ve eşyanın gömülmesi (kol açılmadan).
        trees = [None] * n
        base = {s: [0.0] * n for s in sides}
        why = {s: [0.0, []] for s in sides}
        for i in range(n):
            apply_pose(self.arm, held[i])
            trees[i], _ = self.trees(sides)
            for s in sides:
                w = []
                base[s][i] = self.sink(trees[i][s], self.held_now(s), s, w)
                if base[s][i] > why[s][0]:
                    why[s] = [base[s][i], w]
        extra = {}
        for s in sides:
            hot = [i for i in range(n) if base[s][i] > CLEAR_DEPTH]
            if not hot:
                continue
            active = set()
            for i in hot:
                for o in range(-steps, steps + 1):
                    j = (i + o) % n if loop else i + o
                    if 0 <= j < n:
                        active.add(j)
            inf = float("inf")
            cost = [[inf] * (steps + 1) for _ in range(n)]
            for i in range(n):
                cost[i][0] = CLEAR_DEPTH_COST * max(0.0, base[s][i] - CLEAR_DEPTH)
                if i not in active:
                    continue
                for k in range(1, steps + 1):
                    apply_pose(self.arm, self.posed(held[i], {s: k * CLEAR_STEP}, hold))
                    d = self.sink(trees[i][s], self.held_now(s))
                    cost[i][k] = CLEAR_DEPTH_COST * max(0.0, d - CLEAR_DEPTH) + CLEAR_ANGLE_COST * k * CLEAR_STEP
            path = best_path(cost, loop)
            values = [k * CLEAR_STEP for k in path]
            if loop:
                values.append(values[0])
            extra[s] = values
        # Doğrulama: tam ağla, iki elin açısı birlikte.
        after = {s: 0.0 for s in sides}
        for i in range(n):
            apply_pose(self.arm, self.posed(held[i], {s: v[i] for s, v in extra.items()}, hold))
            for s, d in self.depth(sides).items():
                after[s] = max(after[s], d)
        stow = {s for s in sides if after[s] > STOW_DEPTH and not never_stow(name, self.hero, s)}
        for s in stow:
            extra.pop(s, None)
            hold.discard(s)
        self.report.append((name, {s: max(base[s]) for s in sides}, after, {s: max(v) for s, v in extra.items()}, stow, why))
        result = {"extra": extra, "hold": hold, "stow": stow}
        self.plans[name] = result
        return result


def best_path(cost, loop):
    """Anahtar başına açı basamağı: toplam bedel en az, komşu anahtarlar arası en çok bir basamak."""
    n, m = len(cost), len(cost[0])
    inf = float("inf")

    def run(start):
        acc = [[inf] * m for _ in range(n)]
        back = [[0] * m for _ in range(n)]
        for k in range(m):
            if start is None or k == start:
                acc[0][k] = cost[0][k]
        for i in range(1, n):
            for k in range(m):
                c = cost[i][k]
                if c == inf:
                    continue
                best, arg = inf, 0
                for j in (k - 1, k, k + 1):
                    if 0 <= j < m and acc[i - 1][j] < best:
                        best, arg = acc[i - 1][j], j
                acc[i][k] = best + c
                back[i][k] = arg
        ends = [k for k in range(m) if start is None or abs(k - start) <= 1]
        end = min(ends, key=lambda k: acc[n - 1][k])
        if acc[n - 1][end] == inf:
            return inf, [0] * n
        path = [end]
        for i in range(n - 1, 0, -1):
            path.append(back[i][path[-1]])
        return acc[n - 1][end], path[::-1]

    if not loop:
        return run(None)[1]
    return min((run(k) for k in range(m)), key=lambda r: r[0])[1]


# Pişen kliplerin planları (önizleme de oyundaki pozu çizsin): klip → (anahtar zamanları, plan).
CLEARED = [{}]


def cleared_pose(clip, pose, t):
    """Klibin t anındaki pozu, açıklık planıyla (anahtarlar arası doğrusal)."""
    entry = CLEARED[0].get(clip)
    if not entry:
        return pose
    times, plan = entry
    extra = {}
    for s, values in plan["extra"].items():
        extra[s] = values[-1]
        for i in range(len(times) - 1):
            t0, t1 = times[i], times[i + 1]
            if t1 < t0:  # döngünün son anahtarı (zamanı 0'a sarılmış)
                t1 = t0 + 2 / FPS
            if t0 <= t <= t1:
                k = (t - t0) / max(1e-6, t1 - t0)
                extra[s] = values[i] + (values[i + 1] - values[i]) * k
                break
    return Clearance.posed(pose, extra, plan["hold"])


def write_stow(model, plans):
    """Bırakılan eşyaların tablosunu (weaponStow.ts) bu modelin satırıyla günceller."""
    begin, end = "// <oba-silah>", "// </oba-silah>"
    table = {}
    text = None
    if os.path.exists(STOW_FILE):
        with open(STOW_FILE, encoding="utf-8") as f:
            text = f.read()
        if begin in text and end in text:
            table = json.loads(text.split(begin, 1)[1].split(end, 1)[0].strip().rstrip(";") or "{}")
    row = {}
    for s in ("L", "R"):
        clips = sorted(name for name, plan in plans.items() if s in plan["stow"])
        if clips:
            row[s] = clips
    if row:
        table[model] = row
    else:
        table.pop(model, None)
    body = json.dumps({k: table[k] for k in sorted(table)}, ensure_ascii=False, indent=2)
    if text is None or begin not in text:
        raise RuntimeError(f"{STOW_FILE} bulunamadı ya da işaretleri yok")
    head, rest = text.split(begin, 1)
    tail = rest.split(end, 1)[1]
    with open(STOW_FILE, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"{head}{begin}\n{body}\n{end}{tail}")


def bake_clips(arm, hero, clips, body=None, model=None):
    arm.animation_data_create()
    actions = []
    clearance = Clearance(arm, body, hero) if body is not None else None
    for name, build in clips.items():
        length, loop, pose = build(hero)
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        arm.animation_data.action = action
        frames = max(2, round(length * FPS))
        step = 2
        keys = list(range(0, frames, step)) + [frames]
        # Döngü: son kare ilk kareyle aynı.
        times = [0.0 if (loop and f == frames) else f / FPS for f in keys]
        poses = [pose(min(t, length)) for t in times]
        # Poz eylemsiz kurulur: kılıcın bileği hesaplanırken sahne güncellenir, eylem pozu ezmesin.
        arm.animation_data.action = None
        plan = clearance.plan(name, poses, loop) if clearance else None
        if plan:
            CLEARED[0][name] = (times, plan)
        for i, f in enumerate(keys):
            arm.animation_data.action = None
            p = poses[i]
            if plan:
                p = Clearance.posed(p, {s: v[i] for s, v in plan["extra"].items()}, plan["hold"])
            apply_pose(arm, p)
            arm.animation_data.action = action
            key_all(arm, f + 1)
        actions.append(action)
    if clearance:
        for name, before, after, angle, stow, why in clearance.report:
            parts = []
            for s in before:
                if before[s] <= CLEAR_DEPTH and after[s] <= CLEAR_DEPTH:
                    continue
                note = "BIRAKILDI" if s in stow else f"+{angle.get(s, 0.0):.0f} derece"
                hit = why[s][1]
                where = f" [{hit[1]} -> {hit[0]}]" if hit else ""
                parts.append(f"{s} {before[s]:.2f}->{after[s]:.2f} {note}{where}")
            if parts:
                print(f"[OBA-Tales] silah açıklığı {name}: " + ", ".join(parts))
        if model:
            write_stow(model, clearance.plans)
    arm.animation_data.action = None
    # Dışa aktarımda her klip ayrı animasyon olsun diye her biri kendi NLA izinde.
    for action in actions:
        track = arm.animation_data.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, 1, action)
        strip.name = action.name
        track.mute = True
    return actions


# ── Önizleme ───────────────────────────────────────────────────────

PREVIEW_SHOTS = [("bosta", 0.0), ("yuru", 0.25), ("kos", 0.15), ("balta", 0.45), ("balta", 0.62), ("topla", 0.6), ("tasi", 0.3),
                 ("otur", 0.0), ("sohbet", 0.5), ("selam", 0.45), ("esne", 1.5), ("cadir", 0.4), ("yika", 1.5), ("hazir", 0.4),
                 ("yay", 0.32), ("yay", 0.62), ("yay", 1.45), ("yay", 1.95), ("sinsi", 0.4), ("kacis", 0.32), ("zafer", 1.0),
                 ("saldiri1", 0.2), ("saldiri1", 0.34), ("saldiri2", 0.38), ("saldiri2", 0.52), ("yetenek", 0.9), ("yetenek", 1.55), ("yetenek", 1.76),
                 ("koruma", 0.3), ("koruma", 1.0), ("isinma", 0.4), ("isinma", 1.2), ("bileme", 1.0), ("gozlem", 1.0), ("alev-dansi", 0.9),
                 ("iz", 0.6), ("iz", 2.6), ("diz-nisan", 2.0), ("gok-nisan", 1.6), ("cabuk-atis", 0.62), ("saygi", 1.0), ("sirtla", 1.6),
                 ("uyu", 1.0), ("kazan", 0.6), ("kopuz", 0.4), ("nobet", 1.5), ("tuzak", 0.6), ("cekic", 0.0), ("cekic", 0.38)]
# Yoldaşlar: gün düzeni, kamp işleri, av, boş vakit ve gösteri.
FOLLOWER_SHOTS = [("bosta", 0.0), ("yuru", 0.25), ("kos", 0.15), ("balta", 0.45), ("topla", 0.6), ("tasi", 0.3), ("otur", 0.0),
                  ("sohbet", 0.5), ("selam", 0.45), ("yika", 1.5), ("yay", 1.45), ("hazir", 0.4), ("saldiri1", 0.34), ("saldiri2", 0.52),
                  ("uyu", 1.0), ("kazan", 0.6), ("kopuz", 0.4), ("nobet", 1.5), ("tuzak", 0.6), ("iz", 0.6), ("iz", 2.6),
                  ("diz-nisan", 2.0), ("gok-nisan", 1.6), ("cabuk-atis", 0.62), ("saygi", 1.0), ("sirtla", 1.6), ("as", 1.2), ("sinsi", 0.4), ("cekic", 0.0), ("cekic", 0.38),
                  ("cadir", 0.4), ("isinma", 0.4), ("bileme", 1.0), ("gozlem", 1.0), ("alev-dansi", 0.9), ("kacis", 0.32), ("zafer", 1.0),
                  ("yetenek", 0.9), ("yetenek", 1.55), ("koruma", 1.0)]


def render_preview(arm, body, hero_id, hero, shots=PREVIEW_SHOTS):
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        pass
    scene.render.resolution_x = 260
    scene.render.resolution_y = 300
    scene.render.film_transparent = False
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    world = bpy.data.worlds.new("dunya")
    world.color = (0.12, 0.16, 0.24)
    scene.world = world
    cam_data = bpy.data.cameras.new("kamera")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 6.4
    cam = bpy.data.objects.new("kamera", cam_data)
    scene.collection.objects.link(cam)
    # Önden-çapraz, hafif yukarıdan (oyun z önde → Blender -Y).
    cam.location = (4.5, -9.0, 4.2)
    direction = Vector((0, 0, 2.2)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    tiles = []
    for clip, t in shots:
        length, loop, pose = CLIPS[clip](hero)
        apply_pose(arm, cleared_pose(clip, pose(min(t, length)), t))
        bpy.context.view_layer.update()
        path = os.path.join(PREVIEW_DIR, f"_{hero_id}-{clip}-{t}.png")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        tiles.append(path)
    # Kareleri tek resimde birleştir (7 sütun).
    cols = 7
    rows = (len(tiles) + cols - 1) // cols
    w, h = scene.render.resolution_x, scene.render.resolution_y
    sheet = bpy.data.images.new("onizleme", cols * w, rows * h, alpha=False)
    pixels = [0.0] * (cols * w * rows * h * 4)
    for i, path in enumerate(tiles):
        img = bpy.data.images.load(path)
        src = list(img.pixels)
        cx, cy = i % cols, rows - 1 - i // cols
        for y in range(h):
            row = src[y * w * 4 : (y + 1) * w * 4]
            start = ((cy * h + y) * cols * w + cx * w) * 4
            pixels[start : start + w * 4] = row
        bpy.data.images.remove(img)
        os.remove(path)
    sheet.pixels = pixels
    sheet.filepath_raw = os.path.join(PREVIEW_DIR, f"{hero_id}-onizleme.png")
    sheet.file_format = "PNG"
    sheet.save()
    apply_pose(arm, {})


# ── Dışa aktarım ───────────────────────────────────────────────────

def export_glb(arm, body, path):
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = arm
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    wanted = {
        "filepath": path,
        "export_format": "GLB",
        "use_selection": True,
        "export_yup": True,
        "export_apply": False,
        "export_animations": True,
        "export_animation_mode": "NLA_TRACKS",
        "export_nla_strips": True,
        "export_force_sampling": True,
        # Anahtarlar iki karede bir yazıldı (bake_clips): örnekleme de iki karede bir, dosya küçülür.
        "export_frame_step": 2,
        "export_skins": True,
        "export_all_influences": False,
        "export_morph": False,
        "export_texcoords": False,
        # Oyunda malzeme köşeli (flatShading): yüz normali gölgelendiricide hesaplanır. Normal yazılmayınca köşeler
        # üçgenler arasında paylaşılır, dosya yarıdan fazla küçülür.
        "export_normals": False,
        "export_materials": "EXPORT",
        "export_cameras": False,
        "export_lights": False,
    }
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    kwargs = {k: v for k, v in wanted.items() if k in props}
    bpy.ops.export_scene.gltf(**kwargs)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    follower = MODE == "yoldas"
    profiles = YOLDASLAR if follower else HEROES
    for hero_id, hero in profiles.items():
        if ONLY and hero_id not in ONLY:
            continue
        clear_scene()
        bpy.context.scene.render.fps = FPS
        SWORD_AXIS[0] = hero.get("sword_axis", (-math.sin(SWORD_TILT), math.cos(SWORD_TILT), 0.0))
        BOW_SIDE[0] = hero["bow"]
        LOC_SCALE[0] = hero.get("loc_scale", 1.0)
        PART_OVERRIDES[0] = hero.get("parts", {})
        HOLD[0] = [(side, SWORD_AXIS[0] if axis == "sword" else axis) for side, axis in hero.get("hold", {}).items()]
        CLEARED[0] = {}
        name = f"yoldas-{hero_id}" if follower else f"kadro-{hero_id}"
        meshes = import_hero(os.path.join(OBJ_DIR, f"{name}.obj"))
        rig = RIGS[hero["rig"]]
        arm = build_armature(rig)
        body = bind(meshes, arm, rig, hero)
        clips = clips_for(MODE, hero)
        bake_clips(arm, hero, clips, body, hero_id)
        render_preview(arm, body, hero_id, hero, FOLLOWER_SHOTS if follower else PREVIEW_SHOTS)
        out = os.path.join(OUT_DIR, f"yoldas-{hero_id}.glb" if follower else f"kahraman-{hero_id}.glb")
        export_glb(arm, body, out)
        tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
        print(f"[OBA-Tales] {hero_id}: {len(body.data.materials)} parça, {tris} üçgen, {len(clips)} klip -> {out}")


main()
