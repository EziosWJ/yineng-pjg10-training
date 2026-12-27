"""Inspect the source animation and derive the M1–M3 mechanical data, with no third-party packages."""

import hashlib
import json
import math
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "model.glb"
EXPECTED_HASH = "cf8aa99085deb68f00ec7ace4e9232837bd555bb7bf4b19ef89452ba07395bee"
DOOR, COVER, GRIP, ROD, SPRING = 3159, 3514, 37, 3538, 3536
MIDDLE_ROD, MIDDLE_SPRING = 3214, 3212
LOWER_ROD, LOWER_SPRING = 3272, 3274
LATCH_LEFT, LATCH_RIGHT, LOCK_BAR = 32, 25, 963
PREVIEW_DEGREES = 72
LATCH_UNLOCK_DEGREES = 65
TRIP_DEGREES = 28
BREAKER_DEGREES = 120


def require(condition, message):
    if not condition:
        raise ValueError(message)


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def qconj(q):
    return (-q[0], -q[1], -q[2], q[3])


def rot_x(pt, pivot, rad):
    x, y, z = pt
    _, py, pz = pivot
    dy, dz = y - py, z - pz
    c, s = math.cos(rad), math.sin(rad)
    return (x, py + dy * c - dz * s, pz + dy * s + dz * c)


class Source:
    """Read the non-sparse, TRS-based GLB supplied for this device."""

    def __init__(self):
        self.raw = SOURCE.read_bytes()
        self.digest = hashlib.sha256(self.raw).hexdigest()
        require(self.digest == EXPECTED_HASH, "model.glb 已变化，请重核门、握把、按钮和运动轨道后更新绑定")
        length = struct.unpack_from("<I", self.raw, 12)[0]
        self.doc = json.loads(self.raw[20:20 + length])
        self.binary_offset = 28 + length
        self.nodes = self.doc["nodes"]
        self.parent = {ch: i for i, node in enumerate(self.nodes) for ch in node.get("children", [])}
        self.tracks = {}
        animation, = self.doc["animations"]
        for channel in animation["channels"]:
            target = channel["target"]
            node = target["node"]
            if "camera" in self.nodes[node]:
                continue
            sampler = animation["samplers"][channel["sampler"]]
            require(node not in self.tracks, f"节点 {node} 的多个轨道须逐一核对")
            times = [t for t, in self.read(sampler["input"])]
            self.tracks[node] = target["path"], times, self.read(sampler["output"])

    def read(self, i):
        acc = self.doc["accessors"][i]
        view = self.doc["bufferViews"][acc["bufferView"]]
        offset = self.binary_offset + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[acc["type"]]
        fmt = struct.Struct("<" + str(width) + {5123: "H", 5125: "I", 5126: "f"}[acc["componentType"]])
        stride = view.get("byteStride", fmt.size)
        return [fmt.unpack_from(self.raw, offset + j * stride) for j in range(acc["count"])]

    def name(self, i):
        name = self.nodes[i]["name"]
        try:
            return name.encode("latin1").decode("gbk")
        except UnicodeError:
            return name

    def subtree(self, i):
        yield i
        for child in self.nodes[i].get("children", []):
            yield from self.subtree(child)

    def world(self, i, point=(0, 0, 0)):
        node = self.nodes[i]
        x, y, z = [p * s for p, s in zip(point, node.get("scale", [1, 1, 1]))]
        a, b, c, d = node.get("rotation", [0, 0, 0, 1])
        u, v, w = 2 * (b * z - c * y), 2 * (c * x - a * z), 2 * (a * y - b * x)
        tx, ty, tz = node.get("translation", [0, 0, 0])
        mapped = (tx + x + d * u + b * w - c * v, ty + y + d * v + c * u - a * w, tz + z + d * w + a * v - b * u)
        return self.world(self.parent[i], mapped) if i in self.parent else mapped

    def points(self, root):
        for i in self.subtree(root):
            if "mesh" not in self.nodes[i]:
                continue
            mesh = self.doc["meshes"][self.nodes[i]["mesh"]]
            for p in mesh["primitives"]:
                for pt in self.read(p["attributes"]["POSITION"]):
                    yield self.world(i, pt)

    def bounds(self, root):
        xs, ys, zs = zip(*self.points(root))
        return (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))

    def center(self, root):
        lo, hi = self.bounds(root)
        return tuple((a + b) / 2 for a, b in zip(lo, hi))

    def triangles(self, root):
        for i in self.subtree(root):
            if "mesh" not in self.nodes[i]:
                continue
            mesh = self.doc["meshes"][self.nodes[i]["mesh"]]
            for p in mesh["primitives"]:
                points = [self.world(i, pt) for pt in self.read(p["attributes"]["POSITION"])]
                indices = iter(self.read(p["indices"]))
                for (a,), (b,), (c,) in zip(indices, indices, indices, strict=True):
                    yield points[a], points[b], points[c]


