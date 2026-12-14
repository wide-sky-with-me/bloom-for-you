#!/usr/bin/env python3
"""
Blender 5.3 Smooth Stylized-Realistic Coastal Town Asset Builder.
Uses Linear texture filtering (zero pixelation), smooth normals on curved roofs,
trees, bridges, lighthouse & gazebo, and exports 19 modular .glb assets.
"""

import math
import sys
from pathlib import Path

import addon_utils
import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

addon_utils.enable("io_scene_gltf2", default_set=False)

argv = sys.argv
args = argv[argv.index("--") + 1 :] if "--" in argv else []
PROJECT_DIR = Path(args[0]) if args else Path(__file__).resolve().parent.parent
TEX_DIR = PROJECT_DIR / "public" / "textures"
OUT_DIR = PROJECT_DIR / "public" / "models"
OUT_DIR.mkdir(parents=True, exist_ok=True)

MAT_CACHE: dict[str, bpy.types.Material] = {}


def set_bsdf(bsdf: bpy.types.Node, names: list[str], value) -> None:
    for n in names:
        sock = bsdf.inputs.get(n)
        if sock is not None:
            sock.default_value = value
            return


def make_mat(
    name: str,
    tex_file: str | None = None,
    color: tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0),
    roughness: float = 0.82,
    metallic: float = 0.0,
    emissive_tex: str | None = None,
    emissive_color: tuple[float, float, float, float] | None = None,
    emissive_strength: float = 0.0,
) -> bpy.types.Material:
    if name in MAT_CACHE:
        return MAT_CACHE[name]

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (120, 0)
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    set_bsdf(bsdf, ["Base Color"], color)
    set_bsdf(bsdf, ["Roughness"], roughness)
    set_bsdf(bsdf, ["Metallic"], metallic)

    if tex_file:
        img = bpy.data.images.load(str(TEX_DIR / tex_file), check_existing=True)
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.interpolation = "Linear"  # Smooth LinearMipmapLinear filtering!
        tex.location = (-260, 80)
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if emissive_tex:
        em_img = bpy.data.images.load(str(TEX_DIR / emissive_tex), check_existing=True)
        em = nodes.new("ShaderNodeTexImage")
        em.image = em_img
        em.interpolation = "Linear"
        em.location = (-260, -220)
        sock = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
        if sock:
            links.new(em.outputs["Color"], sock)
        set_bsdf(bsdf, ["Emission Strength"], emissive_strength)
    elif emissive_color and emissive_strength > 0.0:
        set_bsdf(bsdf, ["Emission Color", "Emission"], emissive_color)
        set_bsdf(bsdf, ["Emission Strength"], emissive_strength)

    MAT_CACHE[name] = mat
    return mat


