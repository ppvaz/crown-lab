import math
from types import SimpleNamespace

from cast_body import (
    aim, arc_shell, at, blend, box, cylinder, hex3, lathe, mix, slab, sphere,
)


def skeleton(shoulder=1.0, hip=1.0):
    """One hero skeleton for the whole cast, named for the clip vocabulary in cast-poses.mjs.

    Left is +X, the front is -Y, the arms hang in an A-pose and the soles rest on Z = 0.
    """
    sx = shoulder
    left = {
        "Shoulder": ("Spine", (0.04, 0.01, 1.35), (0.19 * sx, 0.02, 1.35)),
        "Arm": ("Shoulder", (0.19 * sx, 0.02, 1.35), (0.31 * sx + 0.02, 0.03, 1.115)),
        "ForeArm": ("Arm", (0.31 * sx + 0.02, 0.03, 1.115), (0.39 * sx + 0.03, -0.04, 0.905)),
        "Hand": ("ForeArm", (0.39 * sx + 0.03, -0.04, 0.905), (0.42 * sx + 0.035, -0.07, 0.815)),
        "UpLeg": ("Hips", (0.105 * hip, 0.0, 0.94), (0.125 * hip, 0.0, 0.52)),
        "Leg": ("UpLeg", (0.125 * hip, 0.0, 0.52), (0.13 * hip, 0.02, 0.10)),
        "Foot": ("Leg", (0.13 * hip, 0.02, 0.10), (0.13 * hip, -0.05, 0.035)),
        "ToeBase": ("Foot", (0.13 * hip, -0.05, 0.035), (0.13 * hip, -0.16, 0.035)),
    }
    joints = {
        "Hips": (None, (0.0, 0.0, 0.96), (0.0, 0.0, 1.04)),
        "Spine02": ("Hips", (0.0, 0.0, 1.04), (0.0, 0.0, 1.16)),
        "Spine01": ("Spine02", (0.0, 0.0, 1.16), (0.0, 0.0, 1.28)),
        "Spine": ("Spine01", (0.0, 0.0, 1.28), (0.0, 0.01, 1.38)),
        "neck": ("Spine", (0.0, 0.01, 1.38), (0.0, 0.0, 1.45)),
        "Head": ("neck", (0.0, 0.0, 1.45), (0.0, 0.0, 1.70)),
    }
    for side, sign in (("Left", 1), ("Right", -1)):
        for name, (parent, head, tail) in left.items():
            parent = parent if parent in ("Spine", "Hips") else side + parent
            joints[side + name] = (parent, (head[0] * sign, *head[1:]), (tail[0] * sign, *tail[1:]))
    joints["Cape1"] = ("Spine", (0.0, 0.15, 1.37), (0.0, 0.2, 1.02))
    joints["Cape2"] = ("Cape1", (0.0, 0.2, 1.02), (0.0, 0.25, 0.64))
    joints["Cape3"] = ("Cape2", (0.0, 0.25, 0.64), (0.0, 0.29, 0.26))
    return joints


def limb(body, rig, bone, r1, r2, material, sides=8, start=0.0, end=1.0, over=0.0):
    length = (rig.tail(bone) - rig.head(bone)).length
    body.add(cylinder(r1, r2, length * (end - start) + over, sides),
             rig.frame(bone, start), material, bone=bone)


def mirrored(fn):
    for side, sign in (("Left", 1), ("Right", -1)):
        fn(side, sign)