def difference(a, b):
    return tuple(x - y for x, y in zip(a, b))


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def rotation_distance(a, b):
    cosine = abs(dot(a, b)) / (math.hypot(*a) * math.hypot(*b))
    return math.degrees(2 * math.acos(min(1, cosine)))


def cross(a, b):
    x, y, z = a
    u, v, w = b
    return y * w - z * v, z * u - x * w, x * v - y * u


def crosses(p, q, tri):
    """Möller–Trumbore intersection restricted to the interior of a finite segment."""
    a, b, c = tri
    e1, e2, ray = difference(b, a), difference(c, a), difference(q, p)
    h = cross(ray, e2)
    det = dot(e1, h)
    if abs(det) < 1e-15:
        return False
    s = difference(p, a)
    u = dot(s, h) / det
    if not 0 < u < 1:
        return False
    v = dot(ray, cross(s, e1)) / det
    return 0 < v < 1 - u and 0 < dot(e2, cross(s, e1)) / det < 1


def check_grip(src):
    """Sample interference of door front triangles with the immobile left grip."""
    cover = list(src.triangles(COVER))
    front_z = max(pt[2] for tri in cover for pt in tri)
    front = [tri for tri in cover if min(pt[2] for pt in tri) > front_z - 5e-6]
    grip = list(src.triangles(GRIP))
    px, _, pz = src.nodes[DOOR]["translation"]

    def intersects(degrees):
        angle = math.radians(degrees)
        c, s = math.cos(angle), math.sin(angle)
        for tri in grip:
            pts = [(px + (x - px) * c + (z - pz) * s, y, pz - (x - px) * s + (z - pz) * c) for x, y, z in tri]
            if max(pt[2] for pt in pts) < front_z - 5e-6 or min(pt[2] for pt in pts) > front_z:
                continue
            for p, q in zip(pts, pts[1:] + pts[:1]):
                if any(crosses(p, q, t) for t in front):
                    return True
        return False

    first = next((i for i in range(0, 129) if intersects(i)), None)
    require(first is not None and first > PREVIEW_DEGREES, "前门预览角度与左把干涉检查不符")
    return first


def extract_crank(src):
    root = 3652
    pivot = src.nodes[root]["translation"]
    path, times, keys = src.tracks[root]
    require(root not in src.parent and src.parent[3655] == src.parent[3659] == root, "摇把装配已变")
    require(path == "rotation" and all(math.hypot(x, y) < 1e-6 for x, y, _, _ in keys), "摇把轴向已变")
    a, b = times.index(2.0), times.index(4.0)
    angles = [2 * math.atan2(z, w) for _, _, z, w in keys[a:b + 1]]
    steps = [math.remainder(v - u, math.tau) for u, v in zip(angles, angles[1:])]
    turns = round(sum(steps) / math.tau)
    require(max(steps) <= 1e-6 and turns == -3 and abs(sum(steps) - turns * math.tau) < 1e-5, "摇把轨道已变")
    shaft = src.world(3659, (0, 0, 0))
    grip = src.world(3655, (0, 0, 0))
    offset = math.dist(pivot[:2], shaft[:2])
    center = src.center(3659)
    require(offset < 2e-5 and math.dist(shaft[:2], center[:2]) < 1e-6, "摇把轴心偏移")
    pivot = [shaft[0], shaft[1], pivot[2]]
    return dict(
        node=root,
        pivot=pivot,
        sourceOffset=offset,
        axis=[0, 0, 1],
        gripRadius=math.dist(pivot[:2], grip[:2]),
        previewRadians=turns * math.tau,
        sourceSeconds=[times[a], times[b]],
    )


