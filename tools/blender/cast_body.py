import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

CELL = 16
GRID = 8
TEXTURE = CELL * GRID


def parse_args(argv):
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    return dict(a.lstrip("-").split("=", 1) for a in args if "=" in a)


class Rig:
    def __init__(self, joints):
        self.joints = joints

    def head(self, name):
        return Vector(self.joints[name][1])

    def tail(self, name):
        return Vector(self.joints[name][2])

    def at(self, name, t):
        return self.head(name).lerp(self.tail(name), t)

    def frame(self, name, t=0.0):
        """World matrix whose Z runs down the bone, X points to the body's left where it can."""
        h, tl = self.head(name), self.tail(name)
        z = (tl - h).normalized()
        ref = Vector((0, -1, 0)) if abs(z.dot(Vector((0, -1, 0)))) < 0.95 else Vector((1, 0, 0))
        x = ref.cross(z).normalized()
        y = z.cross(x).normalized()
        m = Matrix((x, y, z)).transposed().to_4x4()
        m.translation = h.lerp(tl, t)
        return m

    def build(self):
        data = bpy.data.armatures.new("rig")
        arm = bpy.data.objects.new("rig", data)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="EDIT")
        for name, (parent, head, tail) in self.joints.items():
            bone = data.edit_bones.new(name)
            bone.head, bone.tail = head, tail
            bone.roll = 0.0
            if parent is not None:
                bone.parent = data.edit_bones[parent]
                bone.use_connect = False
        bpy.ops.object.mode_set(mode="OBJECT")
        return arm


class Body:
    """Geometry accumulated part by part, each vertex carrying its weights and palette cell."""

    def __init__(self, palette):
        self.palette = palette
        self.cells = {name: i for i, name in enumerate(palette)}
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.weights = {}
        self.parts = []

    def add(self, maker, matrix, material, bone=None, skin=None, smooth=False, shade=(0.0, 1.0)):
        before = set(self.bm.verts)
        maker(self.bm)
        verts = [v for v in self.bm.verts if v not in before]
        for v in verts:
            v.co = matrix @ v.co
        faces = {f for v in verts for f in v.link_faces}
        for f in faces:
            f.smooth = smooth
        zs = [v.co.z for v in verts]
        lo, hi = min(zs), max(zs)
        cell = self.cells[material]
        cu = (cell % GRID + 0.5) / GRID
        row = cell // GRID
        for f in faces:
            for loop in f.loops:
                t = 0.5 if hi - lo < 1e-6 else (loop.vert.co.z - lo) / (hi - lo)
                t = shade[0] + (shade[1] - shade[0]) * t
                loop[self.uv].uv = (cu, 1.0 - (row + 0.88 - 0.76 * t) / GRID)
        for v in verts:
            self.weights[v] = [(bone, 1.0)] if skin is None else skin(v.co)
        self.parts.append((material, len(verts)))
        return verts

    def finish(self, rig_obj, name):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces[:])
        index = {v: i for i, v in enumerate(self.bm.verts)}
        weights = {index[v]: w for v, w in self.weights.items()}
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        groups = {}
        for i, ws in weights.items():
            total = sum(w for _, w in ws)
            for bone, w in ws:
                if bone not in groups:
                    groups[bone] = obj.vertex_groups.new(name=bone)
                groups[bone].add([i], w / total, "REPLACE")
        obj.parent = rig_obj
        mod = obj.modifiers.new("rig", "ARMATURE")
        mod.object = rig_obj
        obj.data.materials.append(palette_material(self.palette, name))
        return obj


