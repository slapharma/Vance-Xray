"""Builds data/meshes.bin and data/meta.json from the BodyParts3D 4.0 OBJ archives.

Usage:
    python -I tools/build_meshes.py <archive folder> <output data folder> [--inspect]

The archive folder holds partof_BP3D_4.0_obj_99.zip and isa_BP3D_4.0_obj_99.zip from
https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/ (licence CC BY 4.0).

Source coordinates: millimetres, z up, x > 0 is the left of the body, y > 0 is the back.
Output coordinates: centimetres, y up, x > 0 is the left of the body, z > 0 is the front.
The origin of the output is the centre of the torso (between the shoulders and the hips).

Output format (the same as src/meshdata.js reads): per mesh, nv * 3 unsigned 16-bit positions
inside the box (min, size), then ni unsigned 16-bit indices, all little-endian.
"""
import json
import os
import re
import sys
import zipfile

import numpy as np

MAX_VERTS = 60000


def ids(prefix_from, prefix_to):
    return ["FJ%d" % n for n in range(prefix_from, prefix_to + 1)]


# name -> (list of element file ids, target vertex count)
PARTS = {
    "tongue": (["FJ2761"], 2500),
    "jaw": (["FJ3289"], 5000),
    "teeth": (ids(1254, 1281), 6000),
    "glands": (["FJ2768", "FJ2766", "FJ2765", "FJ2767"], 2500),
    "oesophagus": (["FJ2563"], 3000),
    "stomach": (["FJ2564"], 7000),
    "liver": (["FJ2816", "FJ2818", "FJ2819", "FJ2820", "FJ2821", "FJ2822", "FJ2823", "FJ2824", "FJ2409"], 9000),
    "gallbladder": (["FJ2817"], 2000),
    "pancreas": (["FJ1895", "FJ2629", "FJ2630"], 4000),
    "duodenum": (["FJ2573"], 4000),
    "jejunum": (ids(2606, 2628), 16000),
    "ileum": ([i for i in ids(2574, 2605) if i != "FJ2599"], 18000),
    "caecum": (["FJ2599"], 3000),
    "appendix": (["FJ2565"], 1200),
    "ascending": (["FJ2566"], 5000),
    "transverse": (["FJ2572"], 7000),
    "descending": (["FJ2567"], 6000),
    "rectum": (["FJ2571"], 5000),
    "sphincter": (["FJ1450", "FJ2543", "FJ2548"], 1500),
    "skin": (["FJ2810"], 14000),
    "ribs": (["@rib cage"], 22000),
    "spine": (["@vertebral column"], 22000),
    "pelvis": (["FJ3152", "FJ3288", "FJ3393"], 10000),
}
# Bones that are only measured (to find the shoulder and hip joints). They are not written.
PROBES = {"humerus_r": "FJ3368", "humerus_l": "FJ3262", "femur_r": "FJ3365", "femur_l": "FJ3259",
          "radius_r": "FJ3349", "radius_l": "FJ3277"}

HAND_BONES = re.compile(r"(phalanx.*(finger|thumb)|metacarpal|scaphoid|lunate|triquetral|pisiform|trapezi|hamate|capitate)")
FOOT_BONES = re.compile(r"(phalanx.*toe|metatarsal|calcaneus|talus|cuboid|cuneiform|navicular)")


def side_groups(archive, side, pattern):
    """The group names of one side of the body that match a pattern, as '@name' items (the group is expanded later)."""
    word = re.compile(r"\b%s\b" % side)
    return ["@" + key for key in sorted(archive.groups) if word.search(key) and pattern.search(key)]