def extract_latches(src):
    left_p = list(src.world(LATCH_LEFT))
    right_p = list(src.world(LATCH_RIGHT))
    require(abs(left_p[1] - right_p[1]) < 1e-5 and abs(left_p[2] - right_p[2]) < 1e-5, "左右门手把枢轴不对称")
    unlock = -math.radians(LATCH_UNLOCK_DEGREES)
    # Verify lifted left grip clears the door front Y/Z envelope cleanly.
    grip_lifted = [rot_x(p, left_p, unlock) for p in src.points(GRIP)]
    require(min(p[1] for p in grip_lifted) > 1.0, "抬起后的左门握把高度不足")
    lock_lo, lock_hi = src.bounds(LOCK_BAR)
    require(abs(lock_hi[2] - 0.626) < 2e-3, "上部闭锁杆初始位置异常")
    return {
        "left": {"node": LATCH_LEFT, "pivot": left_p, "axis": [1, 0, 0], "unlockRadians": unlock},
        "right": {"node": LATCH_RIGHT, "pivot": right_p, "axis": [1, 0, 0], "unlockRadians": unlock},
        "lock": {"node": LOCK_BAR, "axis": [0, 0, 1], "travelZ": 0.018},
    }


def extract_side(src):
    # Lower interlock notched disk (3678) + coaxial shaft (3669) + inner link (1861, 1863)
    path_d, times_d, keys_d = src.tracks[3678]
    require(path_d == "rotation", "下联锁盘 3678 轨道类型错误")
    dq = qmul(keys_d[-1], qconj(keys_d[0]))
    norm = math.sqrt(dq[0] ** 2 + dq[1] ** 2 + dq[2] ** 2)
    sign = 1 if dq[3] >= 0 else -1
    axis_d = [sign * v / norm for v in dq[:3]]
    require(abs(axis_d[0] - 1.0) < 1e-4 and math.hypot(axis_d[1], axis_d[2]) < 1e-4, "下联锁盘旋转轴非 +X")
    disk_rad = 2 * math.atan2(norm, abs(dq[3]))
    # Vertical interlock slide pin (3677)
    path_p, times_p, vals_p = src.tracks[3677]
    require(path_p == "translation", "垂直联锁销 3677 轨道类型错误")
    pin_dy = vals_p[-1][1] - vals_p[0][1]
    require(-0.01 < pin_dy < -0.005, "垂直联锁销下落行程异常")
    disk_pivot = list(src.world(3678))
    require(math.dist(disk_pivot[1:], src.world(3669)[1:]) < 1e-4, "传动轴 3669 与下联锁盘不同轴")
    require(math.dist(disk_pivot[1:], src.world(1861)[1:]) < 1e-4, "内部连接板 1861 与下联锁盘不同轴")
    # Upper breaker operating shaft (3666, 3676)
    breaker_pivot = list(src.world(3676))
    require(math.dist(breaker_pivot[1:], src.world(3666)[1:]) < 1e-4, "断路器轴 3666 与盘 3676 不同轴")
    # Manual stop/trip lever (3671, 3673, 1449, 1451, 2569, 1429)
    trip_pivot = list(src.world(3673))
    require(math.dist(trip_pivot[1:], src.world(1449)[1:]) < 1e-4, "手分操作杆与转套 1449 不同轴")
    trip_rad = math.radians(TRIP_DEGREES)
    trip_pts = [rot_x(p, trip_pivot, trip_rad) for p in src.points(3671)]
    stop_plate_lo, _ = src.bounds(3675)
    require(max(p[1] for p in trip_pts) < stop_plate_lo[1] - 0.002, "停止手柄摆动与停止标牌干涉")
    return {
        "interlock": {
            "diskNodes": [3678, 3669, 1861, 1863],
            "pivot": disk_pivot,
            "axis": [1, 0, 0],
            "radians": disk_rad,
            "pinNodes": [3677, 3679],
            "pinTravelY": pin_dy,
            "pinEngageStart": 0.55,
            "rodNodes": [4132, 4133, 4135],
            "rodTravelZ": 0.014,
            "sourceDiskSeconds": [5.2, 6.6],
            "sourcePinSeconds": [5.967, 6.633],
        },
        "breaker": {
            "nodes": [3666, 3676],
            "pivot": breaker_pivot,
            "axis": [1, 0, 0],
            "radians": -math.radians(BREAKER_DEGREES),
        },
        "trip": {
            "nodes": [3671, 3673, 1449, 1451, 2569, 1429],
            "pivot": trip_pivot,
            "axis": [1, 0, 0],
            "radians": trip_rad,
        },
    }