def init_mats() -> dict[str, bpy.types.Material]:
    return {
        "plaster_cream": make_mat("M_PlasterCream", "plaster_cream.png", roughness=0.84),
        "plaster_blush": make_mat("M_PlasterBlush", "plaster_blush.png", roughness=0.84),
        "stone": make_mat("M_StoneDressed", "stone_dressed.png", roughness=0.86),
        "limestone": make_mat("M_Limestone", "limestone_plaza.png", roughness=0.80),
        "brick": make_mat("M_BrickWarm", "brick_warm.png", roughness=0.85),
        "wood": make_mat("M_WoodCedar", "wood_cedar.png", roughness=0.78),
        "dark_wood": make_mat("M_WoodDark", "wood_dark.png", roughness=0.80),
        "roof_red": make_mat("M_RoofRed", "roof_terracotta.png", roughness=0.76),
        "roof_ochre": make_mat("M_RoofOchre", "roof_ochre.png", roughness=0.76),
        "roof_slate": make_mat("M_RoofSlate", "roof_slate.png", roughness=0.72),
        "roof_sage": make_mat("M_RoofSage", "roof_sage.png", roughness=0.76),
        "awning_red": make_mat("M_AwningRed", "awning_red.png", roughness=0.84),
        "awning_blue": make_mat("M_AwningBlue", "awning_blue.png", roughness=0.84),
        "awning_ochre": make_mat("M_AwningOchre", "awning_ochre.png", roughness=0.84),
        "sail": make_mat("M_SailLinen", "sail_linen.png", roughness=0.82),
        "window": make_mat(
            "M_WindowLit",
            "window_lit.png",
            roughness=0.25,
            emissive_tex="window_emissive.png",
            emissive_strength=0.45,
        ),
        "lantern_glow": make_mat(
            "M_LanternGlow",
            None,
            color=(1.0, 0.90, 0.68, 1.0),
            roughness=0.20,
            emissive_color=(1.0, 0.76, 0.36, 1.0),
            emissive_strength=1.6,
        ),
        "ember": make_mat(
            "M_Ember",
            None,
            color=(1.0, 0.52, 0.20, 1.0),
            roughness=0.4,
            emissive_color=(1.0, 0.44, 0.12, 1.0),
            emissive_strength=2.2,
        ),
        "iron": make_mat("M_Iron", None, color=(0.20, 0.22, 0.24, 1.0), roughness=0.48, metallic=0.65),
        "brass": make_mat("M_Brass", None, color=(0.80, 0.63, 0.32, 1.0), roughness=0.35, metallic=0.78),
        "white_paint": make_mat("M_WhitePaint", None, color=(0.94, 0.92, 0.88, 1.0), roughness=0.68),
        "lighthouse_red": make_mat("M_LighthouseRed", None, color=(0.76, 0.24, 0.20, 1.0), roughness=0.65),
        "water_fountain": make_mat(
            "M_WaterFountain",
            None,
            color=(0.45, 0.78, 0.86, 1.0),
            roughness=0.12,
            emissive_color=(0.25, 0.52, 0.62, 1.0),
            emissive_strength=0.35,
        ),
        # Soft, rich multi-toned 3D foliage materials (smooth shaded cloud canopies!)
        "leaf_olive": make_mat("M_LeafOlive", None, color=(0.34, 0.52, 0.30, 1.0), roughness=0.88),
        "leaf_meadow": make_mat("M_LeafMeadow", None, color=(0.41, 0.59, 0.34, 1.0), roughness=0.86),
        "leaf_sunlit": make_mat("M_LeafSunlit", None, color=(0.50, 0.67, 0.39, 1.0), roughness=0.85),
        "leaf_pine": make_mat("M_LeafPine", None, color=(0.24, 0.42, 0.30, 1.0), roughness=0.88),
        "leaf_cypress": make_mat("M_LeafCypress", None, color=(0.26, 0.45, 0.31, 1.0), roughness=0.88),
        "sakura_pink": make_mat("M_SakuraPink", None, color=(0.94, 0.68, 0.75, 1.0), roughness=0.84),
        "sakura_light": make_mat("M_SakuraLight", None, color=(0.98, 0.80, 0.85, 1.0), roughness=0.82),
        "fabric_coral": make_mat("M_FabricCoral", None, color=(0.78, 0.36, 0.32, 1.0), roughness=0.88),
        "linen_soft": make_mat("M_LinenSoft", None, color=(0.91, 0.87, 0.79, 1.0), roughness=0.88),
    }


def euler_mat(rot: tuple[float, float, float]) -> Matrix:
    return Euler(rot, "XYZ").to_matrix().to_4x4()


