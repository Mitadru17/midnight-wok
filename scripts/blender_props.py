"""
Midnight Wok — Headless Blender 4.0.2 Hero Prop Sculptor
Generates all 9 textured, grounded, architectural/hard-surface GLB props:
  - wok_stall.glb
  - drink_bar.glb
  - lantern_arch.glb
  - scooter_pad.glb
  - auto_mixer.glb
  - delivery_scooter.glb
  - midnight_van.glb
  - paper_lantern.glb
  - ramen_bowl.glb

Coordinate contract:
  - Blender space: +Z up, -Y forward (street-facing)
  - glTF export: export_yup=True  ==>  Three.js +Y up, +Z forward (street-facing)
  - Grounding: every prop's lowest vertex sits at Blender Z = 0.0 (Three.js y = 0.0)

Usage:
  blender --background --python scripts/blender_props.py
"""

import array
import math
import os
import tempfile
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_DIR = os.path.join(ROOT_DIR, "public", "assets", "textures", "custom")
OUT_DIR = os.path.join(ROOT_DIR, "public", "assets", "models", "props")
TEMP_TEX_DIR = os.path.join(tempfile.gettempdir(), "midnight_wok_packed_tex")

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TEMP_TEX_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Compact texture preparation (keeps embedded GLBs crisp AND well under 1.8MB)
# ---------------------------------------------------------------------------

def _save_jpeg_from_image(img, out_path, quality=86):
    scene = bpy.context.scene
    old_fmt = scene.render.image_settings.file_format
    old_qual = scene.render.image_settings.quality
    old_mode = scene.render.image_settings.color_mode
    old_view = scene.view_settings.view_transform
    old_look = scene.view_settings.look
    old_exp = scene.view_settings.exposure
    try:
        # Save linear/sRGB pixels accurately without Filmic/AgX tone distortion
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.0
        scene.render.image_settings.file_format = "JPEG"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.quality = quality
        img.save_render(filepath=out_path, scene=scene)
    finally:
        scene.render.image_settings.file_format = old_fmt
        scene.render.image_settings.quality = old_qual
        scene.render.image_settings.color_mode = old_mode
        scene.view_settings.view_transform = old_view
        scene.view_settings.look = old_look
        scene.view_settings.exposure = old_exp


def prepare_packed_textures():
    """Create crisp web-sized JPEG variants + vermilion-tinted lantern texture in temp dir."""
    paths = {}

    specs = [
        ("noren", "noren_indigo.png", "noren_indigo_opt.jpg", (1024, 512), 86, None),
        ("lantern", "lantern_washi.png", "lantern_washi_opt.jpg", (1024, 512), 84, None),
        ("lantern_red", "lantern_washi.png", "lantern_washi_red.jpg", (1024, 512), 84, (1.02, 0.36, 0.24)),
        ("ramen", "ramen_top_texture.png", "ramen_top_opt.jpg", (512, 512), 86, None),
    ]

    for key, src_name, dst_name, target_size, qual, tint in specs:
        src_path = os.path.join(TEX_DIR, src_name)
        dst_path = os.path.join(TEMP_TEX_DIR, dst_name)
        img = bpy.data.images.load(src_path, check_existing=False)
        img.colorspace_settings.name = "sRGB"
        w, h = img.size[0], img.size[1]
        if (w, h) != target_size:
            img.scale(target_size[0], target_size[1])
        if tint is not None:
            px = array.array("f", [0.0]) * (target_size[0] * target_size[1] * 4)
            img.pixels.foreach_get(px)
            tr, tg, tb = tint
            for i in range(0, len(px), 4):
                r, g, b = px[i], px[i + 1], px[i + 2]
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                ink = 0.0 if lum <= 0.12 else (1.0 if lum >= 0.40 else (lum - 0.12) / 0.28)
                inv = 1.0 - ink
                nr = min(1.0, r * tr)
                ng = min(1.0, g * tg)
                nb = min(1.0, b * tb)
                px[i] = r * inv + nr * ink
                px[i + 1] = g * inv + ng * ink
                px[i + 2] = b * inv + nb * ink
            img.pixels.foreach_set(px)
            img.update()
        _save_jpeg_from_image(img, dst_path, quality=qual)
        bpy.data.images.remove(img)
        paths[key] = dst_path

    return paths


# ---------------------------------------------------------------------------
# Scene reset & material library
# ---------------------------------------------------------------------------

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def _make_mat(name, base_color, roughness=0.5, metallic=0.0, emission=None,
              emission_strength=0.0, coat=0.0, coat_rough=0.12, alpha=1.0,
              sheen=0.0, tex_path=None, tex_emissive=False, tex_clamp=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (80, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.5
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if sheen > 0.0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen

    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
        mat.shadow_method = "NONE"

    if tex_path is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.location = (-320, 40)
        img = bpy.data.images.load(tex_path, check_existing=True)
        img.colorspace_settings.name = "sRGB"
        img.pack()
        tex_node.image = img
        tex_node.extension = "EXTEND" if tex_clamp else "REPEAT"
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        if tex_emissive:
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    elif emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def build_materials(tex_paths):
    return {
        "cedar_wood": _make_mat("cedar_wood", (0.46, 0.28, 0.14), roughness=0.78, metallic=0.04),
        "dark_timber": _make_mat("dark_timber", (0.16, 0.10, 0.07), roughness=0.80, metallic=0.04),
        "cast_iron": _make_mat("cast_iron", (0.13, 0.14, 0.16), roughness=0.38, metallic=0.86),
        "brushed_steel": _make_mat("brushed_steel", (0.36, 0.39, 0.43), roughness=0.28, metallic=0.90),
        "slate_prep": _make_mat("slate_prep", (0.16, 0.18, 0.21), roughness=0.56, metallic=0.30),
        "brass_trim": _make_mat("brass_trim", (0.74, 0.55, 0.22), roughness=0.26, metallic=0.92),
        "copper_trim": _make_mat("copper_trim", (0.72, 0.36, 0.20), roughness=0.28, metallic=0.90),
        "corrugated_tin": _make_mat("corrugated_tin", (0.44, 0.49, 0.55), roughness=0.44, metallic=0.78),
        "rain_tarp": _make_mat("rain_tarp", (0.13, 0.26, 0.40), roughness=0.68, metallic=0.02, sheen=0.2),
        "noren_cloth": _make_mat(
            "noren_cloth", (0.10, 0.18, 0.34), roughness=0.88, sheen=0.35,
            tex_path=tex_paths["noren"], tex_clamp=True,
        ),
        "paper_lantern": _make_mat(
            "paper_lantern", (0.95, 0.72, 0.36), roughness=0.76,
            emission_strength=0.95, tex_path=tex_paths["lantern"],
            tex_emissive=True, tex_clamp=False,
        ),
        "paper_lantern_red": _make_mat(
            "paper_lantern_red", (0.94, 0.34, 0.22), roughness=0.76,
            emission_strength=1.08, tex_path=tex_paths["lantern_red"],
            tex_emissive=True, tex_clamp=False,
        ),
        "ramen_broth": _make_mat(
            "ramen_broth", (0.68, 0.46, 0.24), roughness=0.14, coat=0.72, coat_rough=0.06,
            tex_path=tex_paths["ramen"], tex_clamp=True,
        ),
        "enamel_paint_teal": _make_mat("enamel_paint_teal", (0.10, 0.39, 0.41), roughness=0.32, metallic=0.14, coat=0.58),
        "enamel_paint_amber": _make_mat("enamel_paint_amber", (0.76, 0.44, 0.10), roughness=0.34, metallic=0.14, coat=0.52),
        "enamel_paint_cream": _make_mat("enamel_paint_cream", (0.78, 0.71, 0.59), roughness=0.56, metallic=0.05),
        "enamel_paint_crimson": _make_mat("enamel_paint_crimson", (0.56, 0.09, 0.07), roughness=0.30, metallic=0.10, coat=0.62),
        "ceramic_glaze": _make_mat("ceramic_glaze", (0.19, 0.20, 0.22), roughness=0.26, coat=0.78, coat_rough=0.10),
        "ceramic_glaze_cream": _make_mat("ceramic_glaze_cream", (0.78, 0.73, 0.64), roughness=0.22, coat=0.80, coat_rough=0.08),
        "ceramic_glaze_egg_yolk": _make_mat("ceramic_glaze_egg_yolk", (0.86, 0.42, 0.05), roughness=0.10, coat=0.90, coat_rough=0.04),
        "bamboo_wood": _make_mat("bamboo_wood", (0.60, 0.45, 0.22), roughness=0.66, metallic=0.02),
        "display_glass": _make_mat("display_glass", (0.68, 0.84, 0.90), roughness=0.08, metallic=0.05, alpha=0.30, coat=0.85),
        "rubber_tire": _make_mat("rubber_tire", (0.07, 0.07, 0.08), roughness=0.86, metallic=0.02),
        "stone_plinth": _make_mat("stone_plinth", (0.25, 0.26, 0.28), roughness=0.88, metallic=0.02),
        "bottle_soy": _make_mat("bottle_soy", (0.08, 0.035, 0.02), roughness=0.10, metallic=0.04, coat=0.88, coat_rough=0.05),
        "bottle_chili": _make_mat("bottle_chili", (0.62, 0.07, 0.035), roughness=0.10, metallic=0.04, coat=0.88, coat_rough=0.05),
        "bottle_sesame": _make_mat("bottle_sesame", (0.68, 0.34, 0.04), roughness=0.10, metallic=0.04, coat=0.88, coat_rough=0.05),
        "nori_sheet": _make_mat("nori_sheet", (0.05, 0.09, 0.05), roughness=0.52, metallic=0.04),
        "neon_glass_amber": _make_mat("neon_glass_amber", (1.0, 0.68, 0.24), roughness=0.18, emission=(1.0, 0.56, 0.16), emission_strength=2.2),
        "neon_glass_cyan": _make_mat("neon_glass_cyan", (0.26, 0.90, 0.98), roughness=0.18, emission=(0.12, 0.82, 0.96), emission_strength=2.2),
        "neon_glass_magenta": _make_mat("neon_glass_magenta", (0.98, 0.28, 0.66), roughness=0.18, emission=(0.96, 0.18, 0.56), emission_strength=2.2),
        "burner_flame": _make_mat("burner_flame", (1.0, 0.52, 0.10), roughness=0.25, emission=(1.0, 0.40, 0.06), emission_strength=2.4),
    }


# ---------------------------------------------------------------------------
# Pure bmesh procedural geometry helpers (deterministic, crisp UVs & normals)
# ---------------------------------------------------------------------------

def _new_obj(name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), smooth=False, parent=None):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    if len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [smooth] * len(mesh.polygons))
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _box_project_uv(bm, scale=1.0):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def make_beveled_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None,
                     bevel=0.012, segs=2, uv_scale=1.0, smooth=False, parent=None):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
    if bevel > 0.0 and segs > 0:
        safe_b = min(bevel, sx * 0.42, sy * 0.42, sz * 0.42)
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=safe_b,
            segments=segs,
            profile=0.55,
            affect="EDGES",
            clamp_overlap=True,
        )
    _box_project_uv(bm, uv_scale)
    return _new_obj(name, bm, mat, loc=loc, rot=rot, smooth=smooth, parent=parent)