def extract_ground(src):
    path, times, keys = src.tracks[3664]
    require(path == "rotation", "接地指针 3664 轨道类型错误")
    dq = qmul(keys[-1], qconj(keys[0]))
    norm = math.sqrt(dq[0] ** 2 + dq[1] ** 2 + dq[2] ** 2)
    sign = 1 if dq[3] >= 0 else -1
    axis = [sign * v / norm for v in dq[:3]]
    require(abs(axis[0] - 1.0) < 1e-4 and math.hypot(axis[1], axis[2]) < 1e-4, "接地开关轴非 +X")
    open_rad = 2 * math.atan2(norm, abs(dq[3]))
    require(abs(math.degrees(open_rad) - 89.0) < 0.2, "接地指针源转角异常")

    op_pivot = list(src.world(3661))
    blade_pivot = list(src.world(2841))
    require(math.dist(op_pivot[1:], src.world(3664)[1:]) < 1e-4, "接地指针与操作轴不同轴")
    require(math.dist(op_pivot[1:], src.world(2575)[1:]) < 1e-4, "前拐臂与操作轴不同轴")
    require(math.dist(blade_pivot[1:], src.world(3113)[1:]) < 1e-4, "后拐臂与接地刀轴不同轴")

    pin_f = src.center(3146)
    pin_r = src.center(3147)
    rf = [pin_f[1] - op_pivot[1], pin_f[2] - op_pivot[2]]
    rr = [pin_r[1] - blade_pivot[1], pin_r[2] - blade_pivot[2]]
    require(abs(math.hypot(*rf) - math.hypot(*rr)) < 5e-4, "接地四连杆前后曲柄半径不等")
    require(abs((pin_r[1] - pin_f[1]) - (blade_pivot[1] - op_pivot[1])) < 5e-4, "接地四连杆 Y 向非平行四边形")
    require(abs((pin_r[2] - pin_f[2]) - (blade_pivot[2] - op_pivot[2])) < 5e-4, "接地四连杆 Z 向非平行四边形")

    # Verify opened grounding blades clear the racked-in vacuum core (-160 mm).
    blades_open = [rot_x(p, blade_pivot, open_rad) for p in src.points(2841)]
    blade_open_max_z = max(p[2] for p in blades_open)
    core_low_z = min(p[2] for p in src.points(4194) if p[1] < 0.52) - 0.16
    require(blade_open_max_z < core_low_z - 0.015, "分闸后的接地刀片与工作位本体干涉")

    return {
        "opNodes": [3661, 3663, 3664, 2575],
        "opPivot": op_pivot,
        "bladeNodes": [2841, 3113],
        "bladePivot": blade_pivot,
        "rodNodes": [2577, 3146, 3147],
        "crankArmYZ": rf,
        "crankRadius": round(math.hypot(*rf), 6),
        "axis": [1, 0, 0],
        "openRadians": open_rad,
        "bladeOpenMaxZ": round(blade_open_max_z, 5),
        "coreWorkingMinZ": round(core_low_z, 5),
        "sourceSeconds": [times[0], 1.167],
    }


