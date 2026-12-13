"""Build AIESP runtime meshes from two pinned Seeed STEP files (cadquery-ocp 7.8.1.1, NumPy).
The display kit's file is already in seeed-sources. The host board is NOT the display kit.
The Robot Kit file may be obtained at the URL in its source-manifest.json.
Example: python build-cad.py Robot_Kit.stp --output incoming/web/platform/assets
"""
import argparse
import hashlib
import gzip
import json
from pathlib import Path
import struct
from collections import defaultdict

import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.Bnd import Bnd_Box
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ShapeTool

BASE = Path(__file__).resolve().parents[2] / "web/platform/assets"
XIAO = "seeed-xiao-esp32s3-plus"
ROBOT = "seeed-xiao-robot-kit"
MODULE_HASH = "b727ca6e440cea4a238a4921f7d0f86ed76b42399d788f045e6293f2e420582b"
KIT_HASH = "cd6af3298d736a4d69e7d267e73ee6708fecf93eaadd9fecae88fb7d465ebbc4"
SOURCE_PART = "1.8"
UP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])
MODULE_CENTER = np.array([.0127, 35.9889, 3.745])
CONTROL_BOARD = "1.4.2"
S = XCAFDoc_ShapeTool


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def items(seq):
    return [seq.Value(i + 1) for i in range(seq.Length())]


def assembly(path, expected_hash):
    if digest(path) != expected_hash:
        raise ValueError("STEP checksum does not match reviewed model")
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    document = TDocStd_Document(TCollection_ExtendedString("BinXCAF"))
    reader.ReadFile(str(path))
    if not reader.Transfer(document):
        raise ValueError("STEP import failed")
    data = {}

    def visit(label, parent, key):
        transform = parent * S.GetLocation_s(label)
        ref = TDF_Label()
        if not S.GetReferredShape_s(label, ref):
            ref = label
        attr = TDataStd_Name()
        name = attr.Get().ToExtString() if ref.FindAttribute(TDataStd_Name.GetID_s(), attr) else ""
        shape = S.GetShape_s(ref).Located(transform)
        bounds = Bnd_Box()
        BRepBndLib.AddOptimal_s(shape, bounds, False, False)
        lo, hi = np.array(bounds.Get()).reshape((2, 3))
        t = transform.Transformation()
        matrix = np.array([[t.Value(i + 1, j + 1) for j in range(4)] for i in range(3)])
        data[key] = dict(shape=shape, name=name, matrix=matrix, center=(lo + hi) / 2,
                         size=hi - lo, lo=lo, hi=hi, group=S.IsAssembly_s(ref))
        if data[key]["group"]:
            children = TDF_LabelSequence()
            S.GetComponents_s(ref, children, False)
            for i, child in enumerate(items(children)):
                visit(child, transform, f"{key}.{i + 1}")

    roots = TDF_LabelSequence()
    XCAFDoc_DocumentTool.ShapeTool_s(document.Main()).GetFreeShapes(roots)
    for i, root in enumerate(items(roots)):
        visit(root, TopLoc_Location(), str(i + 1))
    return data


def tessellate(shape, chord=.08, angular=.32):
    """Keep OCCT face boundaries for hard edges. Average only within each CAD face."""
    BRepMesh_IncrementalMesh(shape, chord, False, angular, False)
    faces = TopExp_Explorer(shape, TopAbs_FACE)
    points, normals, indices = [], [], []
    offset = 0
    while faces.More():
        face = TopoDS.Face_s(faces.Current())
        faces.Next()
        location = TopLoc_Location()
        mesh = BRep_Tool.Triangulation_s(face, location)
        if not mesh or not mesh.NbTriangles():
            continue
        transform = location.Transformation()
        p = np.array([mesh.Node(j + 1).Transformed(transform).Coord() for j in range(mesh.NbNodes())])
        f = np.array([mesh.Triangle(j + 1).Get() for j in range(mesh.NbTriangles())]) - 1
        if face.Orientation() == TopAbs_REVERSED:
            f = f[:, ::-1]
        a, b, c = p[f].transpose(1, 0, 2)
        raw = np.cross(b - a, c - a)
        valid = np.linalg.norm(raw, axis=1) > 1e-11
        f = f[valid]
        if not len(f):
            continue
        n = np.zeros_like(p)
        for corner in f.T:
            np.add.at(n, corner, raw[valid])
        length = np.linalg.norm(n, axis=1)
        n[length == 0] = [0, 0, 1]
        n /= np.linalg.norm(n, axis=1)[:, None]
        points.append(p)
        normals.append(n)
        indices.append(f + offset)
        offset += len(p)
    if not points:
        raise ValueError("Empty CAD shape")
    return tuple(np.vstack(rows) for rows in (points, normals, indices))


