"""Generate the PJG reference material and envelope map from the unmodified GLB."""
import hashlib
import json
import re
import struct
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Authoring indices below are specific to this export, never runtime identifiers.
SOURCE = "cf8aa99085deb68f00ec7ace4e9232837bd555bb7bf4b19ef89452ba07395bee"

# sRGB, metalness, roughness, label, optional physical PBR overrides.
# Calibrated for true vivid industrial red enamel and crisp machined metals under Khronos PBR Neutral + HDR IBL.
PALETTE = {
    "platePrint": ("#ffffff", 0.20, 0.47, "实拍标牌", dict(envMapIntensity=0.84)),
    "enamel":     ("#be202a", 0.02, 0.34, "箱体、筋板、接线筒、门框", dict(clearcoat=0.53, clearcoatRoughness=0.23, envMapIntensity=0.88)),
    "base":       ("#b41921", 0.04, 0.38, "底架", dict(clearcoat=0.22, clearcoatRoughness=0.30, envMapIntensity=0.82)),
    "blue":       ("#175d98", 0.04, 0.32, "本体侧板及前方护板", dict(clearcoat=0.34, clearcoatRoughness=0.22, envMapIntensity=0.88)),
    "steel":      ("#bec4c8", 0.82, 0.31, "镀层金属、连杆及通用五金", dict(envMapIntensity=1.12)),
    "bright":     ("#d1d6da", 0.91, 0.21, "按钮端头、摇杆及门轴", dict(envMapIntensity=1.22)),
    "darkSteel":  ("#505b64", 0.84, 0.34, "导轨、链条及暗色五金", dict(envMapIntensity=1.05)),
    "rubber":     ("#202123", 0.00, 0.63, "握把、密封件和底部压盘", dict(sheen=0.10, sheenRoughness=0.68, sheenColor="#454f59", envMapIntensity=0.72)),
    "glass":      ("#162b38", 0.05, 0.06, "前门观察窗", dict(clearcoat=0.85, clearcoatRoughness=0.06, reflectivity=0.95, ior=1.52, transparent=True, opacity=0.40, depthWrite=False, envMapIntensity=1.28)),
    "display":    ("#0b131b", 0.04, 0.22, "屏幕底层及侧观察孔", dict(clearcoat=0.45, clearcoatRoughness=0.18, envMapIntensity=0.90)),
    "metalPlate": ("#c9cbc4", 0.84, 0.28, "铭牌及面板金属盖", dict(clearcoat=0.10, clearcoatRoughness=0.26, envMapIntensity=1.08)),
    "darkPlate":  ("#23292e", 0.50, 0.36, "深色标牌", dict(clearcoat=0.22, clearcoatRoughness=0.24, envMapIntensity=0.98)),
    "bronze":     ("#d4a85a", 0.90, 0.24, "铜套与金色紧固件", dict(envMapIntensity=1.15)),
    "copper":     ("#e38a52", 0.85, 0.29, "铜排、刀片与导电件", dict(envMapIntensity=1.20)),
    "winding":    ("#a24b29", 0.72, 0.28, "线圈绕组", dict(clearcoat=0.32, clearcoatRoughness=0.24, envMapIntensity=0.98)),
    "insulator":  ("#e1d9ca", 0.00, 0.32, "绝缘套、绝缘子与真空管", dict(clearcoat=0.52, clearcoatRoughness=0.18, envMapIntensity=0.90)),
    "resin":      ("#7c3322", 0.00, 0.36, "互感器、绝缘框", dict(clearcoat=0.30, clearcoatRoughness=0.28, envMapIntensity=0.86)),
    "board":      ("#15664d", 0.04, 0.38, "电路板", dict(clearcoat=0.26, clearcoatRoughness=0.30, envMapIntensity=0.85)),
    "terminal":   ("#dfa22a", 0.08, 0.42, "接线零件与端子", dict(clearcoat=0.16, clearcoatRoughness=0.34, envMapIntensity=0.84)),
}

# Overrides for shapes with generic CAD names. The labels are multi-material
# geometry in this export. Its only embedded bitmap is a screen login prompt.
OVERRIDES = {
    **dict.fromkeys([3397, 3412, 4128], "darkPlate"),
    **dict.fromkeys([*range(1818, 1824), 3410, 3411, 3413, 3414, 3415,
                     3416, 3417, 3418, 3665, 3675, 4129], "metalPlate"),
    **dict.fromkeys([3215, 3273, 3539, 3654, 3656, 3658, 3660], "bright"),
    3535: "display", 3227: "glass", 4167: "blue", 243: "rubber",
    3695: "enamel", 821: "enamel", 3732: "enamel",
}

# Loose fasteners identified by checking the bare assembly against the source.
SHELL_FITTINGS = {
    529, 531, 533, 535, 1174, 1176, 1178, 1180,  # lower door hooks
    755, 757, 759, 761, 763, 4050,  # rear box earth stud and washers
    833, 843,  # inboard bolt and washer of left conduit flange
    *range(1848, 1858),  # rivets of side instruction plates
    3141, 3802,  # ceiling lamp and mount
}