def bone_parts(archive):
    """Skeleton meshes beyond the ribs, spine and pelvis. Name -> (items, target vertex count).
    The limb bones are split like the skin arm pieces: one mesh for the upper segment, one for the lower segment
    with the hand or the foot. The app moves each piece with the tracked joints."""
    parts = {
        # The mandible is the separate "jaw" mesh, so it is left out here.
        "skull": (["@skull", "@neurocranium"], 16000),
        "girdle": (["@left clavicle", "@right clavicle", "@left scapula", "@right scapula", "@sternum"], 9000),
    }
    for side, word in (("L", "left"), ("R", "right")):
        parts["boneArmUpper" + side] = (["@%s humerus" % word], 2500)
        parts["boneArmLower" + side] = (["@%s radius" % word, "@%s ulna" % word], 2500)
        # The hand is its own piece: the app scales and turns it with the tracked hand points, not with the forearm.
        parts["boneHand" + side] = (side_groups(archive, word, HAND_BONES), 4500)
        parts["boneLegUpper" + side] = (["@%s femur" % word], 3000)
        parts["boneLegLower" + side] = (["@%s tibia" % word, "@%s fibula" % word, "@%s patella" % word]
                                        + side_groups(archive, word, FOOT_BONES), 7000)
    return parts


def tooth_parts(folder):
    """Splits the teeth in two meshes: "teeth" (the upper teeth, they stay with the skull) and "teethLower"
    (they move with the jaw). The names come from the isa index: "left lower first secondary molar tooth" and so on."""
    upper, lower = [], []
    with open(os.path.join(folder, "isa_element_parts.txt"), encoding="utf-8") as handle:
        next(handle)
        for line in handle:
            cells = line.rstrip("\n").split("\t")
            if len(cells) < 3 or not re.fullmatch(r"(left|right) (upper|lower) .*tooth", cells[1]):
                continue
            if cells[2] not in ids(1254, 1281):
                continue
            (lower if " lower " in cells[1] else upper).append(cells[2])
    return {"teeth": (sorted(set(upper)), 3500), "teethLower": (sorted(set(lower)), 3000)}


def hand_knuckle(archive, word, wrist):
    """The middle of the knuckles of the index finger and the little finger (the far ends of metacarpals II and V).
    The pose tracker gives points for the index and the little finger of each hand: the app moves the hand piece so
    that the wrist and this point meet those points. wrist: the wrist, in the same coordinates as the bones."""
    ends = []
    for name in ("second", "fifth"):
        v = archive.load(archive.groups["%s %s metacarpal bone" % (word, name)][0])[0]
        distance = np.linalg.norm(v - wrist, axis=1)
        far = v[distance > distance.max() - 0.15 * (distance.max() - distance.min())]
        ends.append(far.mean(axis=0))
    return (ends[0] + ends[1]) / 2


def top_centre(v, fraction, keep_back=True):
    """Centre of the highest part of a mesh. With keep_back, only the back half of that part (in z): for the mandible
    this is the two condyles (the jaw joints), not the coronoid processes in front of them."""
    height = v[:, 1].max() - v[:, 1].min()
    top = v[v[:, 1] > v[:, 1].max() - height * fraction]
    if keep_back:
        top = top[top[:, 2] <= np.median(top[:, 2])]
    return top.mean(axis=0)


ARM_RADIUS = 7.5      # cm. Skin nearer than this to the line shoulder - elbow - wrist - fingertips belongs to the arm.
HAND_LENGTH = 22.0    # cm. The line continues this far past the wrist, so the hand stays with the forearm.


def low_end(v, fraction=0.06):
    """Centre of the lowest part of a long bone that hangs down (the elbow end of the humerus, the wrist end of the radius)."""
    height = v[:, 1].max() - v[:, 1].min()
    return v[v[:, 1] < v[:, 1].min() + height * fraction].mean(axis=0)


def segment_distance(points, a, b):
    """Distance from each point to the line segment a-b."""
    ab = b - a
    t = np.clip(((points - a) @ ab) / max(float(ab @ ab), 1e-12), 0.0, 1.0)
    return np.linalg.norm(points - (a + t[:, None] * ab), axis=1)