def legs(body, rig, thigh, greave, boot, knee, trim, skirt_cover=True):
    def leg(side, sign):
        up, low, foot, toe = side + "UpLeg", side + "Leg", side + "Foot", side + "ToeBase"
        limb(body, rig, up, 0.078, 0.064, thigh, start=-0.05)
        body.add(sphere(0.066, 8, 6, (1.0, 1.05, 0.95)), rig.frame(low, 0.0), knee, bone=low)
        body.add(cylinder(0.058, 0.074, 0.05, 8), rig.frame(low, 0.06), trim, bone=low)
        limb(body, rig, low, 0.062, 0.052, greave, start=0.12, end=0.92)
        x = rig.head(foot).x
        body.add(box(0.108, 0.17, 0.13, bevel=0.012, taper=(0.92, 0.8)),
                 at((x, -0.015, 0.0)), boot, bone=foot)
        body.add(cylinder(0.064, 0.07, 0.045, 8), at((x, 0.005, 0.115)), trim, bone=foot)
        body.add(box(0.1, 0.085, 0.075, bevel=0.01, taper=(0.85, 0.7)),
                 at((x, -0.125, 0.0)), boot, bone=toe)
    mirrored(leg)


def arms(body, rig, sleeve, elbow, bracer, glove, trim):
    def arm(side, sign):
        a, f, h = side + "Arm", side + "ForeArm", side + "Hand"
        limb(body, rig, a, 0.068, 0.058, sleeve, start=0.1)
        body.add(sphere(0.062, 8, 6), rig.frame(f, 0.0), elbow, bone=f)
        limb(body, rig, f, 0.056, 0.068, bracer, start=0.12, end=0.95)
        body.add(cylinder(0.074, 0.074, 0.035, 8), rig.frame(f, 0.76), trim, bone=f)
        body.add(box(0.08, 0.09, 0.11, bevel=0.014, taper=(0.9, 0.8)),
                 rig.frame(h, -0.05), glove, bone=h)
    mirrored(arm)


def skirt(body, rows, material, trim, amount=0.62, front_gap=6.0, hem=0.035, thick=0.022):
    top, bottom = rows[0][0], rows[-1][0]
    for side, a0, a1 in (("Left", -90 + front_gap, 90 - front_gap),
                         ("Right", 90 + front_gap, 270 - front_gap)):
        skin = mix(top, bottom, "Hips", side + "UpLeg", amount)
        body.add(arc_shell(rows, a0, a1, thick, 14, squash=(1.0, 0.82)), at(), material,
                 skin=skin, shade=(0.35, 1.0))
        r = rows[-1][1] + 0.006
        body.add(arc_shell([(bottom + hem, r), (bottom, r)], a0, a1, thick + 0.01, 10,
                           squash=(1.0, 0.82)), at(), trim, skin=skin)


def pauldron(body, rig, side, sign, shell, rim, size=1.0, layers=2):
    bone = side + "Arm"
    h = rig.head(bone)
    for i in range(layers):
        k = size * (1.0 - 0.18 * i)
        loc = (h.x + sign * (0.01 + 0.035 * i), h.y, h.z + 0.035 - 0.07 * i)
        body.add(lathe([(0.0, 0.07 * k), (0.06 * k, 0.065 * k), (0.095 * k, 0.03 * k),
                        (0.105 * k, -0.02 * k), (0.098 * k, -0.045 * k)], 10, squash=(1.15, 1.0)),
                 at(loc, (0, sign * 28, 0)), shell, bone=bone)
        body.add(lathe([(0.108 * k, -0.025 * k), (0.112 * k, -0.04 * k), (0.104 * k, -0.055 * k),
                        (0.1 * k, -0.04 * k), (0.108 * k, -0.025 * k)], 10, False, False, (1.15, 1.0)),
                 at(loc, (0, sign * 28, 0)), rim, bone=bone)