def make_lathe(name, profile_rz, segs=20, loc=(0, 0, 0), rot=(0, 0, 0), mat=None,
               smooth=True, cap_bottom=False, cap_top=False, uv_scale=1.0, parent=None):
    """Revolve [(r, z), ...] profile around local +Z axis."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    n_pts = len(profile_rz)
    arc = [0.0]
    for i in range(1, n_pts):
        dr = profile_rz[i][0] - profile_rz[i - 1][0]
        dz = profile_rz[i][1] - profile_rz[i - 1][1]
        arc.append(arc[-1] + math.hypot(dr, dz))
    total_arc = max(arc[-1], 1e-5)

    for i, (r, z) in enumerate(profile_rz):
        r_safe = max(r, 1e-4)
        ring = []
        for s in range(segs):
            # theta = 0 at -Y (front facing street in Blender)
            th = -math.pi + (2.0 * math.pi * s) / segs
            x = math.sin(th) * r_safe
            y = -math.cos(th) * r_safe
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    bm.verts.ensure_lookup_table()
    for i in range(n_pts - 1):
        v0 = (arc[i] / total_arc) * uv_scale
        v1 = (arc[i + 1] / total_arc) * uv_scale
        for s in range(segs):
            sn = (s + 1) % segs
            u0 = s / segs
            u1 = (s + 1) / segs
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u0, v1)

    if cap_bottom and profile_rz[0][0] > 1e-4:
        c = bm.verts.new((0.0, 0.0, profile_rz[0][1]))
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[0][sn], rings[0][s], c))
            for lp in f.loops:
                lp[uv_layer].uv = (0.5 + lp.vert.co.x * 2.0, 0.5 + lp.vert.co.y * 2.0)

    if cap_top and profile_rz[-1][0] > 1e-4:
        c = bm.verts.new((0.0, 0.0, profile_rz[-1][1]))
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[-1][s], rings[-1][sn], c))
            for lp in f.loops:
                lp[uv_layer].uv = (0.5 + lp.vert.co.x * 2.0, 0.5 + lp.vert.co.y * 2.0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _new_obj(name, bm, mat, loc=loc, rot=rot, smooth=smooth, parent=parent)


def make_torus(name, major_r, minor_r, maj_seg=24, min_seg=10, loc=(0, 0, 0),
               rot=(0, 0, 0), mat=None, tread_amp=0.0, tread_count=0, scale_z=1.0, parent=None):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    for i in range(maj_seg):
        u = i / maj_seg
        phi = 2.0 * math.pi * u
        cp, sp = math.cos(phi), math.sin(phi)
        tread = 0.0
        if tread_amp > 0.0 and tread_count > 0:
            tread = tread_amp * max(0.0, math.sin(tread_count * phi))
        ring = []
        for j in range(min_seg):
            v = j / min_seg
            th = 2.0 * math.pi * v
            ct, st = math.cos(th), math.sin(th)
            # Only apply tread bulge on outer half of torus
            outer_mask = max(0.0, ct)
            mr = minor_r + tread * outer_mask
            r = major_r + mr * ct
            z = mr * st * scale_z
            ring.append(bm.verts.new((r * cp, r * sp, z)))
        rings.append(ring)

    for i in range(maj_seg):
        inext = (i + 1) % maj_seg
        for j in range(min_seg):
            jnext = (j + 1) % min_seg
            f = bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
            f.loops[0][uv_layer].uv = (i / maj_seg, j / min_seg)
            f.loops[1][uv_layer].uv = ((i + 1) / maj_seg, j / min_seg)
            f.loops[2][uv_layer].uv = ((i + 1) / maj_seg, (j + 1) / min_seg)
            f.loops[3][uv_layer].uv = (i / maj_seg, (j + 1) / min_seg)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _new_obj(name, bm, mat, loc=loc, rot=rot, smooth=True, parent=parent)


def _catmull_rom(pts, samples_per_seg=6):
    if len(pts) < 2:
        return [Vector(p) for p in pts]
    v = [Vector(p) for p in pts]
    if len(v) == 2:
        return [v[0].lerp(v[1], i / samples_per_seg) for i in range(samples_per_seg + 1)]
    ext = [v[0] * 2 - v[1]] + v + [v[-1] * 2 - v[-2]]
    out = []
    for i in range(len(v) - 1):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        steps = samples_per_seg if i < len(v) - 2 else samples_per_seg + 1
        for k in range(steps):
            if i < len(v) - 2 and k == steps:
                continue
            t = k / samples_per_seg
            t2, t3 = t * t, t * t * t
            p = 0.5 * (
                (2 * p1)
                + (-p0 + p2) * t
                + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
            )
            out.append(p)
    return out


def make_tube(name, pts, radius, segs_ring=10, mat=None, samples_per_seg=5,
              cap=True, loc=(0, 0, 0), rot=(0, 0, 0), radii=None, parent=None):
    curve = _catmull_rom(pts, samples_per_seg)
    n = len(curve)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = []

    prev_n = None
    for i, p in enumerate(curve):
        if i == 0:
            tang = (curve[1] - curve[0]).normalized()
        elif i == n - 1:
            tang = (curve[-1] - curve[-2]).normalized()
        else:
            tang = (curve[i + 1] - curve[i - 1]).normalized()
        if tang.length < 1e-6:
            tang = Vector((0, 0, 1))

        if prev_n is None:
            ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
            norm = tang.cross(ref).normalized()
        else:
            proj = prev_n - tang * prev_n.dot(tang)
            if proj.length < 1e-5:
                ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
                norm = tang.cross(ref).normalized()
            else:
                norm = proj.normalized()
        binorm = tang.cross(norm).normalized()
        prev_n = norm

        r = radius if radii is None else radii[0] + (radii[1] - radii[0]) * (i / max(1, n - 1))
        ring = []
        for s in range(segs_ring):
            th = (2.0 * math.pi * s) / segs_ring
            off = norm * (math.cos(th) * r) + binorm * (math.sin(th) * r)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(n - 1):
        v0, v1 = i / max(1, n - 1), (i + 1) / max(1, n - 1)
        for s in range(segs_ring):
            sn = (s + 1) % segs_ring
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            f.loops[0][uv_layer].uv = (s / segs_ring, v0)
            f.loops[1][uv_layer].uv = ((s + 1) / segs_ring, v0)
            f.loops[2][uv_layer].uv = ((s + 1) / segs_ring, v1)
            f.loops[3][uv_layer].uv = (s / segs_ring, v1)

    if cap and len(rings) >= 2:
        c0 = bm.verts.new(curve[0])
        c1 = bm.verts.new(curve[-1])
        for s in range(segs_ring):
            sn = (s + 1) % segs_ring
            bm.faces.new((rings[0][sn], rings[0][s], c0))
            bm.faces.new((rings[-1][s], rings[-1][sn], c1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _new_obj(name, bm, mat, loc=loc, rot=rot, smooth=True, parent=parent)


def make_corrugated_roof(name, width, depth, thickness=0.014, loc=(0, 0, 0),
                         pitch_rad=0.16, mat=None, wave_amp=0.022, waves=11.0,
                         segs_x=44, segs_y=6, parent=None):
    """Real wavy sinusoidal corrugated metal sheet with solid thickness and front drip lip."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    top_grid = []
    bot_grid = []
    half_w = width * 0.5
    half_d = depth * 0.5

    for iy in range(segs_y + 1):
        ty = iy / segs_y
        y = -half_d + ty * depth
        # Gentle turned-down rain drip lip at the front edge (-Y)
        drip = -0.026 * max(0.0, (0.14 - ty) / 0.14) ** 2
        row_t, row_b = [], []
        for ix in range(segs_x + 1):
            tx = ix / segs_x
            x = -half_w + tx * width
            z_wave = math.sin(tx * waves * 2.0 * math.pi) * wave_amp + drip
            row_t.append(bm.verts.new((x, y, z_wave + thickness * 0.5)))
            row_b.append(bm.verts.new((x, y, z_wave - thickness * 0.5)))
        top_grid.append(row_t)
        bot_grid.append(row_b)

    for iy in range(segs_y):
        for ix in range(segs_x):
            u0, u1 = ix / segs_x * 2.0, (ix + 1) / segs_x * 2.0
            v0, v1 = iy / segs_y * 1.2, (iy + 1) / segs_y * 1.2
            f_t = bm.faces.new((
                top_grid[iy][ix], top_grid[iy][ix + 1],
                top_grid[iy + 1][ix + 1], top_grid[iy + 1][ix],
            ))
            f_t.loops[0][uv_layer].uv = (u0, v0)
            f_t.loops[1][uv_layer].uv = (u1, v0)
            f_t.loops[2][uv_layer].uv = (u1, v1)
            f_t.loops[3][uv_layer].uv = (u0, v1)

            f_b = bm.faces.new((
                bot_grid[iy][ix + 1], bot_grid[iy][ix],
                bot_grid[iy + 1][ix], bot_grid[iy + 1][ix + 1],
            ))
            f_b.loops[0][uv_layer].uv = (u1, v0)
            f_b.loops[1][uv_layer].uv = (u0, v0)
            f_b.loops[2][uv_layer].uv = (u0, v1)
            f_b.loops[3][uv_layer].uv = (u1, v1)

    # Perimeter skirt edges
    for ix in range(segs_x):
        bm.faces.new((bot_grid[0][ix], bot_grid[0][ix + 1], top_grid[0][ix + 1], top_grid[0][ix]))
        bm.faces.new((top_grid[segs_y][ix], top_grid[segs_y][ix + 1], bot_grid[segs_y][ix + 1], bot_grid[segs_y][ix]))
    for iy in range(segs_y):
        bm.faces.new((top_grid[iy][0], bot_grid[iy][0], bot_grid[iy + 1][0], top_grid[iy + 1][0]))
        bm.faces.new((bot_grid[iy][segs_x], top_grid[iy][segs_x], top_grid[iy + 1][segs_x], bot_grid[iy + 1][segs_x]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Positive pitch_rad rotates around X so front (-Y) is lower than back (+Y)
    return _new_obj(name, bm, mat, loc=loc, rot=(pitch_rad, 0, 0), smooth=True, parent=parent)


def make_ribbed_lantern(name, radius=0.15, height=0.36, loc=(0, 0, 0),
                        mats=None, variant="amber", segs_rad=26, segs_ring=16,
                        n_ribs=11, add_cord=True, cord_len=0.14, add_tassel=True,
                        parent=None):
    """
    Smooth ribbed ovoid chochin lantern UV-mapped to lantern_washi.png.
    Front (-Y) and back (+Y) both display upright un-mirrored kanji '深夜鍋'.
    Local origin sits at geometric center of the lantern body.
    """
    body_mat = mats["paper_lantern_red"] if variant == "red" else mats["paper_lantern"]
    grp = bpy.data.objects.new(name, None)
    grp.location = Vector(loc)
    bpy.context.collection.objects.link(grp)
    if parent is not None:
        grp.parent = parent

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    half_h = height * 0.5
    collar_frac = 0.72

    for ir in range(segs_ring + 1):
        t = ir / segs_ring
        z = -half_h + t * height
        # Soft ovoid chochin silhouette with subtle bamboo-rib scallops
        base_env = math.sin(t * math.pi)
        ovoid = collar_frac * (1.0 - base_env) * 0.5 + math.pow(max(base_env, 0.0), 0.56) * (1.0 - collar_frac * 0.28)
        rib = 1.0 + 0.038 * math.sin(t * n_ribs * math.pi) * (0.25 + 0.75 * base_env)
        r = radius * ovoid * rib
        ring = []
        for s in range(segs_rad + 1):
            # Seam sits at +/-X (side) or back; wrap u across 2.0 cycles so BOTH
            # front (-Y) and back (+Y) display upright kanji cleanly!
            th = -math.pi + (2.0 * math.pi * s) / segs_rad
            x = math.sin(th) * r
            y = -math.cos(th) * r
            ring.append((bm.verts.new((x, y, z)), 0.5 + th / math.pi, t))
        rings.append(ring)

    # Weld seam verts using vertex lookup except keeping distinct UV loops per face
    bm_clean = bmesh.new()
    uv_c = bm_clean.loops.layers.uv.verify()
    vgrid = []
    for ir in range(segs_ring + 1):
        row = []
        for s in range(segs_rad):
            co = rings[ir][s][0].co
            row.append(bm_clean.verts.new(co))
        vgrid.append(row)
    bm.free()

    for ir in range(segs_ring):
        t0, t1 = ir / segs_ring, (ir + 1) / segs_ring
        for s in range(segs_rad):
            sn = (s + 1) % segs_rad
            th0 = -math.pi + (2.0 * math.pi * s) / segs_rad
            th1 = -math.pi + (2.0 * math.pi * (s + 1)) / segs_rad
            u0 = 0.5 + th0 / math.pi
            u1 = 0.5 + th1 / math.pi
            f = bm_clean.faces.new((vgrid[ir][s], vgrid[ir][sn], vgrid[ir + 1][sn], vgrid[ir + 1][s]))
            f.loops[0][uv_c].uv = (u0, t0)
            f.loops[1][uv_c].uv = (u1, t0)
            f.loops[2][uv_c].uv = (u1, t1)
            f.loops[3][uv_c].uv = (u0, t1)

    bmesh.ops.recalc_face_normals(bm_clean, faces=bm_clean.faces)
    _new_obj(f"{name}_body", bm_clean, body_mat, smooth=True, parent=grp)

    # Lacquered dark wood collars (top & bottom flanged rings)
    cr = radius * 0.44
    collar_seg = 16 if segs_rad <= 20 else 22
    collar_prof = [
        (cr * 0.65, -0.022), (cr * 1.06, -0.022), (cr * 1.12, -0.008),
        (cr * 1.12, 0.018), (cr * 0.96, 0.024), (cr * 0.72, 0.024),
    ]
    make_lathe(f"{name}_collar_top", collar_prof, segs=collar_seg, loc=(0, 0, half_h - 0.004), mat=mats["dark_timber"], cap_top=True, parent=grp)
    collar_bot = [(r, -z) for (r, z) in reversed(collar_prof)]
    make_lathe(f"{name}_collar_bot", collar_bot, segs=collar_seg, loc=(0, 0, -half_h + 0.004), mat=mats["dark_timber"], cap_bottom=True, parent=grp)

    # Subtle gold trim bands on collars
    band_min = 5 if segs_rad <= 20 else 7
    make_torus(f"{name}_band_top", cr * 1.09, 0.006, maj_seg=collar_seg, min_seg=band_min, loc=(0, 0, half_h + 0.012), mat=mats["brass_trim"], parent=grp)
    make_torus(f"{name}_band_bot", cr * 1.09, 0.006, maj_seg=collar_seg, min_seg=band_min, loc=(0, 0, -half_h - 0.012), mat=mats["brass_trim"], parent=grp)

    # Curved brass wire bail & optional hanging cord
    bail_pts = [
        (-cr * 0.88, 0, half_h + 0.018),
        (-cr * 0.56, 0, half_h + 0.072),
        (0, 0, half_h + 0.088),
        (cr * 0.56, 0, half_h + 0.072),
        (cr * 0.88, 0, half_h + 0.018),
    ]
    bail_seg = 5 if segs_rad <= 20 else 7
    bail_samp = 2 if segs_rad <= 20 else 3
    make_tube(f"{name}_bail", bail_pts, 0.0055, segs_ring=bail_seg, mat=mats["brass_trim"], samples_per_seg=bail_samp, parent=grp)
    if add_cord and cord_len > 0.02:
        make_tube(
            f"{name}_cord",
            [(0, 0, half_h + 0.086), (0, 0, half_h + 0.086 + cord_len)],
            0.005, segs_ring=5, mat=mats["dark_timber"], samples_per_seg=1, parent=grp,
        )

    # Bottom crimson silk tassel with brass knot ring
    if add_tassel:
        t_top = -half_h - 0.020
        t_seg = 8 if segs_rad <= 20 else 12
        make_lathe(
            f"{name}_tassel_knot",
            [(0.010, 0.0), (0.016, -0.010), (0.010, -0.022)],
            segs=t_seg, loc=(0, 0, t_top), mat=mats["brass_trim"], cap_bottom=True, parent=grp,
        )
        make_lathe(
            f"{name}_tassel",
            [(0.009, 0.0), (0.018, -0.026), (0.025, -0.078), (0.017, -0.084), (0.004, -0.085)],
            segs=t_seg, loc=(0, 0, t_top - 0.020), mat=mats["enamel_paint_crimson"], cap_bottom=True, parent=grp,
        )

    return grp


def make_noren_curtain(name, width=2.14, height=0.46, loc=(0, 0, 0),
                       mats=None, parent=None):
    """
    Softly pleated 5-panel traditional noren UV-mapped strictly to noren_indigo.png.
    Slit boundaries fall cleanly in the gaps between the 5 kanji (深 | 夜 | 鍋 | 拉 | 麺).
    Reads L->R when viewed from street (-Y Blender / +Z Three.js).
    """
    grp = bpy.data.objects.new(name, None)
    grp.location = Vector(loc)
    bpy.context.collection.objects.link(grp)
    if parent is not None:
        grp.parent = parent

    # Hanging bamboo rod
    make_tube(
        f"{name}_rod",
        [(-width * 0.54, 0, height * 0.5), (width * 0.54, 0, height * 0.5)],
        0.015, segs_ring=8, mat=mats["bamboo_wood"], samples_per_seg=1, parent=grp,
    )
    for sx in (-1, 1):
        make_torus(
            f"{name}_rod_cap_{sx}", 0.016, 0.006, maj_seg=8, min_seg=5,
            loc=(sx * width * 0.52, 0, height * 0.5), rot=(0, math.pi * 0.5, 0),
            mat=mats["brass_trim"], parent=grp,
        )

    # Measured clean kanji column gaps in noren_indigo.png:
    # 深: 0.094-0.240 | 夜: 0.255-0.390 | 鍋: 0.405-0.550 | gap 0.552-0.600 | 拉: 0.600-0.742 | 麺: 0.762-0.908
    panel_spans = [
        (0.000, 0.244),
        (0.249, 0.397),
        (0.402, 0.576),
        (0.581, 0.751),
        (0.756, 1.000),
    ]
    slit_top_v = 0.80  # Top 20% sewn together as continuous header band
    segs_v = 4
    thick = 0.005

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    def _add_cloth_patch(u_start, u_end, v_start, v_end, segs_u, segs_vv, phase, is_panel=True):
        x0 = -width * 0.5 + u_start * width
        x1 = -width * 0.5 + u_end * width
        z0 = -height * 0.5 + v_start * height
        z1 = -height * 0.5 + v_end * height
        fg, bg = [], []
        for iv in range(segs_vv + 1):
            tv = iv / segs_vv
            vv = v_start + tv * (v_end - v_start)
            z = z0 + tv * (z1 - z0)
            hang = 1.0 - vv  # 0 at top rod, 1 at bottom hem
            row_f, row_b = [], []
            for iu in range(segs_u + 1):
                tu = iu / segs_u
                uu = u_start + tu * (u_end - u_start)
                # Slight narrow slit separation tapering down each panel
                if is_panel:
                    center_u = 0.5 * (u_start + u_end)
                    squeeze = 1.0 - 0.025 * hang
                    uu_pos = center_u + (uu - center_u) * squeeze
                else:
                    uu_pos = uu
                x = -width * 0.5 + uu_pos * width
                # Soft breeze billow + subtle vertical linen pleat
                billow = -0.028 * (hang ** 1.65) * (0.65 + 0.35 * math.sin(phase + uu * 4.2))
                pleat = 0.009 * math.sin(tu * math.pi * 2.0 + phase * 0.7) * (hang ** 0.9)
                y_off = billow + pleat
                row_f.append(bm.verts.new((x, y_off - thick * 0.5, z)))
                row_b.append(bm.verts.new((x, y_off + thick * 0.5, z)))
            fg.append(row_f)
            bg.append(row_b)

        for iv in range(segs_vv):
            va = v_start + (iv / segs_vv) * (v_end - v_start)
            vb = v_start + ((iv + 1) / segs_vv) * (v_end - v_start)
            for iu in range(segs_u):
                ua = u_start + (iu / segs_u) * (u_end - u_start)
                ub = u_start + ((iu + 1) / segs_u) * (u_end - u_start)
                # Front face (-Y facing street): left->right reads u increasing!
                ff = bm.faces.new((fg[iv][iu], fg[iv][iu + 1], fg[iv + 1][iu + 1], fg[iv + 1][iu]))
                ff.loops[0][uv_layer].uv = (ua, va)
                ff.loops[1][uv_layer].uv = (ub, va)
                ff.loops[2][uv_layer].uv = (ub, vb)
                ff.loops[3][uv_layer].uv = (ua, vb)
                # Back face (+Y facing chef): dyed-through linen bleed
                fb = bm.faces.new((bg[iv][iu + 1], bg[iv][iu], bg[iv + 1][iu], bg[iv + 1][iu + 1]))
                fb.loops[0][uv_layer].uv = (ub, va)
                fb.loops[1][uv_layer].uv = (ua, va)
                fb.loops[2][uv_layer].uv = (ua, vb)
                fb.loops[3][uv_layer].uv = (ub, vb)

    # Continuous top header sewn around bamboo rod
    _add_cloth_patch(0.0, 1.0, slit_top_v, 1.0, 10, 1, 0.2, is_panel=False)
    for idx, (u0, u1) in enumerate(panel_spans):
        _add_cloth_patch(u0, u1, 0.0, slit_top_v + 0.005, 3, segs_v, idx * 1.15, is_panel=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _new_obj(f"{name}_cloth", bm, mats["noren_cloth"], smooth=True, parent=grp)
    return grp


def make_ramen_bowl_assembly(name, loc=(0, 0, 0), scale=1.0, mats=None, parent=None, hi_res=True):
    """Detailed flared stoneware ramen bowl UV-mapped with ramen_top_texture.png + 3D garnishes."""
    grp = bpy.data.objects.new(name, None)
    grp.location = Vector(loc)
    grp.scale = (scale, scale, scale)
    bpy.context.collection.objects.link(grp)
    if parent is not None:
        grp.parent = parent

    b_seg = 24 if hi_res else 16
    disc_seg = 22 if hi_res else 16
    disc_rings = 4 if hi_res else 2

    # Outer dark ribbed stoneware shell with authentic foot ring
    outer_prof = [
        (0.001, 0.004), (0.048, 0.004), (0.050, 0.0), (0.057, 0.0), (0.058, 0.014),
        (0.072, 0.028), (0.092, 0.052), (0.106, 0.076), (0.115, 0.098), (0.120, 0.114),
        (0.118, 0.120), (0.111, 0.120),
    ]
    make_lathe(f"{name}_outer", outer_prof, segs=b_seg, mat=mats["ceramic_glaze"], cap_bottom=True, parent=grp)

    # Cream glazed interior wall descending from lip to broth level
    inner_prof = [
        (0.112, 0.120), (0.108, 0.112), (0.101, 0.094), (0.092, 0.078), (0.001, 0.078),
    ]
    make_lathe(f"{name}_inner", inner_prof, segs=b_seg, mat=mats["ceramic_glaze_cream"], parent=grp)

    # Broth surface disc with slight meniscus & photorealistic ramen_top_texture.png
    broth_r = 0.103
    broth_z = 0.096
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    segs_a = disc_seg
    rings_r = disc_rings
    center_v = bm.verts.new((0.0, 0.0, broth_z + 0.0015))
    rings = []
    for ir in range(1, rings_r + 1):
        tr = ir / rings_r
        r = broth_r * tr
        meniscus = 0.003 * (tr ** 3)
        ring = []
        for s in range(segs_a):
            th = (2.0 * math.pi * s) / segs_a
            x = math.cos(th) * r
            y = math.sin(th) * r
            # Gentle ripple/chashu undulation
            z = broth_z + meniscus + 0.0012 * math.cos(tr * math.pi * 2.0)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    def _uv(co):
        return (0.5 + co.x / (2.0 * broth_r), 0.5 + co.y / (2.0 * broth_r))

    for s in range(segs_a):
        sn = (s + 1) % segs_a
        f = bm.faces.new((center_v, rings[0][s], rings[0][sn]))
        for lp in f.loops:
            lp[uv_layer].uv = _uv(lp.vert.co)
    for ir in range(rings_r - 1):
        for s in range(segs_a):
            sn = (s + 1) % segs_a
            f = bm.faces.new((rings[ir][s], rings[ir + 1][s], rings[ir + 1][sn], rings[ir][sn]))
            for lp in f.loops:
                lp[uv_layer].uv = _uv(lp.vert.co)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _new_obj(f"{name}_broth", bm, mats["ramen_broth"], smooth=True, parent=grp)

    # Leaning crisp dark roasted nori sheet tucked into back-right rim (+X, +Y)
    nori_bm = bmesh.new()
    nori_uv = nori_bm.loops.layers.uv.verify()
    ng = []
    for iv in range(4):
        tv = iv / 3
        row = []
        for iu in range(4):
            tu = iu / 3
            x = (tu - 0.5) * 0.068
            z = tv * 0.056
            y = 0.006 * math.sin(tu * math.pi) - 0.008 * (tv ** 2)
            row.append(nori_bm.verts.new((x, y, z)))
        ng.append(row)
    for iv in range(3):
        for iu in range(3):
            f = nori_bm.faces.new((ng[iv][iu], ng[iv][iu + 1], ng[iv + 1][iu + 1], ng[iv + 1][iu]))
            for lp in f.loops:
                lp[nori_uv].uv = (iu / 3, iv / 3)
    bmesh.ops.solidify(nori_bm, geom=list(nori_bm.faces), thickness=0.0022)
    bmesh.ops.recalc_face_normals(nori_bm, faces=nori_bm.faces)
    _new_obj(
        f"{name}_nori", nori_bm, mats["nori_sheet"],
        loc=(0.048, 0.066, 0.092), rot=(-0.38, 0.25, -0.58), smooth=True, parent=grp,
    )

    # Curved ceramic renge soup spoon resting cleanly at outer left rim (no redundant 3D egg over painted yolk)
    spoon_pts = [
        (-0.072, -0.036, 0.098),
        (-0.068, -0.060, 0.105),
        (-0.062, -0.088, 0.120),
        (-0.055, -0.118, 0.138),
    ]
    make_tube(
        f"{name}_spoon_handle", spoon_pts, 0.0062, segs_ring=5 if not hi_res else 8, mat=mats["ceramic_glaze_cream"],
        samples_per_seg=2 if not hi_res else 3, radii=(0.0082, 0.0052), parent=grp,
    )
    bowl_sp = bmesh.new()
    bmesh.ops.create_uvsphere(bowl_sp, u_segments=8 if not hi_res else 12, v_segments=5 if not hi_res else 7, radius=0.017)
    for v in bowl_sp.verts:
        v.co.y *= 1.35
        v.co.z *= 0.42 if v.co.z < 0 else 0.10
    _box_project_uv(bowl_sp, 10.0)
    _new_obj(
        f"{name}_spoon_bowl", bowl_sp, mats["ceramic_glaze_cream"],
        loc=(-0.074, -0.029, 0.098), rot=(0.24, 0.0, 0.24), smooth=True, parent=grp,
    )

    # Pair of tapered lacquered bamboo chopsticks resting cleanly across the rim
    for ci, dy in enumerate((-0.009, 0.009)):
        make_tube(
            f"{name}_chopstick_{ci}",
            [(-0.135, -0.038 + dy, 0.123), (0.0, -0.014 + dy * 1.15, 0.122), (0.145, 0.010 + dy * 1.35, 0.124)],
            0.0038, segs_ring=5 if not hi_res else 7, mat=mats["bamboo_wood"], samples_per_seg=1,
            radii=(0.0044, 0.0019), parent=grp,
        )

    return grp


def make_condiment_bottle(name, kind="soy", loc=(0, 0, 0), rot_z=0.0, mats=None, parent=None):
    """Authentic sculpted glass condiment bottle with bellied profile, flared collar, spout & label."""
    mat_map = {
        "soy": (mats["bottle_soy"], 0.175, 0.033),
        "chili": (mats["bottle_chili"], 0.148, 0.029),
        "sesame": (mats["bottle_sesame"], 0.188, 0.027),
    }
    gmat, h, br = mat_map[kind]
    grp = bpy.data.objects.new(name, None)
    grp.location = Vector(loc)
    grp.rotation_euler = Euler((0, 0, rot_z), "XYZ")
    bpy.context.collection.objects.link(grp)
    if parent is not None:
        grp.parent = parent

    prof = [
        (0.001, 0.0), (br * 0.86, 0.0), (br * 0.96, h * 0.04),
        (br * 1.04, h * 0.18), (br * 1.06, h * 0.42), (br * 0.92, h * 0.58),
        (br * 0.50, h * 0.72), (br * 0.36, h * 0.80), (br * 0.36, h * 0.90),
        (br * 0.46, h * 0.94), (br * 0.38, h * 0.99), (br * 0.24, h * 1.0),
    ]
    make_lathe(f"{name}_glass", prof, segs=12, mat=gmat, cap_bottom=True, cap_top=True, parent=grp)

    # Crimson/brass pouring collar cap & angled curved pouring spout
    cap_mat = mats["enamel_paint_crimson"] if kind == "soy" else mats["brass_trim"]
    cap_prof = [
        (br * 0.42, h * 0.88), (br * 0.50, h * 0.90), (br * 0.48, h * 1.04), (br * 0.32, h * 1.07),
    ]
    make_lathe(f"{name}_cap", cap_prof, segs=10, mat=cap_mat, cap_top=True, parent=grp)
    make_tube(
        f"{name}_spout",
        [(0.0, -br * 0.18, h * 1.01), (0.0, -br * 0.58, h * 1.06), (0.0, -br * 0.86, h * 1.09)],
        0.0042, segs_ring=5, mat=mats["brushed_steel"], samples_per_seg=1, radii=(0.0055, 0.0028), parent=grp,
    )

    # Wrap-around cream paper label band
    lbl_prof = [(br * 1.072, h * 0.22), (br * 1.080, h * 0.34), (br * 1.065, h * 0.46)]
    make_lathe(f"{name}_label", lbl_prof, segs=12, mat=mats["enamel_paint_cream"], parent=grp)
    return grp


def make_chopstick_holder(name, loc=(0, 0, 0), mats=None, parent=None):
    """Tapered glazed ceramic vase holding 11 fanned tapered bamboo chopsticks."""
    grp = bpy.data.objects.new(name, None)
    grp.location = Vector(loc)
    bpy.context.collection.objects.link(grp)
    if parent is not None:
        grp.parent = parent

    prof = [
        (0.001, 0.0), (0.036, 0.0), (0.042, 0.012), (0.050, 0.068),
        (0.046, 0.128), (0.051, 0.145), (0.045, 0.148), (0.040, 0.125), (0.035, 0.025),
    ]
    make_lathe(f"{name}_cup", prof, segs=14, mat=mats["ceramic_glaze"], cap_bottom=True, parent=grp)
    make_torus(f"{name}_lip_rim", 0.048, 0.005, maj_seg=14, min_seg=5, loc=(0, 0, 0.144), mat=mats["ceramic_glaze_cream"], parent=grp)

    for i in range(11):
        ang = (2.0 * math.pi * i) / 11.0 + 0.18
        r_bot = 0.008 + (i % 3) * 0.006
        r_top = 0.032 + (i % 2) * 0.010
        h_top = 0.235 + (i % 4) * 0.014
        p0 = (math.cos(ang) * r_bot, math.sin(ang) * r_bot, 0.03)
        p1 = (math.cos(ang + 0.18) * r_top, math.sin(ang + 0.18) * r_top, h_top)
        make_tube(
            f"{name}_stick_{i}", [p0, p1], 0.0036, segs_ring=5,
            mat=mats["bamboo_wood"] if i % 3 != 0 else mats["enamel_paint_crimson"],
            samples_per_seg=1, radii=(0.0022, 0.0040), parent=grp,
        )
    return grp


def make_bamboo_steamer_stack(name, tiers=3, radius=0.175, loc=(0, 0, 0), mats=None, parent=None):
    """Multi-tier woven bamboo steamer with braided dark rims, side handles & domed slatted lid."""
    grp = bpy.data.objects.new(name, None)
    grp.location = Vector(loc)
    bpy.context.collection.objects.link(grp)
    if parent is not None:
        grp.parent = parent

    th = 0.082
    for t in range(tiers):
        z0 = t * (th - 0.004)
        # Slightly fluted woven body profile
        prof = [
            (radius * 0.96, z0), (radius, z0 + 0.012), (radius, z0 + th - 0.014),
            (radius * 0.97, z0 + th),
        ]
        make_lathe(f"{name}_tier_{t}", prof, segs=12, mat=mats["bamboo_wood"], cap_bottom=(t == 0), parent=grp)
        # Overhanging braided dark-bamboo hoops
        make_torus(f"{name}_rim_lo_{t}", radius + 0.004, 0.0085, maj_seg=12, min_seg=4, loc=(0, 0, z0 + 0.011), mat=mats["dark_timber"], parent=grp)
        make_torus(f"{name}_rim_hi_{t}", radius + 0.004, 0.0085, maj_seg=12, min_seg=4, loc=(0, 0, z0 + th - 0.011), mat=mats["dark_timber"], parent=grp)

    # Domed slatted lid + twin arched bamboo handles
    zl = tiers * (th - 0.004)
    lid_prof = [
        (radius + 0.006, zl - 0.006), (radius + 0.006, zl + 0.022),
        (radius * 0.88, zl + 0.036), (radius * 0.56, zl + 0.048),
        (radius * 0.22, zl + 0.053), (0.002, zl + 0.054),
    ]
    make_lathe(f"{name}_lid", lid_prof, segs=12, mat=mats["bamboo_wood"], parent=grp)
    make_torus(f"{name}_lid_rim", radius + 0.007, 0.010, maj_seg=12, min_seg=4, loc=(0, 0, zl + 0.010), mat=mats["dark_timber"], parent=grp)
    # Crossed arched bamboo handles on dome lid
    for off_y in (-0.010, 0.010):
        make_tube(
            f"{name}_handle_{off_y:+.2f}",
            [(-0.072, off_y, zl + 0.044), (-0.036, off_y, zl + 0.088), (0.036, off_y, zl + 0.088), (0.072, off_y, zl + 0.044)],
            0.0085, segs_ring=5, mat=mats["dark_timber"], samples_per_seg=2, parent=grp,
        )
    # Subtle bamboo steam vents (dark slats)
    for si in (-1, 0, 1):
        make_beveled_box(
            f"{name}_slat_{si}", (radius * 1.48, 0.016, 0.009),
            loc=(0, si * 0.052, zl + 0.042), mat=mats["dark_timber"], bevel=0.0, segs=0, parent=grp,
        )
    return grp


def make_wheel(name, outer_r=0.22, tube_r=0.062, width_scale=0.92, loc=(0, 0, 0),
               spokes=6, mats=None, parent=None):
    """Treaded torus tire + dished alloy rim + radial spokes + axle hub. Rolls around X axis."""
    grp = bpy.data.objects.new(name, None)
    grp.location = Vector(loc)
    bpy.context.collection.objects.link(grp)
    if parent is not None:
        grp.parent = parent

    maj_r = outer_r - tube_r
    make_torus(
        f"{name}_tire", maj_r, tube_r, maj_seg=28, min_seg=12,
        rot=(0, math.pi * 0.5, 0), mat=mats["rubber_tire"],
        tread_amp=0.006, tread_count=20, scale_z=width_scale, parent=grp,
    )
    # Metallic rim ring & dish hub
    make_torus(
        f"{name}_rim", maj_r - tube_r * 0.65, tube_r * 0.24, maj_seg=22, min_seg=8,
        rot=(0, math.pi * 0.5, 0), mat=mats["brushed_steel"], parent=grp,
    )
    hub_r = outer_r * 0.22
    w = tube_r * width_scale * 1.35
    make_lathe(
        f"{name}_hub",
        [(hub_r * 0.55, -w * 0.55), (hub_r, -w * 0.42), (hub_r, w * 0.42), (hub_r * 0.55, w * 0.55)],
        segs=16, rot=(0, math.pi * 0.5, 0), mat=mats["brushed_steel"],
        cap_bottom=True, cap_top=True, parent=grp,
    )
    for s in range(spokes):
        th = (2.0 * math.pi * s) / spokes
        r_mid = (hub_r + maj_r - tube_r * 0.65) * 0.5
        sp_len = (maj_r - tube_r * 0.65) - hub_r * 0.6
        make_beveled_box(
            f"{name}_spoke_{s}", (0.022, sp_len, 0.018),
            loc=(0, math.cos(th) * r_mid, math.sin(th) * r_mid),
            rot=(th, 0, 0), mat=mats["brushed_steel"], bevel=0.004, segs=1, parent=grp,
        )
    return grp


# ---------------------------------------------------------------------------
# Grounding & GLB export helpers
# ---------------------------------------------------------------------------

def _world_min_z():
    bpy.context.view_layer.update()
    min_z = float("inf")
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wz = (mw @ Vector(corner)).z
            if wz < min_z:
                min_z = wz
    return 0.0 if min_z == float("inf") else min_z


def ground_scene_to_zero():
    """Shift top-level objects so the lowest world vertex rests exactly on Z = 0.0."""
    mz = _world_min_z()
    if abs(mz) > 1e-5:
        for obj in bpy.context.scene.objects:
            if obj.parent is None:
                obj.location.z -= mz
    bpy.context.view_layer.update()


def export_glb(filename):
    ground_scene_to_zero()
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_lights=False,
        export_cameras=False,
    )
    print(f"[EXPORT] {out_path}")


# ---------------------------------------------------------------------------
# 1. Hero Tokyo Yatai — wok_stall.glb
# ---------------------------------------------------------------------------

def build_wok_stall(mats):
    # Chamfered dark-timber plinth grounded at Z=0
    make_beveled_box("cart_plinth", (2.28, 1.24, 0.068), loc=(0, 0.02, 0.034), mat=mats["dark_timber"], bevel=0.012, segs=2)
    # Recessed inner cedar carcass
    make_beveled_box("cart_body", (2.14, 1.10, 0.85), loc=(0, 0.02, 0.49), mat=mats["cedar_wood"], bevel=0.014, segs=2)

    # Tongue-and-groove vertical plank slats (wider sugi cedar boards, low-poly clean bevel)
    for i in range(-6, 7):
        px = i * 0.162
        make_beveled_box(
            f"front_plank_{i}", (0.148, 0.024, 0.78),
            loc=(px, -0.542, 0.49), mat=mats["cedar_wood"] if i % 2 == 0 else mats["dark_timber"],
            bevel=0.0, segs=0,
        )
    for sy in (-1, 1):
        for i in range(-3, 4):
            py = 0.02 + i * 0.155
            make_beveled_box(
                f"side_plank_{sy}_{i}", (0.024, 0.140, 0.78),
                loc=(sy * 1.082, py, 0.49), mat=mats["cedar_wood"] if i % 2 == 0 else mats["dark_timber"],
                bevel=0.0, segs=0,
            )
    # Horizontal wainscot rails on front
    make_beveled_box("front_rail_bot", (2.18, 0.042, 0.055), loc=(0, -0.546, 0.115), mat=mats["dark_timber"], bevel=0.008, segs=1)
    make_beveled_box("front_rail_top", (2.18, 0.046, 0.058), loc=(0, -0.548, 0.862), mat=mats["dark_timber"], bevel=0.008, segs=1)

    # Brass corner reinforcement straps (top & bottom corners)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (0.115, 0.86):
                make_beveled_box(
                    f"corner_brass_{sx}_{sy}_{sz:.2f}", (0.088, 0.088, 0.092),
                    loc=(sx * 1.07, 0.02 + sy * 0.54, sz), mat=mats["brass_trim"], bevel=0.0, segs=0,
                )

    # Front tubular brass footrest bar on 3 curved brackets
    make_tube("footrest_bar", [(-0.98, -0.68, 0.21), (0.98, -0.68, 0.21)], 0.018, segs_ring=8, mat=mats["brass_trim"], samples_per_seg=1)
    for bx in (-0.82, 0.0, 0.82):
        make_tube(
            f"footrest_bracket_{bx:.2f}",
            [(bx, -0.54, 0.21), (bx, -0.68, 0.21)],
            0.012, segs_ring=6, mat=mats["cast_iron"], samples_per_seg=1,
        )
        make_torus(f"footrest_collar_{bx:.2f}", 0.022, 0.007, maj_seg=8, min_seg=5, loc=(bx, -0.68, 0.21), rot=(0, math.pi * 0.5, 0), mat=mats["brass_trim"])

    # Thick chamfered dark-timber countertop (top surface = Z 0.95m, 2.38m x 1.38m)
    make_beveled_box("counter_top", (2.38, 1.38, 0.068), loc=(0, -0.05, 0.916), mat=mats["dark_timber"], bevel=0.014, segs=1)
    # Recessed brass front edge nosing bar
    make_beveled_box("counter_brass_trim", (2.36, 0.018, 0.022), loc=(0, -0.742, 0.922), mat=mats["brass_trim"], bevel=0.0, segs=0)

    # Dark weathered slate / seasoned oiled steel prep board (ZERO bright white!)
    make_beveled_box("slate_prep_board", (1.28, 0.86, 0.018), loc=(-0.44, -0.02, 0.959), mat=mats["slate_prep"], bevel=0.005, segs=1)
    # Subtle raised steel drip lip around back/left/right of prep slab
    make_beveled_box("slate_lip_back", (1.28, 0.022, 0.028), loc=(-0.44, 0.40, 0.972), mat=mats["cast_iron"], bevel=0.0, segs=0)
    make_beveled_box("slate_lip_left", (0.022, 0.86, 0.026), loc=(-1.07, -0.02, 0.971), mat=mats["cast_iron"], bevel=0.0, segs=0)

    # Recessed cast-iron wok burner ring centered at Blender [0.55, -0.02, 1.02] => Three.js [0.55, 1.02, 0.02]
    wx, wy, wz = 0.55, -0.02, 1.02
    burner_prof = [
        (0.295, 0.948), (0.315, 0.958), (0.305, 0.996), (0.285, 1.012),
        (0.240, 1.012), (0.228, 0.985), (0.195, 0.970),
    ]
    make_lathe("burner_well", burner_prof, segs=20, loc=(wx, wy, 0.0), mat=mats["cast_iron"])
    # Scalloped flame-guard prongs holding the wok
    for k in range(8):
        th = (2.0 * math.pi * k) / 8.0
        px = wx + math.cos(th) * 0.258
        py = wy + math.sin(th) * 0.258
        make_beveled_box(
            f"burner_prong_{k}", (0.028, 0.056, 0.036),
            loc=(px, py, 1.014), rot=(0, 0, th + math.pi * 0.5),
            mat=mats["cast_iron"], bevel=0.0, segs=0,
        )
    # Glowing gas flame ring inside burner well
    make_torus("burner_ring", 0.205, 0.022, maj_seg=16, min_seg=6, loc=(wx, wy, 1.005), mat=mats["burner_flame"])

    # Gas valve dial knobs (street-side plate & chef-side control)
    for side_y in (-0.56, 0.58):
        sy_sgn = -1.0 if side_y < 0 else 1.0
        make_beveled_box(
            f"valve_plate_{sy_sgn:+.0f}", (0.14, 0.020, 0.11),
            loc=(wx, side_y, 0.805), mat=mats["brass_trim"], bevel=0.0, segs=0,
        )
        make_lathe(
            f"valve_knob_{sy_sgn:+.0f}",
            [(0.028, 0.0), (0.028, 0.018), (0.022, 0.034), (0.012, 0.038)],
            segs=10, loc=(wx, side_y + sy_sgn * 0.010, 0.805),
            rot=(-sy_sgn * math.pi * 0.5, 0, 0), mat=mats["cast_iron"], cap_top=True,
        )
        make_beveled_box(
            f"valve_tab_{sy_sgn:+.0f}", (0.012, 0.024, 0.050),
            loc=(wx, side_y + sy_sgn * 0.034, 0.805), mat=mats["enamel_paint_crimson"], bevel=0.0, segs=0,
        )

    # Lathed spun carbon-steel wok with riveted brass ring handle + turned wooden helper handle
    wok_prof = [
        (0.001, 0.0), (0.105, 0.014), (0.205, 0.056), (0.268, 0.118),
        (0.285, 0.150), (0.275, 0.156), (0.258, 0.122), (0.196, 0.062),
        (0.098, 0.022), (0.001, 0.010),
    ]
    make_lathe("seasoned_wok", wok_prof, segs=20, loc=(wx, wy, wz), mat=mats["cast_iron"])
    # Brass helper ear ring on -X side
    make_torus("wok_handle_l", 0.044, 0.009, maj_seg=12, min_seg=5, loc=(wx - 0.305, wy, wz + 0.145), rot=(0, math.pi * 0.38, 0), mat=mats["brass_trim"])
    make_beveled_box("wok_rivet_l", (0.038, 0.052, 0.018), loc=(wx - 0.272, wy, wz + 0.136), mat=mats["brass_trim"], bevel=0.0, segs=0)
    # Turned cedar wooden main handle angled up-right (+X)
    make_tube(
        "wok_handle_ferrule",
        [(wx + 0.268, wy, wz + 0.134), (wx + 0.345, wy, wz + 0.168)],
        0.013, segs_ring=8, mat=mats["brass_trim"], samples_per_seg=1,
    )
    make_lathe(
        "wok_handle_wood",
        [(0.016, 0.0), (0.021, 0.055), (0.023, 0.13), (0.019, 0.165), (0.008, 0.172)],
        segs=10, loc=(wx + 0.340, wy, wz + 0.166), rot=(0, 1.15, 0), mat=mats["cedar_wood"], cap_bottom=True, cap_top=True,
    )
    # Steel ladle resting diagonally behind wok
    make_tube(
        "wok_ladle_stem",
        [(0.22, 0.14, 0.968), (0.34, 0.28, 1.005), (0.48, 0.42, 1.045)],
        0.006, segs_ring=5, mat=mats["brushed_steel"], samples_per_seg=1,
    )
    make_lathe(
        "wok_ladle_scoop",
        [(0.001, 0.0), (0.036, 0.010), (0.048, 0.030), (0.044, 0.032), (0.032, 0.014), (0.001, 0.005)],
        segs=10, loc=(0.20, 0.12, 0.958), rot=(0.15, -0.1, 0.7), mat=mats["brushed_steel"],
    )

    # --- Sculpted Countertop Clutter (ZERO plain cylinders!) ---
    # 1. Hero filled ramen bowl (street-left corner)
    make_ramen_bowl_assembly("counter_ramen_bowl", loc=(-0.64, -0.44, 0.951), scale=1.0, mats=mats, hi_res=False)

    # 2. Stack of 4 concave lathed ceramic ramen bowls
    stack_prof = [
        (0.001, 0.004), (0.044, 0.004), (0.047, 0.0), (0.052, 0.0), (0.054, 0.012),
        (0.072, 0.030), (0.089, 0.055), (0.095, 0.076), (0.089, 0.077),
        (0.082, 0.056), (0.064, 0.032), (0.044, 0.016), (0.001, 0.014),
    ]
    for s in range(4):
        make_lathe(
            f"stack_bowl_{s}", stack_prof, segs=12,
            loc=(-0.96 + (s % 2) * 0.005, -0.18 + (s * 0.003), 0.968 + s * 0.042),
            mat=mats["ceramic_glaze"] if s % 2 == 0 else mats["ceramic_glaze_cream"],
            cap_bottom=(s == 0),
        )

    # 3. Glazed ceramic chopstick jar holding 11 fanned chopsticks
    make_chopstick_holder("chopstick_jar", loc=(-0.40, -0.40, 0.968), mats=mats)

    # 4. Sculpted glass condiment bottles (soy, chili, sesame)
    make_condiment_bottle("bottle_soy", kind="soy", loc=(-0.22, -0.34, 0.968), rot_z=0.35, mats=mats)
    make_condiment_bottle("bottle_chili", kind="chili", loc=(-0.11, -0.40, 0.968), rot_z=-0.42, mats=mats)
    make_condiment_bottle("bottle_sesame", kind="sesame", loc=(-0.01, -0.32, 0.968), rot_z=0.18, mats=mats)

    # 5. 3-tier woven bamboo steamer basket with domed slatted lid
    make_bamboo_steamer_stack("bamboo_steamer", tiers=3, radius=0.172, loc=(-0.78, 0.16, 0.968), mats=mats)

    # --- Structural Mortise-and-Tenon Cedar Framing with Knee Braces ---
    post_xs = (-1.04, 1.04)
    post_ys = (-0.52, 0.52)
    for sx in post_xs:
        for sy in post_ys:
            is_front = sy < 0
            ph = 1.44 if is_front else 1.62
            make_beveled_box(
                f"post_{sx:+.2f}_{sy:+.2f}", (0.088, 0.088, ph),
                loc=(sx, sy, 0.95 + ph * 0.5), mat=mats["dark_timber"], bevel=0.010, segs=2,
            )
            # Tenon collar bracket at countertop junction
            make_beveled_box(
                f"post_collar_{sx:+.2f}_{sy:+.2f}", (0.112, 0.112, 0.055),
                loc=(sx, sy, 0.978), mat=mats["cast_iron"], bevel=0.008, segs=1,
            )
            # Diagonal knee brace inwards along X to eaves beam
            in_x = -1.0 if sx > 0 else 1.0
            top_z = 2.38 if is_front else 2.56
            make_beveled_box(
                f"brace_x_{sx:+.2f}_{sy:+.2f}", (0.34, 0.056, 0.056),
                loc=(sx + in_x * 0.15, sy, top_z - 0.16),
                rot=(0, in_x * 0.78, 0), mat=mats["cedar_wood"], bevel=0.007, segs=1,
            )
        # Side tie-beam connecting front & back posts + front/back knee brace
        make_beveled_box(
            f"side_beam_{sx:+.2f}", (0.072, 1.18, 0.078),
            loc=(sx, 0.0, 2.47), rot=(0.16, 0, 0), mat=mats["dark_timber"], bevel=0.008, segs=1,
        )

    # Front & back eaves beams + fascia trim
    make_beveled_box("front_beam", (2.60, 0.095, 0.095), loc=(0, -0.52, 2.38), mat=mats["dark_timber"], bevel=0.012, segs=2)
    make_beveled_box("back_beam", (2.60, 0.095, 0.095), loc=(0, 0.52, 2.56), mat=mats["dark_timber"], bevel=0.012, segs=2)

    # 5 Pitched timber rafters beneath the wavy corrugated roof
    for ri, rx in enumerate((-1.14, -0.57, 0.0, 0.57, 1.14)):
        make_beveled_box(
            f"rafter_{ri}", (0.052, 1.62, 0.064),
            loc=(rx, -0.02, 2.48), rot=(0.16, 0, 0), mat=mats["cedar_wood"], bevel=0.006, segs=1,
        )

    # Real wavy sinusoidal corrugated metal roof!
    make_corrugated_roof(
        "corrugated_roof", width=2.72, depth=1.68, thickness=0.014,
        loc=(0, -0.03, 2.525), pitch_rad=0.16, mat=mats["corrugated_tin"],
        wave_amp=0.022, waves=11.0, segs_x=36, segs_y=2,
    )
    # Draped subtle wax-tarp rain valance flap hanging from front eaves lip (shows crisp corrugated wave overhang!)
    make_corrugated_roof(
        "rain_tarp_flap", width=2.66, depth=0.17, thickness=0.008,
        loc=(0, -0.84, 2.285), pitch_rad=1.40, mat=mats["rain_tarp"],
        wave_amp=0.009, waves=7.0, segs_x=20, segs_y=1,
    )

    # Softly pleated 5-panel Noren curtain UV-mapped cleanly to noren_indigo.png!
    make_noren_curtain("stall_noren", width=2.12, height=0.45, loc=(0, -0.60, 1.98), mats=mats)

    # Brass ticket rail + curled cream paper order slips
    make_tube("ticket_rail", [(-0.74, -0.45, 1.98), (0.48, -0.45, 1.98)], 0.012, segs_ring=6, mat=mats["brass_trim"], samples_per_seg=1)
    for ti, (tx, th) in enumerate(((-0.56, 0.19), (-0.30, 0.15), (-0.04, 0.21), (0.24, 0.16))):
        bm = bmesh.new()
        uv_l = bm.loops.layers.uv.verify()
        cols = []
        for iv in range(4):
            tv = iv / 3
            z = 1.975 - tv * th
            y = -0.452 - 0.018 * (tv ** 2) * (1.0 if ti % 2 == 0 else -0.6)
            v0 = bm.verts.new((tx - 0.048, y, z))
            v1 = bm.verts.new((tx + 0.048, y, z))
            cols.append((v0, v1))
        for iv in range(3):
            f = bm.faces.new((cols[iv][0], cols[iv][1], cols[iv + 1][1], cols[iv + 1][0]))
            for lp in f.loops:
                lp[uv_l].uv = (0.5, 0.5)
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.003)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        _new_obj(f"ticket_slip_{ti}", bm, mats["enamel_paint_cream"], smooth=True)

    # Wrought-iron swan-neck hooks + 2 ribbed chochin paper lanterns UV-mapped to lantern_washi.png
    for sx, var in ((-1, "amber"), (1, "red")):
        hook_pts = [
            (sx * 1.04, -0.54, 2.34),
            (sx * 1.15, -0.62, 2.36),
            (sx * 1.24, -0.68, 2.33),
            (sx * 1.24, -0.68, 2.28),
        ]
        make_tube(f"lantern_hook_{var}", hook_pts, 0.009, segs_ring=6, mat=mats["cast_iron"], samples_per_seg=2)
        make_ribbed_lantern(
            f"stall_lantern_{var}", radius=0.132, height=0.31,
            loc=(sx * 1.24, -0.68, 1.98), mats=mats, variant=var,
            segs_rad=16, segs_ring=9, n_ribs=9, add_cord=True, cord_len=0.06,
        )

    # Warm under-awning brass-bracket bar light (subtle neon_glass_amber)
    make_tube("under_awning_light", [(-0.56, -0.64, 2.31), (0.56, -0.64, 2.31)], 0.014, segs_ring=6, mat=mats["neon_glass_amber"], samples_per_seg=1)
    for bx in (-0.42, 0.42):
        make_beveled_box(f"light_bracket_{bx:+.2f}", (0.025, 0.06, 0.045), loc=(bx, -0.60, 2.32), mat=mats["brass_trim"], bevel=0.0, segs=0)


# ---------------------------------------------------------------------------
# 2. Matcha / Boba Drink Bar — drink_bar.glb
# ---------------------------------------------------------------------------

def build_drink_bar(mats):
    make_beveled_box("bar_plinth", (2.14, 1.14, 0.07), loc=(0, 0, 0.035), mat=mats["dark_timber"], bevel=0.012, segs=2)
    make_beveled_box("bar_body", (2.04, 1.06, 0.85), loc=(0, 0, 0.49), mat=mats["enamel_paint_teal"], bevel=0.022, segs=2)
    # Recessed glazed tile ribs on front (-Y)
    for i in range(-7, 8):
        make_beveled_box(
            f"bar_tile_{i}", (0.11, 0.022, 0.56),
            loc=(i * 0.125, -0.535, 0.48), mat=mats["enamel_paint_teal"] if i % 2 == 0 else mats["enamel_paint_cream"],
            bevel=0.006, segs=1,
        )
    # Brass toe-kick bar & corner trim
    make_tube("bar_footrest", [(-0.90, -0.64, 0.18), (0.90, -0.64, 0.18)], 0.016, segs_ring=8, mat=mats["brass_trim"], samples_per_seg=2)
    for bx in (-0.75, 0.75):
        make_tube(f"bar_fbr_{bx:+.2f}", [(bx, -0.53, 0.18), (bx, -0.64, 0.18)], 0.010, segs_ring=6, mat=mats["cast_iron"], samples_per_seg=2)

    # Cedar countertop (Z=0.95m)
    make_beveled_box("bar_counter", (2.22, 1.24, 0.07), loc=(0, -0.04, 0.915), mat=mats["cedar_wood"], bevel=0.016, segs=2)
    make_beveled_box("bar_prep_slate", (1.10, 0.58, 0.018), loc=(0.48, 0.02, 0.958), mat=mats["slate_prep"], bevel=0.004, segs=1)

    # Curved clear glass topping display case on left (-X)
    make_beveled_box("case_frame_bot", (0.92, 0.44, 0.028), loc=(-0.48, -0.14, 0.964), mat=mats["brass_trim"], bevel=0.005, segs=1)
    for cx in (-0.91, -0.05):
        make_tube(
            f"case_arch_{cx:+.2f}",
            [(cx, 0.06, 0.97), (cx, 0.06, 1.29), (cx, -0.12, 1.29), (cx, -0.31, 1.18), (cx, -0.34, 0.97)],
            0.010, segs_ring=8, mat=mats["brass_trim"], samples_per_seg=4,
        )
    # Curved glass sneeze hood
    gbm = bmesh.new()
    guv = gbm.loops.layers.uv.verify()
    prof_pts = [(-0.34, 0.97), (-0.31, 1.17), (-0.21, 1.27), (-0.08, 1.29), (0.06, 1.29)]
    r_l, r_r = [], []
    for y, z in prof_pts:
        r_l.append(gbm.verts.new((-0.91, y, z)))
        r_r.append(gbm.verts.new((-0.05, y, z)))
    for i in range(len(prof_pts) - 1):
        f = gbm.faces.new((r_l[i], r_r[i], r_r[i + 1], r_l[i + 1]))
        for lp in f.loops:
            lp[guv].uv = (0.5, 0.5)
    bmesh.ops.solidify(gbm, geom=list(gbm.faces), thickness=0.006)
    bmesh.ops.recalc_face_normals(gbm, faces=gbm.faces)
    _new_obj("boba_glass_hood", gbm, mats["display_glass"], smooth=True)
    # 3 recessed topping garnish trays inside case
    for ti, tx in enumerate((-0.74, -0.48, -0.22)):
        make_beveled_box(f"topping_tray_{ti}", (0.21, 0.28, 0.048), loc=(tx, -0.13, 0.996), mat=mats["brushed_steel"], bevel=0.006, segs=1)
        tmat = (mats["enamel_paint_amber"], mats["cast_iron"], mats["enamel_paint_crimson"])[ti]
        make_beveled_box(f"topping_fill_{ti}", (0.17, 0.23, 0.032), loc=(tx, -0.13, 1.014), mat=tmat, bevel=0.008, segs=1)

    # 2 Lathed stainless tea urns with brass spigots & lids
    urn_prof = [
        (0.001, 0.0), (0.095, 0.0), (0.105, 0.025), (0.072, 0.068),
        (0.118, 0.095), (0.122, 0.305), (0.128, 0.320), (0.112, 0.338),
        (0.082, 0.362), (0.022, 0.382), (0.001, 0.384),
    ]
    for ui, ux in enumerate((0.18, 0.48)):
        make_lathe(f"tea_urn_{ui}", urn_prof, segs=22, loc=(ux, 0.08, 0.967), mat=mats["brushed_steel"], cap_bottom=True)
        make_torus(f"urn_band_{ui}", 0.124, 0.007, maj_seg=22, min_seg=6, loc=(ux, 0.08, 1.16), mat=mats["brass_trim"])
        # Curved brass spigot
        make_tube(
            f"urn_spigot_{ui}",
            [(ux, -0.04, 1.06), (ux, -0.095, 1.06), (ux, -0.110, 1.032)],
            0.010, segs_ring=8, mat=mats["brass_trim"], samples_per_seg=3,
        )
        make_beveled_box(f"urn_tap_key_{ui}", (0.048, 0.014, 0.014), loc=(ux, -0.085, 1.086), mat=mats["enamel_paint_crimson"], bevel=0.003, segs=1)

    # 3 Sculpted syrup pump bottles + cocktail shaker tin
    for si, (sx, gmat) in enumerate(((0.74, mats["bottle_sesame"]), (0.85, mats["bottle_chili"]), (0.96, mats["enamel_paint_teal"]))):
        bprof = [(0.001, 0.0), (0.036, 0.0), (0.038, 0.135), (0.020, 0.175), (0.017, 0.215), (0.021, 0.222)]
        make_lathe(f"syrup_bottle_{si}", bprof, segs=16, loc=(sx, -0.04, 0.967), mat=gmat, cap_bottom=True, cap_top=True)
        make_tube(
            f"syrup_pump_{si}",
            [(sx, -0.04, 1.188), (sx, -0.04, 1.242), (sx, -0.095, 1.242), (sx, -0.115, 1.226)],
            0.005, segs_ring=6, mat=mats["brass_trim"], samples_per_seg=2,
        )
    shaker_prof = [(0.001, 0.0), (0.036, 0.0), (0.048, 0.12), (0.044, 0.175), (0.028, 0.212), (0.024, 0.225), (0.001, 0.228)]
    make_lathe("shaker_tin", shaker_prof, segs=18, loc=(0.78, -0.26, 0.967), mat=mats["brushed_steel"], cap_bottom=True)

    # Canopy posts, knee braces, wavy tin roof & 2 warm copper dome pendant lamps
    for sx in (-1, 1):
        make_beveled_box(f"bar_post_{sx:+d}", (0.082, 0.082, 1.56), loc=(sx * 0.96, 0.36, 1.72), mat=mats["cast_iron"], bevel=0.010, segs=2)
        make_beveled_box(f"bar_arm_{sx:+d}", (0.068, 1.06, 0.072), loc=(sx * 0.96, -0.06, 2.45), rot=(0.12, 0, 0), mat=mats["dark_timber"], bevel=0.008, segs=1)
        make_beveled_box(f"bar_brace_{sx:+d}", (0.052, 0.34, 0.052), loc=(sx * 0.96, 0.22, 2.30), rot=(-0.78, 0, 0), mat=mats["cedar_wood"], bevel=0.006, segs=1)
    make_beveled_box("bar_front_beam", (2.34, 0.082, 0.082), loc=(0, -0.52, 2.39), mat=mats["dark_timber"], bevel=0.010, segs=1)
    make_corrugated_roof(
        "bar_roof", width=2.42, depth=1.50, thickness=0.013,
        loc=(0, -0.06, 2.49), pitch_rad=0.12, mat=mats["corrugated_tin"],
        wave_amp=0.020, waves=10.0, segs_x=40, segs_y=5,
    )
    # 2 copper dome pendant lamps with glowing inner bulbs
    dome_prof = [(0.115, 0.0), (0.105, 0.045), (0.072, 0.082), (0.026, 0.102), (0.018, 0.125)]
    for lx in (-0.52, 0.44):
        make_tube(f"pendant_cord_{lx:+.2f}", [(lx, -0.18, 2.42), (lx, -0.18, 2.02)], 0.006, segs_ring=6, mat=mats["cast_iron"], samples_per_seg=2)
        make_lathe(f"pendant_dome_{lx:+.2f}", dome_prof, segs=20, loc=(lx, -0.18, 1.91), mat=mats["copper_trim"], cap_top=True)
        make_lathe(
            f"pendant_bulb_{lx:+.2f}", [(0.001, 0.0), (0.028, 0.018), (0.022, 0.045), (0.001, 0.052)],
            segs=12, loc=(lx, -0.18, 1.895), mat=mats["neon_glass_amber"],
        )
    # Signature cyan neon bar under front fascia
    make_tube("bar_neon_strip", [(-0.68, -0.60, 2.34), (0.68, -0.60, 2.34)], 0.018, segs_ring=10, mat=mats["neon_glass_cyan"], samples_per_seg=2)


# ---------------------------------------------------------------------------
# 3. Graceful Torii-Inspired Gateway — lantern_arch.glb
# ---------------------------------------------------------------------------

def build_lantern_arch(mats):
    for sx in (-1, 1):
        px = sx * 0.96
        # Carved stepped stone plinth base (nemaki)
        plinth_prof = [
            (0.001, 0.0), (0.195, 0.0), (0.195, 0.08), (0.165, 0.115),
            (0.145, 0.24), (0.132, 0.27), (0.112, 0.29),
        ]
        make_lathe(f"stone_base_{sx:+d}", plinth_prof, segs=12, loc=(px, 0, 0), mat=mats["stone_plinth"], smooth=False, cap_bottom=True)
        # Slightly inward-canted dark timber main pillar (hashira)
        make_lathe(
            f"arch_post_{sx:+d}",
            [(0.098, 0.0), (0.092, 1.2), (0.084, 2.52)],
            segs=16, loc=(px, 0, 0.27), rot=(0, -sx * 0.032, 0), mat=mats["dark_timber"], cap_top=True,
        )
        # Brass mounting rings & wrought-iron brace brackets
        make_torus(f"post_collar_lo_{sx:+d}", 0.100, 0.010, maj_seg=16, min_seg=6, loc=(px, 0, 0.31), mat=mats["brass_trim"])
        make_torus(f"post_collar_hi_{sx:+d}", 0.089, 0.012, maj_seg=16, min_seg=6, loc=(px - sx * 0.072, 0, 2.66), mat=mats["brass_trim"])
        make_beveled_box(
            f"iron_brace_{sx:+d}", (0.28, 0.042, 0.042),
            loc=(px - sx * 0.18, 0, 2.38), rot=(0, sx * 0.72, 0), mat=mats["cast_iron"], bevel=0.005, segs=1,
        )

    # Secondary cross-beam (nuki) with protruding tenon wedges
    make_beveled_box("nuki_beam", (2.34, 0.10, 0.105), loc=(0, 0, 2.46), mat=mats["dark_timber"], bevel=0.014, segs=2)
    for sx in (-1, 1):
        make_beveled_box(f"nuki_wedge_{sx:+d}", (0.06, 0.135, 0.045), loc=(sx * 0.89, 0, 2.46), mat=mats["brass_trim"], bevel=0.006, segs=1)

    # Sweeping upturned curved Torii top beam (kasagi + shimaki)
    def _build_curved_beam(name, span, z_base, lift, width_y, thick_z, mat):
        bm = bmesh.new()
        segs = 24
        rings = []
        for i in range(segs + 1):
            tx = -1.0 + 2.0 * (i / segs)
            x = tx * span * 0.5
            z = z_base + lift * (abs(tx) ** 2.35)
            # Subtle upward taper at tips
            wy = width_y * (0.94 + 0.16 * abs(tx)) * 0.5
            tz = thick_z * (0.92 + 0.20 * abs(tx)) * 0.5
            tip_tilt = tx * 0.24
            pts = [(-wy, -tz), (wy, -tz), (wy, tz), (-wy, tz)]
            ring = []
            for py, pz in pts:
                rx = x + pz * math.sin(tip_tilt)
                rz = z + pz * math.cos(tip_tilt)
                ring.append(bm.verts.new((rx, py, rz)))
            rings.append(ring)
        for i in range(segs):
            for k in range(4):
                kn = (k + 1) % 4
                bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.010, segments=1, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        _box_project_uv(bm, 1.0)
        _new_obj(name, bm, mat, smooth=True)

    _build_curved_beam("kasagi_top", 2.86, 2.86, 0.22, 0.26, 0.10, mats["dark_timber"])
    _build_curved_beam("shimaki_red", 2.66, 2.76, 0.18, 0.19, 0.085, mats["enamel_paint_crimson"])

    # Central framed wooden name plaque (gakuzuka)
    make_beveled_box("plaque_frame", (0.34, 0.11, 0.34), loc=(0, 0, 2.62), mat=mats["dark_timber"], bevel=0.012, segs=2)
    make_beveled_box("plaque_face", (0.26, 0.125, 0.26), loc=(0, 0, 2.62), mat=mats["enamel_paint_crimson"], bevel=0.006, segs=1)
    make_torus("plaque_emblem", 0.072, 0.012, maj_seg=18, min_seg=6, loc=(0, -0.068, 2.62), rot=(math.pi * 0.5, 0, 0), mat=mats["brass_trim"])

    # 3 hanging ribbed chochin paper lanterns (UV-mapped lantern_washi.png)
    for i, lx in enumerate((-0.56, 0.0, 0.56)):
        var = "red" if i == 1 else "amber"
        r = 0.165 if i == 1 else 0.145
        h = 0.38 if i == 1 else 0.33
        make_ribbed_lantern(
            f"arch_lantern_{i}", radius=r, height=h, loc=(lx, -0.04, 2.04),
            mats=mats, variant=var, segs_rad=26, segs_ring=15, n_ribs=11,
            add_cord=True, cord_len=0.14,
        )


# ---------------------------------------------------------------------------
# 4. Charging & Dispatch Bay — scooter_pad.glb
# ---------------------------------------------------------------------------

def build_scooter_pad(mats):
    # Beveled concrete/cast-iron deck slab with diamond-plate raised edges
    make_beveled_box("pad_deck", (2.22, 1.62, 0.085), loc=(0, 0, 0.0425), mat=mats["stone_plinth"], bevel=0.020, segs=2)
    make_beveled_box("pad_inner_plate", (1.92, 1.24, 0.018), loc=(0, 0, 0.089), mat=mats["cast_iron"], bevel=0.008, segs=1)
    # Recessed glowing cyan bay guide strips
    for sy in (-0.70, 0.70):
        make_beveled_box(f"pad_neon_{sy:+.2f}", (1.98, 0.055, 0.020), loc=(0, sy, 0.095), mat=mats["neon_glass_cyan"], bevel=0.005, segs=1)
    # Beveled wheel-stop curb blocks
    for wx in (-0.42, 0.36):
        make_beveled_box(f"wheel_stop_{wx:+.2f}", (0.48, 0.14, 0.095), loc=(wx, 0.38, 0.13), mat=mats["enamel_paint_amber"], bevel=0.022, segs=2)

    # Weather-hooded charging bollard with recessed glowing screen + coiled charge cable
    make_beveled_box("bollard_body", (0.28, 0.24, 1.04), loc=(-0.82, 0.44, 0.60), mat=mats["enamel_paint_cream"], bevel=0.028, segs=2)
    make_beveled_box("bollard_hood", (0.34, 0.34, 0.085), loc=(-0.82, 0.40, 1.13), rot=(0.14, 0, 0), mat=mats["cast_iron"], bevel=0.016, segs=2)
    make_beveled_box("bollard_screen_frame", (0.21, 0.04, 0.18), loc=(-0.82, 0.315, 0.88), mat=mats["cast_iron"], bevel=0.008, segs=1)
    make_beveled_box("bollard_screen", (0.17, 0.022, 0.14), loc=(-0.82, 0.298, 0.88), mat=mats["neon_glass_cyan"], bevel=0.004, segs=1)
    make_tube(
        "charge_cable",
        [(-0.68, 0.42, 0.68), (-0.56, 0.38, 0.56), (-0.58, 0.24, 0.34), (-0.68, 0.30, 0.24), (-0.70, 0.38, 0.46)],
        0.012, segs_ring=8, mat=mats["rubber_tire"], samples_per_seg=4,
    )

    # 2 Sculpted padded thermal delivery bags with straps & top handles
    for bi, (bx, by, bz, sz, mat_b, rot_z) in enumerate((
        (0.70, 0.40, 0.275, (0.48, 0.44, 0.38), mats["enamel_paint_amber"], -0.10),
        (0.68, 0.38, 0.625, (0.42, 0.38, 0.32), mats["enamel_paint_teal"], 0.16),
    )):
        make_beveled_box(f"bag_body_{bi}", sz, loc=(bx, by, bz), rot=(0, 0, rot_z), mat=mat_b, bevel=0.042, segs=3, smooth=True)
        # Zipper seam welt & lid flap overhang
        make_beveled_box(
            f"bag_lid_{bi}", (sz[0] * 1.03, sz[1] * 1.03, 0.075),
            loc=(bx, by, bz + sz[2] * 0.38), rot=(0, 0, rot_z), mat=mat_b, bevel=0.024, segs=2, smooth=True,
        )
        make_tube(
            f"bag_handle_{bi}",
            [(-0.10, 0.0, sz[2] * 0.50), (-0.06, 0.0, sz[2] * 0.66), (0.06, 0.0, sz[2] * 0.66), (0.10, 0.0, sz[2] * 0.50)],
            0.012, segs_ring=8, mat=mats["rubber_tire"], loc=(bx, by, bz), rot=(0, 0, rot_z), samples_per_seg=3,
        )
        # Reflective front clasp strap
        make_beveled_box(
            f"bag_strap_{bi}", (0.07, 0.025, sz[2] * 0.58),
            loc=(bx, by - sz[1] * 0.505, bz), rot=(0, 0, rot_z), mat=mats["enamel_paint_cream"], bevel=0.005, segs=1,
        )

    # Curved street dispatch sign post
    make_tube(
        "sign_pole",
        [(0.96, -0.58, 0.08), (0.96, -0.58, 1.56), (0.92, -0.58, 1.98), (0.72, -0.58, 2.08)],
        0.032, segs_ring=10, mat=mats["brushed_steel"], samples_per_seg=4,
    )
    make_lathe("sign_base_flange", [(0.095, 0.08), (0.095, 0.115), (0.048, 0.13)], segs=12, mat=mats["cast_iron"], loc=(0.96, -0.58, 0.0))
    make_beveled_box("dispatch_sign_housing", (0.70, 0.095, 0.36), loc=(0.68, -0.58, 1.98), mat=mats["cast_iron"], bevel=0.020, segs=2)
    make_beveled_box("dispatch_sign_glow", (0.60, 0.105, 0.26), loc=(0.68, -0.58, 1.98), mat=mats["neon_glass_cyan"], bevel=0.008, segs=1)


# ---------------------------------------------------------------------------
# 5. Culinary-Alchemical Flavor Alembic — auto_mixer.glb
# ---------------------------------------------------------------------------

def build_auto_mixer(mats):
    # Riveted beveled cast-iron plinth & satin-steel body cabinet
    make_beveled_box("mixer_base", (1.96, 1.18, 0.09), loc=(0, 0, 0.045), mat=mats["cast_iron"], bevel=0.022, segs=2)
    make_beveled_box("mixer_cabinet", (1.84, 1.06, 0.86), loc=(0, 0, 0.51), mat=mats["slate_prep"], bevel=0.034, segs=3)
    # Recessed brass trim bands + corner rivets
    make_beveled_box("mixer_band_top", (1.88, 1.10, 0.045), loc=(0, 0, 0.90), mat=mats["brass_trim"], bevel=0.009, segs=1)
    make_beveled_box("mixer_band_bot", (1.88, 1.10, 0.045), loc=(0, 0, 0.14), mat=mats["brass_trim"], bevel=0.009, segs=1)
    for rx in (-0.82, -0.40, 0.0, 0.40, 0.82):
        for rz in (0.24, 0.78):
            make_lathe(f"rivet_{rx:+.2f}_{rz:.2f}", [(0.015, 0), (0.012, 0.012), (0.001, 0.015)], segs=8, loc=(rx, -0.53, rz), rot=(math.pi * 0.5, 0, 0), mat=mats["brass_trim"])

    # 2 Front pressure dial gauges + spoked brass handwheel valve
    for gx in (-0.54, 0.54):
        make_lathe(
            f"gauge_bezel_{gx:+.2f}",
            [(0.095, 0.0), (0.102, 0.016), (0.102, 0.042), (0.088, 0.045)],
            segs=20, loc=(gx, -0.53, 0.62), rot=(math.pi * 0.5, 0, 0), mat=mats["brass_trim"],
        )
        make_lathe(
            f"gauge_face_{gx:+.2f}",
            [(0.001, 0.0), (0.084, 0.0)],
            segs=18, loc=(gx, -0.568, 0.62), rot=(math.pi * 0.5, 0, 0), mat=mats["enamel_paint_cream"],
        )
        make_beveled_box(
            f"gauge_needle_{gx:+.2f}", (0.012, 0.012, 0.068),
            loc=(gx + 0.014, -0.574, 0.634), rot=(0, -0.65 if gx < 0 else 0.48, 0),
            mat=mats["enamel_paint_crimson"], bevel=0.002, segs=1,
        )
    # Spoked brass valve wheel front-center
    make_tube("valve_stem", [(0, -0.52, 0.44), (0, -0.66, 0.44)], 0.024, segs_ring=10, mat=mats["cast_iron"], samples_per_seg=2)
    make_torus("valve_wheel", 0.135, 0.018, maj_seg=20, min_seg=8, loc=(0, -0.66, 0.44), rot=(math.pi * 0.5, 0, 0), mat=mats["enamel_paint_crimson"])
    for s in range(4):
        th = s * math.pi * 0.5 + 0.4
        make_tube(
            f"valve_spoke_{s}",
            [(0, -0.66, 0.44), (math.cos(th) * 0.13, -0.66, 0.44 + math.sin(th) * 0.13)],
            0.011, segs_ring=6, mat=mats["brass_trim"], samples_per_seg=1,
        )

    # 3 Curved round-bottom glass reagent flasks with glowing cores & brass collars
    flask_prof = [
        (0.001, 0.0), (0.092, 0.008), (0.155, 0.065), (0.188, 0.165),
        (0.186, 0.285), (0.145, 0.385), (0.078, 0.475), (0.068, 0.565), (0.088, 0.615),
    ]
    core_prof = [
        (0.001, 0.03), (0.082, 0.036), (0.138, 0.085), (0.162, 0.175),
        (0.156, 0.265), (0.095, 0.320), (0.001, 0.325),
    ]
    neon_mats = (mats["neon_glass_magenta"], mats["neon_glass_cyan"], mats["neon_glass_amber"])
    for i, fx in enumerate((-0.48, 0.0, 0.48)):
        # Flanged brass cradle collar on countertop
        make_lathe(f"flask_cradle_{i}", [(0.165, 0.935), (0.185, 0.955), (0.168, 1.00), (0.140, 1.00)], segs=20, loc=(fx, 0.14, 0.0), mat=mats["brass_trim"])
        make_lathe(f"flask_core_{i}", core_prof, segs=20, loc=(fx, 0.14, 0.955), mat=neon_mats[i])
        make_lathe(f"flask_glass_{i}", flask_prof, segs=22, loc=(fx, 0.14, 0.955), mat=mats["display_glass"])
        make_torus(f"flask_neck_ring_{i}", 0.082, 0.014, maj_seg=18, min_seg=7, loc=(fx, 0.14, 1.54), mat=mats["brass_trim"])
        make_lathe(f"flask_cap_{i}", [(0.088, 1.57), (0.088, 1.62), (0.055, 1.65)], segs=16, loc=(fx, 0.14, 0.0), mat=mats["brass_trim"], cap_top=True)

    # Overhead curved brass manifold pipe linking all 3 flasks
    make_tube(
        "manifold_pipe",
        [(-0.48, 0.14, 1.64), (-0.42, 0.14, 1.92), (0.0, 0.14, 2.02), (0.42, 0.14, 1.92), (0.48, 0.14, 1.64)],
        0.026, segs_ring=10, mat=mats["brass_trim"], samples_per_seg=4,
    )
    make_tube("manifold_mid_drop", [(0.0, 0.14, 2.02), (0.0, 0.14, 1.64)], 0.022, segs_ring=8, mat=mats["brass_trim"], samples_per_seg=2)

    # Helical coiled copper condenser tube wrapping behind front hopper
    helix_pts = []
    for k in range(34):
        t = k / 33.0
        ang = t * 4.5 * 2.0 * math.pi
        hx = 0.0 + math.cos(ang) * 0.135
        hy = -0.26 + math.sin(ang) * 0.075
        hz = 1.24 + t * 0.42
        helix_pts.append((hx, hy, hz))
    make_tube("copper_condenser_coil", helix_pts, 0.014, segs_ring=7, mat=mats["copper_trim"], samples_per_seg=1)

    # Central flared brass hopper bowl on front deck
    hopper_prof = [
        (0.085, 0.94), (0.115, 0.98), (0.185, 1.07), (0.275, 1.20),
        (0.285, 1.22), (0.268, 1.22), (0.172, 1.08), (0.092, 0.99),
    ]
    make_lathe("mixer_hopper", hopper_prof, segs=24, loc=(0.0, -0.26, 0.0), mat=mats["brass_trim"])
    make_tube("hopper_feed", [(0.0, 0.08, 1.88), (0.0, -0.26, 1.68), (0.0, -0.26, 1.64)], 0.020, segs_ring=8, mat=mats["copper_trim"], samples_per_seg=3)


# ---------------------------------------------------------------------------
# 6. Vintage Curved Japanese Scooter — delivery_scooter.glb
# ---------------------------------------------------------------------------

def build_delivery_scooter(mats):
    # Front (-Y = +Z Three.js) & Rear (+Y = -Z Three.js) spoked wheels grounded at Z=0
    make_wheel("wheel_front", outer_r=0.22, tube_r=0.058, width_scale=0.88, loc=(0, -0.56, 0.22), spokes=6, mats=mats)
    make_wheel("wheel_rear", outer_r=0.22, tube_r=0.062, width_scale=0.95, loc=(0, 0.54, 0.22), spokes=6, mats=mats)

    # Rounded front mudguard fender hugging wheel
    fender_pts = [
        (0, -0.78, 0.29), (0, -0.68, 0.44), (0, -0.54, 0.48), (0, -0.40, 0.40),
    ]
    bm = bmesh.new()
    f_curve = _catmull_rom(fender_pts, 4)
    rings = []
    for p in f_curve:
        r = [bm.verts.new((-0.075, p.y, p.z - 0.02)), bm.verts.new((-0.048, p.y, p.z)), bm.verts.new((0.048, p.y, p.z)), bm.verts.new((0.075, p.y, p.z - 0.02))]
        rings.append(r)
    for i in range(len(rings) - 1):
        for k in range(3):
            bm.faces.new((rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]))
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.014)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _box_project_uv(bm, 2.0)
    _new_obj("front_fender", bm, mats["enamel_paint_teal"], smooth=True)

    # Front fork legs
    for sx in (-1, 1):
        make_tube(
            f"fork_{sx:+d}",
            [(sx * 0.078, -0.56, 0.22), (sx * 0.076, -0.46, 0.56), (sx * 0.065, -0.39, 0.80)],
            0.018, segs_ring=8, mat=mats["brushed_steel"], samples_per_seg=2,
        )

    # Low sculpted floorboard & rounded vintage leg-shield apron
    make_beveled_box("floorboard", (0.42, 0.64, 0.085), loc=(0, -0.02, 0.26), mat=mats["cast_iron"], bevel=0.032, segs=2, smooth=True)
    make_beveled_box("floor_mat_trim", (0.34, 0.48, 0.016), loc=(0, -0.02, 0.308), mat=mats["rubber_tire"], bevel=0.008, segs=1)
    # Curved leg-shield fairing swept upward toward steering neck
    apron_bm = bmesh.new()
    apron_slices = [
        (-0.30, 0.26, 0.21, 0.04),
        (-0.36, 0.42, 0.23, 0.08),
        (-0.41, 0.62, 0.21, 0.10),
        (-0.39, 0.80, 0.17, 0.09),
        (-0.34, 0.90, 0.12, 0.07),
    ]
    arings = []
    for y, z, hw, arch in apron_slices:
        row = []
        for k in range(7):
            u = -1.0 + 2.0 * (k / 6.0)
            row.append(apron_bm.verts.new((u * hw, y - arch * (1.0 - u * u), z)))
        arings.append(row)
    for i in range(len(arings) - 1):
        for k in range(6):
            apron_bm.faces.new((arings[i][k], arings[i][k + 1], arings[i + 1][k + 1], arings[i + 1][k]))
    bmesh.ops.solidify(apron_bm, geom=list(apron_bm.faces), thickness=0.062)
    bmesh.ops.recalc_face_normals(apron_bm, faces=apron_bm.faces)
    _box_project_uv(apron_bm, 2.0)
    _new_obj("front_leg_shield", apron_bm, mats["enamel_paint_teal"], smooth=True)

    # Smooth sculpted rounded rear cowling (clean uniform multi-segment bevel, zero pinch creases)
    make_beveled_box(
        "rear_body_shell", (0.44, 0.68, 0.36),
        loc=(0, 0.39, 0.50), mat=mats["enamel_paint_teal"],
        bevel=0.105, segs=3, uv_scale=1.6, smooth=True,
    )

    # Cream vintage side trim stripe
    for sx in (-1, 1):
        make_tube(
            f"body_trim_{sx:+d}",
            [(sx * 0.215, 0.14, 0.52), (sx * 0.228, 0.39, 0.54), (sx * 0.205, 0.64, 0.51)],
            0.012, segs_ring=8, mat=mats["enamel_paint_cream"], samples_per_seg=3,
        )

    # Contoured stitched saddle seat (clean smooth pillow bevel, top at Z ~ 0.78m for courier Sit_Eat pose!)
    make_beveled_box(
        "scooter_seat", (0.29, 0.48, 0.13),
        loc=(0, 0.21, 0.725), mat=mats["dark_timber"],
        bevel=0.048, segs=3, uv_scale=2.5, smooth=True,
    )

    # Chrome steering neck, round headlamp bezel & glowing lens
    make_tube("steering_stem", [(0, -0.35, 0.72), (0, -0.32, 0.96)], 0.036, segs_ring=12, mat=mats["enamel_paint_teal"], samples_per_seg=2)
    make_lathe(
        "headlamp_bezel",
        [(0.062, 0.0), (0.088, 0.035), (0.094, 0.095), (0.082, 0.105)],
        segs=18, loc=(0, -0.39, 0.89), rot=(math.pi * 0.5, 0, 0), mat=mats["brushed_steel"], cap_bottom=True,
    )
    make_lathe(
        "headlamp_lens",
        [(0.001, 0.015), (0.072, 0.008), (0.078, 0.0)],
        segs=16, loc=(0, -0.495, 0.89), rot=(-math.pi * 0.5, 0, 0), mat=mats["neon_glass_amber"],
    )

    # Curved swept handlebars + rubber grips + stalk mirrors
    make_tube(
        "handlebars",
        [(-0.30, -0.24, 0.96), (-0.18, -0.30, 0.99), (0, -0.32, 0.96), (0.18, -0.30, 0.99), (0.30, -0.24, 0.96)],
        0.016, segs_ring=10, mat=mats["brushed_steel"], samples_per_seg=3,
    )
    for sx in (-1, 1):
        make_tube(
            f"grip_{sx:+d}",
            [(sx * 0.22, -0.28, 0.975), (sx * 0.31, -0.235, 0.958)],
            0.022, segs_ring=10, mat=mats["rubber_tire"], samples_per_seg=2,
        )
        make_tube(
            f"mirror_stalk_{sx:+d}",
            [(sx * 0.16, -0.30, 0.99), (sx * 0.21, -0.29, 1.13), (sx * 0.26, -0.28, 1.15)],
            0.006, segs_ring=6, mat=mats["brushed_steel"], samples_per_seg=3,
        )
        make_lathe(
            f"mirror_head_{sx:+d}", [(0.044, -0.010), (0.044, 0.010)],
            segs=14, loc=(sx * 0.27, -0.28, 1.155), rot=(math.pi * 0.5, 0, -sx * 0.25),
            mat=mats["brushed_steel"], cap_bottom=True, cap_top=True,
        )

    # Rear chrome luggage rack + sculpted insulated amber thermal trunk with brass clasps
    for sx in (-1, 1):
        make_tube(
            f"rack_side_{sx:+d}",
            [(sx * 0.16, 0.44, 0.68), (sx * 0.18, 0.78, 0.68), (sx * 0.16, 0.56, 0.46)],
            0.011, segs_ring=7, mat=mats["brushed_steel"], samples_per_seg=2,
        )
    make_beveled_box("thermal_trunk", (0.44, 0.40, 0.36), loc=(0, 0.65, 0.87), mat=mats["enamel_paint_amber"], bevel=0.042, segs=3, smooth=True)
    make_beveled_box("trunk_lid", (0.45, 0.41, 0.072), loc=(0, 0.65, 1.03), mat=mats["enamel_paint_amber"], bevel=0.022, segs=2, smooth=True)
    for sx in (-0.11, 0.11):
        make_beveled_box(f"trunk_clasp_{sx:+.2f}", (0.036, 0.022, 0.072), loc=(sx, 0.855, 0.99), mat=mats["brass_trim"], bevel=0.004, segs=1)
    # Taillight bezel & glowing lens
    make_beveled_box("taillight_lens", (0.19, 0.045, 0.058), loc=(0, 0.74, 0.56), mat=mats["neon_glass_magenta"], bevel=0.014, segs=2)

    # Angled chrome exhaust pipe along right side (+X)
    make_tube(
        "exhaust_pipe",
        [(0.14, 0.24, 0.26), (0.23, 0.42, 0.22), (0.25, 0.76, 0.30)],
        0.022, segs_ring=10, mat=mats["brushed_steel"], samples_per_seg=3, radii=(0.018, 0.034),
    )