class Builder:
    def __init__(self, name: str, mats: dict[str, bpy.types.Material]):
        self.name = name
        self.mats = mats
        self.order: list[str] = []
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.verify()

    def mi(self, key: str) -> int:
        if key not in self.order:
            self.order.append(key)
        return self.order.index(key)

    def _box_uv(self, faces: list[bmesh.types.BMFace], scale: float = 0.45) -> None:
        for f in faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    u, v = co.x * scale, co.y * scale
                elif ax >= ay:
                    u, v = co.y * scale, co.z * scale
                else:
                    u, v = co.x * scale, co.z * scale
                loop[self.uv].uv = (u, v)

    def _unit_uv(self, faces: list[bmesh.types.BMFace]) -> None:
        coords = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
        for f in faces:
            for i, loop in enumerate(f.loops):
                loop[self.uv].uv = coords[i % 4]

    def box(
        self,
        center: tuple[float, float, float],
        size: tuple[float, float, float],
        mat_key: str,
        uv_scale: float = 0.45,
        rot: tuple[float, float, float] | None = None,
        unit_uv: bool = False,
        smooth: bool = False,
    ) -> None:
        m = Matrix.Translation(Vector(center))
        if rot:
            m = m @ euler_mat(rot)
        m = m @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        ret = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        vset = set(ret["verts"])
        faces = [f for f in self.bm.faces if all(v in vset for v in f.verts)]
        idx = self.mi(mat_key)
        for f in faces:
            f.material_index = idx
            f.smooth = smooth
        if unit_uv:
            self._unit_uv(faces)
        else:
            self._box_uv(faces, uv_scale)

    def cyl(
        self,
        center: tuple[float, float, float],
        r1: float,
        r2: float,
        height: float,
        segs: int,
        mat_key: str,
        uv_scale: float = 0.45,
        rot: tuple[float, float, float] | None = None,
        smooth: bool = True,
    ) -> None:
        m = Matrix.Translation(Vector(center))
        if rot:
            m = m @ euler_mat(rot)
        ret = bmesh.ops.create_cone(
            self.bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=r1,
            radius2=r2,
            depth=height,
            matrix=m,
        )
        vset = set(ret["verts"])
        faces = [f for f in self.bm.faces if all(v in vset for v in f.verts)]
        idx = self.mi(mat_key)
        for f in faces:
            f.material_index = idx
            # Keep flat caps crisp, curve sides smooth
            f.smooth = smooth and abs(f.normal.z) < 0.85
        self._box_uv(faces, uv_scale)

    def icosphere(
        self,
        center: tuple[float, float, float],
        scale: tuple[float, float, float],
        subdivisions: int,
        mat_key: str,
        rot: tuple[float, float, float] | None = None,
    ) -> None:
        m = Matrix.Translation(Vector(center))
        if rot:
            m = m @ euler_mat(rot)
        m = m @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        ret = bmesh.ops.create_icosphere(self.bm, subdivisions=subdivisions, radius=1.0, matrix=m)
        vset = set(ret["verts"])
        faces = [f for f in self.bm.faces if all(v in vset for v in f.verts)]
        idx = self.mi(mat_key)
        for f in faces:
            f.material_index = idx
            f.smooth = True
        self._box_uv(faces, 0.35)

    def gable_roof(
        self,
        width: float,
        depth: float,
        z_base: float,
        z_peak: float,
        roof_mat: str,
        gable_mat: str,
        trim_mat: str,
    ) -> None:
        hw, hd = width * 0.5, depth * 0.5
        iw, idp = hw - 0.16, hd - 0.15
        for y_pos, flip in [(-idp, False), (idp, True)]:
            pts = [(-iw, y_pos, z_base), (iw, y_pos, z_base), (0.0, y_pos, z_peak - 0.05)]
            if flip:
                pts.reverse()
            f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
            f.material_index = self.mi(gable_mat)
            self._box_uv([f], 0.42)

        slope_len = math.hypot(hw, z_peak - z_base)
        ang = math.atan2(z_peak - z_base, hw)
        cx, cz = hw * 0.5, (z_base + z_peak) * 0.5
        self.box((-cx, 0.0, cz), (slope_len + 0.14, depth, 0.13), roof_mat, uv_scale=0.45, rot=(0.0, -ang, 0.0))
        self.box((cx, 0.0, cz), (slope_len + 0.14, depth, 0.13), roof_mat, uv_scale=0.45, rot=(0.0, ang, 0.0))
        self.box((0.0, 0.0, z_peak + 0.03), (0.13, depth + 0.08, 0.13), trim_mat)
        for yb in (-hd + 0.04, hd - 0.04):
            self.box((-cx, yb, cz - 0.01), (slope_len + 0.15, 0.09, 0.14), trim_mat, rot=(0.0, -ang, 0.0))
            self.box((cx, yb, cz - 0.01), (slope_len + 0.15, 0.09, 0.14), trim_mat, rot=(0.0, ang, 0.0))

    def export(self, filename: str) -> None:
        for obj in list(bpy.data.objects):
            bpy.data.objects.remove(obj, do_unlink=True)

        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        for k in self.order:
            mesh.materials.append(self.mats[k])

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        bpy.ops.export_scene.gltf(filepath=str(OUT_DIR / filename), export_format="GLB")
        print(f"Exported {filename}")