def palette_material(palette, name):
    image = bpy.data.images.new(f"{name}-palette", TEXTURE, TEXTURE, alpha=False)
    px = [0.0] * (TEXTURE * TEXTURE * 4)
    for cell, (_, colour) in enumerate(palette.items()):
        cx, cy = cell % GRID, cell // GRID
        top, bottom = colour if isinstance(colour[0], (tuple, list)) else (colour, shade(colour, 0.62))
        for y in range(CELL):
            t = y / (CELL - 1)
            c = [bottom[i] + (top[i] - bottom[i]) * t for i in range(3)]
            row = TEXTURE - 1 - (cy * CELL + (CELL - 1 - y))
            for x in range(CELL):
                at = (row * TEXTURE + cx * CELL + x) * 4
                px[at:at + 4] = [srgb_to_linear(c[0]), srgb_to_linear(c[1]), srgb_to_linear(c[2]), 1.0]
    image.pixels[:] = px
    image.pack()
    mat = bpy.data.materials.new(f"{name}-paint")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes["Principled BSDF"]
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.interpolation = "Closest"
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def shade(colour, k):
    return tuple(c * k for c in colour)


def hex3(value):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) / 255 for i in (0, 2, 4))


def at(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    return (Matrix.Translation(Vector(loc)) @ Euler([math.radians(r) for r in rot]).to_matrix().to_4x4()
            @ Matrix.Diagonal((*scale, 1.0)))


def box(w, d, h, bevel=0.0, taper=(1.0, 1.0)):
    """A box standing on its base centre; `taper` narrows the top in x and y."""
    def make(bm):
        geom = bmesh.ops.create_cube(bm, size=1.0)
        verts = geom["verts"]
        for v in verts:
            top = v.co.z > 0
            v.co.x *= w * (taper[0] if top else 1.0)
            v.co.y *= d * (taper[1] if top else 1.0)
            v.co.z = (v.co.z + 0.5) * h
        if bevel > 0:
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", profile=0.5)
    return make


def cylinder(r1, r2, h, sides=8, cap=True):
    def make(bm):
        bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=sides,
                              radius1=r1, radius2=r2, depth=h,
                              matrix=Matrix.Translation((0, 0, h / 2)))
    return make


def lathe(profile, sides=10, close_top=True, close_bottom=True, squash=(1.0, 1.0)):
    """Revolve [(radius, z), ...] about Z; squash scales x and y for oval sections."""
    def make(bm):
        rings = []
        for r, z in profile:
            ring = []
            for i in range(sides):
                a = 2 * math.pi * i / sides
                ring.append(bm.verts.new((math.cos(a) * r * squash[0], math.sin(a) * r * squash[1], z)))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                bm.faces.new((a[i], a[j], b[j], b[i]))
        if close_bottom and profile[0][0] > 1e-6:
            bm.faces.new(list(reversed(rings[0])))
        if close_top and profile[-1][0] > 1e-6:
            bm.faces.new(rings[-1])
    return make


def sphere(r, segments=8, rings=6, squash=(1.0, 1.0, 1.0)):
    def make(bm):
        geom = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=r)
        for v in geom["verts"]:
            v.co.x *= squash[0]
            v.co.y *= squash[1]
            v.co.z *= squash[2]
    return make