# ---------------------------------------------------------------------------
# 7. Japanese Kei-Van Apothecary — midnight_van.glb
# ---------------------------------------------------------------------------

def build_midnight_van(mats):
    # Chassis rail
    make_beveled_box("van_chassis", (1.64, 3.60, 0.22), loc=(0, 0, 0.40), mat=mats["cast_iron"], bevel=0.028, segs=2)

    # 4 Treaded alloy wheels grounded at Z=0 (front at -Y = -1.12 => Three.js +Z = +1.12)
    for idx, (wx, wy) in enumerate(((-0.78, -1.12), (0.78, -1.12), (-0.78, 1.12), (0.78, 1.12))):
        make_wheel(f"van_wheel_{idx}", outer_r=0.33, tube_r=0.095, width_scale=0.95, loc=(wx, wy, 0.33), spokes=6, mats=mats)
        # Flared wheel arch lip over each wheel
        arch_pts = [
            (wx + (0.04 if wx > 0 else -0.04), wy - 0.39, 0.36),
            (wx + (0.08 if wx > 0 else -0.08), wy - 0.28, 0.64),
            (wx + (0.08 if wx > 0 else -0.08), wy, 0.72),
            (wx + (0.08 if wx > 0 else -0.08), wy + 0.28, 0.64),
            (wx + (0.04 if wx > 0 else -0.04), wy + 0.39, 0.36),
        ]
        make_tube(f"wheel_arch_{idx}", arch_pts, 0.044, segs_ring=8, mat=mats["cast_iron"], samples_per_seg=3)

    # Rounded Kei-van front cab (-Y street front)
    cab_bm = bmesh.new()
    bmesh.ops.create_cube(cab_bm, size=1.0, matrix=Matrix.Diagonal((1.68, 1.38, 1.48, 1.0)))
    bmesh.ops.bevel(cab_bm, geom=list(cab_bm.edges), offset=0.14, segments=3, affect="EDGES", clamp_overlap=True)
    for v in cab_bm.verts:
        # Sloped windshield rake on upper front face (-Y, +Z)
        if v.co.y < -0.35 and v.co.z > 0.12:
            v.co.y += (v.co.z - 0.12) * 0.32
    _box_project_uv(cab_bm, 0.9)
    _new_obj("van_cab", cab_bm, mats["dark_timber"], loc=(0, -1.10, 1.24), smooth=True)

    # Sloped windshield glass seated flush on the sloped cab front face + twin wipers + wing mirrors
    make_beveled_box("van_windshield", (1.40, 0.05, 0.56), loc=(0, -1.70, 1.54), rot=(-0.24, 0, 0), mat=mats["display_glass"], bevel=0.012, segs=1)
    for wx in (-0.36, 0.24):
        make_tube(
            f"wiper_{wx:+.2f}",
            [(wx - 0.10, -1.76, 1.29), (wx + 0.22, -1.74, 1.38)],
            0.008, segs_ring=6, mat=mats["cast_iron"], samples_per_seg=2,
        )
    for sx in (-1, 1):
        make_tube(
            f"van_mirror_arm_{sx:+d}",
            [(sx * 0.84, -1.48, 1.32), (sx * 0.98, -1.52, 1.36)],
            0.012, segs_ring=6, mat=mats["cast_iron"], samples_per_seg=1,
        )
        make_beveled_box(f"van_mirror_{sx:+d}", (0.08, 0.14, 0.20), loc=(sx * 1.00, -1.52, 1.38), mat=mats["cast_iron"], bevel=0.016, segs=2)

    # Slatted front grille, rounded bumper & round amber headlamps
    make_beveled_box("van_bumper", (1.76, 0.22, 0.20), loc=(0, -1.80, 0.54), mat=mats["brushed_steel"], bevel=0.045, segs=2, smooth=True)
    make_beveled_box("van_grille_recess", (0.78, 0.06, 0.22), loc=(0, -1.79, 0.82), mat=mats["cast_iron"], bevel=0.012, segs=1)
    for gi in range(-2, 3):
        make_beveled_box(f"grille_slat_{gi}", (0.72, 0.03, 0.018), loc=(0, -1.825, 0.82 + gi * 0.04), mat=mats["brushed_steel"], bevel=0.004, segs=1)
    for sx in (-1, 1):
        make_lathe(
            f"van_hl_bezel_{sx:+d}", [(0.11, 0.0), (0.12, 0.05), (0.105, 0.06)],
            segs=16, loc=(sx * 0.58, -1.76, 0.84), rot=(math.pi * 0.5, 0, 0), mat=mats["brushed_steel"], cap_bottom=True,
        )
        make_lathe(
            f"van_hl_lens_{sx:+d}", [(0.001, 0.02), (0.092, 0.01), (0.096, 0.0)],
            segs=14, loc=(sx * 0.58, -1.82, 0.84), rot=(-math.pi * 0.5, 0, 0), mat=mats["neon_glass_amber"],
        )

    # Rear corrugated cargo body (+Y) with open apothecary bay on +X side!
    # Back wall (+Y), left wall (-X), floor, front bulkhead, and roof
    make_beveled_box("cargo_floor", (1.70, 2.28, 0.14), loc=(0, 0.72, 0.55), mat=mats["cast_iron"], bevel=0.016, segs=1)
    make_beveled_box("cargo_back_wall", (1.70, 0.12, 1.50), loc=(0, 1.80, 1.30), mat=mats["cast_iron"], bevel=0.022, segs=2)
    make_beveled_box("cargo_left_wall", (0.12, 2.28, 1.50), loc=(-0.79, 0.72, 1.30), mat=mats["cast_iron"], bevel=0.022, segs=2)
    make_beveled_box("cargo_front_wall", (1.70, 0.10, 1.50), loc=(0, -0.37, 1.30), mat=mats["cast_iron"], bevel=0.018, segs=1)
    make_beveled_box("cargo_roof", (1.72, 2.30, 0.12), loc=(0, 0.72, 2.02), mat=mats["dark_timber"], bevel=0.028, segs=2)
    # Corrugated side ribs along closed -X side wall
    for ri in range(-5, 6):
        make_beveled_box(f"left_rib_{ri}", (0.028, 0.06, 1.18), loc=(-0.855, 0.72 + ri * 0.18, 1.32), mat=mats["corrugated_tin"], bevel=0.008, segs=1)
    # Right side lower apron skirt below serving flap
    make_beveled_box("right_lower_skirt", (0.12, 2.28, 0.42), loc=(0.79, 0.72, 0.74), mat=mats["cast_iron"], bevel=0.016, segs=1)

    # Warm-lit wooden apothecary interior back panel + 3 cedar spice shelves!
    make_beveled_box("interior_panel", (0.06, 2.02, 1.06), loc=(0.38, 0.72, 1.44), mat=mats["cedar_wood"], bevel=0.010, segs=1)
    # Warm strip glow under upper cargo ceiling lighting the bottles
    make_tube("interior_light_bar", [(0.62, -0.18, 1.92), (0.62, 1.62, 1.92)], 0.018, segs_ring=8, mat=mats["neon_glass_amber"], samples_per_seg=2)
    spice_mats = (mats["bottle_chili"], mats["bottle_sesame"], mats["bottle_soy"], mats["enamel_paint_teal"], mats["enamel_paint_amber"])
    jar_prof = [(0.001, 0.0), (0.036, 0.0), (0.038, 0.105), (0.024, 0.132), (0.026, 0.155)]
    for si, sz in enumerate((1.05, 1.32, 1.59)):
        make_beveled_box(f"spice_shelf_{si}", (0.32, 1.94, 0.032), loc=(0.56, 0.72, sz), mat=mats["dark_timber"], bevel=0.006, segs=1)
        for ji in range(5):
            jy = -0.02 + ji * 0.37 + (si % 2) * 0.08
            jmat = spice_mats[(si * 3 + ji) % len(spice_mats)]
            make_lathe(f"spice_jar_{si}_{ji}", jar_prof, segs=12, loc=(0.60, jy, sz + 0.016), mat=jmat, cap_bottom=True)
            make_lathe(f"spice_cap_{si}_{ji}", [(0.028, 0.148), (0.028, 0.168)], segs=10, loc=(0.60, jy, sz + 0.016), mat=mats["brass_trim"], cap_top=True)

    # Folding cedar serving counter flap (+X)
    make_beveled_box("van_counter_flap", (0.30, 2.02, 0.052), loc=(0.94, 0.72, 0.94), mat=mats["cedar_wood"], bevel=0.010, segs=2)

    # Raised gullwing side hatch (wavy corrugated sheet!) held by twin gas struts
    make_corrugated_roof(
        "van_gullwing_hatch", width=2.04, depth=1.08, thickness=0.016,
        loc=(1.32, 0.72, 1.96), pitch_rad=0.0, mat=mats["corrugated_tin"],
        wave_amp=0.018, waves=10.0, segs_x=34, segs_y=4,
    )
    # Orient hatch along +Y/+Z rotated properly around X first (hinge on van edge, outer lip down), then Z
    hatch = bpy.data.objects["van_gullwing_hatch"]
    hatch.rotation_euler = Euler((0.24, 0.0, math.pi * 0.5), "XYZ")
    # Twin pneumatic gas struts positioned cleanly at outer bay edges (zero spice-bottle clipping)
    for sy in (-0.28, 1.72):
        make_tube(
            f"gas_strut_{sy:+.2f}",
            [(0.82, sy, 1.44), (1.58, sy, 1.89)],
            0.014, segs_ring=8, mat=mats["brushed_steel"], samples_per_seg=2,
        )

    # Roof amber hazard lightbar seated snugly on cab roof + rear magenta kanji stripe
    make_beveled_box("van_hazard_mount", (1.12, 0.28, 0.07), loc=(0, -0.96, 1.97), mat=mats["cast_iron"], bevel=0.012, segs=1)
    make_beveled_box("van_hazard_bar", (1.02, 0.22, 0.13), loc=(0, -0.96, 2.06), mat=mats["neon_glass_amber"], bevel=0.032, segs=2, smooth=True)
    make_beveled_box("van_rear_sign", (1.64, 0.06, 0.22), loc=(0, 1.88, 1.56), mat=mats["neon_glass_magenta"], bevel=0.012, segs=1)


