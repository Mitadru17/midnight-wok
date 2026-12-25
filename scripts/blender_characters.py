"""
Midnight Wok — Headless Blender 4.0.2 Sculpted Character Generator & Rigger.

Generates 6 organic, Subsurf-smoothed, Mixamo-rigged, animated GLB characters:
  - chef.glb
  - customer_a.glb
  - customer_b.glb
  - customer_c.glb
  - vip_critic.glb
  - courier.glb

Coordinate convention:
  - Blender: facing -Y, standing with shoe soles cleanly at Z = 0, Up = +Z.
  - Character anatomical Left = +X, Right = -X.
  - Export (export_yup=True): facing +Z in Three.js, soles at y = 0, Up = +Y.

Run:
  blender --background --python scripts/blender_characters.py
  xvfb-run -a blender --background --python scripts/blender_characters.py -- --preview
"""

from __future__ import annotations

import array
import atexit
import math
import os
import shutil
import sys
import tempfile
from math import cos, pi, sin
from typing import Callable, Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

BLENDER_USER_MODULES = "/home/antigravity/.config/blender/4.0/scripts/addons/modules"
if os.path.isdir(BLENDER_USER_MODULES) and BLENDER_USER_MODULES not in sys.path:
    sys.path.append(BLENDER_USER_MODULES)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "models", "characters")
TEX_TMP_DIR = tempfile.mkdtemp(prefix="midnight_wok_tex_")
atexit.register(lambda: shutil.rmtree(TEX_TMP_DIR, ignore_errors=True))

MIXAMO_BONES = [
    "mixamorigHips",
    "mixamorigSpine",
    "mixamorigSpine1",
    "mixamorigNeck",
    "mixamorigHead",
    "mixamorigLeftArm",
    "mixamorigLeftForeArm",
    "mixamorigRightArm",
    "mixamorigRightForeArm",
    "mixamorigLeftUpLeg",
    "mixamorigLeftLeg",
    "mixamorigRightUpLeg",
    "mixamorigRightLeg",
]

CLIP_NAMES = [
    "Idle",
    "Walk",
    "Sit_Eat",
    "Cook_WokToss",
    "React_Cheer",
    "TakePhoto",
]


# ---------------------------------------------------------------------------
# Math & Scene Utilities
# ---------------------------------------------------------------------------

def clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if x < lo else (hi if x > hi else x)


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge0 == edge1:
        return 0.0 if x < edge0 else 1.0
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def lerp_vec(a: Vector, b: Vector, t: float) -> Vector:
    return a.lerp(b, t)


