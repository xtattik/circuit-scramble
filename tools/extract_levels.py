"""Turn the original Circuit Scramble APK into js/levels.js.

    python tools/extract_levels.py path/to/circuit-scramble.apk [-o js/levels.js]

The APK is only read, in memory: nothing is unpacked to disk and nothing in it is run.
It is a Unity 4.7 game, so each level is a "scene" file holding objects. This script
reads just enough of that format to find the parts, the wires and how they connect.
"""
import argparse
import json
import math
import re
import struct
import sys
import zipfile
from pathlib import Path

DATA = "assets/bin/Data/"
LEVEL_COUNT = 135

# Unity class IDs
GAME_OBJECT, TRANSFORM, MONO_BEHAVIOUR = 1, 4, 114

TWO_INPUT_GATES = {
    "ANDGate": "and", "ORGate": "or", "XORGate": "xor",
    "NANDGate": "nand", "NORGate": "nor", "XNORGate": "xnor",
}

# Wire pieces. The sprite they use tells us their shape.
PIXELS_PER_UNIT = 760
STRAIGHT_SPRITE, CORNER_SPRITE = 31, 59
STRAIGHT_LENGTH = 569 / PIXELS_PER_UNIT
CORNER_HALF = 82 / PIXELS_PER_UNIT
CORNER_RADIUS = CORNER_HALF + 0.05

# In Level 14 two NOT gates are drawn in each other's places.
LEVEL_14_SWAP = ((-2.53, -6.02), (0.02, -0.26))


class ConvertError(Exception):
    pass


def check(condition, message):
    if not condition:
        raise ConvertError(message)


class Reader:
    """Reads little-endian values from one object's bytes."""

    def __init__(self, data):
        self.data = data
        self.pos = 0

    def unpack(self, fmt):
        values = struct.unpack_from("<" + fmt, self.data, self.pos)
        self.pos += struct.calcsize("<" + fmt)
        return values

    def int(self):
        return self.unpack("i")[0]

    def ref(self):
        """A reference to another object: (file number, object number)."""
        return self.unpack("ii")

    def string(self):
        length = self.int()
        text = self.data[self.pos:self.pos + length].decode("utf-8", "replace")
        self.pos = (self.pos + length + 3) & ~3
        return text


class AssetFile:
    """One Unity serialized file (format version 9)."""

    def __init__(self, data):
        self.data = data
        _, _, version, data_start = struct.unpack_from(">4I", data, 0)
        check(version == 9, f"unexpected Unity file version {version}")
        pos = data.index(b"\0", 20) + 1  # skip the Unity version string
        _, type_count, _, object_count = struct.unpack_from("<4i", data, pos)
        check(type_count == 0, "unexpected type tree")
        pos += 16
        self.objects = {}
        for _ in range(object_count):
            number, start, size, _, class_id, _ = struct.unpack_from("<iIIihh", data, pos)
            pos += 20
            self.objects[number] = (data_start + start, size, class_id)
        external_count = struct.unpack_from("<i", data, pos)[0]
        pos += 4
        self.externals = []
        for _ in range(external_count):
            pos = data.index(b"\0", pos) + 1 + 20  # empty string, id, type
            end = data.index(b"\0", pos)
            self.externals.append(data[pos:end].decode())
            pos = end + 1

    def bytes_of(self, number):
        start, size, _ = self.objects[number]
        return self.data[start:start + size]


class Apk:
    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        self.names = set(self.zip.namelist())
        self.files = {}

    def asset_file(self, name):
        if name not in self.files:
            pieces = [n for n in self.names if re.fullmatch(re.escape(DATA + name) + r"\.split\d+", n)]
            if pieces:
                pieces.sort(key=lambda n: int(n.rsplit("split", 1)[1]))
                data = b"".join(self.zip.read(n) for n in pieces)
            else:
                check(DATA + name in self.names, f"{name} is not in the APK")
                data = self.zip.read(DATA + name)
            self.files[name] = AssetFile(data)
        return self.files[name]

    def script_name(self, scene_file, ref):
        file_number, number = ref
        if number == 0:
            return None
        target = scene_file
        if file_number:
            target = self.asset_file(scene_file.externals[file_number - 1].rsplit("/", 1)[-1])
        return Reader(target.bytes_of(number)).string()