def king_build(body, rig):
    legs(body, rig, "steel_dark", "steel", "steel_dark", "steel", "gold")
    arms(body, rig, "steel_dark", "steel", "steel", "steel_dark", "gold")

    body.add(lathe([(0.14, 0.98), (0.15, 1.04), (0.145, 1.1), (0.15, 1.17)], 10, squash=(1.0, 0.76)),
             at(), "steel_dark", bone="Spine02")
    body.add(lathe([(0.152, 0.985), (0.158, 1.0), (0.158, 1.05), (0.152, 1.06), (0.152, 0.985)],
                   10, False, False, (1.0, 0.78)), at(), "leather", bone="Hips")
    body.add(box(0.06, 0.02, 0.06, bevel=0.008), at((0, -0.125, 0.995)), "gold", bone="Hips")
    body.add(lathe([(0.145, 1.15), (0.18, 1.22), (0.19, 1.29), (0.16, 1.36), (0.07, 1.4)], 10,
                   squash=(1.0, 0.74)), at(), "steel", bone="Spine01")
    body.add(slab([(-0.1, 1.02), (0.1, 1.02), (0.115, 1.3), (0.06, 1.35), (-0.06, 1.35), (-0.115, 1.3)],
                  0.02, bevel=0.004), at((0, -0.132, 0)), "cloak", bone="Spine01", shade=(0.55, 1.0))
    body.add(slab([(0, 1.13), (0.045, 1.2), (0, 1.27), (-0.045, 1.2)], 0.024), at((0, -0.14, 0)),
             "gold", bone="Spine01")
    body.add(sphere(0.022, 6, 4), at((0, -0.155, 1.2)), "gem", bone="Spine01", smooth=True)
    skirt(body, [(1.04, 0.168), (0.8, 0.205), (0.5, 0.235)], "cloak", "gold")

    body.add(lathe([(0.09, 1.355), (0.105, 1.37), (0.08, 1.43), (0.065, 1.43), (0.09, 1.355)],
                   10, False, False), at(), "gold", bone="Spine")
    body.add(lathe([(0.11, 1.43), (0.2, 1.4), (0.26, 1.345), (0.255, 1.3), (0.2, 1.3), (0.11, 1.36),
                    (0.11, 1.43)], 12, False, False, (1.0, 0.82)), at((0, 0.01, 0)), "fur",
             bone="Spine", smooth=True)
    body.add(lathe([(0.255, 1.31), (0.262, 1.3), (0.252, 1.285), (0.2, 1.29), (0.255, 1.31)],
                   12, False, False, (1.0, 0.82)), at((0, 0.01, 0)), "gold", bone="Spine")
    mirrored(lambda side, sign: pauldron(body, rig, side, sign, "steel", "gold", 1.05, 2))

    cape = blend((1.33, "Spine"), (1.2, "Cape1"), (0.98, "Cape1"), (0.66, "Cape2"), (0.36, "Cape3"))
    rows = [(1.36, 0.2), (1.22, 0.25), (0.95, 0.285), (0.66, 0.315), (0.36, 0.34)]
    body.add(arc_shell(rows, 12, 168, 0.022, 14, centre=(0, 0.03), squash=(1.0, 0.86)), at(),
             "cloak", skin=cape, shade=(0.3, 1.0))
    body.add(arc_shell([(z - 0.01, r - 0.024) for z, r in rows], 15, 165, 0.01, 14,
                       centre=(0, 0.03), squash=(1.0, 0.86)), at(), "lining", skin=cape)
    body.add(arc_shell([(0.4, 0.345), (0.36, 0.348)], 11, 169, 0.036, 14, centre=(0, 0.03),
                       squash=(1.0, 0.86)), at(), "gold", skin=cape)
    for a0 in (11, 165):
        body.add(arc_shell([(z, r + 0.004) for z, r in rows[1:]], a0, a0 + 4, 0.03, 1, centre=(0, 0.03),
                           squash=(1.0, 0.86)), at(), "gold", skin=cape)
    star = []
    for i in range(16):
        a = math.pi * 2 * i / 16
        r = 0.15 if i % 2 == 0 else 0.06
        star.append((math.sin(a) * r, math.cos(a) * r))
    back = 0.03 + 0.275 * 0.86 + 0.012
    body.add(slab(star, 0.012), at((0, back, 1.04), (-7, 0, 180)), "gold", skin=cape)
    body.add(cylinder(0.055, 0.055, 0.016, 12), at((0, back + 0.004, 1.04), (-97, 0, 0)), "lining",
             skin=cape)
    body.add(cylinder(0.034, 0.034, 0.02, 12), at((0, back + 0.006, 1.04), (-97, 0, 0)), "gold",
             skin=cape)

    head(body, hair=True, beard=True)
    body.add(lathe([(0.122, 1.625), (0.132, 1.625), (0.138, 1.675), (0.128, 1.675), (0.122, 1.625)],
                   12, False, False), at((0, 0.008, 0)), "gold", bone="Head")
    for i in range(8):
        a = 360 * i / 8 - 90
        tall = 0.085 if i == 0 else 0.062
        loc = (math.cos(math.radians(a)) * 0.132, 0.008 + math.sin(math.radians(a)) * 0.132, 1.67)
        body.add(slab([(-0.03, 0), (0.03, 0), (0.012, tall * 0.6), (0, tall), (-0.012, tall * 0.6)],
                      0.014), at(loc, (0, 0, a + 90)), "gold", bone="Head")
    body.add(sphere(0.02, 6, 4), at((0, -0.133, 1.652)), "gem", bone="Head", smooth=True)

    grip = rig.at("RightHand", 0.45)
    sword = aim(grip, (-0.04, -0.6, -0.8), spin=90)
    for maker, loc, mat in (
        (sphere(0.034, 8, 6), (0, 0, -0.14), "gold"),
        (cylinder(0.022, 0.02, 0.2, 6), (0, 0, -0.12), "leather"),
        (box(0.3, 0.04, 0.035, bevel=0.008, taper=(1.0, 1.0)), (0, 0, 0.07), "gold"),
        (slab([(-0.045, 0.0), (0.045, 0.0), (0.04, 0.78), (0.0, 0.9), (-0.04, 0.78)], 0.018, 0.004),
         (0, 0, 0.09), "blade"),
        (slab([(-0.008, 0.0), (0.008, 0.0), (0.008, 0.6), (-0.008, 0.6)], 0.022), (0, 0, 0.11), "gold"),
    ):
        body.add(maker, sword @ at(loc), mat, bone="RightHand", shade=(0.2, 1.0))