def module(data, dest):
    """Only the XIAO v1.1 node; no pins or carrier from the 1.14-inch kit."""
    assert data[SOURCE_PART]["name"] == "XIAO-ESP32S3-Plus"
    assert data["1.8.10"]["name"] == "XIAO ESP32S3 Plus_V1.1_250724_PCB"
    assert np.max(np.abs(data[SOURCE_PART]["size"] - [17.78, 22.6726, 4.45])) < .001
    directory = dest / XIAO
    directory.mkdir(exist_ok=True, parents=True)
    binary = directory / "geometry.bin"
    parts = []
    style = {
        4: ("pads", "#e4b97b"),
        6: ("top-print", "#e5ecee"), 7: ("bottom-print", "#e5ecee"),
        8: ("mask-top", "#1c2028"), 9: ("mask-bottom", "#1c2028"),
        10: ("pcb", "#343932"), 11: ("usb-c", "#b6bfc8"),
        12: ("reset", "#a4aab3"), 13: ("charge-led", "#e0daca"),
        17: ("expansion", "#292732"), 18: ("antenna", "#d7b376"),
        19: ("shield", "#c3c7cb"), 23: ("boot", "#a4aab3"), 24: ("user-led", "#ecce87")
    }
    with binary.open("wb") as output:
        for i in range(1, 28):
            if i in (3, 5):  # buried routing and plated via barrels
                continue
            node = f"1.8.{i}"
            entry = data[node]
            label, color = style.get(i, (f"passive-{i}", "#655c56"))
            p, n, f = tessellate(entry["shape"], .025, .38)
            values = np.c_[p - MODULE_CENTER, n][f].reshape((-1, 6)).astype("<f4")
            part = dict(name=label, color=color, role="component", sourceFile="source.stp",
                        sourceNode=node, sourceLabel=entry["name"], sourceIds=["official-cad"],
                        byteOffset=output.tell(), vertexCount=len(values),
                        boundsMm=[np.round(fn(values[:, :3], axis=0).astype(float), 6).tolist()
                                  for fn in (np.min, np.max)])
            # Plus V1.1 KiCad K2=GPIO0 on the right. K1=EN is not a guest button.
            if i == 23:
                part["controlId"] = "boot"
            # Use the unmodified 1400x1050 official image only on the flat top shield.
            # PCB left/right in the orthographic product photo: x=442..938.
            if i == 19:
                x = 17.78 / (938 - 442)
                part["texture"] = dict(file="reference.png", projection="xy", side="front",
                    boundsMm=[-690*x, (549-1050)*x, (1400-690)*x, 549*x],
                    zPlanesMm=[part["boundsMm"][1][2]], zToleranceMm=.012,
                    minNormalZ=.99, sourceIds=["plus-photo"], mode="decal")
            if i in (4, 11, 12, 18, 19, 23):
                part["material"] = dict(metalness=.32, roughness=.45)
            output.write(values.tobytes())
            parts.append(part)
    receipts = directory if (directory / "source-manifest.json").is_file() else BASE / XIAO
    sources = json.loads((receipts / "source-manifest.json").read_text())
    photo = receipts / "reference.png"
    assert digest(photo) == next(row["sha256"] for row in sources if row["id"] == "plus-photo")
    matrix = np.eye(4)
    matrix[:3, 3] = -MODULE_CENTER
    size = data[SOURCE_PART]["size"].round(5).tolist()
    usb = data["1.8.11"]
    mouth = usb["center"] - MODULE_CENTER
    mouth[1] += usb["size"][1] / 2
    review = {name:dict(position=list(position), span=30) for name, position in (
        ("front", (0, 0, 180)), ("back", (0, 0, -180)), ("left", (-180, 0, 0)),
        ("right", (180, 0, 0)), ("top", (0, 180, 0)), ("bottom", (0, -180, 0)))}
    metadata = dict(schemaVersion=1, id=XIAO, unit="mm", binary="geometry.bin", strideFloats=6,
        dimensions=dict(width=size[0], height=size[1], depth=size[2], unit="mm", basis="manufacturer-cad"),
        presentation=dict(bodySizeMm=size), sourceTransform=dict(matrixRows=matrix.tolist()),
        parts=parts, derivedParts=[], referencePhotos=[dict(file="reference.png",sourceId="plus-photo",
            sourceSha256=digest(photo), view="front")], reviewViews=review,
        connectorAnchors=[dict(id="usb",type="USB-C",parentPart="usb-c",positionMm=mouth.round(5).tolist(),
            normal=[0,1,0], tangent=[1,0,0], sourceIds=["official-cad","plus-photo"],
            allowConnections=False, basis="Visual centre of front CAD envelope, not a mating datum.")],
        provenance=dict(kind="manufacturer-cad",sources=sources,sourceNode=SOURCE_PART,
                        sourceProductId="seeed-xiao-ips-114"),
        omittedComponents=[dict(sourceFile="source.stp",reason="Only STEP subtree 1.8 belongs to this module.",
            nodes=[f"1.{i}" for i in range(1,33) if i!=8]),
            dict(sourceFile="source.stp",reason="Concealed copper tracks and via barrels; retain surface pads.",nodes=["1.8.3","1.8.5"])],
        limitations=["Visual dimensions only. No fit certification. Reset, USB and charge electronics not modeled."],
        artifacts={f.name:digest(f) for f in (binary,photo)})
    write_json(directory / "model.json",metadata)
    print(XIAO, len(parts), "parts",binary.stat().st_size,"bytes",flush=True)