class Scene:
    def __init__(self, apk, level_number):
        source = apk.asset_file(f"level{level_number + 5}")
        self.objects = {}     # GameObject number -> {"name", "active"}
        self.transforms = {}  # GameObject number -> {"pos", "angle", "scale", "parent"}
        self.scripts = []     # {"cls", "go", "fields"}
        transform_owner = {}
        parents = {}
        for number, (_, _, class_id) in source.objects.items():
            if class_id not in (GAME_OBJECT, TRANSFORM, MONO_BEHAVIOUR):
                continue
            reader = Reader(source.bytes_of(number))
            if class_id == GAME_OBJECT:
                for _ in range(reader.int()):
                    reader.int()
                    reader.ref()
                reader.int()  # layer
                name = reader.string()
                reader.unpack("H")  # tag
                self.objects[number] = {"name": name, "active": reader.unpack("?")[0]}
            elif class_id == TRANSFORM:
                owner = reader.ref()[1]
                _, _, qz, qw = reader.unpack("4f")
                x, y, _ = reader.unpack("3f")
                sx, sy, _ = reader.unpack("3f")
                for _ in range(reader.int()):
                    reader.ref()
                parents[owner] = reader.ref()[1]
                transform_owner[number] = owner
                self.transforms[owner] = {"pos": (x, y), "angle": 2 * math.atan2(qz, qw), "scale": (sx, sy)}
            else:
                owner = reader.ref()[1]
                reader.int()  # enabled
                script = reader.ref()
                reader.string()  # name
                rest = reader.data[reader.pos:]
                fields = struct.unpack("<%di" % (len(rest) // 4), rest[:len(rest) // 4 * 4])
                self.scripts.append({"cls": apk.script_name(source, script), "go": owner, "fields": fields})
        for owner, father in parents.items():
            self.transforms[owner]["parent"] = transform_owner.get(father, 0)

    def chain(self, go):
        """The object itself, then its parent, grandparent and so on."""
        while go:
            yield go
            go = self.transforms[go]["parent"]

    def is_live(self, go):
        return all(self.objects[g]["active"] and self.objects[g]["name"] != "TEMPLATES" for g in self.chain(go))

    def world(self, go, x=0.0, y=0.0):
        """Where a point given relative to this object ends up in the level."""
        for g in self.chain(go):
            t = self.transforms[g]
            x *= t["scale"][0]
            y *= t["scale"][1]
            cos, sin = math.cos(t["angle"]), math.sin(t["angle"])
            x, y = x * cos - y * sin + t["pos"][0], x * sin + y * cos + t["pos"][1]
        return (x, y)


def wire_piece(scene, script):
    """The path a single wire piece draws, in level coordinates."""
    shape = script["fields"][2]  # object number of the piece's "off" sprite
    if shape == STRAIGHT_SPRITE:
        local = [(0.0, -STRAIGHT_LENGTH / 2), (0.0, STRAIGHT_LENGTH / 2)]
    elif shape == CORNER_SPRITE:
        angles = [math.pi + (math.pi / 2) * i / 8 for i in range(9)]
        local = [(CORNER_HALF + CORNER_RADIUS * math.cos(a), CORNER_HALF + CORNER_RADIUS * math.sin(a))
                 for a in angles]
    else:
        raise ConvertError(f"unknown wire shape {shape}")
    return [scene.world(script["go"], x, y) for x, y in local]


def read_level(apk, n):
    scene = Scene(apk, n)
    compound = {s["go"] for s in scene.scripts if s["cls"] == "CompoundWire"}

    def net(go):
        """The electrical wire an object reference stands for."""
        return next((g for g in scene.chain(go) if g in compound), go)

    parts, goals, limits = [], [], []
    for script in scene.scripts:
        cls, go, f = script["cls"], script["go"], script["fields"]
        if not scene.is_live(go):
            continue
        # Field positions: a reference takes two numbers (file, object), so the
        # object number of each wire is every second value.
        if cls in TWO_INPUT_GATES:
            part = {"type": TWO_INPUT_GATES[cls], "in": [net(f[2]), net(f[4])], "out": [net(f[6])]}
        elif cls == "Multiplexer":
            part = {"type": "mux", "in": [net(f[2]), net(f[4]), net(f[8])], "out": [net(f[6])]}
        elif cls == "Inverter":
            part = {"type": "not", "in": [net(f[2])], "out": [net(f[4])]}
        elif cls == "TwoWaySwitch":
            part = {"type": "switch", "in": [net(f[2])], "out": [net(f[4]), net(f[6])]}
        elif cls == "PowerButton":
            check(f[7] == 1, f"level {n}: a button with {f[7]} outputs")
            if f[9] == 0:
                continue
            part = {"type": "input", "in": [], "out": [net(f[9])], "on": f[0] & 1}
        elif cls == "EndSign":
            goals.append({"go": go, "wires": [net(f[4 + 2 * i]) for i in range(f[2])]})
            continue
        elif cls == "LevelManager":
            limits.append((f[2], f[3]))
            continue
        else:
            continue
        part["go"] = go
        part["pos"] = scene.world(go)
        parts.append(part)

    check(len(goals) == 1, f"level {n}: expected one goal, found {len(goals)}")
    check(len(limits) == 1, f"level {n}: expected one set of star limits")
    goal = goals[0]

    source_of = {}
    for part in parts:
        for wire in part["out"]:
            check(wire not in source_of, f"level {n}: a wire has two sources")
            source_of[wire] = part

    # Keep only what can affect the goal: walk backwards from it.
    kept, seen, queue = {}, set(), list(goal["wires"])
    while queue:
        wire = queue.pop()
        if wire in seen:
            continue
        seen.add(wire)
        check(wire in source_of, f"level {n}: wire {scene.objects[wire]['name']} has no source")
        part = source_of[wire]
        if part["go"] not in kept:
            kept[part["go"]] = part
            queue.extend(part["in"])
    parts = sorted(kept.values(), key=lambda p: (round(p["pos"][1], 3), round(p["pos"][0], 3), p["go"]))
    check_no_loops(n, parts)

    if n == 14:
        swap_level_14(parts)

    # Number the wires in the order they are first used.
    index_of = {}
    for wire in [w for p in parts for w in p["in"] + p["out"]] + goal["wires"]:
        index_of.setdefault(wire, len(index_of))

    pieces = {wire: [] for wire in index_of}
    for script in scene.scripts:
        if script["cls"] != "Wire" or not scene.is_live(script["go"]):
            continue
        owner = next((g for g in scene.chain(script["go"]) if g in index_of), None)
        if owner is not None:
            pieces[owner].append(wire_piece(scene, script))

    source_pos = {w: p["pos"] for p in parts for w in p["out"]}
    wires = []
    for wire, paths in pieces.items():
        check(paths, f"level {n}: wire {scene.objects[wire]['name']} has no pieces")
        sx, sy = source_pos[wire]

        def distance(point):
            return abs(point[0] - sx) + abs(point[1] - sy)

        # Start each path at the end nearer the source, so the "current" animation flows away from it.
        wires.append([[point(*p) for p in (path if distance(path[0]) <= distance(path[-1]) else path[::-1])]
                      for path in paths])

    def packed(part):
        x, y = point(*part["pos"])
        result = {"type": part["type"], "x": x, "y": y,
                  "in": [index_of[w] for w in part["in"]], "out": [index_of[w] for w in part["out"]]}
        if "on" in part:
            result["on"] = part["on"]
        return result

    gx, gy = point(*scene.world(goal["go"]))
    return {"n": n, "three": limits[0][0], "two": limits[0][1],
            "goal": {"x": gx, "y": gy, "wires": [index_of[w] for w in goal["wires"]]},
            "parts": [packed(p) for p in parts], "wires": wires}


def point(x, y):
    # "+ 0.0" turns -0.0 into 0.0, which keeps the output tidy.
    return [round(x, 3) + 0.0, round(y, 3) + 0.0]


def check_no_loops(n, parts):
    outputs = {w for p in parts for w in p["out"]}
    ready, waiting = set(), list(parts)
    while waiting:
        can_run = [p for p in waiting if all(w in ready or w not in outputs for w in p["in"])]
        check(can_run, f"level {n}: the circuit has a loop")
        for part in can_run:
            waiting.remove(part)
            ready.update(part["out"])


def swap_level_14(parts):
    inverters = [p for p in parts if p["type"] == "not"]
    chosen = []
    for target in LEVEL_14_SWAP:
        part = min(inverters, key=lambda p: math.dist(p["pos"], target))
        check(math.dist(part["pos"], target) <= 0.05, "level 14: the NOT gates are not where expected")
        chosen.append(part)
    first, second = chosen
    first["pos"], second["pos"] = second["pos"], first["pos"]


def compact(value):
    return json.dumps(value, separators=(",", ":"))


def to_javascript(levels):
    rows = ",\n".join(compact(level) for level in levels)
    return (
        "// Generated by tools/extract_levels.py. Do not edit by hand.\n"
        "// The levels belong to the original developer, Suborbital Games Inc.\n"
        "// Do not publish them.\n"
        "(function (root) {\n"
        "const levels = [\n"
        f"{rows}\n"
        "];\n"
        "(root.CS = root.CS || {}).levels = levels;\n"
        "if (typeof module !== 'undefined') module.exports = levels;\n"
        "})(globalThis);\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("apk", type=Path)
    parser.add_argument("-o", "--output", type=Path,
                        default=Path(__file__).resolve().parent.parent / "js" / "levels.js")
    args = parser.parse_args()
    try:
        apk = Apk(args.apk)
        levels = [read_level(apk, n) for n in range(1, LEVEL_COUNT + 1)]
    except (ConvertError, OSError, zipfile.BadZipFile, struct.error, KeyError) as error:
        sys.exit(f"Could not convert the APK: {error}")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(to_javascript(levels), encoding="utf-8", newline="\n")
    print(f"Wrote {len(levels)} levels to {args.output}")


if __name__ == "__main__":
    main()