def head(body, hair=False, beard=False):
    k = 1.1
    face = (0, 0.0, 1.55)
    body.add(sphere(0.1 * k, 10, 8, (0.96, 1.0, 1.06)), at(face), "skin", bone="Head", smooth=True)
    for sign in (1, -1):
        body.add(box(0.026, 0.014, 0.03, bevel=0.004), at((0.04 * sign, -0.1, 1.55)), "eye", bone="Head")
        body.add(box(0.046, 0.014, 0.012), at((0.04 * sign, -0.099, 1.59), (0, sign * -10, 0)), "hair",
                 bone="Head")
    body.add(box(0.03, 0.034, 0.045, taper=(0.8, 0.6)), at((0, -0.107, 1.505)), "skin", bone="Head")
    if hair:
        body.add(sphere(0.114 * k, 10, 8, (1.0, 1.0, 0.98)), at((0, 0.035, 1.57)), "hair", bone="Head",
                 smooth=True)
        body.add(lathe([(0.118 * k, 1.59), (0.112 * k, 1.63), (0.08 * k, 1.665), (0.0, 1.68)], 12),
                 at((0, 0.01, 0)), "hair", bone="Head", smooth=True)
    if beard:
        body.add(sphere(0.06, 8, 6, (1.2, 0.8, 0.9)), at((0, -0.07, 1.47)), "hair", bone="Head", smooth=True)