# ---------------------------------------------------------------------------
# Reusable Cozy House Generator (Hollow Walls + Interior + Separate Smooth Roof)
# ---------------------------------------------------------------------------
def build_house_pair(
    mats: dict[str, bpy.types.Material],
    prefix: str,
    w: float,
    d: float,
    h: float,
    wall_mat: str,
    trim_mat: str,
    roof_mat: str,
    roof_peak: float,
    timber_frame: bool = True,
    dormers: int = 0,
    awning_mat: str | None = None,
) -> None:
    b = Builder(f"{prefix}_Base", mats)
    wt = 0.15
    b.box((0.0, 0.0, 0.14), (w + 0.14, d + 0.14, 0.28), "stone")
    b.box((0.0, -d * 0.5 - 0.18, 0.09), (0.90, 0.36, 0.18), "limestone")
    b.box((0.0, 0.0, 0.29), (w - 0.12, d - 0.12, 0.05), "wood")

    wz = 0.28 + (h - 0.28) * 0.5
    wh = h - 0.28
    b.box((0.0, d * 0.5 - wt * 0.5, wz), (w, wt, wh), wall_mat)
    b.box((-w * 0.5 + wt * 0.5, 0.0, wz), (wt, d - wt * 2, wh), wall_mat)
    b.box((w * 0.5 - wt * 0.5, 0.0, wz), (wt, d - wt * 2, wh), wall_mat)

    door_w = 0.72
    side_w = (w - door_w) * 0.5
    b.box((-w * 0.5 + side_w * 0.5, -d * 0.5 + wt * 0.5, wz), (side_w, wt, wh), wall_mat)
    b.box((w * 0.5 - side_w * 0.5, -d * 0.5 + wt * 0.5, wz), (side_w, wt, wh), wall_mat)
    b.box((0.0, -d * 0.5 + wt * 0.5, h - 0.24), (door_w, wt, 0.48), wall_mat)

    if timber_frame:
        for sx in (-1, 1):
            for sy in (-1, 1):
                b.box((sx * (w * 0.5 - 0.04), sy * (d * 0.5 - 0.04), wz), (0.12, 0.12, wh + 0.04), trim_mat)
        b.box((0.0, -d * 0.5, h - 0.03), (w + 0.06, 0.12, 0.09), trim_mat)
        b.box((0.0, d * 0.5, h - 0.03), (w + 0.06, 0.12, 0.09), trim_mat)
        b.box((0.0, -d * 0.5, 1.05), (w + 0.04, 0.08, 0.07), trim_mat)

    # Door & warm mullioned windows
    b.box((0.0, -d * 0.5 + 0.05, 0.84), (door_w - 0.04, 0.08, 1.12), "dark_wood")
    win_x = w * 0.5 - side_w * 0.48
    b.box((win_x, -d * 0.5 - 0.01, 1.18), (0.56, 0.07, 0.58), "window", unit_uv=True)
    b.box((-win_x, -d * 0.5 - 0.01, 1.18), (0.56, 0.07, 0.58), "window", unit_uv=True)
    b.box((-w * 0.5 - 0.01, 0.0, 1.18), (0.07, 0.62, 0.58), "window", unit_uv=True)
    b.box((w * 0.5 + 0.01, 0.0, 1.18), (0.07, 0.62, 0.58), "window", unit_uv=True)

    # Window flowerboxes
    for sx in (-1, 1):
        b.box((sx * win_x, -d * 0.5 - 0.09, 0.84), (0.60, 0.16, 0.12), "wood")
        b.box((sx * win_x, -d * 0.5 - 0.09, 0.93), (0.54, 0.12, 0.09), "leaf_meadow")

    if awning_mat:
        b.box((0.0, -d * 0.5 - 0.36, 1.56), (w * 0.82, 0.72, 0.07), awning_mat, unit_uv=True, rot=(0.28, 0.0, 0.0))

    # Cozy interior furniture (bed, oak table, hearth)
    b.box((-w * 0.28, 0.25, 0.48), (0.72, 1.15, 0.28), "wood")
    b.box((-w * 0.28, 0.18, 0.64), (0.66, 0.90, 0.10), "fabric_coral")
    b.box((-w * 0.28, 0.65, 0.67), (0.54, 0.24, 0.10), "linen_soft")
    b.box((w * 0.24, -0.05, 0.68), (0.68, 0.56, 0.06), "wood")
    b.box((w * 0.24, -0.05, 0.49), (0.12, 0.12, 0.34), "dark_wood")
    b.box((w * 0.28, d * 0.5 - 0.34, 0.78), (0.58, 0.40, 0.95), "stone")
    b.box((w * 0.28, d * 0.5 - 0.55, 0.48), (0.30, 0.10, 0.26), "ember")

    b.export(f"{prefix}_base.glb")

    r = Builder(f"{prefix}_Roof", mats)
    r.gable_roof(w + 0.42, d + 0.38, h - 0.04, roof_peak, roof_mat, wall_mat, trim_mat)
    if dormers >= 1:
        xs = [0.0] if dormers == 1 else [-w * 0.24, w * 0.24]
        for dx in xs:
            r.box((dx, -d * 0.24, h + 0.48), (0.68, 0.66, 0.54), wall_mat)
            r.box((dx, -d * 0.24 - 0.34, h + 0.48), (0.42, 0.06, 0.40), "window", unit_uv=True)
            r.gable_roof(0.84, 0.78, h + 0.72, h + 1.06, roof_mat, wall_mat, trim_mat)
    r.box((w * 0.28, d * 0.24, roof_peak - 0.10), (0.38, 0.38, 1.05), "stone")
    r.export(f"{prefix}_roof.glb")


