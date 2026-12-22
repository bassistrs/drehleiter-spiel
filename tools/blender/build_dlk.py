"""Erzeugt das 3D-Modell der Drehleiter (GLB) aus den Maßen des Sim-Kerns.

Aufruf (Blender als Python-Modul, `pip install bpy`):
    python tools/blender/build_dlk.py            -> prototypes/shared/assets/dlk.glb
Oder mit installiertem Blender:
    blender -b -P tools/blender/build_dlk.py

Alle Maße kommen aus `VEH` in prototypes/shared/sim.js (per Node gelesen) und
den im Asset-Vertrag festgelegten Konstanten (docs/asset-contract.md).
Koordinaten in Blender: X = Fahrtrichtung, Y = links, Z = oben, Meter.
Der glTF-Export (+Y oben) ergibt daraus genau die lokalen Achsen der
Three.js-Gruppen truck/turret/sec_k/arm/korb.

Lackierung bewusst markenneutral: keine Hersteller- oder Stadtlogos, keine
Schriftzüge, kein Wappen. Formvorbild ist eine DLK 23/12 auf 2-achsigem
Mittelklasse-Fahrgestell, nicht ein bestimmtes Fahrzeug.
"""
import json
import math
import os
import subprocess
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "prototypes", "shared", "assets", "dlk.glb")
for i, a in enumerate(sys.argv):
    if a == "--out" and i + 1 < len(sys.argv):
        OUT = os.path.abspath(sys.argv[i + 1])

VEH = json.loads(subprocess.check_output(
    ["node", "-e", "process.stdout.write(JSON.stringify(require(process.argv[1]).VEH))",
     os.path.join(ROOT, "prototypes", "shared", "sim.js")]))

# ---- Konstanten aus dem Asset-Vertrag (müssen zu prototypes/3d-spike/index.html passen)
SEC_LEN = 7.0                              # Länge eines Leiterteils
SEC_W = [1.05 - k * 0.11 for k in range(4)]  # Außenbreite über Holme
SEC_H = [0.62, 0.55, 0.48, 0.42]           # Holmhöhe Untergurt bis Handlauf
SEC_Z0 = -0.02                             # Untergurt liegt 2 cm unter der Leiterachse
ARM_Y = 0.06                               # Gelenkteil liegt im Leiterteil 4
ARM_W, ARM_H = 0.62, 0.42

# ---------------------------------------------------------------------------
#  Szene und Materialien
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def make_image(name, w, h, fn):
    img = bpy.data.images.new(name, w, h, alpha=False)
    px = []
    for y in range(h):
        for x in range(w):
            r, g, b = fn(x, y)
            px += [r, g, b, 1.0]
    img.pixels = px
    img.pack()
    return img


def mat(name, color, metal=0.0, rough=0.6, emit=None, emit_k=1.0, image=None):
    m = bpy.data.materials.new(name)
    if hasattr(m, "use_nodes") and bpy.app.version < (5, 0, 0):
        m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*srgb(color), 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emit), 1)
        bsdf.inputs["Emission Strength"].default_value = emit_k
    if image:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = image
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    m["textured"] = bool(image)
    return m


