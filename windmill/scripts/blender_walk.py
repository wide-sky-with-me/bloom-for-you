"""Bake the shared motion of the Tripo walk, without either avatar's bind rotations."""
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy


source, target = map(Path, sys.argv[sys.argv.index("--") + 1:])
if hashlib.sha256(source.read_bytes()).hexdigest() != "46b066c32b2b5bcca44004e1fea10cd87a654ccf3a41ee0750e9a5b9551c543d":
    raise ValueError("Expected xiaolv/3d/model/anim/walk.glb with two consecutive strides")

scene = bpy.context.scene
scene.render.fps = 30
bpy.ops.import_scene.gltf(filepath=str(source), bone_heuristic='BLENDER')
rig, = [obj for obj in bpy.context.selected_objects if obj.type == 'ARMATURE']
last = int(bpy.data.actions['walk'].frame_range[1])
assert last == 70 and len(rig.pose.bones) == 55


def pose(frame, side):
    # Blender's world axes are forward +X, left +Y, up +Z.
    scene.frame_set(int(frame), subframe=frame % 1)

    def joint(name):
        return rig.matrix_world @ rig.pose.bones["J_Bip_" + name].head

    def limb(start, end):
        return joint(side + end) - joint(side + start)

    def across(name):
        return joint("L_" + name) - joint("R_" + name)

    hips = across("UpperLeg")
    chest = across("UpperArm")
    arm = limb("UpperArm", "LowerArm")
    forearm = limb("LowerArm", "Hand")
    foot = limb("Foot", "ToeBase")
    center = joint("C_Hips")
    mirror = 1 if side == "L_" else -1
    return dict(
        sway=mirror * center.y, height=center.z,
        twist=mirror * math.atan2(hips.x, hips.y),
        tilt=mirror * math.atan2(hips.z, hips.y),
        chest=mirror * math.atan2(chest.x, chest.y),
        arm=math.atan2(arm.x, -arm.z),
        forearm=math.atan2(forearm.x, -forearm.z),
        pitch=math.atan2(foot.z, foot.x),
        forward=joint(side + "Foot").x - center.x,
    )


# Align both feet and both cycles on the left heel strike. Removing the
# pelvis translation lets the game place the feet along its actual path.
stride = last // 2
curves = {}
for i in range(stride):
    samples = [pose((24 + i + n * stride / 2) % last, "R_" if n % 2 else "L_") for n in range(4)]
    for key in samples[0]:
        curves.setdefault(key, []).append(sum(s[key] for s in samples) / len(samples))

for key, values in curves.items():
    reference = sum(values) / stride
    if key == "pitch":
        reference = sum(values[7:14]) / 7  # full sole contact
    if key in ("arm", "forearm"):
        reference = 0
    curves[key] = [round(value - reference, 6) for value in values]
target.write_text(json.dumps(curves, indent=2) + "\n", encoding="utf-8")
print("Baked", stride, "walk samples from", source.name)