def slab(outline, thickness, bevel=0.0):
    """Extrude an outline drawn in the XZ plane, `thickness` deep along Y, centred."""
    def make(bm):
        front = [bm.verts.new((x, -thickness / 2, z)) for x, z in outline]
        back = [bm.verts.new((x, thickness / 2, z)) for x, z in outline]
        bm.faces.new(front)
        bm.faces.new(list(reversed(back)))
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((front[j], front[i], back[i], back[j]))
        if bevel > 0:
            edges = list({e for v in front + back for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", profile=0.5)
    return make


def arc_shell(rows, a0, a1, thickness, segments=10, centre=(0.0, 0.0), squash=(1.0, 1.0)):
    """A thick curved sheet around the Z axis: rows are (z, radius) from top to bottom, the arc runs
    from angle a0 to a1 in degrees, counted from +X (the body's left) towards +Y (its back)."""
    def make(bm):
        def ring(r_off):
            grid = []
            for z, r in rows:
                line = []
                for i in range(segments + 1):
                    a = math.radians(a0 + (a1 - a0) * i / segments)
                    rr = r + r_off
                    line.append(bm.verts.new((centre[0] + math.cos(a) * rr * squash[0],
                                              centre[1] + math.sin(a) * rr * squash[1], z)))
                grid.append(line)
            return grid
        outer, inner = ring(0.0), ring(-thickness)
        rows_n, cols = len(rows), segments + 1
        for r in range(rows_n - 1):
            for c in range(cols - 1):
                bm.faces.new((outer[r][c], outer[r + 1][c], outer[r + 1][c + 1], outer[r][c + 1]))
                bm.faces.new((inner[r][c], inner[r][c + 1], inner[r + 1][c + 1], inner[r + 1][c]))
        for c in range(cols - 1):
            bm.faces.new((outer[0][c], outer[0][c + 1], inner[0][c + 1], inner[0][c]))
            last = rows_n - 1
            bm.faces.new((outer[last][c], inner[last][c], inner[last][c + 1], outer[last][c + 1]))
        for r in range(rows_n - 1):
            bm.faces.new((outer[r][0], inner[r][0], inner[r + 1][0], outer[r + 1][0]))
            e = cols - 1
            bm.faces.new((outer[r][e], outer[r + 1][e], inner[r + 1][e], inner[r][e]))
    return make


def aim(loc, direction, up=(0.0, 0.0, 1.0), spin=0.0):
    """Matrix taking local +Z to `direction` at `loc`, local -Y as close to `up` as it can be."""
    z = Vector(direction).normalized()
    u = Vector(up)
    if abs(z.dot(u.normalized())) > 0.98:
        u = Vector((0.0, -1.0, 0.0))
    y = -(u - z * u.dot(z)).normalized()
    x = y.cross(z).normalized()
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(loc)
    return m @ Matrix.Rotation(math.radians(spin), 4, "Z")


def mix(top, bottom, upper, lower, amount):
    """Hand weight from `upper` to `lower` as Z falls from `top` to `bottom`, up to `amount`."""
    def skin(co):
        t = max(0.0, min(1.0, (top - co.z) / max(top - bottom, 1e-6))) * amount
        return [(upper, 1.0 - t), (lower, t)] if t > 1e-4 else [(upper, 1.0)]
    return skin


def blend(*stops):
    """Weights that slide between bones along world Z: stops are (z, bone), highest first."""
    def skin(co):
        if co.z >= stops[0][0]:
            return [(stops[0][1], 1.0)]
        for (z0, b0), (z1, b1) in zip(stops, stops[1:]):
            if co.z >= z1:
                t = (z0 - co.z) / max(z0 - z1, 1e-6)
                return [(b0, 1.0 - t), (b1, t)] if b0 != b1 else [(b0, 1.0)]
        return [(stops[-1][1], 1.0)]
    return skin


def export(path, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_animations=False, export_skins=True, export_yup=True,
        export_image_format="AUTO", export_apply=False,
    )


def main():
    opt = parse_args(sys.argv)
    import cast_designs

    design = cast_designs.DESIGNS[opt["body"]]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rig = Rig(design.joints())
    rig_obj = rig.build()
    body = Body(design.PALETTE)
    design.build(body, rig)
    mesh = body.finish(rig_obj, opt["body"])

    zs = [(rig_obj.matrix_world @ v.co).z for v in mesh.data.vertices]
    report = {
        "body": opt["body"],
        "vertices": len(mesh.data.vertices),
        "triangles": sum(len(p.vertices) - 2 for p in mesh.data.polygons),
        "bones": len(rig_obj.data.bones),
        "top": round(max(zs), 4),
        "bodyTop": round(design.BODY_TOP, 4),
        "foot": round(min(zs), 4),
        "parts": len(body.parts),
    }
    if "out" in opt:
        export(os.path.expanduser(opt["out"]), [rig_obj, mesh])
        report["out"] = opt["out"]
    if "blend" in opt:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.expanduser(opt["blend"]))
    print("CAST_BODY " + json.dumps(report))


if __name__ == "__main__":
    main()