CASING = re.compile(
    "抓钩|大门.*铰链|门.*座板|弯钩|横筒|连台筒|法兰|直管|堵盖|护套|接线箱盖板|"
    "提手|护圈|锥筒|联通节|罩子|限位块|门盖|显示窗座|按钮座|筋板|加强筋|"
    r"箱壳|接线箱(左|右|顶|底|前|后|隔)|手摇机构盒|吊钩|颈管|8BD\.170\.064|8BD\.217\.036"
)


def decode(name):
    try:
        return name.encode("latin1").decode("gbk")
    except UnicodeError:
        return name


def cross(a, b):
    x, y, z = a
    i, j, k = b
    return y*k-z*j, z*i-x*k, x*j-y*i


def center_mm(doc, chain, prims):
    """Static scene-space bounding-box center used to distinguish loose hardware."""
    bounds = [doc["accessors"][p["attributes"]["POSITION"]] for p in prims]
    v = [(min(b["min"][i] for b in bounds)+max(b["max"][i] for b in bounds))/2 for i in range(3)]
    for idx in reversed(chain):
        nd = doc["nodes"][idx]
        axis = nd.get("rotation", [0, 0, 0, 1])
        v = [p*s for p, s in zip(v, nd.get("scale", [1, 1, 1]))]
        t = cross(axis[:3], v)
        v = [p+2*(axis[3]*a+b)+d for p, a, b, d in zip(
            v, t, cross(axis[:3], t), nd.get("translation", [0, 0, 0]))]
    return tuple(round(p*1000) for p in v)


def surface(idx, name, mat, pos, on_door):
    x, y, z = pos
    if idx in OVERRIDES:
        return OVERRIDES[idx]
    if "角钢" in name or "槽钢" in name or ("加强筋" in name and y < 380):
        return "base"
    if any(key in name for key in ("自行车手把", "密封", "橡胶")):
        return "rubber"
    if "玻璃" in name:
        return "display"
    if "门轴销" in name or "手柄" in name or "偏心轮" in name:
        return "bright"
    if "标牌" in name or "铭牌" in name or "8BD.156.048" in name:
        return "darkPlate" if "按钮标牌" in name else "metalPlate"
    if CASING.search(name) or idx in {60, 68, 249, 3706, 3708}:
        return "enamel"
    if "线圈" in name and "骨架" not in name:
        return "winding"
    if "绝缘框" in name or "电流互感器（" in name or "压敏电阻" in name:
        return "resin"
    if re.search("绝缘|真空开关管|骨架|九芯本图", name):
        return "insulator"
    if re.search("接地刀片|接地刀卡片|刀头|导电杆|出线排|铜排", name) or mat in {4, 15, 59}:
        return "copper"
    if ("铜套" in name and "改铜套" not in name) or mat == 10:
        return "bronze"
    if "线路板" in name or "PCB" in name:
        return "board"
    if mat == 57:
        return "blue"
    if re.search("导轨|链条|链轮|铁芯|拉簧|压簧|护板", name) or mat in {7, 27, 29, 61}:
        return "darkSteel"
    if mat in {17, 38}:
        return "terminal"
    if not on_door and (z < -590 or abs(x) > 730) and mat in {1, 6, 9}:
        return "bronze"
    return "steel"


def envelope(idx, name, pos, role, chain):
    x, y, z = pos
    # The welded assembly also owns rails and inside supports. Do not classify
    # the whole assembly or everything sharing the same source material.
    if 4194 in chain or 4157 in chain or 2841 in chain:
        return False
    if 3159 in chain or role == "enamel" or idx in SHELL_FITTINGS:
        return True
    if role in {"base", "blue"}:
        return False
    if idx in {3665, 3675, 4128, 4129} or 1818 <= idx <= 1823:
        return True
    if "标牌底板" in name or "8BD.156.048" in name or "8BD.170.064" in name:
        return True
    if "压紧螺母" in name or "电缆卡" in name:
        return True
    if z < -590 or y > 1210 or (1150 < y < 1210 and 50 < z < 300 and idx < 1130):
        return True
    if abs(x) > 350 and z < -180 and (idx < 1173 or abs(x) > 730):
        return True
    if x < -500 and -180 <= z < 150:
        return True
    if y < 465 and -600 < z < -370 and abs(x) < 110 and idx < 1173:
        return True
    if abs(x) >= 280 and abs(z+92) < 70 and abs(y-926) < 75:
        return True
    # Door pivots, exposed locking elements and fasteners around the frame.
    return idx < 3652 and ((z >= 570 and abs(x) > 300) or (z >= 600 and (y >= 1130 or y <= 375)))


