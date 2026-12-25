"""
Merge static mesh objects inside all 9 hero prop GLBs in public/assets/models/props/
to slash draw calls (~560 primitives -> ~90 primitives), preserving UV maps, embedded
textures, material names, and grounded pivots (min.y ~ 0).

Also decimates paper_lantern.glb (ratio=0.38) since 12 instances hang overhead.

Run: blender --background --python scripts/optimize-props.py
"""
import json
import os
import struct
import sys

ADDON_MODS = "/home/antigravity/.config/blender/4.0/scripts/addons/modules"
if ADDON_MODS not in sys.path:
    sys.path.append(ADDON_MODS)

import bpy
from mathutils import Vector

ROOT = "/home/antigravity/midnight-wok"
PROPS_DIR = os.path.join(ROOT, "public", "assets", "models", "props")

TARGETS = [
    ("wok_stall", None, 4),
    ("drink_bar", None, 0),
    ("lantern_arch", None, 2),
    ("scooter_pad", None, 0),
    ("auto_mixer", None, 0),
    ("delivery_scooter", None, 0),
    ("midnight_van", None, 0),
    ("paper_lantern", 0.38, 1),
    ("ramen_bowl", None, 1),
]


def inspect_glb(glb_path):
    with open(glb_path, "rb") as f:
        header = f.read(12)
        magic, version, length = struct.unpack("<4sII", header)
        if magic != b"glTF":
            raise RuntimeError(f"Invalid GLB magic for {glb_path}: {magic!r}")
        chunk_len, chunk_type = struct.unpack("<I4s", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))
    tris = 0
    prims = 0
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            prims += 1
            if "indices" in p:
                tris += gltf["accessors"][p["indices"]]["count"] // 3
    imgs = len(gltf.get("images", []))
    mat_names = [m.get("name", "") for m in gltf.get("materials", [])]
    return {
        "kb": os.path.getsize(glb_path) / 1024.0,
        "tris": tris,
        "prims": prims,
        "imgs": imgs,
        "mats": mat_names,
    }


def world_min_y_after_yup(obj):
    # Blender is Z-up; glTF export_yup=True maps Blender Z -> glTF Y
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    return min(c.z for c in corners)


def optimize_one(prop_name, decimate_ratio, expected_imgs):
    path = os.path.join(PROPS_DIR, f"{prop_name}.glb")
    if not os.path.exists(path):
        raise RuntimeError(f"Missing prop GLB: {path}")

    before = inspect_glb(path)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    if ADDON_MODS not in sys.path:
        sys.path.append(ADDON_MODS)

    bpy.ops.import_scene.gltf(filepath=path)

    # Deselect everything first
    bpy.ops.object.select_all(action="DESELECT")

    mesh_objs = [o for o in list(bpy.data.objects) if o.type == "MESH"]
    non_mesh_objs = [o for o in list(bpy.data.objects) if o.type != "MESH"]

    if not mesh_objs:
        raise RuntimeError(f"No MESH objects found in {prop_name}.glb")

    # Clear parent while keeping world transform on all mesh objects
    for obj in mesh_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.select_all(action="DESELECT")

    # Remove non-mesh objects (empties, lights, cameras)
    for obj in non_mesh_objs:
        bpy.data.objects.remove(obj, do_unlink=True)

    # Make mesh datablocks single-user in case any share data before UV/transform edits
    for obj in mesh_objs:
        if obj.data.users > 1:
            obj.data = obj.data.copy()

    # Normalize UV map naming so join() merges TEXCOORD_0 cleanly without losing custom textures
    for obj in mesh_objs:
        uvs = obj.data.uv_layers
        if len(uvs) == 0:
            uv = uvs.new(name="UVMap")
            uvs.active = uv
            uv.active_render = True
        else:
            uvs[0].name = "UVMap"
            uvs.active = uvs[0]
            uvs[0].active_render = True

    # Apply transforms so all geometry is baked in world space with identity matrix
    for obj in mesh_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Join all mesh objects into a single mesh (Blender automatically splits primitives per material on glTF export)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()

    joined = bpy.context.view_layer.objects.active
    joined.name = prop_name

    # Ensure origin is cleanly at world (0, 0, 0) with identity transform
    bpy.context.scene.cursor.location = (0.0, 0.0, 0.0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")

    # Optional decimation strictly for paper_lantern (12 instances overhead)
    if decimate_ratio is not None:
        mod = joined.modifiers.new(name="OptDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = decimate_ratio
        mod.use_collapse_triangulate = False
        bpy.ops.object.modifier_apply(modifier=mod.name)

    min_y = world_min_y_after_yup(joined)

    # Export back to the same path
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
    )

    after = inspect_glb(path)

    # Assertions
    if after["prims"] >= before["prims"]:
        raise RuntimeError(
            f"{prop_name}: prims did not shrink ({before['prims']} -> {after['prims']})"
        )
    if after["imgs"] != expected_imgs:
        raise RuntimeError(
            f"{prop_name}: expected {expected_imgs} images, got {after['imgs']}"
        )
    if set(before["mats"]) != set(after["mats"]):
        raise RuntimeError(
            f"{prop_name}: material names changed! before={before['mats']} after={after['mats']}"
        )
    if not (-0.015 <= min_y <= 0.015):
        raise RuntimeError(
            f"{prop_name}: min_y={min_y:.4f} outside grounded tolerance [-0.015, 0.015]"
        )

    print(
        f"  OK {prop_name}.glb | "
        f"prims {before['prims']:3d} -> {after['prims']:2d} | "
        f"tris {before['tris']:5d} -> {after['tris']:5d} | "
        f"imgs {after['imgs']} | "
        f"min_y={min_y:.4f} | "
        f"{before['kb']:.1f} -> {after['kb']:.1f} KB"
    )
    return before, after


def main():
    print(f"=== Merging {len(TARGETS)} hero prop GLBs via Blender {bpy.app.version_string} ===")
    b_prims = a_prims = b_tris = a_tris = 0
    for name, ratio, exp_imgs in TARGETS:
        before, after = optimize_one(name, ratio, exp_imgs)
        b_prims += before["prims"]
        a_prims += after["prims"]
        b_tris += before["tris"]
        a_tris += after["tris"]
    print(
        f"\nDONE: prims {b_prims} -> {a_prims} | tris {b_tris:,} -> {a_tris:,}"
    )


if __name__ == "__main__":
    main()