def build_landmarks(mats: dict[str, bpy.types.Material]) -> None:
    # 1. Grand Civic Town Hall (2-story dressed stone + hipped/gable slate roof, matching video 0:04!)
    th = Builder("TownHall", mats)
    W, D, H = 5.6, 3.8, 3.35
    th.box((0.0, 0.0, 0.18), (W + 0.30, D + 0.30, 0.36), "limestone")
    th.box((0.0, -D * 0.5 - 0.32, 0.12), (1.80, 0.55, 0.24), "limestone")
    th.box((0.0, 0.0, 0.36 + (H - 0.36) * 0.5), (W, D, H - 0.36), "stone", uv_scale=0.38)
    th.box((0.0, 0.0, 1.88), (W + 0.12, D + 0.12, 0.10), "limestone")
    # Tall mullioned windows (2 rows x 4 cols) + central portico
    for row_z in (1.15, 2.55):
        for wx in (-2.05, -1.15, 1.15, 2.05):
            th.box((wx, -D * 0.5 - 0.02, row_z), (0.52, 0.08, 0.82), "window", unit_uv=True)
            th.box((wx, D * 0.5 + 0.02, row_z), (0.52, 0.08, 0.82), "window", unit_uv=True)
    th.box((0.0, -D * 0.5 - 0.02, 1.08), (1.05, 0.10, 1.42), "dark_wood")
    th.box((0.0, -D * 0.5 - 0.22, 1.92), (1.55, 0.48, 0.14), "limestone")
    for sx in (-0.62, 0.62):
        th.cyl((sx, -D * 0.5 - 0.32, 1.12), 0.11, 0.10, 1.50, 12, "limestone")
    th.gable_roof(W + 0.48, D + 0.48, H - 0.04, 4.95, "roof_slate", "stone", "limestone")
    # Small roof belfry / clock cupola
    th.box((0.0, 0.0, 5.18), (0.72, 0.72, 0.65), "limestone")
    th.cyl((0.0, 0.0, 5.75), 0.58, 0.06, 0.58, 8, "roof_slate")
    th.export("town_hall.glb")

    # 2. Coastal Red-and-White Striped Lighthouse (matching video 0:04 bottom-right!)
    lh = Builder("Lighthouse", mats)
    lh.box((0.0, 0.0, 0.22), (2.5, 2.5, 0.44), "limestone")
    lh.cyl((0.0, 0.0, 0.62), 1.05, 0.98, 0.40, 16, "stone")
    bands = [
        (1.12, 0.96, 0.90, 0.65, "white_paint"),
        (1.77, 0.90, 0.84, 0.65, "lighthouse_red"),
        (2.42, 0.84, 0.78, 0.65, "white_paint"),
        (3.07, 0.78, 0.72, 0.65, "lighthouse_red"),
        (3.72, 0.72, 0.66, 0.65, "white_paint"),
        (4.32, 0.66, 0.62, 0.55, "lighthouse_red"),
    ]
    for cz, r1, r2, bh, bmat in bands:
        lh.cyl((0.0, 0.0, cz), r1, r2, bh, 16, bmat)
    # Iron observation gallery + glowing beacon lantern + dome cap
    lh.cyl((0.0, 0.0, 4.65), 0.86, 0.86, 0.12, 16, "iron")
    lh.cyl((0.0, 0.0, 5.10), 0.56, 0.56, 0.78, 12, "lantern_glow")
    for i in range(8):
        ang = i * math.tau / 8.0
        lh.box((math.cos(ang) * 0.57, math.sin(ang) * 0.57, 5.10), (0.05, 0.05, 0.80), "iron")
    lh.cyl((0.0, 0.0, 5.72), 0.68, 0.06, 0.52, 16, "lighthouse_red")
    lh.cyl((0.0, 0.0, 6.12), 0.04, 0.02, 0.40, 8, "brass")
    lh.box((0.0, -0.96, 0.92), (0.52, 0.14, 0.96), "dark_wood")
    lh.export("lighthouse.glb")

    # 3. White & Celadon Octagonal Waterside Gazebo (matching video 0:04 lagoon & sakura garden!)
    gz = Builder("Gazebo", mats)
    gz.cyl((0.0, 0.0, 0.14), 1.85, 1.78, 0.28, 8, "limestone", smooth=False)
    gz.cyl((0.0, 0.0, 0.30), 1.68, 1.68, 0.06, 8, "wood", smooth=False)
    for i in range(8):
        ang = i * math.tau / 8.0 + math.pi / 8.0
        px, py = math.cos(ang) * 1.48, math.sin(ang) * 1.48
        gz.cyl((px, py, 1.32), 0.08, 0.07, 2.02, 10, "white_paint")
        if i not in (5, 6):  # Leave front entrance open
            ang2 = (i + 1) * math.tau / 8.0 + math.pi / 8.0
            mx = (px + math.cos(ang2) * 1.48) * 0.5
            my = (py + math.sin(ang2) * 1.48) * 0.5
            rlen = math.hypot(px - math.cos(ang2) * 1.48, py - math.sin(ang2) * 1.48)
            gz.box((mx, my, 0.72), (rlen, 0.06, 0.06), "white_paint", rot=(0.0, 0.0, ang + math.pi * 0.5 + math.pi / 8.0))
    gz.cyl((0.0, 0.0, 2.38), 1.82, 1.72, 0.14, 8, "white_paint", smooth=False)
    gz.cyl((0.0, 0.0, 2.86), 1.88, 0.14, 0.88, 8, "roof_sage", smooth=False)
    gz.cyl((0.0, 0.0, 3.42), 0.12, 0.03, 0.32, 8, "brass")
    gz.export("gazebo.glb")

    # 4. Graceful Windmill (Body + Sails)
    wb = Builder("WindmillBody", mats)
    wb.cyl((0.0, 0.0, 0.72), 1.52, 1.32, 1.44, 12, "stone")
    wb.cyl((0.0, 0.0, 1.48), 1.82, 1.82, 0.10, 12, "wood", smooth=False)
    for i in range(12):
        ang = i * math.tau / 12.0
        px, py = math.cos(ang) * 1.68, math.sin(ang) * 1.68
        wb.box((px, py, 1.76), (0.07, 0.07, 0.52), "wood")
    wb.cyl((0.0, 0.0, 2.75), 1.28, 0.92, 2.52, 12, "plaster_cream")
    wb.cyl((0.0, 0.0, 4.42), 1.04, 0.16, 0.96, 12, "roof_slate")
    wb.cyl((0.0, -0.88, 4.02), 0.16, 0.14, 0.58, 10, "dark_wood", rot=(math.pi * 0.5, 0.0, 0.0))
    wb.box((0.0, -1.44, 0.62), (0.72, 0.16, 1.16), "dark_wood")
    wb.box((0.0, -1.06, 2.78), (0.50, 0.12, 0.56), "window", unit_uv=True)
    wb.export("windmill_body.glb")

    ws = Builder("WindmillSails", mats)
    ws.cyl((0.0, 0.0, 0.0), 0.20, 0.18, 0.28, 10, "dark_wood", rot=(math.pi * 0.5, 0.0, 0.0))
    for i in range(4):
        ang = i * math.pi * 0.5
        rm = euler_mat((0.0, ang, 0.0))
        sc = rm @ Vector((0.0, 0.0, 1.48))
        ws.box((sc.x, sc.y, sc.z), (0.09, 0.09, 2.78), "dark_wood", rot=(0.0, ang, 0.0))
        lc = rm @ Vector((0.32, -0.03, 1.65))
        ws.box((lc.x, lc.y, lc.z), (0.58, 0.025, 2.22), "sail", unit_uv=True, rot=(0.0, ang, 0.20))
    ws.export("windmill_sails.glb")

    # 5. Pale Cream-Limestone Arched Bridge & Warm Cedar Footbridge
    sb = Builder("StoneBridge", mats)
    segs = 12
    half_span = 3.4
    width = 2.8
    for i in range(segs):
        t0 = -1.0 + (2.0 * i) / segs
        t1 = -1.0 + (2.0 * (i + 1)) / segs
        tm = (t0 + t1) * 0.5
        ym = tm * half_span
        slen = (2.0 * half_span) / segs + 0.05
        zm = 0.10 + 0.58 * (1.0 - tm * tm)
        slope = math.atan2(-2.0 * 0.58 * tm, half_span)
        sb.box((0.0, ym, zm), (width, slen, 0.18), "limestone", rot=(slope, 0.0, 0.0))
        for sx in (-1, 1):
            px = sx * (width * 0.5 - 0.12)
            sb.box((px, ym, zm + 0.30), (0.20, slen, 0.44), "limestone", rot=(slope, 0.0, 0.0))
            sb.box((px, ym, zm + 0.54), (0.26, slen + 0.02, 0.07), "white_paint", rot=(slope, 0.0, 0.0))
            arch_c = max(-0.45, -0.45 + 0.88 * max(0.0, 1.0 - (tm * 1.38) ** 2))
            if zm - 0.06 > arch_c:
                sh = (zm - 0.04) - arch_c
                sb.box((px, ym, (zm - 0.04 + arch_c) * 0.5), (0.22, slen, sh), "stone")
    sb.export("stone_bridge.glb")

    wb2 = Builder("WoodBridge", mats)
    segs_w = 8
    half_w_span = 3.1
    for i in range(segs_w):
        t0 = -1.0 + (2.0 * i) / segs_w
        t1 = -1.0 + (2.0 * (i + 1)) / segs_w
        tm = (t0 + t1) * 0.5
        ym = tm * half_w_span
        slen = (2.0 * half_w_span) / segs_w + 0.04
        zm = 0.08 + 0.28 * (1.0 - tm * tm)
        slope = math.atan2(-2.0 * 0.28 * tm, half_w_span)
        wb2.box((0.0, ym, zm), (1.85, slen, 0.12), "wood", rot=(slope, 0.0, 0.0))
        for sx in (-1, 1):
            px = sx * 0.86
            wb2.box((px, ym, zm + 0.42), (0.07, slen, 0.07), "dark_wood", rot=(slope, 0.0, 0.0))
            wb2.box((px, ym, zm + 0.22), (0.07, 0.07, 0.44), "dark_wood")
    wb2.export("wood_bridge.glb")

    # 6. Tiered Cream Marble Plaza Fountain
    fn = Builder("Fountain", mats)
    fn.cyl((0.0, 0.0, 0.10), 1.85, 1.78, 0.20, 16, "limestone")
    fn.cyl((0.0, 0.0, 0.36), 1.56, 1.62, 0.42, 16, "white_paint")
    fn.cyl((0.0, 0.0, 0.50), 1.38, 1.38, 0.16, 16, "water_fountain")
    fn.cyl((0.0, 0.0, 0.96), 0.30, 0.22, 1.05, 12, "white_paint")
    fn.cyl((0.0, 0.0, 1.48), 0.78, 0.28, 0.22, 16, "white_paint")
    fn.cyl((0.0, 0.0, 1.56), 0.64, 0.64, 0.06, 16, "water_fountain")
    fn.cyl((0.0, 0.0, 1.92), 0.16, 0.05, 0.68, 12, "white_paint")
    fn.export("fountain.glb")

    # 7. Market Stalls Trio & Slender Park Lantern & Harbor Sailboat
    for suffix, aw_key in [("red", "awning_red"), ("blue", "awning_blue"), ("ochre", "awning_ochre")]:
        ms = Builder(f"Market_{suffix}", mats)
        ms.box((0.0, 0.0, 0.42), (1.85, 0.92, 0.78), "wood")
        for sx in (-0.86, 0.86):
            for sy in (-0.40, 0.40):
                ms.box((sx, sy, 1.08), (0.07, 0.07, 2.04), "dark_wood")
        ms.box((0.0, -0.05, 2.04), (2.10, 1.32, 0.08), aw_key, unit_uv=True, rot=(0.20, 0.0, 0.0))
        ms.box((-0.48, -0.04, 0.92), (0.45, 0.40, 0.16), "fabric_coral")
        ms.box((0.04, -0.04, 0.92), (0.45, 0.40, 0.16), "linen_soft")
        ms.box((0.54, -0.04, 0.92), (0.45, 0.40, 0.16), "leaf_meadow")
        ms.export(f"market_{suffix}.glb")

    lp = Builder("Streetlamp", mats)
    lp.cyl((0.0, 0.0, 0.14), 0.18, 0.12, 0.28, 10, "iron")
    lp.cyl((0.0, 0.0, 1.38), 0.06, 0.045, 2.30, 10, "iron")
    lp.box((0.0, 0.0, 2.66), (0.30, 0.30, 0.36), "lantern_glow")
    lp.cyl((0.0, 0.0, 2.90), 0.24, 0.03, 0.16, 4, "iron", smooth=False)
    lp.export("streetlamp.glb")

    boat = Builder("Sailboat", mats)
    boat.box((0.0, 0.0, 0.16), (1.15, 3.20, 0.34), "wood")
    boat.box((0.0, -1.85, 0.24), (0.68, 0.72, 0.36), "wood", rot=(-0.18, 0.0, 0.0))
    boat.cyl((0.0, -0.25, 1.85), 0.06, 0.04, 3.30, 8, "dark_wood")
    boat.box((0.04, 0.48, 1.92), (0.04, 1.32, 2.35), "sail", unit_uv=True, rot=(0.08, 0.0, 0.06))
    boat.export("sailboat.glb")

    # 8. Soft, Velvety Smooth-Shaded 3D Trees (Lush Broadleaf, Pink Sakura, Cypress, Woodland Pine)
    lush = Builder("TreeLush", mats)
    lush.cyl((0.0, 0.0, 0.75), 0.22, 0.14, 1.50, 8, "dark_wood")
    puffs = [
        ((0.0, 0.0, 2.25), (1.15, 1.12, 0.96), "leaf_meadow"),
        ((-0.58, 0.25, 1.88), (0.78, 0.76, 0.68), "leaf_olive"),
        ((0.62, -0.20, 1.94), (0.82, 0.78, 0.70), "leaf_meadow"),
        ((0.18, 0.56, 2.02), (0.74, 0.72, 0.66), "leaf_sunlit"),
        ((-0.20, -0.52, 1.96), (0.75, 0.74, 0.65), "leaf_olive"),
        ((0.05, -0.05, 2.72), (0.76, 0.74, 0.62), "leaf_sunlit"),
    ]
    for c, s, mk in puffs:
        lush.icosphere(c, s, 2, mk)
    lush.export("tree_lush.glb")

    sak = Builder("TreeSakura", mats)
    sak.cyl((0.0, 0.0, 0.78), 0.24, 0.15, 1.56, 8, "dark_wood", rot=(0.06, 0.05, 0.0))
    spuffs = [
        ((0.0, 0.0, 2.22), (1.28, 1.22, 0.88), "sakura_pink"),
        ((-0.68, 0.30, 1.92), (0.86, 0.82, 0.62), "sakura_light"),
        ((0.72, -0.24, 1.98), (0.88, 0.84, 0.64), "sakura_pink"),
        ((0.16, 0.62, 2.08), (0.78, 0.76, 0.58), "sakura_light"),
        ((-0.12, 0.05, 2.68), (0.85, 0.82, 0.58), "sakura_light"),
    ]
    for c, s, mk in spuffs:
        sak.icosphere(c, s, 2, mk)
    sak.export("tree_sakura.glb")

    cyp = Builder("TreeCypress", mats)
    cyp.cyl((0.0, 0.0, 0.55), 0.14, 0.10, 1.10, 8, "dark_wood")
    cyp.icosphere((0.0, 0.0, 1.85), (0.52, 0.52, 1.18), 2, "leaf_cypress")
    cyp.icosphere((0.0, 0.0, 2.95), (0.36, 0.36, 0.92), 2, "leaf_olive")
    cyp.export("tree_cypress.glb")

    pine = Builder("TreePine", mats)
    pine.cyl((0.0, 0.0, 0.72), 0.18, 0.11, 1.44, 8, "dark_wood")
    for tz, r_b in [(1.35, 1.05), (2.05, 0.86), (2.70, 0.64), (3.25, 0.42)]:
        pine.cyl((0.0, 0.0, tz), r_b, 0.10, 0.95, 10, "leaf_pine")
    pine.export("tree_pine.glb")


def main() -> None:
    mats = init_mats()
    build_house_pair(mats, "cottage_red", 3.0, 2.6, 1.95, "plaster_cream", "dark_wood", "roof_red", 3.32, timber_frame=True, dormers=0)
    build_house_pair(mats, "cottage_ochre", 3.4, 2.7, 2.05, "brick", "dark_wood", "roof_ochre", 3.52, timber_frame=False, dormers=2)
    build_house_pair(mats, "cabin_wood", 3.1, 2.6, 1.92, "wood", "dark_wood", "roof_slate", 3.25, timber_frame=True, dormers=1)
    build_house_pair(mats, "bakery", 3.8, 3.0, 2.18, "plaster_blush", "white_paint", "roof_red", 3.65, timber_frame=False, dormers=0, awning_mat="awning_sage" if "awning_sage" in mats else "awning_blue")
    build_landmarks(mats)
    print("Exported all smooth coastal town .glb models!")


if __name__ == "__main__":
    main()