def smooth_polyline(points: Sequence[Vector], subdivs: int = 2, closed: bool = False) -> List[Vector]:
    """Catmull-Rom smooth subdivision for organic flowing hair, scarves, straps & ties."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    if n < 3 or subdivs <= 1:
        return pts
    out: List[Vector] = []
    segs = n if closed else n - 1
    for i in range(segs):
        p0 = pts[(i - 1) % n] if closed else pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if closed else pts[min(n - 1, i + 2)]
        for k in range(subdivs):
            t = k / float(subdivs)
            t2 = t * t
            t3 = t2 * t
            q = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(q)
    if not closed:
        out.append(pts[-1].copy())
    return out


def resample_radii(radii: Sequence[Tuple[float, float]], target_len: int) -> List[Tuple[float, float]]:
    if len(radii) == target_len:
        return list(radii)
    if len(radii) == 1:
        return [radii[0]] * target_len
    out: List[Tuple[float, float]] = []
    for i in range(target_len):
        u = (i / float(max(1, target_len - 1))) * (len(radii) - 1)
        i0 = int(math.floor(u))
        i1 = min(len(radii) - 1, i0 + 1)
        t = u - i0
        out.append((lerp(radii[i0][0], radii[i1][0], t), lerp(radii[i0][1], radii[i1][1], t)))
    return out


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if os.path.isdir(BLENDER_USER_MODULES) and BLENDER_USER_MODULES not in sys.path:
        sys.path.append(BLENDER_USER_MODULES)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def srgb_to_linear_channel(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba_linear(hex_str: str, alpha: float = 1.0) -> Tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    return (
        srgb_to_linear_channel(int(h[0:2], 16) / 255.0),
        srgb_to_linear_channel(int(h[2:4], 16) / 255.0),
        srgb_to_linear_channel(int(h[4:6], 16) / 255.0),
        alpha,
    )


def hex_to_rgb01(hex_str: str) -> Tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def _hash2(x: int, y: int, seed: int) -> float:
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def _value_noise_tile(u: float, v: float, freq: int, seed: int) -> float:
    fx = (u % 1.0) * freq
    fy = (v % 1.0) * freq
    x0 = int(math.floor(fx))
    y0 = int(math.floor(fy))
    tx = fx - x0
    ty = fy - y0
    sx = tx * tx * (3.0 - 2.0 * tx)
    sy = ty * ty * (3.0 - 2.0 * ty)
    x1 = (x0 + 1) % freq
    y1 = (y0 + 1) % freq
    x0 %= freq
    y0 %= freq
    return lerp(
        lerp(_hash2(x0, y0, seed), _hash2(x1, y0, seed), sx),
        lerp(_hash2(x0, y1, seed), _hash2(x1, y1, seed), sx),
        sy,
    )


# ---------------------------------------------------------------------------
# Procedural Packed PNG Textures & Blender 4.0 Principled BSDF Materials
# ---------------------------------------------------------------------------

def generate_fabric_image(
    name: str,
    hex_color: str,
    pattern: str = "cotton",
    size: int = 128,
    seed: int = 1,
) -> bpy.types.Image:
    """
    Create a seamless tileable procedural texture saved to PNG and packed so Blender 4.0
    glTF2 export embeds genuine non-zero RGB PNG bytes (avoids unsaved-image black wipe bug).
    """
    base_r, base_g, base_b = hex_to_rgb01(hex_color)
    buf = array.array("f", [0.0] * (size * size * 4))

    idx = 0
    for py in range(size):
        v = py / float(size)
        for px in range(size):
            u = px / float(size)
            delta = 0.0
            warm = 0.0

            if pattern == "cotton":
                warp = sin(u * 2.0 * pi * 28.0) * 0.5 + 0.5
                weft = sin(v * 2.0 * pi * 28.0) * 0.5 + 0.5
                weave = (warp * 0.55 + weft * 0.45) - 0.5
                checker = 1.0 if ((px // 2 + py // 2) % 2 == 0) else -1.0
                n_lo = _value_noise_tile(u, v, 8, seed) - 0.5
                n_hi = _value_noise_tile(u, v, 24, seed + 11) - 0.5
                delta = weave * 0.048 + checker * 0.012 + n_lo * 0.055 + n_hi * 0.025
            elif pattern == "wool":
                twill = sin((u + v) * 2.0 * pi * 26.0)
                n_lo = _value_noise_tile(u, v, 10, seed) - 0.5
                n_hi = _value_noise_tile(u, v, 28, seed + 5) - 0.5
                delta = twill * 0.014 + n_lo * 0.048 + n_hi * 0.032
            elif pattern == "denim":
                twill = sin((u * 2.0 + v) * 2.0 * pi * 22.0)
                slub = _value_noise_tile(u * 0.25, v, 14, seed + 3) - 0.5
                n_hi = _value_noise_tile(u, v, 28, seed + 9) - 0.5
                delta = twill * 0.024 + slub * 0.042 + n_hi * 0.018
            elif pattern == "knit":
                rib = sin(u * 2.0 * pi * 18.0)
                stitch = sin((v * 26.0 + abs(sin(u * pi * 18.0)) * 0.65) * 2.0 * pi)
                n_lo = _value_noise_tile(u, v, 8, seed) - 0.5
                delta = rib * 0.068 + stitch * 0.028 + n_lo * 0.030
            elif pattern == "nylon":
                grid = 0.016 if (px % 8 == 0 or py % 8 == 0) else 0.0
                n_lo = _value_noise_tile(u, v, 6, seed) - 0.5
                delta = grid + n_lo * 0.025 - 0.008
            elif pattern == "leather":
                n1 = _value_noise_tile(u, v, 10, seed) - 0.5
                n2 = _value_noise_tile(u, v, 24, seed + 17) - 0.5
                pebble = abs(sin(u * 2.0 * pi * 14.0 + n1 * 3.0) * sin(v * 2.0 * pi * 14.0 + n2 * 3.0))
                delta = (pebble - 0.42) * 0.075 + n1 * 0.060
                warm = n1 * 0.022
            elif pattern == "hair":
                streak = sin((u + 0.04 * sin(v * 2.0 * pi * 2.0)) * 2.0 * pi * 20.0)
                fine = _value_noise_tile(u, v * 0.18, 22, seed + 7) - 0.5
                sheen_band = 0.055 * sin(v * pi) - 0.015
                delta = streak * 0.050 + fine * 0.065 + sheen_band
            elif pattern == "skin":
                n1 = _value_noise_tile(u, v, 6, seed) - 0.5
                n2 = _value_noise_tile(u, v, 18, seed + 23) - 0.5
                blush = 0.018 * sin(v * pi)
                delta = n1 * 0.026 + n2 * 0.012
                warm = blush + n1 * 0.012
            elif pattern == "metal":
                delta = sin(v * 2.0 * pi * 26.0) * 0.024 + (_value_noise_tile(u * 0.25, v, 20, seed) - 0.5) * 0.042
            else:
                delta = (_value_noise_tile(u, v, 8, seed) - 0.5) * 0.028

            buf[idx] = clamp(base_r + delta + warm, 0.0, 1.0)
            buf[idx + 1] = clamp(base_g + delta * 0.96 + warm * 0.20, 0.0, 1.0)
            buf[idx + 2] = clamp(base_b + delta * 0.92 - warm * 0.16, 0.0, 1.0)
            buf[idx + 3] = 1.0
            idx += 4

    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(buf)
    png_path = os.path.join(TEX_TMP_DIR, f"{name}.png")
    img.filepath_raw = png_path
    img.file_format = "PNG"
    img.save()
    img.pack()
    assert img.packed_file is not None and img.packed_file.size > 0, f"Failed packing image {name}"
    px_sample = img.pixels[0:4]
    assert (px_sample[0] + px_sample[1] + px_sample[2]) > 0.05, f"Texture {name} saved black: {px_sample}"
    return img


def make_pbr_mat(
    name: str,
    hex_color: str,
    roughness: float = 0.80,
    metallic: float = 0.0,
    pattern: Optional[str] = None,
    emission_hex: Optional[str] = None,
    emission_strength: float = 0.0,
    specular: float = 0.42,
    coat_weight: float = 0.0,
    alpha: float = 1.0,
    seed: int = 1,
    tex_size: int = 128,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Coat Weight" in bsdf.inputs and coat_weight > 0.0:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = max(0.04, roughness * 0.4)
    if alpha < 0.999 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"

    if pattern:
        img = generate_fabric_image(f"tex_{name}", hex_color, pattern=pattern, size=tex_size, seed=seed)
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.location = (-260, 120)
        tex_node.image = img
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba_linear(hex_color, 1.0)

    if emission_hex and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = hex_to_rgba_linear(emission_hex, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


# ---------------------------------------------------------------------------
# Sculpted bmesh Geometry Builders
# ---------------------------------------------------------------------------

def finalize_mesh_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    rig_zone: str,
    subsurf_levels: int = 0,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    if len(mesh.uv_layers) == 0:
        mesh.uv_layers.new(name="UVMap")
    else:
        mesh.uv_layers[0].name = "UVMap"

    mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj["rig_zone"] = rig_zone

    if subsurf_levels > 0:
        mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.levels = subsurf_levels
        mod.render_levels = subsurf_levels
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        for poly in obj.data.polygons:
            poly.use_smooth = True

    return obj


def _ring_points(
    center: Vector,
    rx: float,
    ry: float,
    segs: int,
    tilt_euler: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    shape_fn: Optional[Callable[[float], Tuple[float, float]]] = None,
) -> List[Vector]:
    rot = Euler(tilt_euler, "XYZ").to_matrix()
    pts: List[Vector] = []
    for i in range(segs):
        theta = (i / float(segs)) * 2.0 * pi
        sx, sy = shape_fn(theta) if shape_fn else (1.0, 1.0)
        pts.append(center + rot @ Vector((cos(theta) * rx * sx, sin(theta) * ry * sy, 0.0)))
    return pts


def build_lofted_mesh(
    name: str,
    rings: Sequence[dict],
    segs: int,
    mat: bpy.types.Material,
    rig_zone: str,
    cap_bottom: bool = True,
    cap_top: bool = True,
    cap_dome_bottom: float = 0.0,
    cap_dome_top: float = 0.0,
    subsurf_levels: int = 1,
    u_repeat: float = 1.0,
    v_repeat: float = 1.0,
) -> bpy.types.Object:
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    ring_verts: List[List[bmesh.types.BMVert]] = []
    for r in rings:
        pts = _ring_points(Vector(r["pos"]), float(r["rx"]), float(r["ry"]), segs, r.get("tilt", (0.0, 0.0, 0.0)), r.get("fn"))
        ring_verts.append([bm.verts.new(p) for p in pts])

    n_rings = len(ring_verts)
    v_vals = [0.0]
    total_len = 0.0
    for i in range(1, n_rings):
        total_len += max(0.001, (Vector(rings[i]["pos"]) - Vector(rings[i - 1]["pos"])).length)
        v_vals.append(total_len)
    if total_len > 1e-6:
        v_vals = [vv / total_len for vv in v_vals]

    for i in range(n_rings - 1):
        r0, r1 = ring_verts[i], ring_verts[i + 1]
        v0, v1 = v_vals[i] * v_repeat, v_vals[i + 1] * v_repeat
        for j in range(segs):
            jn = (j + 1) % segs
            u0, u1 = (j / float(segs)) * u_repeat, ((j + 1) / float(segs)) * u_repeat
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass

    if cap_bottom and n_rings > 0:
        first = rings[0]
        c_pos = Vector(first["pos"]) + Euler(first.get("tilt", (0.0, 0.0, 0.0)), "XYZ").to_matrix() @ Vector((0.0, 0.0, -cap_dome_bottom))
        pole = bm.verts.new(c_pos)
        for j in range(segs):
            jn = (j + 1) % segs
            try:
                f = bm.faces.new((ring_verts[0][jn], ring_verts[0][j], pole))
                for loop in f.loops:
                    loop[uv_layer].uv = (0.5, 0.0)
            except ValueError:
                pass

    if cap_top and n_rings > 0:
        last = rings[-1]
        c_pos = Vector(last["pos"]) + Euler(last.get("tilt", (0.0, 0.0, 0.0)), "XYZ").to_matrix() @ Vector((0.0, 0.0, cap_dome_top))
        pole = bm.verts.new(c_pos)
        for j in range(segs):
            jn = (j + 1) % segs
            try:
                f = bm.faces.new((ring_verts[-1][j], ring_verts[-1][jn], pole))
                for loop in f.loops:
                    loop[uv_layer].uv = (0.5, 1.0)
            except ValueError:
                pass

    return finalize_mesh_obj(name, bm, mat, rig_zone, subsurf_levels=subsurf_levels)


def build_thick_shell_arc(
    name: str,
    rings: Sequence[dict],
    segs: int,
    thickness: float,
    a0: float,
    a1: float,
    mat: bpy.types.Material,
    rig_zone: str,
    subsurf_levels: int = 0,
    u_repeat: float = 1.0,
    v_repeat: float = 1.0,
) -> bpy.types.Object:
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    outer_rows, inner_rows = [], []
    for r in rings:
        center = Vector(r["pos"])
        rx, ry = float(r["rx"]), float(r["ry"])
        rot = Euler(r.get("tilt", (0.0, 0.0, 0.0)), "XYZ").to_matrix()
        fn = r.get("fn")
        orow, irow = [], []
        for i in range(segs + 1):
            theta = lerp(a0, a1, i / float(segs))
            sx, sy = fn(theta) if fn else (1.0, 1.0)
            orow.append(bm.verts.new(center + rot @ Vector((cos(theta) * rx * sx, sin(theta) * ry * sy, 0.0))))
            irow.append(bm.verts.new(center + rot @ Vector((cos(theta) * max(0.005, rx * sx - thickness), sin(theta) * max(0.005, ry * sy - thickness), 0.0))))
        outer_rows.append(orow)
        inner_rows.append(irow)

    nr = len(rings)
    for i in range(nr - 1):
        v0, v1 = (i / float(nr - 1)) * v_repeat, ((i + 1) / float(nr - 1)) * v_repeat
        for j in range(segs):
            u0, u1 = (j / float(segs)) * u_repeat, ((j + 1) / float(segs)) * u_repeat
            f_out = bm.faces.new((outer_rows[i][j], outer_rows[i][j + 1], outer_rows[i + 1][j + 1], outer_rows[i + 1][j]))
            for loop, uv in zip(f_out.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_layer].uv = uv
            f_in = bm.faces.new((inner_rows[i][j + 1], inner_rows[i][j], inner_rows[i + 1][j], inner_rows[i + 1][j + 1]))
            for loop, uv in zip(f_in.loops, [(u1, v0), (u0, v0), (u0, v1), (u1, v1)]):
                loop[uv_layer].uv = uv
    for i in range(nr - 1):
        bm.faces.new((inner_rows[i][0], outer_rows[i][0], outer_rows[i + 1][0], inner_rows[i + 1][0]))
        bm.faces.new((outer_rows[i][segs], inner_rows[i][segs], inner_rows[i + 1][segs], outer_rows[i + 1][segs]))
    for j in range(segs):
        bm.faces.new((inner_rows[0][j], inner_rows[0][j + 1], outer_rows[0][j + 1], outer_rows[0][j]))
        bm.faces.new((outer_rows[-1][j], outer_rows[-1][j + 1], inner_rows[-1][j + 1], inner_rows[-1][j]))

    return finalize_mesh_obj(name, bm, mat, rig_zone, subsurf_levels=subsurf_levels)


def build_tube_along_curve(
    name: str,
    points: Sequence[Vector],
    radii: Sequence[Tuple[float, float]],
    segs: int,
    mat: bpy.types.Material,
    rig_zone: str,
    closed_loop: bool = False,
    cap_ends: bool = True,
    subsurf_levels: int = 0,
    up_hint: Optional[Vector] = None,
    taper_end_tip: bool = False,
    smooth_subdivs: int = 1,
) -> bpy.types.Object:
    pts = smooth_polyline(points, subdivs=smooth_subdivs, closed=closed_loop) if smooth_subdivs > 1 else [Vector(p) for p in points]
    rads = resample_radii(radii, len(pts))
    n = len(pts)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    tangents: List[Vector] = []
    for i in range(n):
        if closed_loop:
            t = (pts[(i + 1) % n] - pts[(i - 1) % n]).normalized()
        elif i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        tangents.append(t if t.length > 1e-6 else Vector((0.0, 0.0, 1.0)))

    hint = up_hint.normalized() if up_hint is not None else Vector((0.0, 0.0, 1.0))
    if abs(tangents[0].dot(hint)) > 0.92:
        hint = Vector((0.0, -1.0, 0.0))
    normal = (hint - tangents[0] * tangents[0].dot(hint)).normalized()
    binormal = tangents[0].cross(normal).normalized()

    rings: List[List[bmesh.types.BMVert]] = []
    for i in range(n):
        if i > 0:
            axis = tangents[i - 1].cross(tangents[i])
            if axis.length > 1e-6:
                angle = math.acos(clamp(tangents[i - 1].dot(tangents[i]), -1.0, 1.0))
                normal = (Matrix.Rotation(angle, 3, axis.normalized()) @ normal).normalized()
            normal = (normal - tangents[i] * tangents[i].dot(normal)).normalized()
            binormal = tangents[i].cross(normal).normalized()
        rx, ry = rads[i]
        rings.append([bm.verts.new(pts[i] + binormal * (cos((j / float(segs)) * 2.0 * pi) * rx) + normal * (sin((j / float(segs)) * 2.0 * pi) * ry)) for j in range(segs)])

    total_seg = n if closed_loop else n - 1
    for i in range(total_seg):
        r0, r1 = rings[i], rings[(i + 1) % n]
        v0, v1 = i / float(max(1, n - 1)), (i + 1) / float(max(1, n - 1))
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            for loop, uv in zip(f.loops, [(j / float(segs), v0), ((j + 1) / float(segs), v0), ((j + 1) / float(segs), v1), (j / float(segs), v1)]):
                loop[uv_layer].uv = uv

    if not closed_loop and cap_ends:
        sc = bm.verts.new(pts[0] - tangents[0] * (rads[0][0] * 0.35))
        for j in range(segs):
            f = bm.faces.new((rings[0][(j + 1) % segs], rings[0][j], sc))
            for loop in f.loops:
                loop[uv_layer].uv = (0.5, 0.0)
        tip_ext = rads[-1][0] * (1.7 if taper_end_tip else 0.35)
        ec = bm.verts.new(pts[-1] + tangents[-1] * tip_ext)
        for j in range(segs):
            f = bm.faces.new((rings[-1][j], rings[-1][(j + 1) % segs], ec))
            for loop in f.loops:
                loop[uv_layer].uv = (0.5, 1.0)

    return finalize_mesh_obj(name, bm, mat, rig_zone, subsurf_levels=subsurf_levels)


def build_hair_ribbon(
    name: str,
    head_center: Vector,
    hs: float,
    pts_rel: Sequence[Tuple[float, float, float]],
    widths: Sequence[Tuple[float, float]],
    mat: bpy.types.Material,
    segs: int = 4,
    smooth_subdivs: int = 2,
) -> bpy.types.Object:
    """Smooth wide sculpted hair sheet/ribbon aligned radially outward from skull center."""
    raw = [head_center + Vector((x * hs, y * hs, z * hs)) for (x, y, z) in pts_rel]
    pts = smooth_polyline(raw, subdivs=smooth_subdivs, closed=False)
    rads = resample_radii([(w * hs, t * hs) for (w, t) in widths], len(pts))

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings: List[List[bmesh.types.BMVert]] = []
    n = len(pts)

    for i in range(n):
        if i == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[i + 1] - pts[i - 1]).normalized()
        # Outward normal points away from head center so ribbon lies flat & hugs skull!
        out_n = pts[i] - head_center
        if out_n.length < 1e-4:
            out_n = Vector((0.0, 0.0, 1.0))
        out_n.normalize()
        # Project perpendicular to tangent
        n_dir = out_n - tan * tan.dot(out_n)
        if n_dir.length < 1e-4:
            n_dir = Vector((0.0, 1.0, 0.0))
        n_dir.normalize()
        b_dir = tan.cross(n_dir).normalized()
        w, t = rads[i]
        row = []
        for j in range(segs):
            th = (j / float(segs)) * 2.0 * pi
            row.append(bm.verts.new(pts[i] + b_dir * (cos(th) * w) + n_dir * (sin(th) * t)))
        rings.append(row)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        v0, v1 = i / float(n - 1), (i + 1) / float(n - 1)
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            for loop, uv in zip(f.loops, [(j / float(segs), v0), ((j + 1) / float(segs), v0), ((j + 1) / float(segs), v1), (j / float(segs), v1)]):
                loop[uv_layer].uv = uv

    # Taper tip closed
    end_tan = (pts[-1] - pts[-2]).normalized()
    ec = bm.verts.new(pts[-1] + end_tan * (0.012 * hs))
    sc = bm.verts.new(pts[0])
    for j in range(segs):
        bm.faces.new((rings[0][(j + 1) % segs], rings[0][j], sc))
        bm.faces.new((rings[-1][j], rings[-1][(j + 1) % segs], ec))

    return finalize_mesh_obj(name, bm, mat, "head_rigid", subsurf_levels=0)


def build_uv_ellipsoid(
    name: str,
    center: Tuple[float, float, float],
    radii: Tuple[float, float, float],
    mat: bpy.types.Material,
    rig_zone: str,
    segments: int = 10,
    rings: int = 6,
    tilt_euler: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1.0)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rot = Euler(tilt_euler, "XYZ").to_matrix()
    c = Vector(center)
    rx, ry, rz = radii
    for v in bm.verts:
        v.co = c + rot @ Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
    for f in bm.faces:
        for loop in f.loops:
            p = loop.vert.co - c
            loop[uv_layer].uv = (math.atan2(p.y, p.x) / (2.0 * pi) + 0.5, clamp(p.z / max(0.001, rz * 2.0) + 0.5, 0.0, 1.0))
    return finalize_mesh_obj(name, bm, mat, rig_zone, subsurf_levels=0)


# ---------------------------------------------------------------------------
# Sculpted Head, Warm Expressive Eyes & Flowing Multi-Layered Hairstyles
# ---------------------------------------------------------------------------

def build_sculpted_head(
    prefix: str,
    head_center: Vector,
    head_scale: float,
    skin_mat: bpy.types.Material,
    eye_mat: bpy.types.Material,
    sclera_mat: bpy.types.Material,
    catch_mat: bpy.types.Material,
    brow_mat: bpy.types.Material,
    lip_mat: bpy.types.Material,
    face_style: str = "neutral",
) -> List[bpy.types.Object]:
    objs: List[bpy.types.Object] = []
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=1.0)
    uv_layer = bm.loops.layers.uv.new("UVMap")

    jaw_taper = 0.70 if face_style == "slender" else (0.78 if face_style == "sturdy" else 0.74)

    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        x = nx * 0.094 * head_scale
        y = ny * 0.106 * head_scale
        z = nz * 0.116 * head_scale

        # Back occipital cranium curve (+Y)
        if ny > 0.0:
            y += 0.011 * head_scale * ny * (1.0 - abs(nz) * 0.45)

        # Gentle forehead fullness
        if nz > 0.18 and ny < 0.0:
            y -= 0.007 * head_scale * (-ny) * smoothstep(0.18, 0.72, nz)

        # Soft appealing rounded oval jaw & chin taper (NO sharp triangular V!)
        if nz < 0.05:
            t = clamp((-nz + 0.05) / 1.05, 0.0, 1.0)
            taper = lerp(1.0, jaw_taper, t ** 1.65)
            x *= taper
            # Gentle rounded chin forward projection (-Y)
            chin_g = math.exp(-(nx / 0.42) ** 2 - ((nz + 0.85) / 0.28) ** 2)
            if ny < -0.1:
                y -= 0.009 * head_scale * chin_g
            # Clean under-jaw tuck toward neck
            if ny > 0.05:
                z += 0.022 * head_scale * smoothstep(0.05, 0.85, ny) * smoothstep(-0.20, -0.95, nz)

        # Warm soft cheek fullness
        if ny < -0.1:
            ck = math.exp(-((abs(nx) - 0.50) / 0.30) ** 2 - ((nz + 0.14) / 0.26) ** 2)
            y -= 0.0075 * head_scale * ck
            x += math.copysign(0.005 * head_scale * ck, nx)

        if ny < -0.22:
            # Subtle eye socket recess so glossy eyes nestle naturally
            eye_g = math.exp(-((abs(nx) - 0.38) / 0.22) ** 2 - ((nz - 0.06) / 0.15) ** 2)
            y += 0.011 * head_scale * eye_g

            # Brow arch ridge
            brow_g = math.exp(-((abs(nx) - 0.35) / 0.28) ** 2 - ((nz - 0.25) / 0.085) ** 2)
            y -= 0.0055 * head_scale * brow_g

            # Sculpted nose bridge + cute readable soft tip (clearly projects in 3/4 view!)
            n_bridge = math.exp(-(nx / 0.12) ** 2 - ((nz + 0.02) / 0.21) ** 2)
            n_tip = math.exp(-(nx / 0.115) ** 2 - ((nz + 0.17) / 0.11) ** 2)
            y -= (0.013 * n_bridge + 0.026 * n_tip) * head_scale

            # Subtle gentle lip cushion
            lip_w = math.exp(-(nx / 0.22) ** 2)
            up_lip = math.exp(-((nz + 0.40) / 0.065) ** 2) * lip_w
            lo_lip = math.exp(-((nz + 0.50) / 0.075) ** 2) * lip_w
            y -= (0.006 * up_lip + 0.005 * lo_lip) * head_scale

        v.co = head_center + Vector((x, y, z))

    for f in bm.faces:
        for loop in f.loops:
            p = loop.vert.co - head_center
            loop[uv_layer].uv = (math.atan2(p.y, p.x) / (2.0 * pi) + 0.5, clamp(p.z / (0.24 * head_scale) + 0.5, 0.0, 1.0))

    objs.append(finalize_mesh_obj(f"{prefix}_head", bm, skin_mat, "head_rigid", subsurf_levels=1))

    # Sculpted ears nestled snugly at sides
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        ec = head_center + Vector((side * 0.090 * head_scale, 0.010 * head_scale, 0.000))
        objs.append(
            build_uv_ellipsoid(
                f"{prefix}_ear_{sname}",
                (ec.x, ec.y, ec.z),
                (0.011 * head_scale, 0.019 * head_scale, 0.026 * head_scale),
                skin_mat,
                "head_rigid",
                segments=8,
                rings=5,
                tilt_euler=(0.06, side * 0.14, side * -0.24),
            )
        )

    # Expressive glossy stylized eyes nestled inside sockets + sclera + lash arc + tiny white catchlights + eyebrows
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        ex = side * 0.036 * head_scale
        ey = -0.088 * head_scale
        ez = 0.009 * head_scale
        # Sclera almond cushion
        objs.append(
            build_uv_ellipsoid(
                f"{prefix}_sclera_{sname}",
                (head_center.x + ex, head_center.y + ey + 0.004 * head_scale, head_center.z + ez),
                (0.0175 * head_scale, 0.009 * head_scale, 0.0128 * head_scale),
                sclera_mat,
                "head_rigid",
                segments=8,
                rings=5,
                tilt_euler=(0.0, 0.0, side * 0.18),
            )
        )
        # Warm dark glossy iris/pupil dome
        objs.append(
            build_uv_ellipsoid(
                f"{prefix}_iris_{sname}",
                (head_center.x + ex * 0.97, head_center.y + ey - 0.0018 * head_scale, head_center.z + ez - 0.0005 * head_scale),
                (0.0125 * head_scale, 0.0068 * head_scale, 0.0122 * head_scale),
                eye_mat,
                "head_rigid",
                segments=8,
                rings=5,
                tilt_euler=(0.0, 0.0, side * 0.14),
            )
        )
        # Crisp bright white eye catchlight (upper-left gleam)
        objs.append(
            build_uv_ellipsoid(
                f"{prefix}_catch1_{sname}",
                (head_center.x + ex + 0.0038 * head_scale, head_center.y + ey - 0.0078 * head_scale, head_center.z + ez + 0.0042 * head_scale),
                (0.0034 * head_scale, 0.0018 * head_scale, 0.0034 * head_scale),
                catch_mat,
                "head_rigid",
                segments=5,
                rings=4,
            )
        )
        # Upper lash / eyelid curve framing eye cleanly
        lash_pts = [
            head_center + Vector((side * 0.019 * head_scale, -0.091 * head_scale, 0.0165 * head_scale)),
            head_center + Vector((side * 0.036 * head_scale, -0.097 * head_scale, 0.0228 * head_scale)),
            head_center + Vector((side * 0.054 * head_scale, -0.086 * head_scale, 0.0160 * head_scale)),
        ]
        objs.append(build_tube_along_curve(f"{prefix}_lash_{sname}", lash_pts, [(0.0022 * head_scale, 0.0020 * head_scale), (0.0034 * head_scale, 0.0026 * head_scale), (0.0022 * head_scale, 0.0018 * head_scale)], 4, brow_mat, "head_rigid", smooth_subdivs=2))

        # Sculpted eyebrow
        bt = 0.0048 if face_style == "sturdy" else (0.0032 if face_style == "slender" else 0.0039)
        ang = 0.005 if face_style == "determined" else (0.0025 if face_style == "sharp" else 0.001)
        brow_pts = [
            head_center + Vector((side * 0.016 * head_scale, -0.097 * head_scale, (0.038 - ang) * head_scale)),
            head_center + Vector((side * 0.036 * head_scale, -0.099 * head_scale, 0.043 * head_scale)),
            head_center + Vector((side * 0.058 * head_scale, -0.088 * head_scale, (0.037 + ang * 0.4) * head_scale)),
        ]
        objs.append(build_tube_along_curve(f"{prefix}_brow_{sname}", brow_pts, [(bt * head_scale, 0.0028 * head_scale), (bt * 1.1 * head_scale, 0.0030 * head_scale), (bt * 0.5 * head_scale, 0.0020 * head_scale)], 4, brow_mat, "head_rigid", taper_end_tip=True, smooth_subdivs=2))

    # Subtle warm natural mouth line proud of lip cushion
    smile = 0.0032 if face_style in ("friendly", "slender") else 0.0014
    mouth_pts = [
        head_center + Vector((-0.018 * head_scale, -0.098 * head_scale, (-0.051 + smile) * head_scale)),
        head_center + Vector((0.0, -0.105 * head_scale, -0.0528 * head_scale)),
        head_center + Vector((0.018 * head_scale, -0.098 * head_scale, (-0.051 + smile) * head_scale)),
    ]
    objs.append(build_tube_along_curve(f"{prefix}_mouth", mouth_pts, [(0.0022 * head_scale, 0.0018 * head_scale), (0.0034 * head_scale, 0.0026 * head_scale), (0.0022 * head_scale, 0.0018 * head_scale)], 4, lip_mat, "head_rigid", smooth_subdivs=2))
    return objs


def _make_hair_crown_base(
    name: str,
    head_center: Vector,
    hs: float,
    mat: bpy.types.Material,
    z_low: float = -0.032,
    sx: float = 1.05,
    sy: float = 1.06,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=1.0)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        x = nx * 0.099 * hs * sx
        y = ny * 0.112 * hs * sy + (0.011 * hs if ny > 0 else 0.0)
        z = nz * 0.120 * hs + 0.010 * hs
        min_z = z_low * hs
        if ny < -0.15:
            min_z = max(min_z, (0.048 + 0.016 * smoothstep(-0.15, -0.82, ny)) * hs)
        elif ny < 0.25:
            min_z = max(min_z, 0.008 * hs)
        if z < min_z:
            z = lerp(min_z, z, 0.12)
            y = max(y, -0.068 * hs)
        v.co = head_center + Vector((x, y, z))
    for f in bm.faces:
        for loop in f.loops:
            p = loop.vert.co - head_center
            loop[uv_layer].uv = (math.atan2(p.y, p.x) / (2.0 * pi) + 0.5, clamp(p.z / (0.24 * hs) + 0.5, 0.0, 1.0))
    return finalize_mesh_obj(name, bm, mat, "head_rigid", subsurf_levels=0)


def build_hair_style(
    prefix: str,
    style: str,
    head_center: Vector,
    hs: float,
    hair_mat: bpy.types.Material,
) -> List[bpy.types.Object]:
    """Smooth wide overlapping sculpted ribbon hairstyles hugging cranium cleanly."""
    objs: List[bpy.types.Object] = []

    if style == "chef_cropped":
        objs.append(_make_hair_crown_base(f"{prefix}_hbase", head_center, hs, hair_mat, z_low=-0.028, sx=1.04, sy=1.05))
        for i in range(7):
            a = lerp(-0.90, 0.90, i / 6.0)
            x = sin(a) * 0.068
            pts = [
                (x * 0.85, -0.068 * cos(a), 0.095),
                (x * 1.05, -0.015, 0.126 + 0.010 * cos(a)),
                (x * 1.08, 0.068, 0.098),
                (x * 1.00, 0.114, 0.036),
            ]
            objs.append(build_hair_ribbon(f"{prefix}_hlock_{i}", head_center, hs, pts, [(0.030, 0.012), (0.034, 0.015), (0.030, 0.013), (0.014, 0.007)], hair_mat))
        for side in (-1.0, 1.0):
            objs.append(build_hair_ribbon(f"{prefix}_hnape_{int(side)}", head_center, hs, [(side * 0.044, 0.104, 0.035), (side * 0.038, 0.110, -0.016), (side * 0.028, 0.096, -0.052)], [(0.028, 0.011), (0.024, 0.010), (0.010, 0.005)], hair_mat))

    elif style == "tousled_street":
        objs.append(_make_hair_crown_base(f"{prefix}_hbase", head_center, hs, hair_mat, z_low=-0.034, sx=1.07, sy=1.08))
        # Soft diagonal overlapping curtain bangs hugging forehead
        bangs = [
            (-0.026, -0.088, 0.096, -0.072, 0.034),
            (-0.002, -0.096, 0.102, -0.042, 0.028),
            (0.020, -0.098, 0.104, -0.008, 0.032),
            (0.044, -0.094, 0.098, 0.028, 0.034),
            (0.068, -0.082, 0.088, 0.072, 0.024),
        ]
        for i, (sx, sy, sz, ex, ez) in enumerate(bangs):
            pts = [(sx * 0.65, -0.035, 0.122), (sx, sy, sz), (ex, -0.095, ez + 0.015), (ex + 0.008, -0.086, ez)]
            objs.append(build_hair_ribbon(f"{prefix}_bang_{i}", head_center, hs, pts, [(0.024, 0.011), (0.028, 0.013), (0.024, 0.010), (0.008, 0.004)], hair_mat))
        # Smooth hugging crown + nape layers (NO protruding boxy ribs!)
        for i in range(7):
            ang = lerp(-pi * 0.65, pi * 0.65, i / 6.0)
            sx, cy = sin(ang), cos(ang)
            pts = [
                (sx * 0.032, cy * 0.028 - 0.005, 0.130),
                (sx * 0.092, cy * 0.096, 0.088),
                (sx * 0.108, cy * 0.114, 0.024),
                (sx * 0.096, cy * 0.112 + 0.006, -0.036),
            ]
            objs.append(build_hair_ribbon(f"{prefix}_tlock_{i}", head_center, hs, pts, [(0.032, 0.012), (0.038, 0.014), (0.034, 0.012), (0.014, 0.006)], hair_mat))
        for side in (-1.0, 1.0):
            objs.append(build_hair_ribbon(f"{prefix}_sburn_{int(side)}", head_center, hs, [(side * 0.092, -0.032, 0.062), (side * 0.102, -0.044, 0.012), (side * 0.092, -0.032, -0.034)], [(0.024, 0.010), (0.022, 0.009), (0.008, 0.004)], hair_mat))

    elif style == "curved_bob":
        objs.append(_make_hair_crown_base(f"{prefix}_hbase", head_center, hs, hair_mat, z_low=-0.032, sx=1.09, sy=1.09))
        # Soft parted bangs
        for side in (-1.0, 1.0):
            for k in range(2):
                ox = side * (0.020 + k * 0.028)
                pts = [(side * 0.008, -0.035, 0.122), (ox, -0.096, 0.072 - k * 0.008), (ox + side * 0.018, -0.090, 0.026 - k * 0.010)]
                objs.append(build_hair_ribbon(f"{prefix}_bbang_{int(side)}_{k}", head_center, hs, pts, [(0.026, 0.011), (0.029, 0.012), (0.010, 0.004)], hair_mat))
        # Wide overlapping curved chin-length bob drapery hugging jaw smoothly
        for i in range(9):
            ang = lerp(-pi * 0.72, pi * 0.72, i / 8.0)
            sx, cy = sin(ang), cos(ang)
            pts = [
                (sx * 0.040, cy * 0.042, 0.124),
                (sx * 0.104, cy * 0.106, 0.056),
                (sx * 0.116, cy * 0.118, -0.020),
                (sx * 0.094, cy * 0.098 - (0.016 if abs(sx) > 0.65 else 0.0), -0.088),
            ]
            objs.append(build_hair_ribbon(f"{prefix}_bob_{i}", head_center, hs, pts, [(0.036, 0.012), (0.044, 0.014), (0.042, 0.013), (0.022, 0.007)], hair_mat))

    elif style == "wavy_long":
        objs.append(_make_hair_crown_base(f"{prefix}_hbase", head_center, hs, hair_mat, z_low=-0.032, sx=1.08, sy=1.09))
        for side in (-1.0, 1.0):
            pts_f = [
                (side * 0.014, -0.040, 0.120),
                (side * 0.072, -0.088, 0.068),
                (side * 0.106, -0.066, -0.005),
                (side * 0.100, -0.056, -0.095),
                (side * 0.114, -0.038, -0.175),
                (side * 0.102, -0.048, -0.242),
            ]
            objs.append(build_hair_ribbon(f"{prefix}_wfront_{int(side)}", head_center, hs, pts_f, [(0.028, 0.011), (0.034, 0.013), (0.034, 0.013), (0.032, 0.012), (0.024, 0.010), (0.010, 0.005)], hair_mat))
        for i in range(8):
            ang = lerp(-pi * 0.66, pi * 0.66, i / 7.0)
            sx, cy = sin(ang), cos(ang)
            wave = 0.016 * (1.0 if i % 2 == 0 else -1.0)
            pts = [
                (sx * 0.042, cy * 0.044, 0.124),
                (sx * 0.106, cy * 0.106, 0.050),
                (sx * 0.118 + wave * 0.3, cy * 0.126, -0.042),
                (sx * 0.114 - wave * 0.4, cy * 0.140, -0.135),
                (sx * 0.122 + wave * 0.4, cy * 0.146, -0.220),
                (sx * 0.110, cy * 0.134, -0.278),
            ]
            objs.append(build_hair_ribbon(f"{prefix}_wlong_{i}", head_center, hs, pts, [(0.036, 0.012), (0.044, 0.014), (0.044, 0.014), (0.040, 0.013), (0.030, 0.010), (0.012, 0.005)], hair_mat))

    elif style == "critic_sweep":
        # Sleek sculpted side-parted hair hugging cranium cleanly (NO comb box!)
        objs.append(_make_hair_crown_base(f"{prefix}_hbase", head_center, hs, hair_mat, z_low=-0.028, sx=1.04, sy=1.05))
        for i in range(6):
            t = i / 5.0
            sx = lerp(-0.068, 0.068, t)
            arch = 0.014 * (1.0 - abs(t - 0.35) * 1.4)
            pts = [
                (sx, -0.078 + 0.024 * abs(t - 0.35), 0.076),
                (sx + 0.022, -0.028, 0.120 + arch),
                (sx + 0.028, 0.048, 0.104 + arch * 0.4),
                (sx * 0.90, 0.112, 0.036),
            ]
            objs.append(build_hair_ribbon(f"{prefix}_csweep_{i}", head_center, hs, pts, [(0.028, 0.011), (0.036, 0.014), (0.034, 0.013), (0.014, 0.006)], hair_mat))
        for side in (-1.0, 1.0):
            objs.append(build_hair_ribbon(f"{prefix}_cside_{int(side)}", head_center, hs, [(side * 0.090, -0.024, 0.048), (side * 0.096, 0.014, 0.006), (side * 0.084, 0.048, -0.028)], [(0.020, 0.009), (0.018, 0.009), (0.008, 0.004)], hair_mat))

    elif style == "under_helmet":
        for side in (-1.0, 1.0):
            objs.append(build_hair_ribbon(f"{prefix}_uhtemp_{int(side)}", head_center, hs, [(side * 0.082, -0.034, 0.028), (side * 0.090, -0.022, -0.012), (side * 0.078, -0.004, -0.042)], [(0.016, 0.008), (0.014, 0.007), (0.006, 0.003)], hair_mat))
            objs.append(build_hair_ribbon(f"{prefix}_uhnape_{int(side)}", head_center, hs, [(side * 0.042, 0.082, 0.010), (side * 0.036, 0.094, -0.036), (side * 0.026, 0.084, -0.068)], [(0.022, 0.009), (0.020, 0.008), (0.008, 0.004)], hair_mat))
        objs.append(build_hair_ribbon(f"{prefix}_uhmid", head_center, hs, [(0.0, 0.090, 0.006), (0.0, 0.098, -0.038), (0.0, 0.088, -0.072)], [(0.026, 0.010), (0.022, 0.009), (0.009, 0.004)], hair_mat))

    return objs


# ---------------------------------------------------------------------------
# Footwear & Hands
# ---------------------------------------------------------------------------

def build_sneaker_or_boot(
    name: str,
    side: float,
    hip_x: float,
    sole_mat: bpy.types.Material,
    upper_mat: bpy.types.Material,
    accent_mat: Optional[bpy.types.Material] = None,
    boot: bool = False,
    foot_scale: float = 1.0,
) -> List[bpy.types.Object]:
    objs: List[bpy.types.Object] = []
    rig_zone = "leg_left" if side > 0 else "leg_right"
    cx = side * hip_x
    yaw = side * -0.08

    def _xform_pt(lx: float, ly: float, lz: float) -> Tuple[float, float, float]:
        return (cx + (lx * cos(yaw) - ly * sin(yaw)) * foot_scale, (lx * sin(yaw) + ly * cos(yaw)) * foot_scale, lz)

    sole_h = 0.032 if not boot else 0.036
    sole_rings = [
        {"pos": _xform_pt(0.0, -0.044, 0.000), "rx": 0.052 * foot_scale, "ry": 0.118 * foot_scale, "fn": lambda th: (1.0 + 0.06 * sin(th), 1.0 - 0.04 * (cos(th) ** 2))},
        {"pos": _xform_pt(0.0, -0.044, sole_h * 0.55), "rx": 0.056 * foot_scale, "ry": 0.123 * foot_scale, "fn": lambda th: (1.0 + 0.06 * sin(th), 1.0)},
        {"pos": _xform_pt(0.0, -0.042, sole_h), "rx": 0.053 * foot_scale, "ry": 0.119 * foot_scale, "fn": lambda th: (1.0 + 0.05 * sin(th), 1.0)},
    ]
    objs.append(build_lofted_mesh(f"{name}_sole", sole_rings, 8, sole_mat, rig_zone, cap_bottom=True, cap_top=True, subsurf_levels=1))

    top_z = 0.155 if boot else 0.105
    upper_rings = [
        {"pos": _xform_pt(0.0, -0.040, sole_h - 0.004), "rx": 0.050 * foot_scale, "ry": 0.114 * foot_scale},
        {"pos": _xform_pt(0.0, -0.034, sole_h + 0.026), "rx": 0.048 * foot_scale, "ry": 0.104 * foot_scale, "tilt": (0.12, 0.0, 0.0)},
        {"pos": _xform_pt(0.0, -0.012, sole_h + 0.054), "rx": 0.045 * foot_scale, "ry": 0.072 * foot_scale, "tilt": (0.16, 0.0, 0.0)},
        {"pos": _xform_pt(0.0, 0.004, top_z), "rx": 0.044 * foot_scale, "ry": 0.050 * foot_scale},
    ]
    objs.append(build_lofted_mesh(f"{name}_upper", upper_rings, 8, upper_mat, rig_zone, cap_bottom=True, cap_top=True, subsurf_levels=1))

    if accent_mat is not None:
        bz = sole_h + (0.105 if boot else 0.058)
        objs.append(build_lofted_mesh(f"{name}_trim", [{"pos": _xform_pt(0.0, 0.004, bz - 0.008), "rx": 0.047 * foot_scale, "ry": 0.053 * foot_scale}, {"pos": _xform_pt(0.0, 0.004, bz + 0.010), "rx": 0.046 * foot_scale, "ry": 0.052 * foot_scale}], 10, accent_mat, rig_zone, cap_bottom=False, cap_top=False, subsurf_levels=0))
    return objs


def build_hand_and_thumb(
    name: str,
    side: float,
    wrist_pos: Vector,
    skin_mat: bpy.types.Material,
    arm_dir: Vector,
    grip_curl: bool = False,
) -> List[bpy.types.Object]:
    objs: List[bpy.types.Object] = []
    rig_zone = "arm_left" if side > 0 else "arm_right"
    d = arm_dir.normalized()
    fwd = Vector((side * -0.15, -0.35 if not grip_curl else -0.68, -1.0)).normalized()
    palm_mid = wrist_pos + fwd * 0.042
    knuckle = wrist_pos + fwd * 0.078
    tip = knuckle + (Vector((side * -0.35, -0.82, -0.45)).normalized() * 0.044 if grip_curl else Vector((side * -0.22, -0.28, -0.94)).normalized() * 0.052)

    rings = [
        {"pos": tuple(wrist_pos - d * 0.006), "rx": 0.025, "ry": 0.022},
        {"pos": tuple(palm_mid), "rx": 0.032, "ry": 0.023, "tilt": (0.15, 0.0, side * 0.2)},
        {"pos": tuple(knuckle), "rx": 0.034, "ry": 0.020, "tilt": (0.28 if grip_curl else 0.12, 0.0, side * 0.22)},
        {"pos": tuple(tip), "rx": 0.024, "ry": 0.013, "tilt": (0.75 if grip_curl else 0.22, 0.0, side * 0.22)},
    ]
    objs.append(build_lofted_mesh(f"{name}_palm", rings, 6, skin_mat, rig_zone, cap_bottom=True, cap_top=True, cap_dome_top=0.010, subsurf_levels=1))
    th_pts = [
        wrist_pos + Vector((side * -0.022, -0.014, -0.022)),
        wrist_pos + Vector((side * -0.030, -0.034, -0.048)),
        wrist_pos + Vector((side * -0.022 if grip_curl else side * -0.030, -0.052, -0.068)),
    ]
    objs.append(build_tube_along_curve(f"{name}_thumb", th_pts, [(0.013, 0.012), (0.011, 0.010), (0.008, 0.007)], 5, skin_mat, rig_zone, taper_end_tip=True))
    return objs


# ---------------------------------------------------------------------------
# Shared Seamless Organic Body & Crisp Open-Bottom Coat Builder
# ---------------------------------------------------------------------------

def build_body_skeleton_spec(
    height_scale: float = 1.0,
    shoulder_w: float = 0.194,
    hip_w: float = 0.096,
    torso_bulk: float = 1.0,
) -> dict:
    s = height_scale
    return {
        "scale": s,
        "hips": Vector((0.0, 0.0, 0.910 * s)),
        "spine": Vector((0.0, 0.0, 1.005 * s)),
        "spine1": Vector((0.0, 0.0, 1.155 * s)),
        "neck": Vector((0.0, -0.004 * s, 1.425 * s)),
        "head": Vector((0.0, -0.006 * s, 1.505 * s)),
        "head_top": Vector((0.0, -0.006 * s, 1.720 * s)),
        "head_center": Vector((0.0, -0.008 * s, 1.608 * s)),
        "shoulder_l": Vector((shoulder_w, 0.006 * s, 1.372 * s)),
        "elbow_l": Vector((shoulder_w + 0.048, 0.014 * s, 1.128 * s)),
        "wrist_l": Vector((shoulder_w + 0.082, -0.022 * s, 0.902 * s)),
        "shoulder_r": Vector((-shoulder_w, 0.006 * s, 1.372 * s)),
        "elbow_r": Vector((-(shoulder_w + 0.048), 0.014 * s, 1.128 * s)),
        "wrist_r": Vector((-(shoulder_w + 0.082), -0.022 * s, 0.902 * s)),
        "hip_l": Vector((hip_w, 0.0, 0.872 * s)),
        "knee_l": Vector((hip_w, -0.008 * s, 0.482 * s)),
        "ankle_l": Vector((hip_w, 0.004 * s, 0.095 * s)),
        "hip_r": Vector((-hip_w, 0.0, 0.872 * s)),
        "knee_r": Vector((-hip_w, -0.008 * s, 0.482 * s)),
        "ankle_r": Vector((-hip_w, 0.004 * s, 0.095 * s)),
        "shoulder_w": shoulder_w,
        "hip_w": hip_w,
        "torso_bulk": torso_bulk,
    }


def _torso_shape(chest_factor: float = 0.0, pleat_amp: float = 0.0, pleat_freq: int = 8) -> Callable[[float], Tuple[float, float]]:
    def fn(theta: float) -> Tuple[float, float]:
        front = max(0.0, -sin(theta))
        back = max(0.0, sin(theta))
        sx = 1.0 + 0.06 * abs(cos(theta))
        sy = 1.0 + chest_factor * (front ** 2) - 0.04 * (back ** 2)
        if pleat_amp > 0.0:
            p = pleat_amp * sin(theta * pleat_freq + 0.4)
            sx += p
            sy += p * 0.8
        return (sx, sy)
    return fn


def build_base_neck_and_trousers(
    prefix: str,
    spec: dict,
    skin_mat: bpy.types.Material,
    pants_mat: bpy.types.Material,
    belt_mat: Optional[bpy.types.Material] = None,
    pant_width: float = 1.0,
    boot_cut: bool = False,
) -> List[bpy.types.Object]:
    objs: List[bpy.types.Object] = []
    s = spec["scale"]
    hw = spec["hip_w"]
    tb = spec["torso_bulk"]

    # Thicker natural sculpted neck smoothly uniting torso collar & jaw
    neck_rings = [
        {"pos": (0.0, 0.002 * s, 1.385 * s), "rx": 0.072 * tb, "ry": 0.068 * tb},
        {"pos": (0.0, -0.003 * s, 1.445 * s), "rx": 0.061 * tb, "ry": 0.060 * tb},
        {"pos": (0.0, -0.006 * s, 1.500 * s), "rx": 0.058 * tb, "ry": 0.058 * tb},
        {"pos": (0.0, -0.006 * s, 1.548 * s), "rx": 0.062 * tb, "ry": 0.060 * tb},
    ]
    objs.append(build_lofted_mesh(f"{prefix}_neck", neck_rings, 8, skin_mat, "neck_blend", cap_bottom=True, cap_top=True, subsurf_levels=1))

    # Seamless skirted pelvis volume overlapping thighs smoothly (ZERO doll hinge!)
    pelvis_rings = [
        {"pos": (0.0, 0.004 * s, 0.805 * s), "rx": 0.168 * tb * pant_width, "ry": 0.118 * tb},
        {"pos": (0.0, 0.006 * s, 0.875 * s), "rx": 0.176 * tb * pant_width, "ry": 0.128 * tb, "fn": lambda th: (1.03, 1.0 + 0.09 * max(0.0, sin(th)))},
        {"pos": (0.0, 0.002 * s, 0.960 * s), "rx": 0.166 * tb * pant_width, "ry": 0.118 * tb},
        {"pos": (0.0, 0.0, 1.035 * s), "rx": 0.156 * tb, "ry": 0.112 * tb},
    ]
    objs.append(build_lofted_mesh(f"{prefix}_pelvis", pelvis_rings, 8, pants_mat, "pelvis", cap_bottom=True, cap_top=True, subsurf_levels=1))

    if belt_mat is not None:
        objs.append(build_lofted_mesh(f"{prefix}_waistbelt", [{"pos": (0.0, 0.001 * s, 0.975 * s), "rx": 0.168 * tb, "ry": 0.120 * tb}, {"pos": (0.0, 0.001 * s, 1.008 * s), "rx": 0.166 * tb, "ry": 0.118 * tb}], 10, belt_mat, "pelvis", cap_bottom=False, cap_top=False, subsurf_levels=0))

    cuff_r = 0.068 if boot_cut else 0.056
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        rz = "leg_left" if side > 0 else "leg_right"
        x = side * hw
        leg_rings = [
            {"pos": (x, 0.004 * s, 0.095 * s), "rx": cuff_r * pant_width, "ry": (cuff_r + 0.004) * pant_width, "fn": _torso_shape(0.0, 0.035, 6)},
            {"pos": (x, 0.006 * s, 0.132 * s), "rx": (cuff_r + 0.008) * pant_width, "ry": (cuff_r + 0.010) * pant_width, "fn": _torso_shape(0.0, 0.04, 5)},
            {"pos": (x, 0.012 * s, 0.305 * s), "rx": 0.070 * pant_width, "ry": 0.076 * pant_width, "fn": lambda th: (1.0, 1.0 + 0.08 * max(0.0, sin(th)))},
            {"pos": (x, -0.010 * s, 0.482 * s), "rx": 0.072 * pant_width, "ry": 0.076 * pant_width, "fn": lambda th: (1.0, 1.0 + 0.06 * max(0.0, -sin(th)))},
            {"pos": (x, -0.004 * s, 0.680 * s), "rx": 0.090 * pant_width, "ry": 0.094 * pant_width},
            # Wide thigh top seated smoothly inside pelvis volume
            {"pos": (x * 0.90, 0.002 * s, 0.905 * s), "rx": 0.104 * pant_width * tb, "ry": 0.112 * pant_width * tb},
        ]
        objs.append(build_lofted_mesh(f"{prefix}_leg_{sname}", leg_rings, 8, pants_mat, rz, cap_bottom=True, cap_top=True, subsurf_levels=1))

    return objs


def build_sleeves_and_hands(
    prefix: str,
    spec: dict,
    sleeve_mat: bpy.types.Material,
    cuff_mat: bpy.types.Material,
    skin_mat: bpy.types.Material,
    sleeve_width: float = 1.0,
    grip_right: bool = False,
    stripe_mat: Optional[bpy.types.Material] = None,
) -> List[bpy.types.Object]:
    """
    Seamless sleeves tucked deep inside the broadened shoulder yoke (ZERO detached
    ball-joint sausage shoulders!) tapering gracefully to cuffed wrists & sculpted hands.
    """
    objs: List[bpy.types.Object] = []
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        rz = "arm_left" if side > 0 else "arm_right"
        sh = spec["shoulder_l"] if side > 0 else spec["shoulder_r"]
        el = spec["elbow_l"] if side > 0 else spec["elbow_r"]
        wr = spec["wrist_l"] if side > 0 else spec["wrist_r"]
        fore_dir = (wr - el).normalized()

        # Deeply embedded inner shoulder anchor sitting inside the chest/yoke slope!
        cap_in = sh + Vector((side * -0.072, 0.0, -0.012))
        cap_mid = sh + Vector((side * -0.018, 0.0, -0.014))
        pts = [
            cap_in,
            cap_mid,
            lerp_vec(sh, el, 0.45),
            el,
            lerp_vec(el, wr, 0.48),
            lerp_vec(el, wr, 0.88),
            wr,
        ]
        radii = [
            (0.068 * sleeve_width, 0.074 * sleeve_width),
            (0.064 * sleeve_width, 0.068 * sleeve_width),
            (0.056 * sleeve_width, 0.058 * sleeve_width),
            (0.052 * sleeve_width, 0.055 * sleeve_width),
            (0.048 * sleeve_width, 0.050 * sleeve_width),
            (0.043 * sleeve_width, 0.045 * sleeve_width),
            (0.038 * sleeve_width, 0.040 * sleeve_width),
        ]
        objs.append(build_tube_along_curve(f"{prefix}_sleeve_{sname}", pts, radii, 7, sleeve_mat, rz, cap_ends=True, subsurf_levels=1))

        c_pts = [lerp_vec(el, wr, 0.86), wr + fore_dir * 0.006]
        objs.append(build_tube_along_curve(f"{prefix}_cuff_{sname}", c_pts, [(0.044 * sleeve_width, 0.045 * sleeve_width), (0.038 * sleeve_width, 0.040 * sleeve_width)], 8, cuff_mat, rz, cap_ends=True, subsurf_levels=0))

        if stripe_mat is not None:
            st_pts = [lerp_vec(el, wr, 0.36), lerp_vec(el, wr, 0.50)]
            objs.append(build_tube_along_curve(f"{prefix}_sstripe_{sname}", st_pts, [(0.051 * sleeve_width, 0.053 * sleeve_width), (0.050 * sleeve_width, 0.052 * sleeve_width)], 8, stripe_mat, rz, cap_ends=False, subsurf_levels=0))

        objs.extend(build_hand_and_thumb(f"{prefix}_hand_{sname}", side, wr, skin_mat, fore_dir, grip_curl=(grip_right and side < 0)))
    return objs


def build_torso_coat(
    prefix: str,
    spec: dict,
    coat_mat: bpy.types.Material,
    bottom_z_factor: float = 0.89,
    hem_rx: float = 0.175,
    hem_ry: float = 0.130,
    waist_rx: float = 0.155,
    waist_ry: float = 0.114,
    chest_rx: float = 0.214,
    chest_ry: float = 0.134,
    pleat_amp: float = 0.025,
    chest_bulge: float = 0.08,
    collar_mat: Optional[bpy.types.Material] = None,
    collar_height: float = 0.068,
    open_front_lapels: bool = False,
) -> List[bpy.types.Object]:
    """
    Broadened shoulder-yoke torso with a crisp turned-under open-bottom fabric hem
    (NO egg/balloon rounded bottoms under Subsurf!).
    """
    objs: List[bpy.types.Object] = []
    s = spec["scale"]
    tb = spec["torso_bulk"]

    bz = bottom_z_factor * s
    rings = [
        # Crisp tucked inner hem lip (turns straight inward & up slightly so coat hangs open!)
        {"pos": (0.0, 0.004 * s, bz + 0.045), "rx": hem_rx * 0.88 * tb, "ry": hem_ry * 0.88 * tb, "fn": _torso_shape(0.02, pleat_amp * 0.5, 8)},
        {"pos": (0.0, 0.004 * s, bz + 0.002), "rx": hem_rx * 0.94 * tb, "ry": hem_ry * 0.94 * tb, "fn": _torso_shape(0.03, pleat_amp, 8)},
        {"pos": (0.0, 0.004 * s, bz), "rx": hem_rx * tb, "ry": hem_ry * tb, "fn": _torso_shape(0.03, pleat_amp, 8)},
        {"pos": (0.0, 0.004 * s, bz + 0.028), "rx": hem_rx * 1.00 * tb, "ry": hem_ry * 1.00 * tb, "fn": _torso_shape(0.03, pleat_amp * 0.85, 8)},
        {"pos": (0.0, 0.003 * s, lerp(bottom_z_factor, 1.04, 0.58) * s), "rx": lerp(hem_rx, waist_rx, 0.45) * tb, "ry": lerp(hem_ry, waist_ry, 0.45) * tb, "fn": _torso_shape(0.04, pleat_amp * 0.45, 8)},
        {"pos": (0.0, 0.000 * s, 1.055 * s), "rx": waist_rx * tb, "ry": waist_ry * tb, "fn": _torso_shape(0.05, 0.008, 6)},
        {"pos": (0.0, -0.002 * s, 1.225 * s), "rx": chest_rx * 0.92 * tb, "ry": chest_ry * 0.98 * tb, "fn": _torso_shape(chest_bulge, 0.0, 6)},
        # Broad shoulder crest enveloping top of sleeves smoothly!
        {"pos": (0.0, 0.002 * s, 1.368 * s), "rx": chest_rx * 1.04 * tb, "ry": chest_ry * 0.92 * tb, "fn": _torso_shape(chest_bulge * 0.45, 0.0, 6)},
        {"pos": (0.0, 0.006 * s, 1.422 * s), "rx": 0.162 * tb, "ry": 0.098 * tb},
        {"pos": (0.0, 0.004 * s, 1.450 * s), "rx": 0.092 * tb, "ry": 0.082 * tb},
    ]
    rz = "coat_long" if bottom_z_factor < 0.78 else "body_torso"
    objs.append(build_lofted_mesh(f"{prefix}_coat", rings, 10, coat_mat, rz, cap_bottom=False, cap_top=True, subsurf_levels=1))

    if collar_mat is not None:
        if open_front_lapels:
            col_rings = [
                {"pos": (0.0, 0.002 * s, 1.415 * s), "rx": 0.098 * tb, "ry": 0.090 * tb},
                {"pos": (0.0, 0.006 * s, (1.415 + collar_height) * s), "rx": 0.112 * tb, "ry": 0.098 * tb},
            ]
            objs.append(build_thick_shell_arc(f"{prefix}_collar", col_rings, 10, 0.015, -pi * 0.25, pi * 1.25, collar_mat, "body_torso", subsurf_levels=0))
            for side, sname in ((1.0, "L"), (-1.0, "R")):
                l_pts = [
                    Vector((side * 0.058 * tb, -0.068 * tb, (1.418 + collar_height * 0.42) * s)),
                    Vector((side * 0.070 * tb, -0.118 * tb, 1.355 * s)),
                    Vector((side * 0.044 * tb, -0.144 * tb, 1.275 * s)),
                    Vector((side * 0.016 * tb, -0.138 * tb, 1.205 * s)),
                ]
                objs.append(build_tube_along_curve(f"{prefix}_lapel_{sname}", l_pts, [(0.020, 0.009), (0.030, 0.011), (0.024, 0.009), (0.012, 0.006)], 5, collar_mat, "body_torso", smooth_subdivs=2))
        else:
            col_rings = [
                {"pos": (0.0, 0.002 * s, 1.416 * s), "rx": 0.092 * tb, "ry": 0.084 * tb},
                {"pos": (0.0, 0.002 * s, (1.416 + collar_height) * s), "rx": 0.082 * tb, "ry": 0.076 * tb},
            ]
            objs.append(build_lofted_mesh(f"{prefix}_collar", col_rings, 10, collar_mat, "body_torso", cap_bottom=True, cap_top=True, subsurf_levels=0))

    return objs


# ---------------------------------------------------------------------------
# 6 Distinct Authentic Night-Market Roles
# ---------------------------------------------------------------------------

def build_chef() -> Tuple[List[bpy.types.Object], dict]:
    p = "chef"
    spec = build_body_skeleton_spec(height_scale=0.99, shoulder_w=0.204, hip_w=0.098, torso_bulk=1.06)
    s = spec["scale"]
    objs: List[bpy.types.Object] = []

    mat_skin = make_pbr_mat(f"{p}_skin", "#dfb088", roughness=0.56, pattern="skin", seed=101)
    mat_coat = make_pbr_mat(f"{p}_coat", "#223047", roughness=0.82, pattern="cotton", seed=102)
    mat_trim = make_pbr_mat(f"{p}_trim", "#3f5880", roughness=0.80, pattern="cotton", seed=103)
    mat_apron = make_pbr_mat(f"{p}_apron", "#9e2a33", roughness=0.86, pattern="cotton", seed=104)
    mat_band = make_pbr_mat(f"{p}_hachimaki", "#c42833", roughness=0.82, pattern="cotton", seed=105)
    mat_pants = make_pbr_mat(f"{p}_pants", "#1b2029", roughness=0.85, pattern="wool", seed=106)
    mat_hair = make_pbr_mat(f"{p}_hair", "#211915", roughness=0.62, pattern="hair", seed=107)
    mat_eye = make_pbr_mat(f"{p}_eye", "#1a1310", roughness=0.06, specular=0.85, coat_weight=1.0)
    mat_sclera = make_pbr_mat(f"{p}_sclera", "#f0ebe3", roughness=0.18, specular=0.45)
    mat_catch = make_pbr_mat(f"{p}_catch", "#ffffff", roughness=0.05, emission_hex="#ffffff", emission_strength=1.5)
    mat_lip = make_pbr_mat(f"{p}_lip", "#b06e5f", roughness=0.72, specular=0.18)
    mat_brass = make_pbr_mat(f"{p}_brass", "#dbb056", roughness=0.25, metallic=0.92, pattern="metal", seed=108, tex_size=64)
    mat_steel = make_pbr_mat(f"{p}_steel", "#c7d0d9", roughness=0.22, metallic=0.92, pattern="metal", seed=109, tex_size=64)
    mat_wood = make_pbr_mat(f"{p}_wood", "#784829", roughness=0.62, pattern="hair", seed=110, tex_size=64)
    mat_shoe_u = make_pbr_mat(f"{p}_shoe", "#1e2228", roughness=0.34, pattern="leather", seed=111)
    mat_sole = make_pbr_mat(f"{p}_sole", "#343942", roughness=0.72)

    objs.extend(build_base_neck_and_trousers(p, spec, mat_skin, mat_pants, pant_width=1.04))
    objs.extend(build_torso_coat(p, spec, mat_coat, bottom_z_factor=0.88, hem_rx=0.182, hem_ry=0.132, waist_rx=0.168, waist_ry=0.124, chest_rx=0.214, chest_ry=0.138, pleat_amp=0.018, collar_mat=mat_trim, collar_height=0.048, open_front_lapels=True))
    flap_pts = [Vector((-0.028, -0.106, 1.402 * s)), Vector((-0.036, -0.139, 1.292 * s)), Vector((-0.040, -0.134, 1.155 * s)), Vector((-0.036, -0.128, 1.015 * s))]
    objs.append(build_tube_along_curve(f"{p}_placket", flap_pts, [(0.014, 0.006)] * 4, 5, mat_trim, "body_torso"))
    for bx in (-0.056, 0.036):
        for bz in (1.305, 1.215, 1.125):
            objs.append(build_uv_ellipsoid(f"{p}_btn_{int(bx*100)}_{int(bz*100)}", (bx, -0.140 if bz > 1.18 else -0.132, bz * s), (0.009, 0.005, 0.009), mat_brass, "body_torso", segments=8, rings=5))

    apron_rings = [
        {"pos": (0.0, -0.006 * s, 0.560 * s), "rx": 0.222, "ry": 0.184, "fn": _torso_shape(0.02, 0.040, 10)},
        {"pos": (0.0, -0.005 * s, 0.770 * s), "rx": 0.200, "ry": 0.160, "fn": _torso_shape(0.02, 0.024, 10)},
        {"pos": (0.0, 0.000 * s, 0.995 * s), "rx": 0.182, "ry": 0.140},
    ]
    objs.append(build_thick_shell_arc(f"{p}_apron", apron_rings, 12, 0.012, -pi * 0.96, -pi * 0.04, mat_apron, "coat_long", subsurf_levels=0))
    objs.append(build_thick_shell_arc(f"{p}_apocket", [{"pos": (0.0, -0.010 * s, 0.720 * s), "rx": 0.208, "ry": 0.172}, {"pos": (0.0, -0.009 * s, 0.822 * s), "rx": 0.202, "ry": 0.166}], 8, 0.008, -pi * 0.70, -pi * 0.30, mat_band, "coat_long", subsurf_levels=0))
    tie_pts = [Vector((cos(i / 16.0 * 2.0 * pi) * 0.182, sin(i / 16.0 * 2.0 * pi) * 0.136, 0.992 * s)) for i in range(16)]
    objs.append(build_tube_along_curve(f"{p}_atie", tie_pts, [(0.013, 0.016)] * 16, 6, mat_apron, "pelvis", closed_loop=True))
    objs.append(build_uv_ellipsoid(f"{p}_aknot", (0.0, 0.145, 0.990 * s), (0.026, 0.020, 0.022), mat_band, "pelvis", segments=8, rings=5))
    for side in (-1.0, 1.0):
        objs.append(build_tube_along_curve(f"{p}_atail_{int(side)}", [Vector((side * 0.014, 0.146, 0.985 * s)), Vector((side * 0.036, 0.165, 0.885 * s)), Vector((side * 0.048, 0.172, 0.765 * s))], [(0.017, 0.005), (0.021, 0.005), (0.018, 0.004)], 5, mat_apron, "pelvis", smooth_subdivs=2))

    objs.extend(build_sleeves_and_hands(p, spec, mat_coat, mat_trim, mat_skin, sleeve_width=1.06, grip_right=True))
    objs.extend(build_sneaker_or_boot(f"{p}_shoe_L", 1.0, spec["hip_w"], mat_sole, mat_shoe_u, boot=False))
    objs.extend(build_sneaker_or_boot(f"{p}_shoe_R", -1.0, spec["hip_w"], mat_sole, mat_shoe_u, boot=False))

    hc = spec["head_center"]
    hs = 1.02
    objs.extend(build_sculpted_head(p, hc, hs, mat_skin, mat_eye, mat_sclera, mat_catch, mat_hair, mat_lip, face_style="determined"))
    objs.extend(build_hair_style(p, "chef_cropped", hc, hs, mat_hair))

    hb_pts = [hc + Vector((cos(i / 18.0 * 2.0 * pi) * 0.101 * hs, sin(i / 18.0 * 2.0 * pi) * 0.114 * hs + (0.010 * hs if sin(i / 18.0 * 2.0 * pi) > 0 else 0.0), 0.056 * hs + 0.009 * hs * (-sin(i / 18.0 * 2.0 * pi)))) for i in range(18)]
    objs.append(build_tube_along_curve(f"{p}_hachimaki", hb_pts, [(0.011, 0.020)] * 18, 6, mat_band, "head_rigid", closed_loop=True))
    knot_pos = hc + Vector((0.0, 0.125 * hs, 0.044 * hs))
    objs.append(build_uv_ellipsoid(f"{p}_hknot", (knot_pos.x, knot_pos.y, knot_pos.z), (0.022, 0.016, 0.020), mat_band, "head_rigid", segments=8, rings=5))
    for side in (-1.0, 1.0):
        objs.append(build_tube_along_curve(f"{p}_hrib_{int(side)}", [knot_pos + Vector((side * 0.010, 0.004, -0.004)), knot_pos + Vector((side * 0.036, 0.048, -0.048)), knot_pos + Vector((side * 0.052, 0.088, -0.112)), knot_pos + Vector((side * 0.044, 0.110, -0.168))], [(0.014, 0.004), (0.018, 0.004), (0.020, 0.003), (0.014, 0.003)], 5, mat_band, "head_rigid", smooth_subdivs=2))

    # Steel wok ladle held forward in right hand
    wr = spec["wrist_r"]
    hand_grip = wr + Vector((0.022, -0.050, -0.048))
    handle_back = hand_grip + Vector((0.0, 0.125, 0.032))
    handle_fwd = hand_grip + Vector((-0.015, -0.265, -0.052))
    objs.append(build_tube_along_curve(f"{p}_ladle_wood", [handle_back, handle_back.lerp(hand_grip, 0.72)], [(0.013, 0.013), (0.012, 0.012)], 7, mat_wood, "hand_right_prop"))
    objs.append(build_tube_along_curve(f"{p}_ladle_shaft", [handle_back.lerp(hand_grip, 0.70), hand_grip, handle_fwd], [(0.0085, 0.0085), (0.0075, 0.0075), (0.0075, 0.0075)], 7, mat_steel, "hand_right_prop"))
    cup_c = handle_fwd + Vector((0.0, -0.042, 0.004))
    bm_cup = bmesh.new()
    bmesh.ops.create_uvsphere(bm_cup, u_segments=10, v_segments=6, radius=0.052)
    bmesh.ops.delete(bm_cup, geom=[v for v in bm_cup.verts if v.co.z > 0.008], context="VERTS")
    for v in bm_cup.verts:
        v.co = cup_c + Vector((v.co.x, v.co.y, v.co.z * 0.68))
    cup_obj = finalize_mesh_obj(f"{p}_ladle_cup", bm_cup, mat_steel, "hand_right_prop", subsurf_levels=0)
    sol = cup_obj.modifiers.new("Solid", "SOLIDIFY")
    sol.thickness = 0.005
    bpy.ops.object.select_all(action="DESELECT")
    cup_obj.select_set(True)
    bpy.context.view_layer.objects.active = cup_obj
    bpy.ops.object.modifier_apply(modifier=sol.name)
    objs.append(cup_obj)

    return objs, spec


def build_customer_a() -> Tuple[List[bpy.types.Object], dict]:
    p = "custA"
    spec = build_body_skeleton_spec(height_scale=1.01, shoulder_w=0.194, hip_w=0.095, torso_bulk=0.99)
    s = spec["scale"]
    objs: List[bpy.types.Object] = []

    mat_skin = make_pbr_mat(f"{p}_skin", "#e3b690", roughness=0.56, pattern="skin", seed=201)
    mat_bomber = make_pbr_mat(f"{p}_bomber", "#203657", roughness=0.54, pattern="nylon", seed=202)
    mat_rib = make_pbr_mat(f"{p}_rib", "#152236", roughness=0.88, pattern="knit", seed=203)
    mat_hoodie = make_pbr_mat(f"{p}_hoodie", "#e3dac8", roughness=0.84, pattern="cotton", seed=204)
    mat_pants = make_pbr_mat(f"{p}_pants", "#262a33", roughness=0.85, pattern="cotton", seed=205)
    mat_bag = make_pbr_mat(f"{p}_bag", "#6e4026", roughness=0.34, pattern="leather", seed=206)
    mat_brass = make_pbr_mat(f"{p}_brass", "#d4a853", roughness=0.28, metallic=0.90)
    mat_hair = make_pbr_mat(f"{p}_hair", "#291e18", roughness=0.62, pattern="hair", seed=207)
    mat_eye = make_pbr_mat(f"{p}_eye", "#1a1310", roughness=0.06, specular=0.85, coat_weight=1.0)
    mat_sclera = make_pbr_mat(f"{p}_sclera", "#f0ebe3", roughness=0.18, specular=0.45)
    mat_catch = make_pbr_mat(f"{p}_catch", "#ffffff", roughness=0.05, emission_hex="#ffffff", emission_strength=1.5)
    mat_lip = make_pbr_mat(f"{p}_lip", "#b36f60", roughness=0.72, specular=0.18)
    mat_shoe_u = make_pbr_mat(f"{p}_shoe", "#2a4160", roughness=0.55, pattern="nylon", seed=208)
    mat_sole = make_pbr_mat(f"{p}_sole", "#dcd7ce", roughness=0.72)

    objs.extend(build_base_neck_and_trousers(p, spec, mat_skin, mat_pants, pant_width=0.99))
    objs.extend(build_torso_coat(p, spec, mat_bomber, bottom_z_factor=0.915, hem_rx=0.168, hem_ry=0.122, waist_rx=0.170, waist_ry=0.126, chest_rx=0.204, chest_ry=0.136, pleat_amp=0.012, collar_mat=mat_rib, collar_height=0.040))
    # Ribbed bomber waist hem cuff
    objs.append(build_lofted_mesh(f"{p}_hem", [{"pos": (0.0, 0.004 * s, 0.908 * s), "rx": 0.162, "ry": 0.118}, {"pos": (0.0, 0.004 * s, 0.952 * s), "rx": 0.172, "ry": 0.126}], 10, mat_rib, "body_torso", cap_bottom=True, cap_top=True, subsurf_levels=0))
    # Tailored cream inner hoodie strip peeking cleanly out of bomber zipper
    objs.append(build_thick_shell_arc(f"{p}_hood_peek", [{"pos": (0.0, 0.002 * s, 1.005 * s), "rx": 0.168, "ry": 0.130}, {"pos": (0.0, 0.000 * s, 1.245 * s), "rx": 0.188, "ry": 0.138}, {"pos": (0.0, 0.002 * s, 1.418 * s), "rx": 0.118, "ry": 0.105}], 6, 0.005, -pi * 0.555, -pi * 0.445, mat_hoodie, "body_torso", subsurf_levels=0))
    # Cream hoodie collar rolled around back of neck
    hb_pts = [Vector((-0.078, -0.022, 1.425 * s)), Vector((-0.095, 0.068, 1.402 * s)), Vector((0.0, 0.114, 1.380 * s)), Vector((0.095, 0.068, 1.402 * s)), Vector((0.078, -0.022, 1.425 * s))]
    objs.append(build_tube_along_curve(f"{p}_hood_back", hb_pts, [(0.022, 0.020), (0.036, 0.026), (0.042, 0.028), (0.036, 0.026), (0.022, 0.020)], 7, mat_hoodie, "body_torso", smooth_subdivs=2))

    # Leather crossbody sling bag (tighter chest wrap, smooth continuous fit)
    strap_pts = [Vector((0.122, -0.014, 1.405 * s)), Vector((0.088, -0.114, 1.305 * s)), Vector((0.002, -0.140, 1.185 * s)), Vector((-0.092, -0.130, 1.060 * s)), Vector((-0.172, -0.040, 0.955 * s)), Vector((-0.168, 0.052, 0.965 * s)), Vector((-0.058, 0.122, 1.125 * s)), Vector((0.074, 0.104, 1.315 * s))]
    objs.append(build_tube_along_curve(f"{p}_bstrap", strap_pts, [(0.013, 0.005)] * len(strap_pts), 6, mat_bag, "body_torso", closed_loop=True, smooth_subdivs=2))
    objs.append(build_lofted_mesh(f"{p}_bpouch", [{"pos": (-0.188, 0.002, 0.855 * s), "rx": 0.040, "ry": 0.088}, {"pos": (-0.194, 0.002, 0.935 * s), "rx": 0.042, "ry": 0.094}, {"pos": (-0.184, 0.002, 0.990 * s), "rx": 0.034, "ry": 0.080}], 10, mat_bag, "pelvis", cap_bottom=True, cap_top=True, subsurf_levels=0))
    objs.append(build_uv_ellipsoid(f"{p}_bbuckle", (-0.236, -0.008, 0.925 * s), (0.006, 0.014, 0.014), mat_brass, "pelvis", segments=8, rings=5))

    objs.extend(build_sleeves_and_hands(p, spec, mat_bomber, mat_rib, mat_skin, sleeve_width=1.06))
    objs.extend(build_sneaker_or_boot(f"{p}_shoe_L", 1.0, spec["hip_w"], mat_sole, mat_shoe_u, accent_mat=mat_hoodie, boot=False))
    objs.extend(build_sneaker_or_boot(f"{p}_shoe_R", -1.0, spec["hip_w"], mat_sole, mat_shoe_u, accent_mat=mat_hoodie, boot=False))

    hc = spec["head_center"]
    objs.extend(build_sculpted_head(p, hc, 0.99, mat_skin, mat_eye, mat_sclera, mat_catch, mat_hair, mat_lip, face_style="friendly"))
    objs.extend(build_hair_style(p, "tousled_street", hc, 0.99, mat_hair))
    return objs, spec


def build_customer_b() -> Tuple[List[bpy.types.Object], dict]:
    p = "custB"
    spec = build_body_skeleton_spec(height_scale=0.97, shoulder_w=0.182, hip_w=0.095, torso_bulk=0.95)
    s = spec["scale"]
    objs: List[bpy.types.Object] = []

    mat_skin = make_pbr_mat(f"{p}_skin", "#e6be9b", roughness=0.56, pattern="skin", seed=301)
    mat_parka = make_pbr_mat(f"{p}_parka", "#526345", roughness=0.52, pattern="nylon", seed=302)
    mat_scarf = make_pbr_mat(f"{p}_scarf", "#d4842a", roughness=0.88, pattern="knit", seed=303)
    mat_denim = make_pbr_mat(f"{p}_denim", "#293b57", roughness=0.84, pattern="denim", seed=304)
    mat_hair = make_pbr_mat(f"{p}_hair", "#2e1f18", roughness=0.60, pattern="hair", seed=305)
    mat_eye = make_pbr_mat(f"{p}_eye", "#1a1310", roughness=0.06, specular=0.85, coat_weight=1.0)
    mat_sclera = make_pbr_mat(f"{p}_sclera", "#f0ebe3", roughness=0.18, specular=0.45)
    mat_catch = make_pbr_mat(f"{p}_catch", "#ffffff", roughness=0.05, emission_hex="#ffffff", emission_strength=1.5)
    mat_lip = make_pbr_mat(f"{p}_lip", "#b5695f", roughness=0.70, specular=0.18)
    mat_boot = make_pbr_mat(f"{p}_boot", "#664028", roughness=0.35, pattern="leather", seed=306)
    mat_sole = make_pbr_mat(f"{p}_sole", "#2d2722", roughness=0.74)

    objs.extend(build_base_neck_and_trousers(p, spec, mat_skin, mat_denim, pant_width=0.95))
    objs.extend(build_torso_coat(p, spec, mat_parka, bottom_z_factor=0.73, hem_rx=0.200, hem_ry=0.146, waist_rx=0.168, waist_ry=0.122, chest_rx=0.194, chest_ry=0.128, pleat_amp=0.028, chest_bulge=0.10, collar_mat=None))

    hood_pts = [Vector((-0.095, -0.008, 1.405 * s)), Vector((-0.115, 0.088, 1.388 * s)), Vector((0.0, 0.142, 1.358 * s)), Vector((0.115, 0.088, 1.388 * s)), Vector((0.095, -0.008, 1.405 * s))]
    objs.append(build_tube_along_curve(f"{p}_hood", hood_pts, [(0.026, 0.024), (0.046, 0.032), (0.056, 0.034), (0.046, 0.032), (0.026, 0.024)], 7, mat_parka, "body_torso", smooth_subdivs=2))

    # Crisp flat tailored flap patch pockets hugging parka front snugly
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        a0, a1 = (-pi * 0.42, -pi * 0.24) if side > 0 else (-pi * 0.76, -pi * 0.58)
        objs.append(build_thick_shell_arc(f"{p}_pk_{sname}", [{"pos": (0.0, 0.002 * s, 0.840 * s), "rx": 0.192, "ry": 0.146}, {"pos": (0.0, 0.002 * s, 0.942 * s), "rx": 0.184, "ry": 0.138}], 5, 0.009, a0, a1, mat_parka, "coat_long", subsurf_levels=0))
        objs.append(build_thick_shell_arc(f"{p}_pkf_{sname}", [{"pos": (0.0, 0.002 * s, 0.922 * s), "rx": 0.190, "ry": 0.143}, {"pos": (0.0, 0.002 * s, 0.946 * s), "rx": 0.188, "ry": 0.142}], 5, 0.011, a0, a1, mat_parka, "coat_long", subsurf_levels=0))

    # Chunky warm-amber knit scarf
    for k, (rz, rad) in enumerate(((1.430, 0.092), (1.466, 0.084))):
        sc_pts = [Vector((cos(i / 18.0 * 2.0 * pi) * rad * 1.05, sin(i / 18.0 * 2.0 * pi) * rad * 0.96 - 0.004, rz * s + 0.007 * sin(i / 18.0 * 4.0 * pi))) for i in range(18)]
        objs.append(build_tube_along_curve(f"{p}_scarf_{k}", sc_pts, [(0.028, 0.022)] * 18, 7, mat_scarf, "neck_blend", closed_loop=True))
    objs.append(build_tube_along_curve(f"{p}_scarf_tail", [Vector((0.044, -0.092, 1.430 * s)), Vector((0.056, -0.128, 1.320 * s)), Vector((0.058, -0.134, 1.180 * s)), Vector((0.050, -0.124, 1.055 * s))], [(0.036, 0.012), (0.040, 0.012), (0.042, 0.010), (0.038, 0.009)], 6, mat_scarf, "body_torso", smooth_subdivs=2))

    objs.extend(build_sleeves_and_hands(p, spec, mat_parka, mat_parka, mat_skin, sleeve_width=0.98))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_L", 1.0, spec["hip_w"], mat_sole, mat_boot, boot=True, foot_scale=0.95))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_R", -1.0, spec["hip_w"], mat_sole, mat_boot, boot=True, foot_scale=0.95))

    hc = spec["head_center"]
    objs.extend(build_sculpted_head(p, hc, 0.98, mat_skin, mat_eye, mat_sclera, mat_catch, mat_hair, mat_lip, face_style="slender"))
    objs.extend(build_hair_style(p, "curved_bob", hc, 0.98, mat_hair))
    return objs, spec


def build_customer_c() -> Tuple[List[bpy.types.Object], dict]:
    p = "custC"
    spec = build_body_skeleton_spec(height_scale=0.985, shoulder_w=0.184, hip_w=0.096, torso_bulk=0.95)
    s = spec["scale"]
    objs: List[bpy.types.Object] = []

    mat_skin = make_pbr_mat(f"{p}_skin", "#dcb08b", roughness=0.56, pattern="skin", seed=401)
    mat_coat = make_pbr_mat(f"{p}_coat", "#6b2538", roughness=0.84, pattern="wool", seed=402)
    mat_lapel = make_pbr_mat(f"{p}_lapel", "#541c2b", roughness=0.84, pattern="wool", seed=403)
    mat_knit = make_pbr_mat(f"{p}_turtleneck", "#dfd1bc", roughness=0.86, pattern="knit", seed=404)
    mat_pants = make_pbr_mat(f"{p}_pants", "#261f1b", roughness=0.82, pattern="wool", seed=405)
    mat_bag = make_pbr_mat(f"{p}_bag", "#b07846", roughness=0.33, pattern="leather", seed=406)
    mat_brass = make_pbr_mat(f"{p}_brass", "#dbb056", roughness=0.26, metallic=0.92)
    mat_hair = make_pbr_mat(f"{p}_hair", "#261914", roughness=0.60, pattern="hair", seed=407)
    mat_eye = make_pbr_mat(f"{p}_eye", "#1a1310", roughness=0.06, specular=0.85, coat_weight=1.0)
    mat_sclera = make_pbr_mat(f"{p}_sclera", "#f0ebe3", roughness=0.18, specular=0.45)
    mat_catch = make_pbr_mat(f"{p}_catch", "#ffffff", roughness=0.05, emission_hex="#ffffff", emission_strength=1.5)
    mat_lip = make_pbr_mat(f"{p}_lip", "#ad555a", roughness=0.68, specular=0.18)
    mat_boot = make_pbr_mat(f"{p}_boot", "#3d2920", roughness=0.30, pattern="leather", seed=408)
    mat_sole = make_pbr_mat(f"{p}_sole", "#221a17", roughness=0.72)

    objs.extend(build_base_neck_and_trousers(p, spec, mat_skin, mat_pants, pant_width=0.93))
    objs.append(build_lofted_mesh(f"{p}_tn", [{"pos": (0.0, -0.008 * s, 1.240 * s), "rx": 0.088, "ry": 0.118}, {"pos": (0.0, -0.004 * s, 1.430 * s), "rx": 0.068, "ry": 0.066}, {"pos": (0.0, -0.004 * s, 1.472 * s), "rx": 0.062, "ry": 0.060}], 10, mat_knit, "neck_blend", cap_bottom=True, cap_top=True, subsurf_levels=0))
    objs.extend(build_torso_coat(p, spec, mat_coat, bottom_z_factor=0.69, hem_rx=0.208, hem_ry=0.150, waist_rx=0.152, waist_ry=0.112, chest_rx=0.194, chest_ry=0.128, pleat_amp=0.032, chest_bulge=0.11, collar_mat=mat_lapel, collar_height=0.055, open_front_lapels=True))
    for bz in (1.16, 1.05, 0.94):
        objs.append(build_uv_ellipsoid(f"{p}_btn_{int(bz*100)}", (0.015, -0.128 if bz > 1.0 else -0.134, bz * s), (0.009, 0.005, 0.009), mat_brass, "body_torso" if bz > 1.0 else "pelvis", segments=8, rings=5))

    s_pts = [Vector((-0.135, -0.002, 1.402 * s)), Vector((-0.168, -0.035, 1.240 * s)), Vector((-0.196, -0.015, 1.035 * s)), Vector((-0.196, 0.032, 1.035 * s)), Vector((-0.168, 0.050, 1.240 * s))]
    objs.append(build_tube_along_curve(f"{p}_bstrap", s_pts, [(0.012, 0.006)] * len(s_pts), 6, mat_bag, "body_torso", closed_loop=True, smooth_subdivs=2))
    objs.append(build_lofted_mesh(f"{p}_btote", [{"pos": (-0.214, 0.008, 0.805 * s), "rx": 0.048, "ry": 0.105, "fn": _torso_shape(0.0, 0.03, 6)}, {"pos": (-0.218, 0.008, 0.925 * s), "rx": 0.052, "ry": 0.114}, {"pos": (-0.205, 0.008, 1.025 * s), "rx": 0.034, "ry": 0.098}], 10, mat_bag, "pelvis", cap_bottom=True, cap_top=True, subsurf_levels=0))
    objs.append(build_uv_ellipsoid(f"{p}_bclasp", (-0.268, 0.008, 0.955 * s), (0.006, 0.016, 0.012), mat_brass, "pelvis", segments=8, rings=5))

    objs.extend(build_sleeves_and_hands(p, spec, mat_coat, mat_lapel, mat_skin, sleeve_width=0.96))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_L", 1.0, spec["hip_w"], mat_sole, mat_boot, boot=True, foot_scale=0.94))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_R", -1.0, spec["hip_w"], mat_sole, mat_boot, boot=True, foot_scale=0.94))

    hc = spec["head_center"]
    objs.extend(build_sculpted_head(p, hc, 0.97, mat_skin, mat_eye, mat_sclera, mat_catch, mat_hair, mat_lip, face_style="slender"))
    objs.extend(build_hair_style(p, "wavy_long", hc, 0.97, mat_hair))
    return objs, spec


def build_vip_critic() -> Tuple[List[bpy.types.Object], dict]:
    p = "vip"
    spec = build_body_skeleton_spec(height_scale=1.005, shoulder_w=0.200, hip_w=0.098, torso_bulk=1.00)
    s = spec["scale"]
    objs: List[bpy.types.Object] = []

    mat_skin = make_pbr_mat(f"{p}_skin", "#dfb28b", roughness=0.56, pattern="skin", seed=501)
    mat_trench = make_pbr_mat(f"{p}_trench", "#343947", roughness=0.80, pattern="wool", seed=502)
    mat_lapel = make_pbr_mat(f"{p}_lapel", "#242833", roughness=0.80, pattern="wool", seed=503)
    mat_scarf = make_pbr_mat(f"{p}_scarf", "#7e40bd", roughness=0.40, specular=0.62, coat_weight=0.25, pattern="cotton", seed=504)
    mat_pants = make_pbr_mat(f"{p}_pants", "#1a1d24", roughness=0.84, pattern="wool", seed=505)
    mat_hair = make_pbr_mat(f"{p}_hair", "#1e1a18", roughness=0.60, pattern="hair", seed=506)
    mat_eye = make_pbr_mat(f"{p}_eye", "#1a1310", roughness=0.06, specular=0.85, coat_weight=1.0)
    mat_sclera = make_pbr_mat(f"{p}_sclera", "#f0ebe3", roughness=0.18, specular=0.45)
    mat_catch = make_pbr_mat(f"{p}_catch", "#ffffff", roughness=0.05, emission_hex="#ffffff", emission_strength=1.5)
    mat_lip = make_pbr_mat(f"{p}_lip", "#ad6c5e", roughness=0.72, specular=0.18)
    mat_gold = make_pbr_mat(f"{p}_gold", "#e6c265", roughness=0.22, metallic=0.92, pattern="metal", seed=507, tex_size=64)
    mat_cam = make_pbr_mat(f"{p}_camera", "#1f2228", roughness=0.34, metallic=0.45)
    mat_lens = make_pbr_mat(f"{p}_lens_cyan", "#22d3ee", roughness=0.04, metallic=0.15, specular=0.95, coat_weight=1.0, emission_hex="#06b6d4", emission_strength=0.90)
    mat_boot = make_pbr_mat(f"{p}_boot", "#1d1d22", roughness=0.28, pattern="leather", seed=508)
    mat_sole = make_pbr_mat(f"{p}_sole", "#141418", roughness=0.70)

    objs.extend(build_base_neck_and_trousers(p, spec, mat_skin, mat_pants, pant_width=0.98))
    objs.extend(build_torso_coat(p, spec, mat_trench, bottom_z_factor=0.55, hem_rx=0.214, hem_ry=0.158, waist_rx=0.156, waist_ry=0.114, chest_rx=0.210, chest_ry=0.134, pleat_amp=0.036, chest_bulge=0.07, collar_mat=mat_lapel, collar_height=0.078, open_front_lapels=True))

    belt_pts = [Vector((cos(i / 16.0 * 2.0 * pi) * 0.164, sin(i / 16.0 * 2.0 * pi) * 0.120, 1.045 * s)) for i in range(16)]
    objs.append(build_tube_along_curve(f"{p}_belt", belt_pts, [(0.012, 0.022)] * 16, 6, mat_lapel, "pelvis", closed_loop=True))
    objs.append(build_uv_ellipsoid(f"{p}_bbuckle", (-0.010, -0.126, 1.045 * s), (0.024, 0.008, 0.024), mat_gold, "pelvis", segments=8, rings=5))
    objs.append(build_tube_along_curve(f"{p}_bsash", [Vector((-0.036, -0.124, 1.038 * s)), Vector((-0.056, -0.146, 0.905 * s)), Vector((-0.068, -0.152, 0.785 * s))], [(0.018, 0.006), (0.020, 0.006), (0.016, 0.004)], 5, mat_lapel, "coat_long", smooth_subdivs=2))

    for side in (-1.0, 1.0):
        objs.append(build_tube_along_curve(f"{p}_ep_{int(side)}", [Vector((side * 0.105, 0.004, 1.418 * s)), Vector((side * 0.190, 0.006, 1.392 * s))], [(0.020, 0.007), (0.018, 0.007)], 5, mat_lapel, "body_torso"))

    sc_pts = [Vector((-0.068, -0.048, 1.430 * s)), Vector((-0.072, 0.062, 1.435 * s)), Vector((0.0, 0.088, 1.435 * s)), Vector((0.072, 0.062, 1.435 * s)), Vector((0.068, -0.048, 1.430 * s)), Vector((0.012, -0.095, 1.385 * s)), Vector((-0.012, -0.124, 1.255 * s)), Vector((-0.008, -0.122, 1.135 * s))]
    objs.append(build_tube_along_curve(f"{p}_scarf", sc_pts, [(0.024, 0.016), (0.024, 0.016), (0.024, 0.016), (0.024, 0.016), (0.024, 0.016), (0.032, 0.014), (0.038, 0.012), (0.030, 0.010)], 6, mat_scarf, "body_torso", smooth_subdivs=2))

    objs.extend(build_sleeves_and_hands(p, spec, mat_trench, mat_lapel, mat_skin, sleeve_width=1.00, grip_right=True))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_L", 1.0, spec["hip_w"], mat_sole, mat_boot, boot=True))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_R", -1.0, spec["hip_w"], mat_sole, mat_boot, boot=True))

    hc = spec["head_center"]
    hs = 1.00
    objs.extend(build_sculpted_head(p, hc, hs, mat_skin, mat_eye, mat_sclera, mat_catch, mat_hair, mat_lip, face_style="sharp"))
    objs.extend(build_hair_style(p, "critic_sweep", hc, hs, mat_hair))

    # Gold round wire spectacles
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        rim_pts = [hc + Vector((side * 0.036 * hs + cos(i / 14.0 * 2.0 * pi) * 0.022 * hs, -0.106 * hs, 0.009 * hs + sin(i / 14.0 * 2.0 * pi) * 0.020 * hs)) for i in range(14)]
        objs.append(build_tube_along_curve(f"{p}_spec_{sname}", rim_pts, [(0.0022, 0.0022)] * 14, 5, mat_gold, "head_rigid", closed_loop=True))
        objs.append(build_tube_along_curve(f"{p}_specarm_{sname}", [hc + Vector((side * 0.058 * hs, -0.105 * hs, 0.010 * hs)), hc + Vector((side * 0.088 * hs, -0.020 * hs, 0.014 * hs)), hc + Vector((side * 0.090 * hs, 0.026 * hs, 0.006 * hs))], [(0.0018, 0.0018)] * 3, 5, mat_gold, "head_rigid"))
    objs.append(build_tube_along_curve(f"{p}_specbridge", [hc + Vector((-0.014 * hs, -0.107 * hs, 0.011 * hs)), hc + Vector((0.0, -0.112 * hs, 0.014 * hs)), hc + Vector((0.014 * hs, -0.107 * hs, 0.011 * hs))], [(0.0020, 0.0020)] * 3, 5, mat_gold, "head_rigid"))

    # Sculpted DSLR camera pointing straight along forearm/lens forward during TakePhoto
    wr = spec["wrist_r"]
    cam_c = wr + Vector((0.032, -0.068, -0.038))
    objs.append(build_lofted_mesh(f"{p}_dslr_body", [{"pos": (cam_c.x, cam_c.y, cam_c.z - 0.038), "rx": 0.068, "ry": 0.038, "fn": lambda th: (1.05, 1.0 + 0.12 * max(0.0, -cos(th)))}, {"pos": (cam_c.x, cam_c.y, cam_c.z + 0.032), "rx": 0.066, "ry": 0.036}, {"pos": (cam_c.x, cam_c.y, cam_c.z + 0.052), "rx": 0.032, "ry": 0.028}], 10, mat_cam, "hand_right_prop", cap_bottom=True, cap_top=True, subsurf_levels=0))
    objs.append(build_lofted_mesh(f"{p}_dslr_lens", [{"pos": (cam_c.x, cam_c.y - 0.032, cam_c.z - 0.004), "rx": 0.034, "ry": 0.034, "tilt": (pi / 2.0, 0.0, 0.0)}, {"pos": (cam_c.x, cam_c.y - 0.082, cam_c.z - 0.004), "rx": 0.036, "ry": 0.036, "tilt": (pi / 2.0, 0.0, 0.0)}, {"pos": (cam_c.x, cam_c.y - 0.128, cam_c.z - 0.004), "rx": 0.032, "ry": 0.032, "tilt": (pi / 2.0, 0.0, 0.0)}, {"pos": (cam_c.x, cam_c.y - 0.140, cam_c.z - 0.004), "rx": 0.035, "ry": 0.035, "tilt": (pi / 2.0, 0.0, 0.0)}], 12, mat_cam, "hand_right_prop", cap_bottom=False, cap_top=True, subsurf_levels=0))
    objs.append(build_lofted_mesh(f"{p}_dslr_ring", [{"pos": (cam_c.x, cam_c.y - 0.118, cam_c.z - 0.004), "rx": 0.0345, "ry": 0.0345, "tilt": (pi / 2.0, 0.0, 0.0)}, {"pos": (cam_c.x, cam_c.y - 0.124, cam_c.z - 0.004), "rx": 0.0345, "ry": 0.0345, "tilt": (pi / 2.0, 0.0, 0.0)}], 12, mat_gold, "hand_right_prop", cap_bottom=False, cap_top=False, subsurf_levels=0))
    objs.append(build_uv_ellipsoid(f"{p}_dslr_glass", (cam_c.x, cam_c.y - 0.141, cam_c.z - 0.004), (0.027, 0.010, 0.027), mat_lens, "hand_right_prop", segments=10, rings=6))
    return objs, spec


def build_courier() -> Tuple[List[bpy.types.Object], dict]:
    p = "courier"
    spec = build_body_skeleton_spec(height_scale=0.985, shoulder_w=0.200, hip_w=0.098, torso_bulk=1.03)
    s = spec["scale"]
    objs: List[bpy.types.Object] = []

    mat_skin = make_pbr_mat(f"{p}_skin", "#dcb08a", roughness=0.56, pattern="skin", seed=601)
    mat_parka = make_pbr_mat(f"{p}_parka", "#e0871b", roughness=0.50, pattern="nylon", seed=602)
    mat_dark = make_pbr_mat(f"{p}_trim", "#232832", roughness=0.68, pattern="nylon", seed=603)
    mat_refl = make_pbr_mat(f"{p}_reflect", "#dce6f0", roughness=0.28, metallic=0.25, emission_hex="#cbd5e1", emission_strength=0.22)
    mat_pants = make_pbr_mat(f"{p}_pants", "#222630", roughness=0.80, pattern="cotton", seed=604)
    mat_hair = make_pbr_mat(f"{p}_hair", "#261b15", roughness=0.62, pattern="hair", seed=605)
    mat_eye = make_pbr_mat(f"{p}_eye", "#1a1310", roughness=0.06, specular=0.85, coat_weight=1.0)
    mat_sclera = make_pbr_mat(f"{p}_sclera", "#f0ebe3", roughness=0.18, specular=0.45)
    mat_catch = make_pbr_mat(f"{p}_catch", "#ffffff", roughness=0.05, emission_hex="#ffffff", emission_strength=1.5)
    mat_lip = make_pbr_mat(f"{p}_lip", "#b06e5f", roughness=0.72, specular=0.18)
    mat_helm = make_pbr_mat(f"{p}_helmet", "#ebe3d5", roughness=0.24, specular=0.72, coat_weight=0.85)
    mat_visor = make_pbr_mat(f"{p}_visor", "#1c2633", roughness=0.14, metallic=0.20, specular=0.92, coat_weight=1.0, alpha=0.78)
    mat_strap = make_pbr_mat(f"{p}_strap", "#473022", roughness=0.38, pattern="leather", seed=606)
    mat_boot = make_pbr_mat(f"{p}_boot", "#212328", roughness=0.34, pattern="leather", seed=607)
    mat_sole = make_pbr_mat(f"{p}_sole", "#34373e", roughness=0.75)

    objs.extend(build_base_neck_and_trousers(p, spec, mat_skin, mat_pants, belt_mat=mat_dark, pant_width=1.02))
    objs.extend(build_torso_coat(p, spec, mat_parka, bottom_z_factor=0.88, hem_rx=0.182, hem_ry=0.132, waist_rx=0.170, waist_ry=0.124, chest_rx=0.212, chest_ry=0.138, pleat_amp=0.018, collar_mat=mat_dark, collar_height=0.052))

    for rz, rx, ry in ((1.225, 0.198, 0.138), (1.035, 0.176, 0.128)):
        objs.append(build_lofted_mesh(f"{p}_rband_{int(rz*100)}", [{"pos": (0.0, 0.0, (rz - 0.018) * s), "rx": rx * 1.04, "ry": ry * 1.05}, {"pos": (0.0, 0.0, (rz + 0.018) * s), "rx": rx * 1.04, "ry": ry * 1.05}], 14, mat_refl, "body_torso", cap_bottom=False, cap_top=False, subsurf_levels=0))
    objs.append(build_tube_along_curve(f"{p}_zip", [Vector((0.0, -0.118, 1.415 * s)), Vector((0.0, -0.145, 1.225 * s)), Vector((0.0, -0.134, 0.885 * s))], [(0.012, 0.007)] * 3, 5, mat_dark, "body_torso"))

    objs.extend(build_sleeves_and_hands(p, spec, mat_parka, mat_dark, mat_skin, sleeve_width=1.06, stripe_mat=mat_refl))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_L", 1.0, spec["hip_w"], mat_sole, mat_boot, accent_mat=mat_refl, boot=True))
    objs.extend(build_sneaker_or_boot(f"{p}_boot_R", -1.0, spec["hip_w"], mat_sole, mat_boot, accent_mat=mat_refl, boot=True))

    hc = spec["head_center"]
    hs = 0.99
    objs.extend(build_sculpted_head(p, hc, hs, mat_skin, mat_eye, mat_sclera, mat_catch, mat_hair, mat_lip, face_style="sturdy"))
    objs.extend(build_hair_style(p, "under_helmet", hc, hs, mat_hair))

    # Smooth open-face vintage scooter helmet
    bm_h = bmesh.new()
    bmesh.ops.create_uvsphere(bm_h, u_segments=14, v_segments=10, radius=1.0)
    keep_del = []
    for v in bm_h.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        if (ny < -0.34 and nz < 0.34 and abs(nx) < 0.72) or nz < -0.44:
            keep_del.append(v)
        else:
            v.co = hc + Vector((nx * 0.128 * hs, ny * 0.144 * hs + 0.016 * hs, nz * 0.142 * hs + 0.022 * hs))
    bmesh.ops.delete(bm_h, geom=keep_del, context="VERTS")
    helm_obj = finalize_mesh_obj(f"{p}_helmet", bm_h, mat_helm, "head_rigid", subsurf_levels=1)
    sol = helm_obj.modifiers.new("Solid", "SOLIDIFY")
    sol.thickness = 0.012
    bpy.ops.object.select_all(action="DESELECT")
    helm_obj.select_set(True)
    bpy.context.view_layer.objects.active = helm_obj
    bpy.ops.object.modifier_apply(modifier=sol.name)
    objs.append(helm_obj)

    st_pts = [hc + Vector((0.0, -0.098 * hs, 0.105 * hs)), hc + Vector((0.0, -0.025 * hs, 0.165 * hs)), hc + Vector((0.0, 0.075 * hs, 0.155 * hs)), hc + Vector((0.0, 0.152 * hs, 0.088 * hs)), hc + Vector((0.0, 0.152 * hs, -0.012 * hs))]
    objs.append(build_tube_along_curve(f"{p}_hstripe", st_pts, [(0.018, 0.005)] * len(st_pts), 6, mat_dark, "head_rigid", smooth_subdivs=2))

    objs.append(build_thick_shell_arc(f"{p}_visor", [{"pos": tuple(hc + Vector((0.0, 0.004 * hs, 0.016 * hs))), "rx": 0.122 * hs, "ry": 0.126 * hs}, {"pos": tuple(hc + Vector((0.0, 0.008 * hs, 0.068 * hs))), "rx": 0.120 * hs, "ry": 0.124 * hs}], 12, 0.005, -pi * 0.88, -pi * 0.12, mat_visor, "head_rigid", subsurf_levels=0))

    cs_pts = [hc + Vector((-0.114 * hs, -0.010 * hs, -0.012 * hs)), hc + Vector((-0.076 * hs, -0.048 * hs, -0.090 * hs)), hc + Vector((0.0, -0.056 * hs, -0.108 * hs)), hc + Vector((0.076 * hs, -0.048 * hs, -0.090 * hs)), hc + Vector((0.114 * hs, -0.010 * hs, -0.012 * hs))]
    objs.append(build_tube_along_curve(f"{p}_chinstrap", cs_pts, [(0.008, 0.005)] * 5, 5, mat_strap, "head_rigid", smooth_subdivs=2))
    for side in (-1.0, 1.0):
        objs.append(build_uv_ellipsoid(f"{p}_rivet_{int(side)}", (hc.x + side * 0.126 * hs, hc.y - 0.008 * hs, hc.z + 0.042 * hs), (0.007, 0.012, 0.012), mat_dark, "head_rigid", segments=8, rings=5))

    return objs, spec


# ---------------------------------------------------------------------------
# Mixamo-Named Armature & Smooth Capsule-Segment Weighting
# ---------------------------------------------------------------------------

def _align_bone_x_to_world_x(eb: bpy.types.EditBone) -> None:
    y_axis = (eb.tail - eb.head).normalized()
    wx = Vector((1.0, 0.0, 0.0))
    proj_x = wx - y_axis * y_axis.dot(wx)
    if proj_x.length < 1e-4:
        eb.roll = 0.0
        return
    proj_x.normalize()
    eb.align_roll(proj_x.cross(y_axis).normalized())


def create_mixamo_armature(name: str, spec: dict) -> bpy.types.Object:
    arm_data = bpy.data.armatures.new(f"{name}_ArmatureData")
    arm_obj = bpy.data.objects.new(f"{name}_Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    ebones = arm_data.edit_bones

    def mk(bname: str, head: Vector, tail: Vector, parent: Optional[bpy.types.EditBone], connected: bool = False) -> bpy.types.EditBone:
        b = ebones.new(bname)
        b.head = head.copy()
        b.tail = tail.copy()
        if parent is not None:
            b.parent = parent
            b.use_connect = connected
        _align_bone_x_to_world_x(b)
        return b

    hips = mk("mixamorigHips", spec["hips"], spec["spine"], None, False)
    spine = mk("mixamorigSpine", spec["spine"], spec["spine1"], hips, True)
    spine1 = mk("mixamorigSpine1", spec["spine1"], spec["neck"], spine, True)
    neck = mk("mixamorigNeck", spec["neck"], spec["head"], spine1, True)
    mk("mixamorigHead", spec["head"], spec["head_top"], neck, True)

    l_arm = mk("mixamorigLeftArm", spec["shoulder_l"], spec["elbow_l"], spine1, False)
    mk("mixamorigLeftForeArm", spec["elbow_l"], spec["wrist_l"] + Vector((0.02, -0.02, -0.10)), l_arm, True)

    r_arm = mk("mixamorigRightArm", spec["shoulder_r"], spec["elbow_r"], spine1, False)
    mk("mixamorigRightForeArm", spec["elbow_r"], spec["wrist_r"] + Vector((-0.02, -0.02, -0.10)), r_arm, True)

    l_up = mk("mixamorigLeftUpLeg", spec["hip_l"], spec["knee_l"], hips, False)
    mk("mixamorigLeftLeg", spec["knee_l"], spec["ankle_l"] + Vector((0.0, 0.0, -0.08)), l_up, True)

    r_up = mk("mixamorigRightUpLeg", spec["hip_r"], spec["knee_r"], hips, False)
    mk("mixamorigRightLeg", spec["knee_r"], spec["ankle_r"] + Vector((0.0, 0.0, -0.08)), r_up, True)

    bpy.ops.object.mode_set(mode="OBJECT")
    for b in arm_obj.data.bones:
        x_ax = b.matrix_local.to_3x3() @ Vector((1.0, 0.0, 0.0))
        if x_ax.x < 0.85:
            print(f"[WARN] Bone {b.name} local +X misaligned: {tuple(round(c, 3) for c in x_ax)}")
    return arm_obj


def _normalize_top4(wdict: Dict[str, float]) -> List[Tuple[str, float]]:
    items = [(k, v) for k, v in wdict.items() if v > 1e-4]
    if not items:
        return [("mixamorigHips", 1.0)]
    items.sort(key=lambda kv: kv[1], reverse=True)
    items = items[:4]
    total = sum(v for _, v in items)
    return [(k, v / total) for k, v in items]


def _compute_weights(zone: str, co: Vector, spec: dict) -> List[Tuple[str, float]]:
    z, x, s = co.z, co.x, spec["scale"]
    if zone == "head_rigid":
        return [("mixamorigHead", 1.0)]
    if zone == "hand_right_prop":
        return [("mixamorigRightForeArm", 1.0)]
    if zone == "neck_blend":
        t_head = smoothstep(1.445 * s, 1.525 * s, z)
        t_sp1 = 1.0 - smoothstep(1.375 * s, 1.445 * s, z)
        return _normalize_top4({"mixamorigSpine1": t_sp1 * 0.75, "mixamorigNeck": (1.0 - t_head) * (1.0 - t_sp1 * 0.75), "mixamorigHead": t_head})
    if zone == "body_torso":
        t_sp = smoothstep(0.960 * s, 1.060 * s, z)
        t_sp1 = smoothstep(1.095 * s, 1.225 * s, z)
        t_nk = smoothstep(1.390 * s, 1.455 * s, z)
        return _normalize_top4({"mixamorigHips": 1.0 - t_sp, "mixamorigSpine": t_sp * (1.0 - t_sp1), "mixamorigSpine1": t_sp1 * (1.0 - t_nk), "mixamorigNeck": t_nk})
    if zone == "pelvis":
        t_sp = smoothstep(0.945 * s, 1.040 * s, z)
        side_t = smoothstep(0.025, 0.115, abs(x)) * (1.0 - smoothstep(0.790 * s, 0.900 * s, z))
        leg_b = "mixamorigLeftUpLeg" if x >= 0 else "mixamorigRightUpLeg"
        return _normalize_top4({"mixamorigHips": (1.0 - t_sp) * (1.0 - side_t * 0.5), "mixamorigSpine": t_sp, leg_b: side_t * 0.5})
    if zone == "coat_long":
        t_leg = 1.0 - smoothstep(0.560 * s, 0.910 * s, z)
        t_sp = smoothstep(0.960 * s, 1.090 * s, z)
        w_l = smoothstep(-0.075, 0.075, x)
        pull = t_leg * 0.90
        return _normalize_top4({"mixamorigSpine": t_sp, "mixamorigHips": (1.0 - t_sp) * (1.0 - pull), "mixamorigLeftUpLeg": (1.0 - t_sp) * pull * w_l, "mixamorigRightUpLeg": (1.0 - t_sp) * pull * (1.0 - w_l)})
    if zone in ("arm_left", "arm_right"):
        is_l = zone == "arm_left"
        sh = spec["shoulder_l"] if is_l else spec["shoulder_r"]
        el = spec["elbow_l"] if is_l else spec["elbow_r"]
        wr = spec["wrist_l"] if is_l else spec["wrist_r"]
        b_arm = "mixamorigLeftArm" if is_l else "mixamorigRightArm"
        b_fore = "mixamorigLeftForeArm" if is_l else "mixamorigRightForeArm"
        v_up = el - sh
        t_sh = clamp((co - sh).dot(v_up.normalized()) / max(0.01, v_up.length), -0.4, 1.4)
        w_spine1 = 1.0 - smoothstep(-0.22, 0.26, t_sh)
        w_fore = smoothstep(-0.042, 0.048, (co - el).dot((wr - el).normalized()))
        return _normalize_top4({"mixamorigSpine1": w_spine1, b_arm: (1.0 - w_spine1) * (1.0 - w_fore), b_fore: (1.0 - w_spine1) * w_fore})
    if zone in ("leg_left", "leg_right"):
        is_l = zone == "leg_left"
        b_up = "mixamorigLeftUpLeg" if is_l else "mixamorigRightUpLeg"
        b_leg = "mixamorigLeftLeg" if is_l else "mixamorigRightLeg"
        t_hip = 1.0 - smoothstep(0.775 * s, 0.895 * s, z)
        knee_z = spec["knee_l"].z
        t_shin = 1.0 - smoothstep(knee_z - 0.055, knee_z + 0.055, z)
        w_hips = (1.0 - t_hip) * 0.45 if z > 0.815 * s else 0.0
        return _normalize_top4({"mixamorigHips": w_hips, b_up: (1.0 - w_hips) * (1.0 - t_shin), b_leg: (1.0 - w_hips) * t_shin})
    return [("mixamorigHips", 1.0)]


def weight_and_join_character(char_name: str, objs: List[bpy.types.Object], arm_obj: bpy.types.Object, spec: dict) -> bpy.types.Object:
    for obj in objs:
        zone = str(obj.get("rig_zone", "body_torso"))
        vgroups = {bn: obj.vertex_groups.new(name=bn) for bn in MIXAMO_BONES}
        for v in obj.data.vertices:
            for bn, wt in _compute_weights(zone, obj.matrix_world @ v.co, spec):
                vgroups[bn].add([v.index], wt, "REPLACE")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    merged.name = f"{char_name}_Mesh"
    merged.data.name = f"{char_name}_MeshData"

    min_z = min((merged.matrix_world @ v.co).z for v in merged.data.vertices)
    if abs(min_z) > 1e-4:
        for v in merged.data.vertices:
            v.co.z -= min_z
        merged.data.update()

    merged.parent = arm_obj
    mod = merged.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True
    return merged


# ---------------------------------------------------------------------------
# 6 Looping Animations (Verified Mixamo Local Axes)
# ---------------------------------------------------------------------------

def _set_pose_key(pb_map, frame: int, loc_hips=None, rots=None) -> None:
    if loc_hips is not None:
        h = pb_map["mixamorigHips"]
        h.location = Vector(loc_hips)
        h.keyframe_insert(data_path="location", frame=frame)
    if rots:
        for bname, euler in rots.items():
            pb = pb_map[bname]
            pb.rotation_euler = Euler(euler, "XYZ")
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def _reset_pose(pb_map) -> None:
    for pb in pb_map.values():
        pb.rotation_mode = "XYZ"
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
        pb.scale = Vector((1.0, 1.0, 1.0))


def _make_action_and_nla(arm_obj: bpy.types.Object, clip_name: str, end_frame: int, keyframes_fn) -> None:
    action = bpy.data.actions.new(name=clip_name)
    action.use_fake_user = True
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
    pb_map = {pb.name: pb for pb in arm_obj.pose.bones}
    _reset_pose(pb_map)
    keyframes_fn(pb_map)
    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 0, action)
    strip.name = clip_name
    strip.frame_start = 0
    strip.frame_end = end_frame
    arm_obj.animation_data.action = None


def author_all_animations(arm_obj: bpy.types.Object) -> None:
    bpy.context.scene.render.fps = 30

    def k_idle(pb):
        for f, dy, sp1x, sp1y, ax, ad, hd in [
            (0,  0.000, 0.020,  0.00, -0.04, 0.16,  0.02),
            (36, -0.009, 0.050, 0.03, -0.08, 0.18, -0.01),
            (72, 0.000, 0.020,  0.00, -0.04, 0.16,  0.02),
        ]:
            _set_pose_key(pb, f, loc_hips=(0.0, dy, 0.0), rots={
                "mixamorigHips": (0.0, 0.015 * (1.0 if f == 36 else -1.0), 0.0),
                "mixamorigSpine1": (sp1x, sp1y, 0.0),
                "mixamorigLeftArm": (ax, 0.0, ad),
                "mixamorigLeftForeArm": (-0.22, 0.0, 0.0),
                "mixamorigRightArm": (ax, 0.0, -ad),
                "mixamorigRightForeArm": (-0.22, 0.0, 0.0),
                "mixamorigLeftUpLeg": (-0.02, 0.0, 0.0),
                "mixamorigRightUpLeg": (-0.02, 0.0, 0.0),
                "mixamorigLeftLeg": (0.04, 0.0, 0.0),
                "mixamorigRightLeg": (0.04, 0.0, 0.0),
                "mixamorigHead": (hd, -sp1y * 0.6, 0.0),
            })

    def k_walk(pb):
        for f, dy, hy, lup, ll, rup, rl, la, lf, ra, rf, sp1y in [
            (0,  -0.016,  0.09, -0.46, 0.10,  0.42, 0.16,  0.38, -0.22, -0.42, -0.40, -0.08),
            (7,  -0.036,  0.04, -0.14, 0.24,  0.18, 0.72,  0.12, -0.20, -0.14, -0.30, -0.04),
            (15, -0.016, -0.09,  0.42, 0.16, -0.46, 0.10, -0.42, -0.40,  0.38, -0.22,  0.08),
            (22, -0.036, -0.04,  0.18, 0.72, -0.14, 0.24, -0.14, -0.30,  0.12, -0.20,  0.04),
            (30, -0.016,  0.09, -0.46, 0.10,  0.42, 0.16,  0.38, -0.22, -0.42, -0.40, -0.08),
        ]:
            _set_pose_key(pb, f, loc_hips=(0.0, dy, 0.0), rots={
                "mixamorigHips": (0.04, hy, 0.0),
                "mixamorigSpine": (0.04, -hy * 0.45, 0.0),
                "mixamorigSpine1": (0.05, sp1y, 0.0),
                "mixamorigHead": (-0.06, -sp1y * 0.35, 0.0),
                "mixamorigLeftUpLeg": (lup, 0.0, 0.02),
                "mixamorigLeftLeg": (ll, 0.0, 0.0),
                "mixamorigRightUpLeg": (rup, 0.0, -0.02),
                "mixamorigRightLeg": (rl, 0.0, 0.0),
                "mixamorigLeftArm": (la, 0.0, 0.18),
                "mixamorigLeftForeArm": (lf, 0.0, 0.0),
                "mixamorigRightArm": (ra, 0.0, -0.18),
                "mixamorigRightForeArm": (rf, 0.0, 0.0),
            })

    def k_sit_eat(pb):
        for f, dy, sp1x, ra_x, ra_z, rf_x, hd_x in [
            (0,  -0.340, 0.18, -0.68, -0.06, -0.68,  0.14),
            (12, -0.348, 0.27, -1.24,  0.16, -1.18,  0.22),
            (24, -0.340, 0.16, -0.62, -0.06, -0.62,  0.10),
            (36, -0.348, 0.27, -1.24,  0.16, -1.18,  0.22),
            (48, -0.340, 0.18, -0.68, -0.06, -0.68,  0.14),
        ]:
            _set_pose_key(pb, f, loc_hips=(0.0, dy, 0.0), rots={
                "mixamorigHips": (0.0, 0.0, 0.0),
                "mixamorigSpine": (0.06, 0.0, 0.0),
                "mixamorigSpine1": (sp1x, 0.0, 0.0),
                "mixamorigHead": (hd_x, 0.0, 0.0),
                "mixamorigLeftUpLeg": (-1.36, 0.0, -0.08),
                "mixamorigRightUpLeg": (-1.36, 0.0, 0.08),
                "mixamorigLeftLeg": (1.40, 0.0, 0.0),
                "mixamorigRightLeg": (1.40, 0.0, 0.0),
                "mixamorigLeftArm": (-0.70, 0.0, 0.12),
                "mixamorigLeftForeArm": (-0.76, 0.0, -0.22),
                "mixamorigRightArm": (ra_x, 0.0, ra_z),
                "mixamorigRightForeArm": (rf_x, 0.0, 0.24),
            })

    def k_cook_wok_toss(pb):
        for f, dy, ul, kn, sp1x, sp1y, la_x, lf_x, ra_x, rf_x, hd_x in [
            (0,  -0.055, -0.28, 0.50, 0.16, -0.08, -0.78, -0.78, -0.72, -0.70, 0.18),
            (9,  -0.090, -0.38, 0.68, 0.24,  0.06, -0.52, -0.55, -0.45, -0.42, 0.22),
            (18, -0.025, -0.18, 0.34, 0.02,  0.14, -1.24, -1.10, -1.32, -1.16, 0.04),
            (27, -0.065, -0.30, 0.54, 0.14, -0.04, -0.82, -0.80, -0.88, -0.82, 0.15),
            (36, -0.055, -0.28, 0.50, 0.16, -0.08, -0.78, -0.78, -0.72, -0.70, 0.18),
        ]:
            _set_pose_key(pb, f, loc_hips=(0.0, dy, 0.0), rots={
                "mixamorigHips": (0.04, sp1y * 0.4, 0.0),
                "mixamorigSpine": (0.08, -sp1y * 0.3, 0.0),
                "mixamorigSpine1": (sp1x, sp1y, 0.0),
                "mixamorigHead": (hd_x, -sp1y * 0.5, 0.0),
                "mixamorigLeftUpLeg": (ul, 0.0, -0.06),
                "mixamorigRightUpLeg": (ul, 0.0, 0.06),
                "mixamorigLeftLeg": (kn, 0.0, 0.0),
                "mixamorigRightLeg": (kn, 0.0, 0.0),
                "mixamorigLeftArm": (la_x, 0.0, 0.08),
                "mixamorigLeftForeArm": (lf_x, 0.0, -0.22),
                "mixamorigRightArm": (ra_x, 0.0, -0.08),
                "mixamorigRightForeArm": (rf_x, 0.0, 0.22),
            })

    def k_react_cheer(pb):
        for f, dy, ul, kn, ax, fx, sp1x, hd_x, hdy in [
            (0,  -0.025, -0.16, 0.30, -2.42, -0.35, -0.06, -0.10, -0.08),
            (10,  0.105, -0.05, 0.14, -2.68, -0.18, -0.12, -0.18,  0.00),
            (21, -0.030, -0.18, 0.34, -2.28, -0.58,  0.02, -0.04,  0.10),
            (31,  0.095, -0.05, 0.14, -2.65, -0.22, -0.10, -0.16,  0.00),
            (42, -0.025, -0.16, 0.30, -2.42, -0.35, -0.06, -0.10, -0.08),
        ]:
            _set_pose_key(pb, f, loc_hips=(0.0, dy, 0.0), rots={
                "mixamorigHips": (0.0, 0.0, 0.0),
                "mixamorigSpine1": (sp1x, hdy * 0.5, 0.0),
                "mixamorigHead": (hd_x, hdy, 0.0),
                "mixamorigLeftUpLeg": (ul, 0.0, -0.04),
                "mixamorigRightUpLeg": (ul, 0.0, 0.04),
                "mixamorigLeftLeg": (kn, 0.0, 0.0),
                "mixamorigRightLeg": (kn, 0.0, 0.0),
                "mixamorigLeftArm": (ax, 0.0, 0.58),
                "mixamorigLeftForeArm": (fx, 0.0, 0.0),
                "mixamorigRightArm": (ax, 0.0, -0.58),
                "mixamorigRightForeArm": (fx, 0.0, 0.0),
            })

    def k_take_photo(pb):
        for f, dy, sp1x, ra_x, rf_x, la_x, lf_x, hd_x, hd_z in [
            (0,  -0.028, 0.08, -0.62, -0.58, -0.58, -0.55, 0.06,  0.00),
            (14, -0.040, 0.14, -1.28, -1.22, -1.16, -1.12, 0.10, -0.08),
            (28, -0.042, 0.16, -1.32, -1.26, -1.20, -1.16, 0.12, -0.10),
            (32, -0.040, 0.12, -1.27, -1.24, -1.17, -1.14, 0.08, -0.09),
            (42, -0.038, 0.14, -1.28, -1.22, -1.16, -1.12, 0.10, -0.08),
            (54, -0.028, 0.08, -0.62, -0.58, -0.58, -0.55, 0.06,  0.00),
        ]:
            _set_pose_key(pb, f, loc_hips=(0.0, dy, 0.0), rots={
                "mixamorigHips": (0.02, 0.05, 0.0),
                "mixamorigSpine1": (sp1x, -0.05, 0.0),
                "mixamorigHead": (hd_x, -0.04, hd_z),
                "mixamorigLeftUpLeg": (-0.12, 0.0, -0.04),
                "mixamorigRightUpLeg": (-0.14, 0.0, 0.04),
                "mixamorigLeftLeg": (0.24, 0.0, 0.0),
                "mixamorigRightLeg": (0.28, 0.0, 0.0),
                "mixamorigRightArm": (ra_x, 0.0, 0.18),
                "mixamorigRightForeArm": (rf_x, 0.0, 0.34),
                "mixamorigLeftArm": (la_x, 0.0, -0.16),
                "mixamorigLeftForeArm": (lf_x, 0.0, -0.34),
            })

    _make_action_and_nla(arm_obj, "Idle", 72, k_idle)
    _make_action_and_nla(arm_obj, "Walk", 30, k_walk)
    _make_action_and_nla(arm_obj, "Sit_Eat", 48, k_sit_eat)
    _make_action_and_nla(arm_obj, "Cook_WokToss", 36, k_cook_wok_toss)
    _make_action_and_nla(arm_obj, "React_Cheer", 42, k_react_cheer)
    _make_action_and_nla(arm_obj, "TakePhoto", 54, k_take_photo)
    _reset_pose({pb.name: pb for pb in arm_obj.pose.bones})


# ---------------------------------------------------------------------------
# Verification & GLB Export
# ---------------------------------------------------------------------------

def print_char_stats(char_name: str, mesh_obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    verts = mesh_obj.data.vertices
    zs = [(mesh_obj.matrix_world @ v.co).z for v in verts]
    tris = sum(max(1, len(p.vertices) - 2) for p in mesh_obj.data.polygons)
    print(f"[BUILD] {char_name}: verts={len(verts)} tris={tris} mats={len(mesh_obj.data.materials)} bones={len(arm_obj.data.bones)} z=[{min(zs):.3f}, {max(zs):.3f}] (h={max(zs)-min(zs):.3f}m)")


def verify_pose_axes(arm_obj: bpy.types.Object) -> None:
    pb_l_up = arm_obj.pose.bones["mixamorigLeftUpLeg"]
    pb_l_leg = arm_obj.pose.bones["mixamorigLeftLeg"]
    pb_hips = arm_obj.pose.bones["mixamorigHips"]

    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = (tr.name != "Walk")
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    assert (arm_obj.matrix_world @ pb_l_up.tail).y < -0.10, "Walk thigh did not swing forward"

    bpy.context.scene.frame_set(22)
    bpy.context.view_layer.update()
    assert (arm_obj.matrix_world @ pb_l_leg.tail).y > (arm_obj.matrix_world @ pb_l_up.tail).y + 0.12, "Walk knee did not bend backward"

    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = (tr.name != "Sit_Eat")
    bpy.context.scene.frame_set(12)
    bpy.context.view_layer.update()
    assert 0.50 <= (arm_obj.matrix_world @ pb_hips.head).z <= 0.65, "Sit_Eat hip height out of range"
    assert (arm_obj.matrix_world @ pb_l_up.tail).y < -0.25, "Sit_Eat thigh did not pitch forward"

    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = (tr.name != "React_Cheer")
    bpy.context.scene.frame_set(10)
    bpy.context.view_layer.update()
    pb_la = arm_obj.pose.bones["mixamorigLeftArm"]
    pb_ra = arm_obj.pose.bones["mixamorigRightArm"]
    assert (arm_obj.matrix_world @ pb_la.tail).x > (arm_obj.matrix_world @ pb_la.head).x + 0.04, "React_Cheer LeftArm did not open outward in V-pose"
    assert (arm_obj.matrix_world @ pb_ra.tail).x < (arm_obj.matrix_world @ pb_ra.head).x - 0.04, "React_Cheer RightArm did not open outward in V-pose"

    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = False
    _reset_pose({pb.name: pb for pb in arm_obj.pose.bones})
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()


def export_character_glb(char_name: str, arm_obj: bpy.types.Object, mesh_obj: bpy.types.Object) -> str:
    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, f"{char_name}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_nla_strips=True,
        export_skins=True,
        export_materials="EXPORT",
        export_apply=False,
        export_def_bones=False,
        export_texcoords=True,
        export_normals=True,
        export_force_sampling=True,
    )
    return out_path


# ---------------------------------------------------------------------------
# EEVEE PBR Studio Contact-Sheet Renderer (--preview)
# ---------------------------------------------------------------------------

def _aim_camera(cam: bpy.types.Object, target: Tuple[float, float, float]) -> None:
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _setup_preview_lights() -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.25
    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.09, 0.11, 0.16, 1.0)
        bg.inputs["Strength"].default_value = 0.9
    scene.world = world

    # Warm front-key light (lantern side!)
    k = bpy.data.lights.new("Key", type="AREA")
    k.energy = 110.0
    k.size = 3.2
    k.color = (1.0, 0.94, 0.85)
    ko = bpy.data.objects.new("Key", k)
    bpy.context.collection.objects.link(ko)
    ko.location = (-2.6, -4.6, 3.2)
    _aim_camera(ko, (0.0, 0.0, 1.0))

    # Cool rim light (neon alley side!)
    r = bpy.data.lights.new("Rim", type="AREA")
    r.energy = 90.0
    r.size = 3.4
    r.color = (0.72, 0.86, 1.0)
    ro = bpy.data.objects.new("Rim", r)
    bpy.context.collection.objects.link(ro)
    ro.location = (2.8, 3.8, 2.8)
    _aim_camera(ro, (0.0, 0.0, 1.1))

    # Soft fill
    fl = bpy.data.lights.new("Fill", type="AREA")
    fl.energy = 45.0
    fl.size = 4.0
    fl.color = (0.90, 0.92, 1.0)
    flo = bpy.data.objects.new("Fill", fl)
    bpy.context.collection.objects.link(flo)
    flo.location = (3.4, -4.2, 1.8)
    _aim_camera(flo, (0.0, 0.0, 1.0))


def render_lineup_preview(characters: List[Tuple[str, Callable[[], Tuple[List[bpy.types.Object], dict]]]]) -> None:
    clear_scene()
    scene = bpy.context.scene
    _setup_preview_lights()
    scene.render.resolution_x = 1800
    scene.render.resolution_y = 820
    scene.render.resolution_percentage = 100

    # Ground plane
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=6.0)
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.04, 0.045, 0.06, 1.0)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
    gobj = finalize_mesh_obj("preview_ground", bm, gm, "none", 0)
    gobj.location.z = -0.002

    spacing = 0.92
    x0 = -spacing * (len(characters) - 1) * 0.5
    arms = []
    for idx, (cname, builder) in enumerate(characters):
        objs, spec = builder()
        arm = create_mixamo_armature(cname, spec)
        weight_and_join_character(cname, objs, arm, spec)
        author_all_animations(arm)
        arm.location.x = x0 + idx * spacing
        arm.rotation_euler.z = 0.25 if idx % 2 == 0 else -0.22
        # Mute all tracks first for pure Idle rest lineup
        for tr in arm.animation_data.nla_tracks:
            tr.mute = (tr.name != "Idle")
        arms.append((cname, arm))

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 50.0
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    # 1. Full 6-character front 3/4 Idle lineup (all 6 clearly inside frame!)
    scene.frame_set(0)
    cam.data.lens = 36.0
    cam.location = (0.0, -6.45, 1.12)
    _aim_camera(cam, (0.0, 0.0, 0.90))
    scene.render.filepath = os.path.join(SCRIPT_DIR, "_char_preview_front.png")
    bpy.ops.render.render(write_still=True)

    # 2. Close-up portraits across all 6 faces/hair/collars
    cam.data.lens = 42.0
    cam.location = (0.0, -6.15, 1.56)
    _aim_camera(cam, (0.0, 0.0, 1.50))
    scene.render.resolution_y = 520
    scene.render.filepath = os.path.join(SCRIPT_DIR, "_char_preview_close.png")
    bpy.ops.render.render(write_still=True)

    # 3. Animated pose showcase (each character showing its signature clip cleanly!)
    scene.render.resolution_y = 820
    pose_map = {
        "chef": ("Cook_WokToss", 18),
        "customer_a": ("Walk", 0),
        "customer_b": ("Sit_Eat", 12),
        "customer_c": ("React_Cheer", 10),
        "vip_critic": ("TakePhoto", 28),
        "courier": ("Sit_Eat", 12),
    }
    for cname, arm in arms:
        clip, _ = pose_map[cname]
        arm.rotation_euler.z = 0.72 if cname in ("chef", "customer_b", "vip_critic", "courier") else 0.30
        for tr in arm.animation_data.nla_tracks:
            tr.mute = (tr.name != clip)
    scene.frame_set(12)
    cam.data.lens = 35.0
    cam.location = (0.0, -6.55, 1.18)
    _aim_camera(cam, (0.0, 0.0, 0.92))
    scene.render.filepath = os.path.join(SCRIPT_DIR, "_char_preview_poses.png")
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------
# Main Entrypoint
# ---------------------------------------------------------------------------

def main() -> None:
    characters: List[Tuple[str, Callable[[], Tuple[List[bpy.types.Object], dict]]]] = [
        ("chef", build_chef),
        ("customer_a", build_customer_a),
        ("customer_b", build_customer_b),
        ("customer_c", build_customer_c),
        ("vip_critic", build_vip_critic),
        ("courier", build_courier),
    ]

    render_preview = "--preview" in sys.argv
    for cname, builder in characters:
        clear_scene()
        objs, spec = builder()
        arm_obj = create_mixamo_armature(cname, spec)
        mesh_obj = weight_and_join_character(cname, objs, arm_obj, spec)
        author_all_animations(arm_obj)
        verify_pose_axes(arm_obj)
        print_char_stats(cname, mesh_obj, arm_obj)
        out_path = export_character_glb(cname, arm_obj, mesh_obj)
        print(f"[EXPORT] {out_path} ({os.path.getsize(out_path) / 1024.0:.1f} KB)")

    if render_preview:
        render_lineup_preview(characters)


if __name__ == "__main__":
    main()