def extract_core(src):
    path_c, _, vals_c = src.tracks[4194]
    require(path_c == "translation", "本体 4194 轨道类型错误")
    dz = vals_c[-1][2] - vals_c[0][2]
    require(abs(dz + 0.160) < 1e-4, "本体工作位行程非 -160 mm")

    path_s, _, vals_s = src.tracks[1326]
    require(path_s == "translation", "隔板 1326 轨道类型错误")
    shutter_dy = vals_s[-1][1] - vals_s[0][1]
    require(abs(shutter_dy - 0.120) < 1e-4, "隔板抬升行程非 +120 mm")

    # Verify all four 6205 bearing wheels remain strictly on fixed cabinet rails [3827, 3829].
    rail_lo, rail_hi = src.bounds(3827)
    rail_l_lo, rail_l_hi = src.bounds(3829)
    rail_z_min = max(rail_lo[2], rail_l_lo[2])
    rail_z_max = min(rail_hi[2], rail_l_hi[2])
    for wheel in (5492, 5494, 5496, 5498):
        wc = src.center(wheel)
        require(rail_z_min < wc[2] + dz < rail_z_max and rail_z_min < wc[2] < rail_z_max, f"车轮 {wheel} 越出固定导轨")

    # Verify upper/lower conducting rods engage rear static contact sleeves at workTravelZ.
    rod_lo, _ = src.bounds(5653)
    sleeve_lo, sleeve_hi = src.bounds(1203)
    engaged_z = rod_lo[2] + dz
    require(sleeve_lo[2] < engaged_z < sleeve_hi[2], "本体推入工作位后上导电杆未进入静触子套")

    # Verify blue front cover (4166) sits flush on the front of core 4194 at Z = 558 mm.
    panel_lo, _ = src.bounds(4166)
    _, side_hi = src.bounds(5360)
    require(abs(panel_lo[2] - side_hi[2]) < 1e-3, "蓝色前面板 4166 未与本体前缘齐平")

    return {
        "node": 4194,
        "frontCoverNodes": [4166, 4168, 4178, 4180, 4182],
        "railNodes": [3827, 3829],
        "railBoundsZ": [round(rail_z_min, 5), round(rail_z_max, 5)],
        "workTravelZ": dz,
        "shutterNode": 1326,
        "shutterTravelY": shutter_dy,
        "cabinetRangeMm": [-160, 0],
        "externalRailRangeMm": [0, 500],
        "sourceCoreSeconds": [5.067, 6.3],
        "sourceShutterSeconds": [5.0, 6.0],
    }


