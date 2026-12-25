"""
Decimate & pack the 15 mounted Poly Haven CC0 1K glTF props into lean single-file .glb bundles
with <= 4,500 tris each and 512px JPEG textures (per browser-game-skills game-asset-pipeline).
Run: blender --background --python scripts/optimize-polyhaven.py
"""
import json
import os
import struct
import sys

# Ensure Blender's glTF2 exporter finds numpy 1.26.4 even after read_factory_settings
ADDON_MODS = "/home/antigravity/.config/blender/4.0/scripts/addons/modules"
if ADDON_MODS not in sys.path:
    sys.path.append(ADDON_MODS)

import bpy

ROOT = "/home/antigravity/midnight-wok"
PH_DIR = os.path.join(ROOT, "public", "assets", "models", "polyhaven")

# Exact mounted Poly Haven assets + decimation ratios (keep silhouettes crisp, drop excess photogrammetry density)
TARGETS = [
    ("street_lamp_01", 0.13),
    ("exterior_aircon_unit", 0.17),
    ("plastic_crate_01", 0.14),
    ("small_lpg_tank", 0.15),
    ("metal_trash_can", 0.19),
    ("barrel_stove", 0.24),
    ("water_manhole_cover", 0.19),
    ("industrial_wall_lamp", 0.32),
    ("utility_box_01", 0.35),
    ("ceramic_pot", 0.40),
    ("Barrel_01", 0.52),
    ("standing_chalkboard_01", 0.60),
    ("rollershutter_door", 1.0),
    ("rollershutter_window_01", 1.0),
    ("chinese_stool", 1.0),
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
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p:
                tris += gltf["accessors"][p["indices"]]["count"] // 3
    imgs = len(gltf.get("images", []))
    return os.path.getsize(glb_path) / 1024.0, tris, imgs


def optimize_one(asset_id, ratio):
    folder = os.path.join(PH_DIR, asset_id)
    src_gltf = os.path.join(folder, f"{asset_id}_1k.gltf")
    if not os.path.exists(src_gltf):
        candidates = [f for f in os.listdir(folder) if f.endswith(".gltf")]
        if not candidates:
            raise RuntimeError(f"Missing source .gltf in {folder}")
        src_gltf = os.path.join(folder, candidates[0])
    dst_glb = os.path.join(folder, f"{asset_id}.glb")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    if ADDON_MODS not in sys.path:
        sys.path.append(ADDON_MODS)

    bpy.ops.import_scene.gltf(filepath=src_gltf)

    # Apply DECIMATE (COLLAPSE) modifier cleanly to mesh objects when ratio < 1.0
    if ratio < 1.0:
        for obj in list(bpy.data.objects):
            if obj.type != "MESH" or not obj.data or len(obj.data.polygons) < 200:
                continue
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            mod = obj.modifiers.new(name="OptDecimate", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            mod.use_collapse_triangulate = False
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception as exc:
                print(f"  ! warn decimate {asset_id}/{obj.name}: {exc}")
            obj.select_set(False)

    # Downscale images > 512px while preserving aspect ratio (keeps textures crisp & tiny!)
    for img in bpy.data.images:
        if img.name in ("Render Result", "Viewer Node"):
            continue
        w, h = img.size[0], img.size[1]
        if w > 512 or h > 512:
            if w >= h:
                nw, nh = 512, max(64, int(round(h * 512 / w)))
            else:
                nh, nw = 512, max(64, int(round(w * 512 / h)))
            try:
                img.scale(nw, nh)
            except Exception as exc:
                print(f"  ! warn scale {asset_id}/{img.name}: {exc}")

    # Export single-file GLB with embedded JPEG textures
    bpy.ops.export_scene.gltf(
        filepath=dst_glb,
        export_format="GLB",
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=82,
        export_texcoords=True,
        export_normals=True,
    )

    kb, tris, imgs = inspect_glb(dst_glb)
    print(f"  OK {asset_id}.glb | ratio={ratio:.2f} | tris={tris} | imgs={imgs} | size={kb:.1f} KB")
    return asset_id, kb, tris, imgs


def main():
    print(f"=== Optimizing {len(TARGETS)} Poly Haven CC0 props via Blender {bpy.app.version_string} ===")
    results = []
    for asset_id, ratio in TARGETS:
        results.append(optimize_one(asset_id, ratio))
    total_kb = sum(r[1] for r in results)
    total_tris = sum(r[2] for r in results)
    print(f"\nDONE: {len(results)} GLBs | total_tris={total_tris:,} | total_size={total_kb/1024:.2f} MB")


if __name__ == "__main__":
    main()
