"""Audit this project's SwSTEP AP214 metadata. No tessellation or CAD imports."""
from collections import Counter, defaultdict
from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path
import re
import struct

ROOT = Path(__file__).resolve().parents[1]
SOURCE = {
    "整机": "PJG-10(6)电动+地刀.STEP",
    "地刀": "3BD.670.075接地刀闸总装(1).STEP",
    "本体": "【10kV高压真空本体数模】.STEP",
}


@dataclass
class Assembly:
    date: str
    root: str
    count: int
    relations: int
    names: dict
    instances: Counter
    paths: dict

    def find(self, pattern):
        return [key for key, name in self.names.items()
                if key in self.instances and re.search(pattern, name)]


def checksum(path):
    digest = sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_step(path):
    """Resolve NAUO via definition → formation → PRODUCT for these single-line records."""
    products, links, children = {}, {}, defaultdict(list)
    mm_units, contexts = set(), []
    with path.open("rb") as source:
        header = source.read(2048).split(b"ENDSEC;", 1)[0].decode("gbk")
        source.seek(0)
        if "STEP AP214" not in header or "SolidWorks 2018" not in header:
            raise ValueError(f"{path.name} 导出格式变化，请复核解析器")
        date = re.search(r"FILE_NAME\s*\('[^']*',\s*'(.*?)'", header)[1]
        for line in source:
            if b"LENGTH_UNIT" in line:
                if b"SI_UNIT ( .MILLI., .METRE. )" not in line:
                    raise ValueError(f"{path.name} 出现非毫米单位")
                mm_units.add(line.split()[0])
            elif b"GLOBAL_UNIT_ASSIGNED_CONTEXT" in line:
                contexts.append(re.findall(rb"#\d+", line.split(b"GLOBAL_UNIT_ASSIGNED_CONTEXT")[1]))
            elif b" = PRODUCT (" in line:
                products[line.split()[0]] = line.split(b"'")[1].decode("gbk")
            elif b" = PRODUCT_DEFINITION (" in line or b" = PRODUCT_DEFINITION_FORMATION_" in line:
                here, target, *_ = re.findall(rb"#\d+", line)
                links[here] = target
            elif b"NEXT_ASSEMBLY_USAGE_OCCURRENCE" in line:
                _, parent, child = re.findall(rb"#\d+", line)
                children[parent].append(child)

    if not contexts or any(len(mm_units.intersection(refs)) != 1 for refs in contexts):
        raise ValueError(f"{path.name} 长度单位引用不完整")

    root, = children.keys() - {c for values in children.values() for c in values}
    paths, instances = {}, Counter()

    def walk(definition, parents):
        product = links[links[definition]]
        if product in parents:
            raise ValueError(f"{path.name} 装配循环 {product}")
        instances[product] += 1
        paths.setdefault(product, parents)
        for child in children.get(definition, ()):
            walk(child, parents + (product,))

    walk(root, ())
    root_name = products[links[links[root]]]
    return Assembly(date, root_name, len(products), sum(map(len, children.values())),
                    products, instances, paths)


def glb_index(path):
    with path.open("rb") as source:
        magic, version, length, size, chunk = struct.unpack("<4sIII4s", source.read(20))
        if (magic, version, length, chunk) != (b"glTF", 2, path.stat().st_size, b"JSON"):
            raise ValueError("需要含 JSON 块的原始 GLB 2.0")
        nodes = json.loads(source.read(size))["nodes"]
    names = defaultdict(list)
    for i, node in enumerate(nodes):
        name = node.get("name", "")
        try:
            name = name.encode("latin1").decode("gbk")
        except UnicodeError:
            pass
        # Only strip the exporter instance ID, never the drawing revision or φ suffix.
        names[re.sub(r"_\d+(?: \(\d+\))?$", "", name)].append(i)
    return names