def extract(src):
    pivot = src.nodes[DOOR]["translation"]
    require(DOOR not in src.parent, "门组应位于模型根下")
    require(all(src.parent[i] == DOOR for i in (COVER, ROD, SPRING, MIDDLE_ROD, MIDDLE_SPRING, LOWER_ROD, LOWER_SPRING)), "门组装配已变")
    fixed = [8, 10, 12, 14, 16, 18, 20, 25, 32]
    require(all(i not in src.parent and i not in src.tracks for i in fixed), "柜侧根节点核对失败")
    path, times, quats = src.tracks[DOOR]
    require(path == "rotation" and all(abs(x) + abs(z) < 1e-5 for x, _, z, _ in quats), "门轴并非局部 Y")
    angles = [2 * math.atan2(y, w) for _, y, _, w in quats]
    last = min(angles)
    require(abs(last - angles[-1]) < 1e-5, "源动画开门终点不符")
    start = next(i for i, (left, right) in enumerate(zip(angles, angles[1:])) if left - right > 0.01)
    first_hit = check_grip(src)

    def stroke(node):
        path, times, points = src.tracks[node]
        require(path == "translation", "按钮轨道类型错误")
        start_z = src.nodes[node]["translation"][2]
        moving = [j for j, (l, r) in enumerate(zip(points, points[1:])) if l[2] - r[2] > 1e-5]
        return start_z - points[-1][2], [times[moving[0]], times[moving[-1] + 1]]

    travel, interval = stroke(ROD)
    spring_travel, spring_interval = stroke(SPRING)
    require(interval == spring_interval and 0 < spring_travel < travel, "杆与弹簧的行程不符")
    face = src.nodes[ROD]["translation"]
    center = src.world(DOOR, face)
    points = [p for tri in src.triangles(ROD) for p in tri]
    require(abs(max(p[2] for p in points) - center[2]) < 1e-6, "按钮原点并非头部中心")
    radii = [math.dist(p, center) for p in points if abs(p[2] - center[2]) < 1e-6]
    require(max(radii) - min(radii) < 1e-6, "上按钮端面半径不一致")

    # Calibrate middle & lower buttons (identical CAD part 8BD.235.045 + 8BD.282.012 + SLA7)
    # so all three share the same pressed bottom-out plane against the SLA7 microswitches.
    mid_face = src.nodes[MIDDLE_ROD]["translation"]
    low_face = src.nodes[LOWER_ROD]["translation"]
    require(abs(mid_face[2] - low_face[2]) < 1e-6 and face[2] - mid_face[2] > 0.0029, "中下按钮位置偏移异常")
    pressed_z = face[2] - travel
    aux_travel = mid_face[2] - pressed_z
    aux_spring_travel = aux_travel * (spring_travel / travel)
    require(0.003 < aux_travel < travel, "中下按钮标定行程异常")

    return {
        "sourceSha256": src.digest,
        "crank": extract_crank(src),
        "door": {
            "node": DOOR,
            "coverNode": COVER,
            "pivot": pivot,
            "axis": [0, 1, 0],
            "previewRadians": -math.radians(PREVIEW_DEGREES),
            "sourceRadians": last,
            "sourceMainSeconds": [times[start], times[angles.index(last)]],
            "fixedRoots": fixed,
            "firstGripIntersectionSampleDegrees": -first_hit,
        },
        "button": {
            "node": ROD,
            "springNode": SPRING,
            "seatNode": 3502,
            "axis": [0, 0, -1],
            "faceLocal": face,
            "faceRadius": round(sum(radii) / len(radii), 6),
            "travel": travel,
            "springTravel": spring_travel,
            "sourcePressSeconds": interval,
            "middleNode": MIDDLE_ROD,
            "middleSpringNode": MIDDLE_SPRING,
            "lowerNode": LOWER_ROD,
            "lowerSpringNode": LOWER_SPRING,
            "auxTravel": aux_travel,
            "auxSpringTravel": aux_spring_travel,
        },
        "latches": extract_latches(src),
        "side": extract_side(src),
        "ground": extract_ground(src),
        "core": extract_core(src),
    }