def guard_build(body, rig):
    legs(body, rig, "mail", "steel", "steel_dark", "steel", "gold")
    arms(body, rig, "mail", "steel", "steel", "steel_dark", "gold")

    body.add(lathe([(0.15, 0.98), (0.16, 1.05), (0.155, 1.1), (0.165, 1.17)], 10, squash=(1.0, 0.78)),
             at(), "steel_dark", bone="Spine02")
    body.add(lathe([(0.16, 1.15), (0.195, 1.22), (0.205, 1.29), (0.17, 1.36), (0.075, 1.4)], 10,
                   squash=(1.0, 0.76)), at(), "steel", bone="Spine01")
    for y, flip in ((-1, 1), (1, -1)):
        body.add(slab([(-0.13, 0.98), (0.13, 0.98), (0.14, 1.27), (0.08, 1.34), (-0.08, 1.34),
                       (-0.14, 1.27)], 0.018), at((0, y * 0.14, 0), (0, 0, 0 if flip > 0 else 180)),
                 "crimson", bone="Spine01", shade=(0.45, 1.0))
    body.add(slab([(0, 1.1), (0.05, 1.18), (0, 1.26), (-0.05, 1.18)], 0.022), at((0, -0.152, 0)),
             "gold", bone="Spine01")
    body.add(lathe([(0.165, 0.985), (0.172, 1.0), (0.172, 1.045), (0.165, 1.06), (0.165, 0.985)],
                   10, False, False, (1.0, 0.8)), at(), "leather", bone="Hips")
    body.add(box(0.06, 0.02, 0.06, bevel=0.008), at((0, -0.138, 0.993)), "gold", bone="Hips")
    skirt(body, [(1.0, 0.178), (0.78, 0.21), (0.52, 0.232)], "crimson", "gold", amount=0.7)

    body.add(lathe([(0.1, 1.35), (0.118, 1.37), (0.095, 1.45), (0.08, 1.45), (0.1, 1.35)], 10, False,
                   False), at(), "steel_dark", bone="Spine")
    mirrored(lambda side, sign: pauldron(body, rig, side, sign, "crimson", "gold", 1.12, 2))

    body.add(lathe([(0.0, 1.43), (0.112, 1.44), (0.128, 1.5), (0.132, 1.6), (0.118, 1.68),
                    (0.075, 1.735), (0.0, 1.765)], 12), at((0, 0.005, 0)), "steel", bone="Head",
             smooth=False)
    body.add(lathe([(0.126, 1.49), (0.136, 1.495), (0.136, 1.525), (0.126, 1.53), (0.126, 1.49)], 12,
                   False, False), at((0, 0.005, 0)), "gold", bone="Head")
    body.add(cylinder(0.026, 0.0, 0.1, 6), at((0, 0.005, 1.755)), "gold", bone="Head")
    body.add(box(0.15, 0.03, 0.02), at((0, -0.122, 1.585)), "eye", bone="Head")
    body.add(box(0.024, 0.03, 0.075), at((0, -0.126, 1.51)), "eye", bone="Head")
    body.add(slab([(-0.015, 0.0), (0.015, 0.0), (0.04, 0.16), (0.0, 0.22), (-0.04, 0.16)], 0.03),
             at((0, 0.09, 1.69), (-35, 0, 0)), "crimson", bone="Head", shade=(0.3, 1.0))

    fore = rig.frame("LeftForeArm", 0.45)
    shield = fore @ at((0.075, -0.01, 0.0), (0, 90, 0)) @ at((0, 0, 0), (0, 0, 90)) @ at((0, 0, 0), (90, 0, 0)) @ at((0, 0, 0), (0, 0, 180))
    outline = [(0.0, -0.44), (0.2, -0.12), (0.22, 0.2), (0.15, 0.3), (0.0, 0.33), (-0.15, 0.3),
               (-0.22, 0.2), (-0.2, -0.12)]
    body.add(slab(outline, 0.03, bevel=0.006), shield @ at((0, 0.005, 0)), "gold", bone="LeftForeArm",
             shade=(0.3, 1.0))
    inner = [(x * 0.86, z * 0.86 + 0.01) for x, z in outline]
    body.add(slab(inner, 0.03), shield @ at((0, -0.008, 0)), "crimson", bone="LeftForeArm",
             shade=(0.3, 1.0))
    body.add(slab([(0, -0.2), (0.07, 0.03), (0, 0.22), (-0.07, 0.03)], 0.03),
             shield @ at((0, -0.02, 0)), "gold", bone="LeftForeArm")
    body.add(sphere(0.03, 8, 6, (1, 0.6, 1)), shield @ at((0, -0.035, 0.03)), "gold",
             bone="LeftForeArm", smooth=True)

    grip = rig.at("RightHand", 0.4)
    pole = aim((grip.x, grip.y, 0.06), (0, 0, 1))
    body.add(cylinder(0.021, 0.019, 2.02, 6), pole, "wood", bone="RightHand", shade=(0.0, 1.0))
    for z in (0.06, 0.95, 1.5):
        body.add(cylinder(0.026, 0.026, 0.03, 6), pole @ at((0, 0, z)), "steel_dark", bone="RightHand")
    blade_at = pole @ at((0, 0, 1.86))
    body.add(slab([(0.0, -0.11), (0.06, -0.08), (0.2, -0.17), (0.2, 0.13), (0.06, 0.06), (0.0, 0.09)],
                  0.02, bevel=0.004), blade_at @ at((0, 0, 0), (0, 0, 90)), "blade", bone="RightHand",
             shade=(0.2, 1.0))
    body.add(slab([(0.0, -0.05), (-0.08, -0.02), (0.0, 0.03)], 0.018), blade_at @ at((0, 0, 0), (0, 0, 90)),
             "blade", bone="RightHand")
    body.add(slab([(-0.025, 0.0), (0.025, 0.0), (0.0, 0.26)], 0.02), pole @ at((0, 0, 2.0), (0, 0, 90)),
             "blade", bone="RightHand", shade=(0.2, 1.0))