def split_arm(v, f, shoulder, elbow, wrist):
    """Finds the triangles of one arm in the skin mesh. Returns (is_upper_arm, is_forearm, is_hand), one flag per triangle.
    The hand is the part of the forearm piece that is past the wrist, along the line elbow - wrist."""
    centre = v[f].mean(axis=1)
    tip = wrist + (wrist - elbow) / np.linalg.norm(wrist - elbow) * HAND_LENGTH
    to_upper = segment_distance(centre, shoulder, elbow)
    to_lower = np.minimum(segment_distance(centre, elbow, wrist), segment_distance(centre, wrist, tip))
    side = np.sign(shoulder[0])
    outside = centre[:, 0] * side > abs(shoulder[0])          # farther from the middle of the body than the shoulder joint
    arm = outside & (np.minimum(to_upper, to_lower) < ARM_RADIUS)
    forearm = arm & (to_upper > to_lower)
    axis = (wrist - elbow) / np.linalg.norm(wrist - elbow)
    past_wrist = (centre - wrist) @ axis > 0
    return arm & (to_upper <= to_lower), forearm & ~past_wrist, forearm & past_wrist


class Archive:
    def __init__(self, folder):
        self.zips = []
        self.where = {}
        for name in ("partof_BP3D_4.0_obj_99.zip", "isa_BP3D_4.0_obj_99.zip"):
            path = os.path.join(folder, name)
            if not os.path.exists(path):
                continue
            z = zipfile.ZipFile(path)
            self.zips.append(z)
            for member in z.namelist():
                base = os.path.basename(member)
                if base.lower().endswith(".obj"):
                    self.where.setdefault(base[:-4], (z, member))
        self.groups = {}
        index = os.path.join(folder, "partof_element_parts.txt")
        with open(index, encoding="utf-8") as handle:
            next(handle)
            for line in handle:
                cells = line.rstrip("\n").split("\t")
                if len(cells) >= 3:
                    self.groups.setdefault(cells[1], []).append(cells[2])

    def expand(self, items):
        out = []
        for item in items:
            out.extend(self.groups[item[1:]] if item.startswith("@") else [item])
        return out

    def load(self, element_id):
        """Returns (vertices float64 n x 3 in output coordinates, triangles int n x 3)."""
        z, member = self.where[element_id]
        verts, faces = [], []
        for raw in z.read(member).decode("utf-8", "replace").splitlines():
            if raw.startswith("v "):
                p = raw.split()
                verts.append((float(p[1]), float(p[2]), float(p[3])))
            elif raw.startswith("f "):
                corner = [int(c.split("/")[0]) for c in raw.split()[1:]]
                corner = [c - 1 if c > 0 else len(verts) + c for c in corner]
                for k in range(1, len(corner) - 1):
                    faces.append((corner[0], corner[k], corner[k + 1]))
        v = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        out = np.empty_like(v)
        out[:, 0] = v[:, 0] / 10.0
        out[:, 1] = v[:, 2] / 10.0
        out[:, 2] = -v[:, 1] / 10.0
        return out, np.asarray(faces, dtype=np.int64).reshape(-1, 3)


def merge(archive, element_ids):
    all_v, all_f, offset = [], [], 0
    for element_id in element_ids:
        v, f = archive.load(element_id)
        all_v.append(v)
        all_f.append(f + offset)
        offset += len(v)
    return np.vstack(all_v), np.vstack(all_f)