# ---------------------------------------------------------------------------
# 8. Standalone Chochin Paper Lantern — paper_lantern.glb
# ---------------------------------------------------------------------------

def build_paper_lantern(mats):
    # High-segment 28-rad x 18-ring ribbed oval chochin UV-mapped with lantern_washi.png
    make_ribbed_lantern(
        "paper_lantern", radius=0.16, height=0.38, loc=(0, 0, 0.30),
        mats=mats, variant="amber", segs_rad=28, segs_ring=18,
        n_ribs=12, add_cord=True, cord_len=0.08, add_tassel=True,
    )


# ---------------------------------------------------------------------------
# 9. Standalone Hero Ramen Bowl — ramen_bowl.glb
# ---------------------------------------------------------------------------

def build_ramen_bowl(mats):
    make_ramen_bowl_assembly("ramen_bowl", loc=(0, 0, 0), scale=1.0, mats=mats)


# ---------------------------------------------------------------------------
# Main Runner
# ---------------------------------------------------------------------------

BUILDERS = [
    ("wok_stall.glb", build_wok_stall),
    ("drink_bar.glb", build_drink_bar),
    ("lantern_arch.glb", build_lantern_arch),
    ("scooter_pad.glb", build_scooter_pad),
    ("auto_mixer.glb", build_auto_mixer),
    ("delivery_scooter.glb", build_delivery_scooter),
    ("midnight_van.glb", build_midnight_van),
    ("paper_lantern.glb", build_paper_lantern),
    ("ramen_bowl.glb", build_ramen_bowl),
]


def main():
    clear_scene()
    tex_paths = prepare_packed_textures()
    print("[TEX] Prepared compact textures:", tex_paths)

    for filename, builder in BUILDERS:
        clear_scene()
        mats = build_materials(tex_paths)
        builder(mats)
        export_glb(filename)

    print("[DONE] All 9 GLB props exported successfully.")


if __name__ == "__main__":
    main()