# Colour is a presentation layer. Seeed supplies a print file, not a finish specification.
COLORS = dict(chassis="344958", trim="e66542", shell="d8e0df", rubber="222c32",
    steel="a4afb6", pale="f7f3e8", pcb="22313c", servo="212934", gold="c39652", link="77979e")


class GLB:
    """Rigid indexed primitives; no external buffers, compressed codecs or interactive content."""
    def __init__(self, data):
        self.data = data
        self.root = dict(asset=dict(version="2.0",generator="AIESP XIAO Robot Kit / OCCT 7.8"),
            nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], scene=0, scenes=[dict(nodes=[0])])
        self.meta = {}
        self.centers = {}
        self.buffer = bytearray()
        self.owned = set()
        for key, rgb in COLORS.items():
            c = [round((int(rgb[i:i+2], 16)/255)**2.2, 6) for i in (0,2,4)]
            self.root["materials"].append(dict(name=key, doubleSided=True, pbrMetallicRoughness=dict(
                baseColorFactor=c+[1], metallicFactor=.40 if key in ("gold","steel") else .04,
                roughnessFactor=.42 if key in ("gold","steel") else .68)))

    def attribute(self, raw, layout, kind):
        while len(self.buffer) % 4:
            self.buffer.append(0)
        self.root["bufferViews"].append(dict(buffer=0,byteOffset=len(self.buffer),byteLength=raw.nbytes))
        self.buffer.extend(raw.tobytes())
        item = dict(bufferView=len(self.root["bufferViews"])-1, componentType=kind, count=len(raw),type=layout)
        if layout == "VEC3":
            item.update(min=raw.min(axis=0).tolist(),max=raw.max(axis=0).tolist())
        self.root["accessors"].append(item)
        return len(self.root["accessors"])-1

    def add(self, name, label, parent, keys, *, pivot=None):
        if name in self.meta:
            raise ValueError("Duplicate robot node " + name)
        # "keys" lists exact XCAF subtree IDs by colour. Keep all authored transforms.
        center = np.array(pivot if pivot is not None else self.data[next(iter(keys))]["center"])
        xyz = UP @ center
        self.centers[name] = xyz
        idx = len(self.root["nodes"])
        self.meta[name] = dict(name=label, parent=parent, sourceNodes=list(keys),
            pivotStepMm=center.round(6).tolist(), index=idx)
        pos = (xyz - self.centers[parent]) if parent else xyz - [0, self.data["1"]["lo"][2], 0]
        node = dict(name=name,translation=(pos/1000).round(10).tolist())
        self.root["nodes"].append(node)
        if parent:
            p = self.root["nodes"][self.meta[parent]["index"]]
            p.setdefault("children",[]).append(idx)
        chunks = defaultdict(list)
        for key, color in keys.items():
            if key in self.owned:
                raise ValueError("CAD subtree reused " + key)
            self.owned.add(key)
            board = key.startswith(CONTROL_BOARD + ".")
            shape = self.data[key]["shape"]
            p,n,f = tessellate(shape,.09 if board else .065,.52 if board else .30)
            chunks[color].append((((p-center)@UP.T/1000).astype("<f4"),(n@UP.T).astype("<f4"),f))
        if not chunks:
            return
        primitives = []
        for color, batches in chunks.items():
            points = np.vstack([p for p, _, _ in batches])
            normals = np.vstack([n for _, n, _ in batches])
            indices = []
            offset = 0
            for p, _, f in batches:
                indices.append(f + offset)
                offset += len(p)
            compact = offset <= 65535
            flat = np.vstack(indices).astype("<u2" if compact else "<u4").reshape(-1)
            primitives.append(dict(attributes=dict(POSITION=self.attribute(points,"VEC3",5126),
                NORMAL=self.attribute(normals,"VEC3",5126)),
                indices=self.attribute(flat,"SCALAR",5123 if compact else 5125),material=list(COLORS).index(color)))
        node["mesh"] = len(self.root["meshes"])
        self.root["meshes"].append(dict(name=name,primitives=primitives))

    def bytes(self):
        while len(self.buffer) % 4:
            self.buffer.append(0)
        self.root["buffers"] = [dict(byteLength=len(self.buffer))]
        text = json.dumps(self.root, separators=(",",":"), allow_nan=False).encode()
        text += b" " * (-len(text) % 4)
        return (struct.pack("<4sIIII",b"glTF",2,28+len(text)+len(self.buffer),len(text),0x4E4F534A)
            + text + struct.pack("<II",len(self.buffer),0x004E4942) + self.buffer)