def cluster(v, f, cell):
    """Vertex clustering: all vertices in one grid cell become one vertex at their mean."""
    keys = np.floor((v - v.min(axis=0)) / cell).astype(np.int64)
    _, inverse = np.unique(keys, axis=0, return_inverse=True)
    inverse = inverse.reshape(-1)
    count = inverse.max() + 1
    sums = np.zeros((count, 3))
    np.add.at(sums, inverse, v)
    weight = np.bincount(inverse, minlength=count).reshape(-1, 1)
    nf = inverse[f]
    keep = (nf[:, 0] != nf[:, 1]) & (nf[:, 1] != nf[:, 2]) & (nf[:, 0] != nf[:, 2])
    nf = nf[keep]
    # remove duplicate triangles (same three corners in any order)
    _, first = np.unique(np.sort(nf, axis=1), axis=0, return_index=True)
    nf = nf[np.sort(first)]
    used = np.unique(nf)
    remap = np.full(count, -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    return (sums / weight)[used], remap[nf]


def simplify(v, f, target):
    """Finds the smallest grid cell that gives no more than the target vertex count."""
    if len(v) <= target:
        return cluster(v, f, 1e-4)
    low, high = 0.01, 4.0
    best = None
    for _ in range(18):
        middle = (low * high) ** 0.5
        cv, cf = cluster(v, f, middle)
        if len(cv) <= target:
            best, high = (cv, cf), middle
        else:
            low = middle
    return best if best is not None else cluster(v, f, high)


def smooth(v, f, rounds, amount=0.5):
    """Laplacian smoothing: each vertex moves toward the mean of its neighbours. It removes the
    rough surface that vertex clustering leaves on a large, smooth mesh such as the skin."""
    edges = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    edges = np.vstack([edges, edges[:, ::-1]])
    degree = np.bincount(edges[:, 0], minlength=len(v)).reshape(-1, 1)
    for _ in range(rounds):
        total = np.zeros_like(v)
        np.add.at(total, edges[:, 0], v[edges[:, 1]])
        mean = np.where(degree > 0, total / np.maximum(degree, 1), v)
        v = v + (mean - v) * amount
    return v


def crop(v, f, keep_triangle):
    centre = v[f].mean(axis=1)
    f = f[keep_triangle(centre)]
    used = np.unique(f)
    remap = np.full(len(v), -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    return v[used], remap[f]


def vertex_normals(v, f):
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    normals = np.zeros_like(v)
    for corner in range(3):
        np.add.at(normals, f[:, corner], face)
    length = np.linalg.norm(normals, axis=1, keepdims=True)
    return normals / np.maximum(length, 1e-12)


def joint_centre(v, top_fraction, side_sign):
    """Centre of the ball at the top of a long bone: the highest part, on the side nearest the middle of the body.
    side_sign is +1 for a bone on the left of the body (x > 0) and -1 for a bone on the right."""
    height = v[:, 1].max() - v[:, 1].min()
    top = v[v[:, 1] > v[:, 1].max() - height * top_fraction]
    order = np.argsort(top[:, 0] * side_sign)        # nearest the middle first
    inner = top[order[: max(3, len(top) // 2)]]
    return inner.mean(axis=0)


def spread_sites(v, normals, candidates, count):
    """Farthest-point sampling: picks sites that are far from each other. Deterministic."""
    points = v[candidates]
    chosen = [int(np.argmax(points[:, 2]))]
    distance = np.linalg.norm(points - points[chosen[0]], axis=1)
    while len(chosen) < min(count, len(points)):
        nxt = int(np.argmax(distance))
        chosen.append(nxt)
        distance = np.minimum(distance, np.linalg.norm(points - points[nxt], axis=1))
    return [{"p": points[i].round(3).tolist(), "n": normals[candidates[i]].round(3).tolist()} for i in chosen]


def label_point(v):
    """A point on the front of the mesh, near its middle. A label line ends here."""
    centre = v.mean(axis=0)
    side = np.linalg.norm(v[:, :2] - centre[:2], axis=1)
    return v[int(np.argmax(v[:, 2] - 0.6 * side))]


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    inspect = "--inspect" in sys.argv
    archive = Archive(args[0])
    out_dir = args[1] if len(args) > 1 else None

    PARTS.update(bone_parts(archive))
    PARTS.update(tooth_parts(args[0]))
    raw = {}
    for name, (items, _) in PARTS.items():
        element_ids = archive.expand(items)
        if name == "skull":
            element_ids = [e for e in dict.fromkeys(element_ids) if e != "FJ3289"]   # FJ3289 is the mandible
        missing = [e for e in element_ids if e not in archive.where]
        if missing:
            print("MISSING", name, missing)
            element_ids = [e for e in element_ids if e in archive.where]
        if not element_ids:
            continue
        raw[name] = merge(archive, element_ids)
    probes = {name: archive.load(element_id)[0] for name, element_id in PROBES.items()}
    for side, word in (("l", "left"), ("r", "right")):
        probes["tibia_" + side] = archive.load(archive.groups[word + " tibia"][0])[0]

    shoulder_l = joint_centre(probes["humerus_l"], 0.08, 1)
    shoulder_r = joint_centre(probes["humerus_r"], 0.08, -1)
    hip_l = joint_centre(probes["femur_l"], 0.1, 1)
    hip_r = joint_centre(probes["femur_r"], 0.1, -1)
    origin = (shoulder_l + shoulder_r + hip_l + hip_r) / 4.0
    elbow_l, elbow_r = low_end(probes["humerus_l"]), low_end(probes["humerus_r"])
    wrist_l, wrist_r = low_end(probes["radius_l"]), low_end(probes["radius_r"])
    knuckle_l, knuckle_r = hand_knuckle(archive, "left", wrist_l), hand_knuckle(archive, "right", wrist_r)
    knee_l, knee_r = low_end(probes["femur_l"]), low_end(probes["femur_r"])
    ankle_l, ankle_r = low_end(probes["tibia_l"], 0.03), low_end(probes["tibia_r"], 0.03)
    # The jaw joint (middle of the two condyles of the mandible) is the pivot of the jaw.
    # The top of the spine (the first vertebra) is the pivot of the head: the skull sits on it.
    jaw_pivot = top_centre(raw["jaw"][0], 0.12)
    neck = top_centre(raw["spine"][0], 0.015, keep_back=False)

    if inspect:
        np.set_printoptions(precision=1, suppress=True)
        print("shoulders", shoulder_l, shoulder_r, "hips", hip_l, hip_r, "origin", origin)
        for name, (v, f) in raw.items():
            print("%-12s verts %7d tris %7d  min %s  max %s" % (name, len(v), len(f), v.min(axis=0) - origin, v.max(axis=0) - origin))
        return

    built = {}
    for name, (v, f) in raw.items():
        v = v - origin
        if name == "skin":
            # The skin is one mesh of the full body. It is cut into the trunk with the head, and four arm pieces.
            # The arm pieces are separate so that the app can move them with the person's arms. The legs are removed.
            in_arm = np.zeros(len(f), dtype=bool)
            for side, shoulder, elbow, wrist in (("L", shoulder_l, elbow_l, wrist_l), ("R", shoulder_r, elbow_r, wrist_r)):
                upper, lower, hand = split_arm(v, f, shoulder - origin, elbow - origin, wrist - origin)
                for piece, flags, target in (("armUpper" + side, upper, 1800), ("armLower" + side, lower, 1500), ("armHand" + side, hand, 1500)):
                    pv, pf = crop(v, f, lambda c, flags=flags: flags)
                    pv, pf = simplify(pv, pf, target)
                    built[piece] = (smooth(pv, pf, 3), pf)
                in_arm |= upper | lower | hand
            bottom = min(hip_l[1], hip_r[1]) - origin[1] - 9.0
            keep = ~in_arm & (v[f].mean(axis=1)[:, 1] > bottom)
            v, f = crop(v, f, lambda c: keep)
        sv, sf = simplify(v, f, min(PARTS[name][1], MAX_VERTS))
        if name in ("skin", "liver"):
            sv = smooth(sv, sf, 4)
        built[name] = (sv, sf)

    # The dataset has no separate sigmoid colon. The lower end of the descending colon mesh, where it
    # turns toward the middle of the body, is used as the sigmoid colon. See SIGMOID_TOP below.
    if "descending" in built and SIGMOID_TOP is not None:
        v, f = built["descending"]
        built["sigmoid"] = crop(v, f, lambda c: c[:, 1] < SIGMOID_TOP)
        built["descending"] = crop(v, f, lambda c: c[:, 1] >= SIGMOID_TOP)

    blob = bytearray()
    meshes, labels = [], {}
    for name, (v, f) in built.items():
        if len(v) > 65535:
            raise SystemExit("too many vertices in " + name)
        low = v.min(axis=0)
        size = np.maximum(v.max(axis=0) - low, 1e-6)
        quantised = np.round((v - low) / size * 65535.0).astype("<u2")
        off_v = len(blob)
        blob += quantised.tobytes()
        off_i = len(blob)
        blob += f.astype("<u2").tobytes()
        meshes.append({"name": name, "nv": int(len(v)), "ni": int(f.size), "min": low.round(5).tolist(),
                       "size": size.round(5).tolist(), "offV": off_v, "offI": off_i})
        labels[name] = label_point(v).round(2).tolist()
        print("%-12s %6d verts %6d tris" % (name, len(v), len(f)))

    # Example sites for the condition pictures, on the lower left colon.
    sites = {}
    site_mesh = "sigmoid" if "sigmoid" in built else "descending"
    v, f = built[site_mesh]
    normals = vertex_normals(v, f)
    outward = normals * np.sign(np.sum(normals * (v - v.mean(axis=0)), axis=1, keepdims=True))
    sites["pouches"] = spread_sites(v, outward, np.arange(len(v)), 14)
    sites["growth"] = spread_sites(v, outward, np.arange(len(v)), 3)[1]

    rectum_v = built["rectum"][0]
    anus = rectum_v[int(np.argmin(rectum_v[:, 1]))]
    labels["anus"] = anus.round(2).tolist()
    tongue_v = built["tongue"][0]
    mouth = [0.0, float(tongue_v[:, 1].mean()), float(tongue_v[:, 2].max())]

    meta = {
        "source": "BodyParts3D 4.0, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International. Meshes were joined, simplified and converted.",
        "units": "cm, y up, +x is the left of the body, +z is the front, origin at the centre of the torso",
        "meshes": meshes,
        "labels": labels,
        "anchors": {
            "shoulderL": (shoulder_l - origin).round(3).tolist(),
            "shoulderR": (shoulder_r - origin).round(3).tolist(),
            "hipL": (hip_l - origin).round(3).tolist(),
            "hipR": (hip_r - origin).round(3).tolist(),
            "elbowL": (elbow_l - origin).round(3).tolist(),
            "elbowR": (elbow_r - origin).round(3).tolist(),
            "wristL": (wrist_l - origin).round(3).tolist(),
            "wristR": (wrist_r - origin).round(3).tolist(),
            "knuckleL": (knuckle_l - origin).round(3).tolist(),
            "knuckleR": (knuckle_r - origin).round(3).tolist(),
            "kneeL": (knee_l - origin).round(3).tolist(),
            "kneeR": (knee_r - origin).round(3).tolist(),
            "ankleL": (ankle_l - origin).round(3).tolist(),
            "ankleR": (ankle_r - origin).round(3).tolist(),
            "mouth": [round(x, 3) for x in mouth],
            "jawPivot": (jaw_pivot - origin).round(3).tolist(),
            "neck": (neck - origin).round(3).tolist(),
        },
        "sites": sites,
    }
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "meshes.bin"), "wb") as handle:
        handle.write(blob)
    with open(os.path.join(out_dir, "meta.json"), "w", encoding="utf-8") as handle:
        json.dump(meta, handle, separators=(",", ":"))
    print("wrote", len(blob), "bytes,", len(meshes), "meshes")


# Height (cm, output coordinates) below which the descending colon mesh is treated as the sigmoid colon.
# Set after an --inspect run and a look at the picture. None means: do not split.
# The top of the pelvis (iliac crest) is at about -10.7 cm; the split is a little below it.
SIGMOID_TOP = -14.0

if __name__ == "__main__":
    main()