def report():
    files = {key: ROOT / "SolidWorks" / name for key, name in SOURCE.items()}
    assemblies = {key: read_step(path) for key, path in files.items()}
    files["GLB"] = ROOT / "model.glb"
    glb = glb_index(files["GLB"])

    yield "# STEP 装配与 GLB 对照"
    yield ""
    yield "在项目根目录运行 `python3 tools/cad_audit.py` 重新生成。本表只读本地原件，解码 GBK 标题和零件名。"
    yield ""
    yield "## 版本与装配范围"
    yield ""
    yield "三份均由 SolidWorks 2018 导出为 STEP AP214，几何上下文均引用毫米。时间来自文件头，不代表生产日期。"
    yield ""
    yield "| 资料 | 导出时间 | 根产品 | 产品定义 | 从根可达 | 装配关系 |"
    yield "|---|---|---|---:|---:|---:|"
    for label, a in assemblies.items():
        yield (f"| {label} | {a.date} | {a.root} | {a.count} | "
               f"{len(a.instances)} | {a.relations} |")
    yield ""
    yield "装配关系按 NEXT_ASSEMBLY_USAGE_OCCURRENCE 计数。未挂接到根装配的定义不计入下表。"
    for label, a in assemblies.items():
        for key in sorted(a.names.keys() - a.instances.keys()):
            yield f"{label}未挂接项为 {key.decode()} {a.names[key]}。"
    yield ""
    yield "## 首先核对改型"
    yield ""
    yield "| 接口 | GLB 名称 | 整机 STEP | 独立本体 STEP |"
    yield "|---|---|---|---|"
    for part in ("隔离刀头", "导电杆压接", "上导电杆", "下导电杆"):
        cells = ["、".join(sorted(n for n in glb if part in n))]
        for label in ("整机", "本体"):
            a = assemblies[label]
            cells.append("、".join(a.names[k] for k in a.find(part)))
        yield f"| {part} | " + " | ".join(cell or "未检出" for cell in cells) + " |"
    yield ""
    yield "φ 标注取自名称，未量测几何。隔离刀头与接地刀片分开核对。不同部位分别保留 GLB 现有配套，确认实机图号、安装接口和轴线后才能替换。"
    yield ""
    cabinet, blade = assemblies["整机"], assemblies["地刀"]
    for label, a, pattern in [("整机", cabinet, "^接地刀片$"), ("独立地刀", blade, "接地触刀SLDPRT")]:
        item, = a.find(pattern)
        yield f"- {label}中 {a.names[item]} 有 {a.instances[item]} 个装配实例。"
    yield ""
    yield "两份图的刀片分件方式可能不同，先比较轴系、触刀形状、成组关系和安装接口。不能据实例数推断 GLB 少装零件。"
    yield ""
    yield "## 关键装配来源"
    yield ""
    yield "STEP 列为 PRODUCT 实体和从根逐层展开的实例数。GLB 列按完整名称去除实例后缀后严格匹配，列出原始节点序号。未匹配也可能源于分组或改名，不能断定缺件。"
    yield ""
    yield "| 资料 | STEP 产品 | 数量 | 直接上级示例 | GLB 同名节点 |"
    yield "|---|---|---:|---|---|"
    patterns = {
        "整机": (
            "大门.*铰链|门轴销|门手把|门盖（|按钮杆|闭锁杆$|门联锁座板|摇把手柄轴|操作杆（|"
            "接地开关操作轴$|接地开关拉杆|接地刀轴$|接地刀片|隔离刀头|[左右]导轨|真空本体|"
            "电流互感器（|绝缘子|合分闸线圈$|触头弹簧|[上下]导电杆"
        ),
        "地刀": "接地刀轴$|接地触刀SLDPRT|接地开关拐臂连板",
        "本体": "电流互感器（|绝缘子|触头弹簧|[上下]导电杆",
    }
    for label, a in assemblies.items():
        for key in a.find(patterns[label]):
            name = a.names[key]
            parent = a.names[a.paths[key][-1]]
            nodes = "、".join(map(str, glb.get(name, []))) or "未匹配"
            yield f"| {label} | {key.decode()} {name} | {a.instances[key]} | {parent} | {nodes} |"
    yield ""
    yield "装配父级只能说明文件组织。不能据此推断握把跟门运动、闭锁条件、刀轴转角或导轨行程。"
    yield ""
    yield "## 原件 SHA-256"
    yield ""
    for label, path in files.items():
        yield f"- {label} `{path.name}` / `{checksum(path)}`"


if __name__ == "__main__":
    text = "\n".join(report()) + "\n"
    destination = ROOT / "reports" / "cad.md"
    destination.parent.mkdir(exist_ok=True)
    destination.write_text(text, encoding="utf-8")