def robot(data,dest):
    assert len(data) == 709 and data["1"]["name"].startswith("100024266,")
    g = GLB(data)
    add = g.add
    # The model's natural +Z faces the observer. Keep the STEP's 15° PCB tilt.
    add("frame","机身与电池护框",None,{"1.4.7":"shell",**{f"1.4.{i}":"steel" for i in (3,4,5,6)}})
    add("phone-mount","手机支架","frame",{"1.5.3":"chassis"})
    add("rear-frame","后腿支撑架","frame",{"1.3.7":"chassis","1.3.5":"steel","1.3.6":"steel"})
    for i,side,cn in [(1,"left","左"),(2,"right","右")]:
        add(f"caster-{side}",cn+"后万向轮座","rear-frame",{f"1.3.{i}.2":"link",f"1.3.{i+2}":"steel"})
        add(f"ball-{side}",cn+"后滚珠",f"caster-{side}",{f"1.3.{i}.1":"steel"})

    # STEP 1.4.2 is a populated but XIAO-less carrier. Use V1.0 KiCad U3
    # (89.509,131.6436) in its native mm frame. KiCad has Y pointing downward.
    pcb = data[CONTROL_BOARD]["matrix"]
    assert data["1.4.2.273"]["name"].endswith("_PCB")
    front = np.linalg.inv(pcb[:,:3]) @ (data["1.4.2.271"]["center"] - pcb[:,3])
    assert np.allclose(front,[67.31,-131.65,1.56],atol=.03),front
    # Body centre is offset from the pad datum by +0.0635 mm on the module Y axis.
    # Seat the XIAO bottom at the soldermask plane. No solder thickness inferred.
    seat = pcb @ [89.509+.0635, -131.6436, front[2]+(3.745-1.52), 1]
    components = {}
    for i in range(1,274):
        key = CONTROL_BOARD+"."+str(i)
        name = data[key]["name"].lower()
        if i in (269,270):
            continue  # high-density flat silk overdraw hidden by the carrier case
        if i in (271,272,273):
            color = "pcb"
        elif i == 268:
            color = "gold"
        elif any(t in name for t in ("grove","conn-","zh6","s2b-","wafer")):
            color = "pale"
        elif "usb" in name or name.startswith(("c0805","c1206","c_0","sot-","l_")):
            color = "steel"
        else:
            color = "servo"
        components[key] = color
    add("carrier","XIAO Robot Board · V1.0","frame",components,pivot=data[CONTROL_BOARD]["center"])
    add("xiao-slot","U3 · 主控安装位","carrier",{},pivot=seat)
    axes = {}
    for right in (True,False):
        side,cn = ("right","右") if right else ("left","左")
        leg = "1.2." if right else "1.7."
        prefix = "1.1." if right else "1.6."
        foot,inner,tire,motor,outer = (("2","3","4","5","6") if right else ("6","2","3","4","5"))
        add("leg-"+side,cn+"前腿臂","frame",{leg+"1.2":"trim",leg+"1.1":"link"})
        add("foot-"+side,cn+"前腿","leg-"+side,{leg+foot+".2":"shell",leg+foot+".1":"steel"})
        # Each motor has two coincident STEP representation instances; keep one.
        add("motor-"+side,cn+"轮 N20 电机","foot-"+side,{leg+motor+".1":"steel"})
        pivot = [(-1 if right else 1)*46.8669,-56.1469,-17.7302]  # hub cylinder R=13.7 mm
        add("wheel-"+side,cn+"轮轮毂","foot-"+side,{leg+inner:"chassis",leg+outer:"trim"},pivot=pivot)
        add("tire-"+side,cn+"轮轮胎","wheel-"+side,{leg+tire:"rubber"})
        axes["wheel-"+side] = [1,0,0]
        mount,servo,shoulder,arm,palm,claw1,claw2,j1,j2,j3 = (
            (5,6,2,3,1,4,10,7,8,9) if right else (3,5,1,2,4,9,10,8,6,7))
        def node(i):
            return prefix + str(i)
        fixed = [12,13] if right else [11,14]
        moving = [11,14] if right else [12,13]
        add("bracket-"+side,cn+"侧舵机支架","frame",{node(mount):"chassis",**{node(i):"steel" for i in fixed}})
        add("servo-"+side,cn+"臂 FT1190M","bracket-"+side,{node(servo)+".2":"servo"})
        horn = node(servo)+".1"
        # R=8.9 mm cylinder axis is the third column of the original horn frame.
        axes["shoulder-"+side] = (UP @ data[horn]["matrix"][:,2]).round(8).tolist()
        add("shoulder-"+side,cn+"肩与舵盘","servo-"+side,
            {node(shoulder):"trim",horn:"pale",**{node(i):"steel" for i in moving}},
            pivot=data[horn]["matrix"][:,3])
        add("arm-"+side,cn+"臂连杆","shoulder-"+side,{node(arm):"link",node(j1):"steel"})
        add("palm-"+side,cn+"手掌","arm-"+side,{node(palm):"shell",node(j2):"steel"})
        add("claw-a-"+side,cn+"手活动爪 A","palm-"+side,{node(claw1):"chassis",node(j3):"steel"})
        add("claw-b-"+side,cn+"手活动爪 B","palm-"+side,{node(claw2):"chassis"})

    directory = dest / ROBOT
    directory.mkdir(exist_ok=True, parents=True)
    file = directory / "robot.glb.gz"
    raw = g.bytes()
    file.write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
    counts = dict(triangles=sum(i["count"] for i in g.root["accessors"] if i["type"]=="SCALAR")//3,
        vertices=sum(i["count"] for i in g.root["accessors"] if i["type"]=="VEC3")//2)
    assert counts["vertices"] <= 1000000 and counts["triangles"] <= 1500000,counts
    report = dict(schemaVersion=1,id=ROBOT,sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw),**counts,
        gzipBytes=file.stat().st_size,gzipSha256=digest(file),
        sourceSha256=KIT_HASH,sourceLengthUnit="mm",sourceLabelCount=len(data),rotationRows=UP.tolist(),
        translationMm=[0,round(-data["1"]["lo"][2],6),0],nodes=g.meta,axes=axes,
        binding=dict(controllerId="primary",productId=XIAO,nodeId="xiao-slot",replaceNodes=[],
            positionM=[0,0,0], rotationRad=[np.deg2rad(165),0,0]),
        omissions={"1.4.1":"External power bank reference, not a supplied battery",
                   "1.5.1":"Reference phone, not included","1.5.2":"Alternate phone, not included",
                   "1.2.5.2":"Duplicate right motor","1.7.4.2":"Duplicate left motor",
                   "1.4.2.269":"Carrier front silkscreen","1.4.2.270":"Carrier rear silkscreen"})
    write_json(directory / "assembly.json",report)
    print(ROBOT, len(g.meta),"nodes",file.stat().st_size,"bytes",counts,flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step",type=Path)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--robot-only",action="store_true")
    args = parser.parse_args()
    if not args.robot_only:
        module(assembly(BASE/"seeed-xiao-ips-114/source.stp",MODULE_HASH),args.output)
    robot(assembly(args.step,KIT_HASH),args.output)