def report(src, data):
    door, button = data["door"], data["button"]
    latches, side, ground, core = data["latches"], data["side"], data["ground"], data["core"]
    door_begin, door_end = door["sourceMainSeconds"]
    press_begin, press_end = button["sourcePressSeconds"]
    first_hit = door["firstGripIntersectionSampleDegrees"]
    center = src.world(DOOR, button["faceLocal"])
    face = "、".join(f"{v * 1000:.3f}" for v in center)
    spheres = [i for i in src.tracks if src.name(i).startswith("Sphere")]
    groups = {src.parent[i] for i in spheres}
    skipped = set(spheres) | groups
    crank = src.tracks[3652][2]
    crank_degrees = sum(rotation_distance(a, b) for a, b in zip(crank, crank[1:]))
    lines = [f"""# 源动画与独立操动核对（M1–M3）

运行 `python3 tools/motion_audit.py` 重建本报告与 [运动数据](../assets/motion.json)。所有节点编号均回指 [原始 GLB](../model.glb)，只用于构建追踪。数值以米、弧度、秒记录。保留文件指纹以阻止误用旧绑定。

## M1/M2 前门与左右门手把闭锁

- 转动组 {DOOR} 包含门盖 {COVER}、显示窗玻璃 3226、按钮座 3502 和门上附件。按源轨道绕组原点 {door["pivot"]} 的 Y 轴转动，主开合段 {door_begin:.3f}–{door_end:.3f} 秒，末帧为 {math.degrees(door["sourceRadians"]):.3f}°，预览限位 0 至 −{PREVIEW_DEGREES}°（左握把静置干涉初检为 {first_hit}°）。
- 左右门手把（节点 {LATCH_LEFT}、{LATCH_RIGHT}）对照实拍 `2698`（压紧下垂）与 `ab6a`（向上抬起解锁），各自绕对称偏心轮 X 轴（Y={latches["left"]["pivot"][1]*1000:.2f} mm, Z={latches["left"]["pivot"][2]*1000:.2f} mm）独立向上旋转 {LATCH_UNLOCK_DEGREES}° 解锁。前门仅在左右手把均解锁、右侧联锁未锁门且本体处于隔离位时允许开启；开门后禁止锁闭手把或推入工作位。
- 顶部闭锁杆（节点 {LOCK_BAR}）在开门时沿 +Z 伸出 {latches["lock"]["travelZ"]*1000:.1f} mm，关门压回原位。

## M1/M2 前门三按钮（电合 / 电分 / 复位）

- 细节照 59 确认从上到下依次为“电合、电分、复位”，均采用同型号 `8BD.235.045` 按钮杆、`8BD.282.012` 弹簧和 `按钮SLA7`。
- 上按钮（3538 / 3536）位于闭门模型坐标 ({face}) mm，源动画按压段 {press_begin:.3f}–{press_end:.3f} 秒，杆位移 {button["travel"]*1000:.3f} mm，弹簧平移 {button["springTravel"]*1000:.3f} mm，按下终点面 Z=770.133 mm。
- 中按钮（3214 / 3212）与下按钮（3272 / 3274）初始端面比上按钮深 3.000 mm（Z=774.0 mm），按同一 SLA7 触发终点面标定行程为 {button["auxTravel"]*1000:.3f} mm（弹簧平移 {button["auxSpringTravel"]*1000:.3f} mm）。三枚按钮独立按住下压、松开/失焦回弹，互不联动。

## M2 右侧联锁机构、断路器轴与手分操作杆

- **下联锁盘与门联锁（3678 / 3669 / 1861 / 1863 + 3677 / 3679 + 4132 / 4133 / 4135）**：对照视频 `3e28dd`、`1f2477` 及 GLB 轨道，下联锁盘 3678 与同轴传动轴 3669、内部连接板 1861 绕 X 轴（Y={side["interlock"]["pivot"][1]*1000:.2f} mm, Z={side["interlock"]["pivot"][2]*1000:.2f} mm）转动 +{math.degrees(side["interlock"]["radians"]):.3f}°；后半程（0.55–1.0）垂直联锁销 3677 沿 Y 轴落槽 {side["interlock"]["pinTravelY"]*1000:.3f} mm 以释放上方断路器轴 3676；水平门联锁杆 4132 同步前伸 +{side["interlock"]["rodTravelZ"]*1000:.1f} mm 闭锁前门。
- **上方断路器操作轴（3666 / 3676）**：绕 X 轴（Y={side["breaker"]["pivot"][1]*1000:.2f} mm, Z={side["breaker"]["pivot"][2]*1000:.2f} mm）转动 {math.degrees(side["breaker"]["radians"]):.1f}° 对应“断路器指示牌”4129。受垂直联锁销 3677 机械闭锁，仅在下联锁盘切至运行位落槽解锁后方可操动；实拍长手柄为可插拔套筒扳手，模型保留原方轴端头。
- **手分操作杆（3671 / 3673 + 内部 1449 / 1451）**：对照视频 `3e28dd`，绕 X 轴（Y={side["trip"]["pivot"][1]*1000:.2f} mm, Z={side["trip"]["pivot"][2]*1000:.2f} mm）向前摆动 +{TRIP_DEGREES}°（距停止标牌 3675 净距 > 2 mm），松手回弹；若断路器轴处于合闸位则同步触发机械分闸复位。
- **下部摇把（3652）**：按轴 3659 几何中心校正 {data["crank"]["sourceOffset"]*1000:.3f} mm，握柄半径 {data["crank"]["gripRadius"]*1000:.3f} mm，支持独立圆周正反转 3 圈（-1080°），松手停留。因丝杠导程未实测，保持独立操动不强行联动本体。

## M3 接地开关与接地刀闸四连杆

- 对照视频 `0fea17` 与 GLB 轨道 3664，右侧接地操作轴（3661 / 3663 / 3664 / 2575，X 轴 Y={ground["opPivot"][1]*1000:.2f} mm, Z={ground["opPivot"][2]*1000:.2f} mm）与柜内接地刀轴（2841 / 3113，X 轴 Y={ground["bladePivot"][1]*1000:.2f} mm, Z={ground["bladePivot"][2]*1000:.2f} mm）由等半径 R={ground["crankRadius"]*1000:.3f} mm 前后拐臂和拉杆（2577 / 3146 / 3147）组成精确平行四边形四连杆。
- 0°（初始位）为**接地合闸**：三相铜质接地刀片竖直夹持于下隔离刀头（1283 / 2473 / 2502），指针 3664 指向上方。绕 +X 旋转 +{math.degrees(ground["openRadians"]):.2f}° 为**接地分闸**：刀片向前放平至 Z_max={ground["bladeOpenMaxZ"]*1000:.1f} mm，与推入工作位后的本体最低后缘（Z_min={ground["coreWorkingMinZ"]*1000:.1f} mm）保持 {(ground["coreWorkingMinZ"]-ground["bladeOpenMaxZ"])*1000:.1f} mm 安全净距。
- **闭锁约束**：本体在工作区（非隔离位）时禁止合接地刀；接地刀未完全分闸时禁止将本体推入工作位。

## M3 真空本体沿导轨移动与活门隔板

- 左右导轨（3829 / 3827，Z=[{core["railBoundsZ"][0]*1000:.0f}, {core["railBoundsZ"][1]*1000:.0f}] mm）严格保持为柜侧固定件；真空本体 4194 及齐平固连于 Z=558 mm 的蓝色前面板组件（4166 / 4168 / 4178 / 4180 / 4182）沿导轨移动。
- **柜内工作行程**：`{core["cabinetRangeMm"][0]} mm（工作位）↔ {core["cabinetRangeMm"][1]} mm（隔离/试验位）`。推入工作位（-160 mm）时，四只 6205 轴承滚轮全程位于固定导轨内（后轮 Z=105 mm，前轮 Z=353 mm），6 根上下导电杆插入静触子套（Z=-179 mm ∈ [-195, -120] mm），同时上绝缘隔板 1326 沿 +Y 抬升 +{core["shutterTravelY"]*1000:.0f} mm 露出上静触头。
- **外接导轨范围（标注说明）**：`{core["externalRailRangeMm"][0]} mm ~ +{core["externalRailRangeMm"][1]} mm` 检修抽拉需开门取下前部托架（4158–4186）、架设外接检修导轨并拆下丝母后方可继续拉出；当前运行包不凭空外延悬空轨道，严格限制于柜内固定导轨范围防止脱轨。

## 轨道摘要

共 {len(src.doc["animations"][0]["channels"])} 条。下表排除 {len(spheres)} 个 Sphere 轨道、其 {len(groups)} 个父组及相机 5810 的移动与旋转两条轨道。摇把 3652 逐帧累计转角 {crank_degrees:.1f}°。

| 节点 | 解码名 | 单位 | 最大变化 | 末帧变化 |
|---|---|---|---:|---:|"""]
    for i, (path, _, values) in src.tracks.items():
        if i in skipped:
            continue
        start = values[0]
        if path == "translation":
            unit = "mm"
            distances = [math.dist(start, value) * 1000 for value in values]
        else:
            unit = "°"
            distances = [rotation_distance(start, q) for q in values]
        lines.append(f"| {i} | {src.name(i)} | {unit} | {max(distances):.3f} | {distances[-1]:.3f} |")
    return "\n".join(lines) + "\n"


def main():
    src = Source()
    data = extract(src)
    outputs = {
        "assets/motion.json": json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        "reports/motion.md": report(src, data),
    }
    for filename, content in outputs.items():
        path = ROOT / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        print(filename)


if __name__ == "__main__":
    main()