def make_map(doc):
    nodes = {}

    def visit(idx, path):
        node = doc["nodes"][idx]
        chain = path + (idx,)
        if "mesh" in node:
            if idx in nodes:
                raise ValueError(f"重复网格节点 {idx}")
            name = decode(doc["nodes"][path[-1] if path else idx]["name"])
            prims = doc["meshes"][node["mesh"]]["primitives"]
            pos = center_mm(doc, chain, prims)
            role = surface(idx, name, prims[0]["material"], pos, 3159 in path)
            nodes[idx] = {"role": role, "shell": envelope(idx, name, pos, role, chain)}
        for child in node.get("children", []):
            visit(child, chain)

    for root in doc["scenes"][doc["scene"]]["nodes"]:
        visit(root, ())
    expected = {i for i, nd in enumerate(doc["nodes"]) if "mesh" in nd}
    if nodes.keys() != expected:
        raise ValueError("装配场景包含游离网格")
    for idx in [2843, 2848, 3828, 3830, 4167, 4608, 4762, 5362, 5660]:
        if nodes[idx]["shell"]:
            raise ValueError(f"内部件 {idx} 误归入外壳")
    for idx in [71, 848, 1132, 3515, 3691, 3693, 3695, 3758]:
        if nodes[idx] != {"role": "enamel", "shell": True}:
            raise ValueError(f"红漆外壳 {idx} 分区异常")
    if not all(nodes[i]["shell"] for i in SHELL_FITTINGS):
        raise ValueError("外壳附件未完整归类")
    return nodes


def main():
    with (ROOT / "model.glb").open("rb") as f:
        digest = hashlib.sha256()
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
        if digest.hexdigest() != SOURCE:
            raise ValueError("原始模型变更，请复核材质分区与节点对应关系")
        f.seek(12)
        size, chunk = struct.unpack("<I4s", f.read(8))
        if chunk != b"JSON":
            raise ValueError("GLB 头异常")
        doc = json.loads(f.read(size))

    nodes = make_map(doc)
    plates = json.loads((ROOT / "assets/plates.json").read_text(encoding="utf8"))
    for key, plate in plates["nodes"].items():
        if plate.get("cover"):
            continue
        assert nodes[int(key)]["shell"], f"标牌 {key} 应属于外壳"
        nodes[int(key)]["role"] = "platePrint"
    roles = {key: dict(color=c, metalness=m, roughness=r, **extra) for key, (c, m, r, _, extra) in PALETTE.items()}
    counts = Counter(row["role"] for row in nodes.values())
    shells = sum(row["shell"] for row in nodes.values())
    report = [
        "# PJG 材质分区复核", "",
        f"原始 GLB SHA-256 为 `{SOURCE}`。在本项目根运行 `python3 tools/materials.py` 生成 [材质表](../assets/materials.json) 和本报告。", "",
        f"按装配层级、零件名称、空间位置及原材质分配 {len(nodes)} 个网格节点。外壳观察层含 {shells} 个节点，切换该层时保留 {len(nodes)-shells} 个节点。", "",
        "| 角色 | 分区参考 | sRGB | 节点数 |", "|---|---|---|---:|",
        *[f"| {k} | {v[3]} | {v[0]} | {counts[k]} |" for k,v in PALETTE.items()],
        "", "## 证据与限制", "",
        "- 对照正面 4f77、侧面 2698 与 ab6a、背面 b867、顶部 317b。红漆覆盖门盖、侧筒、筋板和底架。门手把保留银色杆与黑色握把，前门三枚按钮按实拍统一银色。外观色值是近似值，未经色卡校准。",
        "- 内部参考 0fea17 画面和 GLB 零件名。蓝色护板与本体侧板为近似配色。线圈、绝缘子、刀片等按工程用途分色，色值不代表已验证的真实材料。",
        "- 外壳层包含门上装配、箱板、筋条和外部接线筒，保留底架、导轨、地刀和真空本体。附属小五金按空间归类，需在半透明和隐藏视图复查。当前为节点级分色，同一节点内多种表面取主要角色。",
        "- 按去壳投影复核了前门下弯钩螺栓、接线箱接地螺柱和垫圈、左侧接线筒法兰螺栓、右侧标牌铆钉及顶板灯座。这些外壳附件随外壳显隐。",
        "- 源文件仅含一张屏幕密码提示贴图，属节点 3535。预览用深色屏幕，不显示登录提示。标牌按 [细节照对应表](../assets/plates.json) 映射到源几何，保留刻字及轮廓，不推测文字和屏幕状态。", ""
    ]
    for folder in ("assets", "reports"):
        (ROOT / folder).mkdir(exist_ok=True)
    payload = json.dumps({"roles": roles, "nodes": nodes}, separators=(",", ":"))
    (ROOT / "assets/materials.json").write_text(payload + "\n", encoding="utf-8")
    (ROOT / "reports/materials.md").write_text("\n".join(report), encoding="utf-8")
    print(report[4])


if __name__ == "__main__":
    main()