def srgb(hexcol):
    hexcol = hexcol.lstrip("#")
    c = [int(hexcol[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def lin(v):  # sRGB 0..1 -> linear, für Bildpixel
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


# Rollladen: eine Lamelle pro Texturhöhe (wird pro 5 cm wiederholt)
shutter_img = make_image("rollladen", 4, 16, lambda x, y: (lambda v: (lin(v),) * 3)(
    0.42 if y < 2 else 0.80 - 0.012 * abs(y - 9)))
# Warnmarkierung Heck: rot/weiß diagonal (DIN-Muster, markenneutral)
warn_img = make_image("warnmarkierung", 32, 32, lambda x, y: (
    (lin(.93), lin(.93), lin(.92)) if ((x + y) // 8) % 2 else (lin(.72), lin(.07), lin(.06))))

M = {
    "rot": mat("DLK_Lack_Leuchtrot", "#e2442b", 0.05, 0.4),  # tagesleuchtrot, bewusst nicht exakt RAL 3024
    "rot_dunkel": mat("DLK_Lack_Rot_Dunkel", "#a8301e", 0.05, 0.45),
    "weiss": mat("DLK_Weiss", "#ecebe6", 0.0, 0.45),
    "alu": mat("DLK_Alu", "#c9cdd1", 0.6, 0.32),
    "alu_hell": mat("DLK_Alu_Hell", "#dfe2e5", 0.55, 0.3),
    "alu_dunkel": mat("DLK_Alu_Dunkel", "#7d8388", 0.5, 0.5),
    "schwarz": mat("DLK_Kunststoff_Schwarz", "#1c1f22", 0.0, 0.7),
    "gummi": mat("DLK_Gummi", "#141516", 0.0, 0.88),
    "glas": mat("DLK_Glas", "#16242d", 0.3, 0.08),
    "blau": mat("DLK_Blaulicht", "#2f6ee0", 0.0, 0.25, emit="#2f6ee0", emit_k=1.5),
    "licht": mat("DLK_Scheinwerfer", "#f3efe2", 0.0, 0.2, emit="#d9d2b8", emit_k=0.4),
    "rueck": mat("DLK_Rueckleuchte", "#a3140f", 0.0, 0.25, emit="#a3140f", emit_k=0.6),
    "orange": mat("DLK_Blinker", "#e48a1d", 0.0, 0.3),
    "rollladen": mat("DLK_Rollladen", "#ffffff", 0.45, 0.4, image=shutter_img),
    "warn": mat("DLK_Warnmarkierung", "#ffffff", 0.0, 0.5, image=warn_img),
    "boden": mat("DLK_Riffelblech", "#5d6267", 0.5, 0.6),
    "pult": mat("DLK_Bedienpult", "#2a2f34", 0.2, 0.55),
    "gruen": mat("DLK_Taster_Gruen", "#39b54a", 0.0, 0.4, emit="#39b54a", emit_k=0.5),
    "gelb_lack": mat("DLK_Lack_Gelb", "#e9b51e", 0.05, 0.45),
    "gelb": mat("DLK_Taster_Gelb", "#f2c230", 0.0, 0.4, emit="#f2c230", emit_k=0.4),
}

PARTS = ["truck", "turret", "sec0", "sec1", "sec2", "sec3", "arm", "korb"]
OBJS = {p: [] for p in PARTS}


def add(part, obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(M[material])
    obj["part"] = part
    OBJS[part].append(obj)
    return obj


def mesh_from_bm(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def box(part, material, x0, x1, y0, y1, z0, z1, name="box"):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=bm.verts)
    return add(part, mesh_from_bm(name, bm), material)


def beam(part, material, p0, p1, t, name="beam"):
    """Quader mit Querschnitt t x t von p0 nach p1."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(d.length, t, t), verts=bm.verts)
    rot = Vector((1, 0, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((p0 + p1) / 2) @ rot, verts=bm.verts)
    return add(part, mesh_from_bm(name, bm), material)


def cyl(part, material, center, axis, r, length, seg=16, name="cyl", smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=length)
    rot = {"x": Matrix.Rotation(math.pi / 2, 4, "Y"), "y": Matrix.Rotation(math.pi / 2, 4, "X"),
           "z": Matrix.Identity(4)}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ rot, verts=bm.verts)
    if smooth:
        for f in bm.faces:
            f.smooth = len(f.verts) == 4
    return add(part, mesh_from_bm(name, bm), material)


def quad(part, material, pts, uv=None, name="quad"):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(vs)
    if uv:
        layer = bm.loops.layers.uv.new("UVMap")
        for loop, co in zip(f.loops, uv):
            loop[layer].uv = co
    return add(part, mesh_from_bm(name, bm), material)


def side_quads(part, material, x0, x1, z0, z1, y, uv=None, name="side"):
    """Je ein Rechteck auf linker (+Y) und rechter (-Y) Seite, nach außen gerichtet."""
    quad(part, material, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)][::-1], uv[::-1] if uv else None, name)
    quad(part, material, [(x0, -y, z0), (x1, -y, z0), (x1, -y, z1), (x0, -y, z1)], uv, name)


def prism(part, material, profile_xz, y0, y1, bevel=0.0, name="prism"):
    """Seitenprofil (x, z) in Y-Richtung extrudiert, optional mit Fase."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in profile_xz]
    b = [bm.verts.new((x, y1, z)) for x, z in profile_xz]
    n = len(profile_xz)
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_from_bm(name, bm)
    if bevel:
        mod = ob.modifiers.new("fase", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(25)
    return add(part, ob, material)


# ---------------------------------------------------------------------------
#  Fahrgestell und Aufbau (Ursprung: Drehkranzmitte am Boden)
# ---------------------------------------------------------------------------
V = VEH
REAR = -V["rear"]                       # Heck
FRONT = V["len"] - V["rear"]            # Front Fahrerhaus
CAB0 = FRONT - V["cab"]                 # Rückwand Fahrerhaus
W2 = V["wid"] / 2
AX_R = REAR + V["rearOverhang"]         # Hinterachse
AX_F = FRONT - V["frontOverhang"]       # Vorderachse
WR = 0.52                               # Reifenradius (295/80 R22.5)
BODY_TOP, CAB_TOP = V["bodyTop"], V["cabTop"]
T = "truck"

# Rahmen
for s in (1, -1):
    box(T, "schwarz", REAR + 0.1, FRONT - 0.3, s * 0.30, s * 0.40, 0.70, 0.98, "rahmen")

# Fahrerhaus: Seitenprofil mit geneigter Front
cab_bot = 1.06
prism(T, "rot", [(CAB0, cab_bot), (FRONT, cab_bot), (FRONT, 1.62), (FRONT - 0.05, 1.98),
                 (FRONT - 0.15, CAB_TOP - 0.11), (FRONT - 0.26, CAB_TOP), (CAB0, CAB_TOP)],
      -1.22, 1.22, bevel=0.05, name="fahrerhaus")
# Frontscheibe, Seitenfenster, Kühlergrill, Stoßfänger
quad(T, "glas", [(FRONT - 0.045, -1.08, 2.0), (FRONT - 0.045, 1.08, 2.0),
                 (FRONT - 0.13, 1.04, CAB_TOP - 0.16), (FRONT - 0.13, -1.04, CAB_TOP - 0.16)], name="frontscheibe")
for s in (1, -1):
    pts = [(FRONT - 1.18, s * 1.224, 1.78), (FRONT - 0.22, s * 1.224, 1.78),
           (FRONT - 0.28, s * 1.224, CAB_TOP - 0.17), (FRONT - 1.18, s * 1.224, CAB_TOP - 0.17)]
    quad(T, "glas", pts if s < 0 else pts[::-1], name="seitenfenster")
    # Türfuge und Griff
    box(T, "schwarz", FRONT - 1.24, FRONT - 1.22, s * 1.215, s * 1.226, cab_bot + 0.05, CAB_TOP - 0.12, "tuerfuge")
    box(T, "alu_dunkel", FRONT - 1.05, FRONT - 0.85, s * 1.222, s * 1.236, 1.62, 1.66, "griff")
    # Trittstufen
    for z in (0.62, 0.92):
        box(T, "alu_dunkel", FRONT - 1.05, FRONT - 0.55, s * 1.0, s * 1.2, z - 0.02, z + 0.02, "tritt")
    # Spiegel
    beam(T, "schwarz", (FRONT - 0.32, s * 1.2, 2.42), (FRONT - 0.2, s * 1.42, 2.4), 0.03, "spiegelarm")
    box(T, "schwarz", FRONT - 0.24, FRONT - 0.16, s * 1.36, s * 1.5, 1.95, 2.42, "spiegel")
    quad(T, "glas", [(FRONT - 0.245, s * 1.37, 1.98), (FRONT - 0.245, s * 1.49, 1.98),
                     (FRONT - 0.245, s * 1.49, 2.39), (FRONT - 0.245, s * 1.37, 2.39)][::(-1 if s > 0 else 1)],
         name="spiegelglas")
    # Kennleuchten auf dem Dach (Doppelblitz)
    box(T, "schwarz", CAB0 + 0.15, CAB0 + 0.5, s * 0.75, s * 1.1, CAB_TOP, CAB_TOP + 0.04, "kl_sockel")
    box(T, "blau", CAB0 + 0.2, CAB0 + 0.45, s * 0.78, s * 1.07, CAB_TOP + 0.04, CAB_TOP + 0.16, "kennleuchte")
    # Scheinwerfer und Blinker im Stoßfänger
    box(T, "licht", FRONT + 0.0, FRONT + 0.05, s * 0.68, s * 1.0, 0.66, 0.8, "scheinwerfer")
    box(T, "orange", FRONT + 0.0, FRONT + 0.05, s * 1.02, s * 1.14, 0.66, 0.8, "blinker")
    # Kotflügel vorn
    box(T, "weiss", AX_F - 0.62, AX_F + 0.6, s * 0.92, s * 1.24, cab_bot - 0.04, cab_bot + 0.02, "kotfluegel")
    # Druckkammerlautsprecher am Dach
    cyl(T, "schwarz", (CAB0 + 0.9, s * 0.68, CAB_TOP + 0.08), "x", 0.07, 0.3, 12, "horn")
quad(T, "schwarz", [(FRONT + 0.003, -0.78, 1.18), (FRONT + 0.003, 0.78, 1.18),
                    (FRONT + 0.003, 0.78, 1.55), (FRONT + 0.003, -0.78, 1.55)], name="grill")
for z in (1.26, 1.36, 1.46):
    box(T, "alu_dunkel", FRONT, FRONT + 0.012, -0.76, 0.76, z - 0.012, z + 0.012, "grillrippe")
box(T, "weiss", FRONT - 0.18, FRONT + 0.06, -1.2, 1.2, 0.44, 0.84, "stossfaenger")
box(T, "weiss", FRONT - 0.3, FRONT - 0.02, -1.18, 1.18, 0.84, cab_bot, "frontschuerze")
# Untere Fahrerhausfront weiß (wie beim Vorbild), darüber Leuchtrot
box(T, "weiss", FRONT - 0.04, FRONT + 0.004, -1.2, 1.2, cab_bot, 1.17, "front_weiss")
for s in (1, -1):
    box(T, "weiss", AX_F + 0.6, FRONT - 0.02, s * 1.2, s * 1.232, cab_bot, 1.3, "eckblende_weiss")

# Geräteaufbau wie beim Vorbild gestuft: hoher Geräteraum direkt hinter dem
# Fahrerhaus, dahinter ein niedriges Podest mit dem Drehkranz. (Der Sim-Kern
# rechnet die Eigenkollision mit denselben Stufen: podestTop/podestEnd/bodyTop.)
AR0, AR1 = AX_R - 0.68, AX_R + 0.66      # Radlauf
BX1 = CAB0 - 0.06                        # Ende Geräteraum (Fahrerhausrückwand)
HI0 = V["podestEnd"]                     # Beginn hoher Geräteraum
HI_TOP = V["bodyTop"]                    # Oberkante hoher Geräteraum
POD = V["podestTop"] - 0.1              # Riffelblech Podest; Drehkranz-Gehäuse reicht bis podestTop
# Der Unterbau ist in Radlauf und Stützöffnungen unterbrochen; oberhalb
# der Öffnungen bleibt der Geräteaufbau geschlossen. Keine Fläche kreuzt Reifen.
SM = V["supportMount"]
SLOT_HALF = SM["width"] / 2 + .055
SLOT_TOP = SM["height"] + .18
slots = sorted((a-SLOT_HALF, a+SLOT_HALF) for a in V["outA"].values())
def lower_body(a, b, top, name):
    box(T, "rot", a, b, -W2, W2, SLOT_TOP, top, name)
    cursor = a
    for lo, hi in slots:
        if hi <= a or lo >= b: continue
        if cursor < max(a,lo): box(T, "rot", cursor, max(a,lo), -W2, W2, .56, SLOT_TOP, name+"_unten")
        cursor = min(b,max(cursor,hi))
    if cursor < b: box(T, "rot", cursor, b, -W2, W2, .56, SLOT_TOP, name+"_unten")
lower_body(REAR, AR0, POD, "podest_heck")
box(T, "rot", AR0, AR1, -W2, W2, 1.14, POD, "podest_radlauf")
lower_body(AR1, HI0, POD, "podest_vorn")
lower_body(HI0, BX1, HI_TOP, "geraeteraum")
box(T, "boden", REAR + 0.02, HI0, -W2 + 0.02, W2 - 0.02, POD, POD + 0.025, "podest_riffelblech")
box(T, "alu", HI0, BX1 - 0.02, -W2 + 0.03, W2 - 0.03, HI_TOP, HI_TOP + 0.025, "geraeteraum_dach")
# Riffelblech-Kante am Podestrand und Aufstiegstritte am Heck
for s in (1, -1):
    box(T, "alu", REAR, HI0, s * (W2 - 0.03), s * (W2 + 0.005), POD - 0.12, POD + 0.025, "podestkante")
for z in (0.8, 1.15):
    box(T, "alu_dunkel", REAR - 0.12, REAR, -0.35, 0.35, z - 0.02, z + 0.02, "aufstieg")


def shutter(a, b, z0, z1):
    rep = (z1 - z0) / 0.05
    side_quads(T, "rollladen", a, b, z0, z1, W2 + 0.004, [(0, 0), (1, 0), (1, rep), (0, rep)], "rollladen")
    for s in (1, -1):
        box(T, "alu_dunkel", a, b, s * (W2 + 0.004), s * (W2 + 0.03), z0, z0 + 0.04, "griffleiste")


shutter(REAR + 0.06, AR0 - 0.06, SLOT_TOP + .025, POD - 0.14)
shutter(AR0 + 0.06, AR1 - 0.06, 1.24, POD - 0.14)
shutter(AR1 + 0.06, HI0 - 0.06, 0.66, POD - 0.14)
shutter(HI0 + 0.1, BX1 - 0.1, SLOT_TOP + .025, HI_TOP - 0.12)
# Konturmarkierung (weiß): unten durchgehend, oben je Aufbauteil
# Konturmarkierung nur auf real vorhandenem Blech; Radlauf/Stützöffnungen aussparen.
for a,b in [(REAR, AR0), (AR1, BX1)]:
    cursor=a
    for lo,hi in slots:
        if hi<=a or lo>=b: continue
        if cursor<max(a,lo): side_quads(T, "weiss", cursor,max(a,lo),.58,.63,W2+.006,name="kontur")
        cursor=min(b,max(cursor,hi))
    if cursor<b: side_quads(T, "weiss",cursor,b,.58,.63,W2+.006,name="kontur")
side_quads(T, "weiss", AR0, AR1, 1.16, 1.21, W2+.006, name="kontur_radlauf")
side_quads(T, "weiss", REAR, HI0, POD - 0.09, POD - 0.04, W2 + 0.006, name="kontur")
side_quads(T, "weiss", HI0, BX1, HI_TOP - 0.08, HI_TOP - 0.03, W2 + 0.006, name="kontur")
for x in (HI0 + 0.02, BX1 - 0.07):
    side_quads(T, "weiss", x, x + 0.05, SLOT_TOP, HI_TOP - 0.03, W2 + 0.006, name="kontur")
side_quads(T, "weiss", CAB0, FRONT - 0.05, cab_bot + 0.02, cab_bot + 0.08, 1.226, name="kontur_fh")
# Radlauf-Kotflügel hinten
for s in (1, -1):
    box(T, "schwarz", AR0, AR1, s * 0.86, s * 1.26, 1.1, 1.16, "kotfluegel_h")
# Heck: Warnmarkierung, Rückleuchten, Kennleuchte
quad(T, "warn", [(REAR - 0.004, 1.2, 0.6), (REAR - 0.004, -1.2, 0.6), (REAR - 0.004, -1.2, POD - 0.05),
                 (REAR - 0.004, 1.2, POD - 0.05)], uv=[(0, 0), (6, 0), (6, 2.3), (0, 2.3)], name="heckwarn")
for s in (1, -1):
    box(T, "rueck", REAR - 0.04, REAR, s * 0.9, s * 1.2, 0.36, 0.5, "rueckleuchte")
    box(T, "orange", REAR - 0.04, REAR, s * 0.75, s * 0.88, 0.36, 0.5, "blinker_h")
box(T, "alu_dunkel", REAR - 0.1, REAR + 0.2, -1.2, 1.2, 0.3, 0.36, "unterfahrschutz")
# Heck-Kennleuchte auf Mast am Podest (bleibt unter dem Leiterheck)
box(T, "alu_dunkel", REAR + 0.04, REAR + 0.1, 1.0, 1.06, POD, 2.25, "kl_mast")
box(T, "blau", REAR + 0.0, REAR + 0.14, 0.96, 1.1, 2.25, 2.37, "kennleuchte_heck")

# Räder: vorn einfach, hinten zwilling
def wheel(x, y, wide):
    cyl(T, "gummi", (x, y, WR), "y", WR - .025, wide, 40, "reifen")
    cyl(T, "gummi", (x, y, WR), "y", WR, wide-.065, 40, "laufflaeche")
    s = 1 if y > 0 else -1
    cyl(T, "alu", (x, y + s * (wide / 2 + 0.003), WR), "y", 0.29, 0.01, 20, "felge")
    cyl(T, "alu_dunkel", (x, y + s * (wide / 2 + 0.02), WR), "y", 0.11, 0.04, 20, "nabe")
    for i in range(8):
        a=i*math.tau/8
        cyl(T,"alu_dunkel",(x+math.cos(a)*.17,y+s*(wide/2+.011),WR+math.sin(a)*.17),"y",.023,.018,8,"radschraube")


for s in (1, -1):
    wheel(AX_F, s * (W2 - 0.2), 0.3)
    wheel(AX_R, s * (W2 - 0.17), 0.3)
    cyl(T, "gummi", (AX_R, s * (W2 - 0.49), WR), "y", WR, 0.28, 24, "reifen_innen")
cyl(T, "schwarz", (AX_R, 0, WR), "y", 0.09, 1.7, 10, "achse")
cyl(T, "schwarz", (AX_F, 0, WR), "y", 0.07, 1.8, 10, "achse")

# Unter dem Geräteraum sitzt ein nach außen offener Stützkasten auf dem
# Fahrgestell. Der sichtbare Ausleger beginnt in dieser Öffnung, nicht am Rollladen.
for a in V["outA"].values():
    h=SM["height"]; half=SLOT_HALF
    box(T,"schwarz",a-half,a+half,-SM["side"],SM["side"],h-.14,h+.14,"stuetzkasten_kern")
    for s in (1,-1):
        for x0,x1 in ((a-half,a-half+.035),(a+half-.035,a+half)):
            box(T,"alu_dunkel",x0,x1,s*SM["side"],s*(W2-.015),h-.15,h+.15,"stuetzkasten_wange")
        box(T,"alu_dunkel",a-half,a+half,s*SM["side"],s*(W2-.015),h+.13,h+.17,"stuetzkasten_deckel")
        box(T,"alu_dunkel",a-half,a+half,s*SM["side"],s*(W2-.015),h-.17,h-.13,"stuetzkasten_boden")
        quad(T,"warn",[(a-half,s*(W2-.012),h+.13),(a+half,s*(W2-.012),h+.13),(a+half,s*(W2-.012),h+.17),(a-half,s*(W2-.012),h+.17)][::(-1 if s>0 else 1)],uv=[(0,0),(1.2,0),(1.2,.15),(0,.15)],name="stuetze_warn")

# Drehkranz auf dem Podest und Leiterauflage über dem Fahrerhaus
cyl(T, "alu_dunkel", (0, 0, POD + 0.06), "z", 0.82, 0.07, 40, "drehkranz_unterbau")
LA = FRONT - 0.9
LADDER_LOW = V["pivotH"] + SEC_Z0         # Unterkante Leitersatz in Fahrstellung
box(T, "alu_dunkel", LA - 0.12, LA + 0.12, -0.6, 0.6, CAB_TOP, max(CAB_TOP + 0.01, LADDER_LOW - 0.005), "auflage")

# ---------------------------------------------------------------------------
#  Drehturm (Ursprung: Leiterdrehpunkt, Höhe pivotH)
# ---------------------------------------------------------------------------
R = "turret"
SW = V["swingR"]
Z_POD = POD + 0.095 - V["pivotH"]        # Drehteller-Unterkante relativ zum Leiterdrehpunkt
# Drehteller und Drehgestell: tragen den Leitersatz vom Podest bis zum Drehpunkt
cyl(R, "alu_dunkel", (0, 0, Z_POD + 0.05), "z", 0.9, 0.1, 40, "drehteller")
prism(R, "rot", [(-0.85, Z_POD + 0.1), (0.8, Z_POD + 0.1), (0.8, Z_POD + 0.32), (0.45, -0.45), (-0.85, -0.45)],
      -0.7, 0.7, bevel=0.04, name="drehgestell")
box(R, "boden", -0.85, 0.5, -0.7, 0.7, -0.45, -0.43, "drehgestell_deck")
for s in (1, -1):
    prism(R, "rot", [(-0.55, -0.45), (0.5, -0.45), (0.3, 0.12), (0.12, 0.3), (-0.12, 0.3), (-0.55, -0.05)],
          s * 0.57, s * 0.66, name="lagerbock")
    # Aufrichtzylinder in Ruhelage (Gehäuse, liegt zwischen Drehgestell und Leiter)
    beam(R, "alu_dunkel", (0.55, s * 0.4, Z_POD + 0.35), (0.95, s * 0.4, -0.18), 0.16, "aufrichtzylinder")
    beam(R, "alu", (0.95, s * 0.4, -0.18), (1.1, s * 0.4, -0.12), 0.08, "kolbenstange")
cyl(R, "alu_dunkel", (0, 0, 0), "y", 0.07, 1.36, 14, "lagerbolzen")
# Hauptbedienstand: Sitz mit Pult hinten links, Plattform hinter dem Drehgestell
box(R, "boden", -SW, -0.85, -0.72, 0.72, Z_POD + 0.1, Z_POD + 0.13, "heckplattform")
prism(R, "rot", [(-SW, Z_POD + 0.13), (-0.85, Z_POD + 0.13), (-0.85, -0.2), (-1.0, 0.05), (-SW, 0.05)],
      0.15, 0.72, bevel=0.03, name="bedienstand_schale")
box(R, "schwarz", -1.3, -0.95, 0.25, 0.65, -0.62, -0.52, "sitz")
box(R, "schwarz", -1.36, -1.28, 0.25, 0.65, -0.52, -0.05, "lehne")
prism(R, "pult", [(-1.0, -0.2), (-0.85, -0.2), (-0.85, 0.15), (-0.98, 0.05)], 0.2, 0.7, name="pult")
quad(R, "glas", [(-0.86, 0.66, -0.15), (-0.86, 0.66, 0.12), (-0.86, 0.32, 0.12), (-0.86, 0.32, -0.15)], name="monitor")
for i, c in enumerate(("gruen", "gelb", "gruen")):
    box(R, c, -0.97, -0.93, 0.28 + i * 0.05, 0.31 + i * 0.05, 0.02, 0.06, "taster")
# Stromerzeuger 5 kVA rechts auf der Heckplattform
box(R, "gelb_lack", -1.32, -0.9, -0.7, -0.3, Z_POD + 0.13, Z_POD + 0.5, "generator")
box(R, "schwarz", -1.33, -0.89, -0.71, -0.29, Z_POD + 0.13, Z_POD + 0.18, "generator_rahmen")
# Geländer rechts hinten
for x in (-SW + 0.03, -0.9):
    box(R, "alu", x - 0.02, x + 0.02, -0.72, -0.68, Z_POD + 0.13, Z_POD + 1.0, "gelaender_pfosten")
box(R, "alu", -SW + 0.01, -0.88, -0.72, -0.68, Z_POD + 0.96, Z_POD + 1.0, "gelaender")


# ---------------------------------------------------------------------------
#  Leitersatz: Fachwerk-Holme mit Sprossen (Ursprung: Basis, Unterkante Untergurt)
# ---------------------------------------------------------------------------
def truss(part, material, length, w, h, z0=0.0, rung_mat=None, bays=8):
    for s in (1, -1):
        y = s * (w / 2 - 0.025)
        box(part, material, 0, length, y - 0.025, y + 0.025, z0, z0 + 0.06, "untergurt")
        box(part, material, 0, length, y - 0.02, y + 0.02, z0 + h - 0.04, z0 + h, "handlauf")
        bay = length / bays
        for i in range(bays + 1):
            x = min(max(i * bay, 0.02), length - 0.02)
            box(part, material, x - 0.015, x + 0.015, y - 0.015, y + 0.015, z0 + 0.06, z0 + h - 0.04, "pfosten")
            if i < bays:
                a, b = (x, z0 + 0.06), (min((i + 1) * bay, length - 0.02), z0 + h - 0.04)
                if i % 2:
                    a, b = (a[0], b[1]), (b[0], a[1])
                beam(part, material, (a[0], y, a[1]), (b[0], y, b[1]), 0.022, "diagonale")
    n = int((length - 0.2) / 0.28)
    for i in range(n + 1):
        x = 0.1 + i * 0.28
        box(part, rung_mat or material, x - 0.016, x + 0.016, -w / 2 + 0.03, w / 2 - 0.03, z0 + 0.012, z0 + 0.048,
            "sprosse")


for k in range(4):
    part = f"sec{k}"
    m = "alu_hell" if k % 2 else "alu"
    truss(part, m, SEC_LEN, SEC_W[k], SEC_H[k], z0=SEC_Z0, rung_mat="alu_dunkel")
    # Führungsrollen-Gehäuse am Kopfende, rote Endkappen
    for s in (1, -1):
        y = s * (SEC_W[k] / 2 - 0.025)
        box(part, "rot", SEC_LEN - 0.12, SEC_LEN, y - 0.025, y + 0.025, SEC_Z0, SEC_Z0 + SEC_H[k], "kopf")
        box(part, "rot", 0, 0.1, y - 0.025, y + 0.025, SEC_Z0, SEC_Z0 + 0.12, "fuss")

# Gelenkteil (Ursprung: Gelenkachse auf der Leiterachse)
A = "arm"
truss(A, "alu_hell", V["arm"], ARM_W, ARM_H, z0=ARM_Y, rung_mat="alu_dunkel", bays=5)
cyl(A, "rot", (0, 0, ARM_Y * 0.5), "y", 0.09, 0.7, 14, "gelenkbolzen")
for s in (1, -1):
    prism(A, "rot", [(-0.18, -0.02), (0.3, ARM_Y), (0.3, ARM_Y + 0.12), (-0.18, 0.2)],
          s * 0.31, s * 0.35, name="gelenklasche")
    box(A, "rot", V["arm"] - 0.18, V["arm"], s * 0.31, s * 0.35, -0.1, ARM_Y + ARM_H, "korbanlenkung")

# ---------------------------------------------------------------------------
#  Rettungskorb (Ursprung: Leiterspitze; Boden-Oberkante bei -korbDrop)
# ---------------------------------------------------------------------------
K = "korb"
KD, KW, KH, FZ = V["korbD"], V["korbW"], V["korbH"], -V["korbDrop"]
y2 = KW / 2
box(K, "boden", 0, KD, -y2, y2, FZ - 0.08, FZ, "korbboden")
box(K, "alu_dunkel", 0.0, 0.1, -0.17, 0.17, FZ, 0.0, "korbtraeger")
box(K, "alu_dunkel", -0.05, 0.12, -0.25, 0.25, -0.12, 0.0, "korbkopf")
for x in (0.025, KD - 0.025):
    for y in (y2 - 0.025, -y2 + 0.025):
        box(K, "alu", x - 0.025, x + 0.025, y - 0.025, y + 0.025, FZ, FZ + KH, "eckpfosten")
for z, t in ((FZ + KH, 0.05), (FZ + 0.62, 0.035)):
    box(K, "alu", 0, KD, y2 - 0.05, y2, z - t, z, "reling")
    box(K, "alu", 0, KD, -y2, -y2 + 0.05, z - t, z, "reling")
    box(K, "alu", KD - 0.05, KD, -y2, y2, z - t, z, "reling")
    box(K, "alu", 0, 0.05, -y2, y2, z - t, z, "reling")
# Brüstungsbleche: rot mit weißem Reflexstreifen
for (x0, x1, ya, yb) in ((0.05, KD - 0.05, y2 - 0.035, y2 - 0.015), (0.05, KD - 0.05, -y2 + 0.015, -y2 + 0.035),
                         (KD - 0.035, KD - 0.015, -y2 + 0.05, y2 - 0.05), (0.015, 0.035, -y2 + 0.05, y2 - 0.05)):
    box(K, "rot", x0, x1, ya, yb, FZ, FZ + 0.48, "bruestung")
    box(K, "weiss", x0 - 0.002, x1 + 0.002, ya - 0.002, yb + 0.002, FZ + 0.36, FZ + 0.42, "reflex")
# Korbfront außen rot-weiß schraffiert (Warnmarkierung)
quad(K, "warn", [(KD + 0.001, -y2 + 0.06, FZ + 0.02), (KD + 0.001, y2 - 0.06, FZ + 0.02),
                 (KD + 0.001, y2 - 0.06, FZ + 0.46), (KD + 0.001, -y2 + 0.06, FZ + 0.46)],
     uv=[(0, 0), (4.4, 0), (4.4, 1.1), (0, 1.1)], name="korbfront_warn")
# Bodenunterseite: zeigt eingeklappt nach vorn, deshalb Warnmarkierung (wie beim Vorbild)
quad(K, "warn", [(0.04, -y2 + 0.04, FZ - 0.081), (0.04, y2 - 0.04, FZ - 0.081),
                 (KD - 0.04, y2 - 0.04, FZ - 0.081), (KD - 0.04, -y2 + 0.04, FZ - 0.081)],
     uv=[(0, 0), (4.6, 0), (4.6, 2.3), (0, 2.3)], name="korbboden_warn")
# Korb-Bedienpult an der Fassadenseite (Bediener blickt darüber zum Gebäude)
box(K, "pult", KD - 0.2, KD - 0.05, -0.3, 0.3, FZ + 0.5, FZ + 0.92, "pultgehaeuse")
prism(K, "pult", [(KD - 0.32, FZ + 0.92), (KD - 0.05, FZ + 0.92), (KD - 0.05, FZ + 1.02), (KD - 0.32, FZ + 0.96)],
      -0.3, 0.3, name="pultplatte")
for i, (c, y) in enumerate((("gruen", -0.18), ("gelb", 0.0), ("gruen", 0.18))):
    box(K, c, KD - 0.2, KD - 0.15, y - 0.03, y + 0.03, FZ + 0.99, FZ + 1.02, "korbtaster")
for y in (-0.12, 0.12):
    cyl(K, "schwarz", (KD - 0.12, y, FZ + 1.06), "z", 0.02, 0.1, 8, "korbjoystick")
# Wasserwerfer rechts vorn, Flutlicht an beiden vorderen Ecken
cyl(K, "alu_dunkel", (KD - 0.1, -y2 + 0.3, FZ + KH + 0.04), "z", 0.05, 0.08, 12, "ww_drehgelenk")
beam(K, "rot", (KD - 0.1, -y2 + 0.3, FZ + KH + 0.08), (KD - 0.06, -y2 + 0.3, FZ + KH + 0.17), 0.07, "wasserwerfer")
cyl(K, "alu", (KD - 0.055, -y2 + 0.3, FZ + KH + 0.2), "z", 0.035, 0.06, 12, "ww_duese")
for y in (y2 - 0.13, -y2 + 0.13):
    box(K, "schwarz", KD - 0.09, KD - 0.02, y - 0.07, y + 0.07, FZ + KH + 0.01, FZ + KH + 0.11, "flutlicht")
    box(K, "licht", KD - 0.019, KD - 0.012, y - 0.06, y + 0.06, FZ + KH + 0.02, FZ + KH + 0.1, "flutlicht_glas")

# ---------------------------------------------------------------------------
#  Zusammenfassen: pro Teil ein Empty, darunter ein Mesh je Material
# ---------------------------------------------------------------------------
def apply_modifiers(ob):
    bpy.context.view_layer.objects.active = ob
    for mod in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


stats = {}
for part in PARTS:
    empty = bpy.data.objects.new(f"DLK_{part}", None)
    scene.collection.objects.link(empty)
    by_mat = {}
    for ob in OBJS[part]:
        if ob.modifiers:
            apply_modifiers(ob)
        by_mat.setdefault(ob.data.materials[0].name, []).append(ob)
    tris = 0
    for mname, obs in by_mat.items():
        bpy.ops.object.select_all(action="DESELECT")
        for ob in obs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1:
            bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ob.name = f"{part}_{mname.replace('DLK_', '')}"
        me = ob.data
        if not bpy.data.materials[mname].get("textured"):
            while me.uv_layers:
                me.uv_layers.remove(me.uv_layers[0])
        # Kanten hart lassen, Zylinder weich (Flags pro Fläche bereits gesetzt)
        me.validate()
        ob.parent = empty
        tris += sum(len(p.vertices) - 2 for p in me.polygons)
    stats[part] = tris

total = sum(stats.values())
print("Dreiecke je Teil:", stats, "gesamt:", total)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_yup=True, export_apply=True,
    export_texcoords=True, export_normals=True, export_materials="EXPORT",
    export_cameras=False, export_lights=False, export_animations=False,
    export_extras=False, export_image_format="AUTO")
print("GLB:", OUT, os.path.getsize(OUT) // 1024, "KB")