KING = SimpleNamespace(
    joints=lambda: skeleton(shoulder=1.0),
    build=king_build,
    BODY_TOP=1.75,
    PALETTE={
        "steel_dark": (hex3("#56607a"), hex3("#262b3a")),
        "steel": (hex3("#c9d1df"), hex3("#6b7489")),
        "gold": (hex3("#ffe58f"), hex3("#b98a2c")),
        "cloak": (hex3("#fffaf0"), hex3("#c9bda6")),
        "lining": (hex3("#b3263a"), hex3("#5c0f1d")),
        "fur": (hex3("#fffdf7"), hex3("#d8cfc0")),
        "leather": (hex3("#7a4a2a"), hex3("#3e2414")),
        "skin": (hex3("#f2c6a0"), hex3("#c08868")),
        "hair": (hex3("#6b4128"), hex3("#3a2215")),
        "eye": (hex3("#1c1a22"), hex3("#1c1a22")),
        "blade": (hex3("#f2f6fb"), hex3("#8792a8")),
        "gem": (hex3("#8ff1ff"), hex3("#2aa8d6")),
    },
)

GUARD = SimpleNamespace(
    joints=lambda: skeleton(shoulder=1.08, hip=1.05),
    build=guard_build,
    BODY_TOP=1.86,
    PALETTE={
        "steel_dark": (hex3("#4b5368"), hex3("#1f2330")),
        "steel": (hex3("#b9c2d2"), hex3("#5c6478")),
        "mail": (hex3("#6d7385"), hex3("#323646")),
        "gold": (hex3("#ffe08a"), hex3("#a97a24")),
        "crimson": (hex3("#d7364a"), hex3("#6a101f")),
        "leather": (hex3("#6e4226"), hex3("#331d10")),
        "wood": (hex3("#8a5a34"), hex3("#4a2c17")),
        "eye": (hex3("#0d0b12"), hex3("#0d0b12")),
        "blade": (hex3("#eef2f8"), hex3("#7b869b")),
    },
)

DESIGNS = {"king": KING, "guard": GUARD}
