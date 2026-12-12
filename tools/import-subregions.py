#!/usr/bin/env python3
"""Build shared boundary arcs from ONS ancient counties and RCAHMW cantrefs.

Usage: python tools/import-subregions.py england.geojson wales.geojson assets/subregions.json
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path

NAMES = {
    "Devonshire": "Devon", "Dorsetshire": "Dorset", "Somersetshire": "Somerset",
    "Durham": "St Cuthbert’s lands", "Northumberland": "Bamburgh",
    "Cumberland": "Cumbria", "Westmorland": "Westmorland uplands",
    "Lancashire": "Western Pennine lands",
}
ENGLISH = set("""
Bedfordshire Berkshire Buckinghamshire Cambridgeshire Cheshire Cornwall Cumberland
Derbyshire Devonshire Dorsetshire Durham Essex Gloucestershire Hampshire Herefordshire
Hertfordshire Huntingdonshire Kent Lancashire Leicestershire Lincolnshire Middlesex Norfolk
Northamptonshire Northumberland Nottinghamshire Oxfordshire Shropshire Somersetshire Staffordshire
Suffolk Surrey Sussex Warwickshire Westmorland Wiltshire Worcestershire Yorkshire
""".split())
NORTHERN_LANDS = {"Durham", "Northumberland", "Lancashire", "Cumberland", "Westmorland"}
WELSH_TERRITORIES = {"Powys Fadog": "Northern Powys", "Powys Wenwynwyn": "Southern Powys", "Maelor Saesneg": "Maelor"}

# Geographic control points for early territories, provinces and island groups.
# These are interpretive outlines for named territories, not survey polygons.
AUTHORED = [
    ("City of London", "Urban territory", [(-.114,51.511),(-.111,51.517),(-.093,51.520),(-.079,51.517),(-.075,51.510),(-.086,51.507),(-.102,51.509)]),
    ("Lothian", "Province", [(-3.81,56.08),(-3.45,56.02),(-2.52,56.12),(-1.80,55.93),(-2.15,55.57),(-3.15,55.47),(-3.79,55.80)]),
    ("Fife", "Province", [(-3.81,56.08),(-3.53,56.23),(-3.34,56.36),(-2.78,56.43),(-2.45,56.40),(-2.52,56.12),(-3.45,56.02)]),
    ("Strathclyde", "Territory", [(-5.20,55.95),(-4.57,55.99),(-3.79,55.80),(-3.15,55.47),(-3.76,54.67),(-5.16,54.66)]),
    ("Lennox", "Province", [(-5.20,55.95),(-4.57,55.99),(-3.79,55.80),(-3.81,56.08),(-4.29,56.21),(-4.63,56.28),(-5.04,56.25)]),
    ("Atholl", "Province", [(-4.29,56.21),(-3.81,56.08),(-3.53,56.23),(-3.34,56.36),(-3.37,56.65),(-3.57,56.93),(-4.16,56.96),(-4.70,56.71),(-4.77,56.43)]),
    ("Angus", "Province", [(-3.34,56.36),(-2.78,56.43),(-2.45,56.40),(-2.28,56.81),(-2.59,56.92),(-3.08,56.83),(-3.57,56.93),(-3.37,56.65)]),
    ("Mearns", "Province", [(-2.28,56.81),(-2.59,56.92),(-3.08,56.83),(-2.96,57.03),(-2.68,57.08),(-2.04,57.08)]),
    ("Mar", "Province", [(-3.57,56.93),(-3.08,56.83),(-2.96,57.03),(-2.68,57.08),(-2.04,57.08),(-1.92,57.28),(-2.37,57.29),(-2.90,57.37),(-3.29,57.36),(-3.74,57.15),(-4.16,56.96)]),
    ("Buchan", "Province", [(-1.92,57.28),(-2.37,57.29),(-2.90,57.37),(-3.29,57.36),(-3.12,57.64),(-2.84,57.75),(-1.75,57.74)]),
    ("Moray", "Province", [(-3.12,57.64),(-3.29,57.36),(-3.74,57.15),(-4.16,56.96),(-4.70,56.71),(-5.10,56.79),(-5.44,57.15),(-5.40,57.40),(-4.44,57.53),(-3.98,57.67),(-3.52,57.76),(-2.84,57.75)]),
    ("Ross", "Province", [(-5.40,57.40),(-4.44,57.53),(-3.98,57.67),(-3.79,57.88),(-4.21,57.98),(-4.61,57.98),(-5.16,58.16),(-5.49,58.16),(-5.91,58.19),(-6.27,57.56)]),
    ("Argyll", "Province", [(-5.20,55.95),(-5.04,56.25),(-4.63,56.28),(-4.29,56.21),(-4.77,56.43),(-4.70,56.71),(-5.10,56.79),(-5.44,57.15),(-5.40,57.40),(-6.27,57.56),(-6.64,56.75),(-6.20,55.20),(-5.10,55.26)]),
    ("Caithness", "Territory", [(-3.90,58.72),(-3.89,58.56),(-3.77,58.42),(-3.62,58.36),(-3.55,58.18),(-2.86,58.09),(-2.74,58.74)]),
    ("Sutherland", "Territory", [(-3.90,58.72),(-3.89,58.56),(-3.77,58.42),(-3.62,58.36),(-3.55,58.18),(-2.86,58.09),(-3.79,57.88),(-4.21,57.98),(-4.61,57.98),(-5.16,58.16),(-5.49,58.16),(-5.91,58.19),(-5.40,58.79)]),
    ("Orkney", "Island group", [(-3.63,58.73),(-2.31,58.69),(-2.28,59.56),(-3.68,59.62)]),
    ("Shetland", "Island group", [(-2.38,59.59),(-.65,59.59),(-.64,61.07),(-2.38,61.07)]),
    ("Inner Hebrides", "Island group", [(-7.27,55.1),(-5.36,55.1),(-5.24,56.85),(-5.40,57.75),(-5.45,58.66),(-5.99,58.27),(-6.43,57.87),(-7.00,57.40),(-7.24,56.60)]),
    ("Outer Hebrides", "Island group", [(-8.84,56.62),(-7.24,56.60),(-7.00,57.40),(-6.43,57.87),(-5.99,58.27),(-5.45,58.66),(-8.84,58.84)]),
]
SCALE = 100000


def grid_point(point):
    return tuple(round(value * SCALE) for value in point[:2])


def features(path, field):
    for feature in json.loads(path.read_text())["features"]:
        name = feature["properties"][field]
        geometry = feature["geometry"]
        polygons = geometry["coordinates"]
        yield name, [polygons] if geometry["type"] == "Polygon" else polygons


def simplify(points, tolerance=230):
    if len(points) <= 2:
        return points
    a, b = points[0], points[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    length_squared = dx * dx + dy * dy or 1
    best, index = tolerance * tolerance, 0
    for i, (x, y) in enumerate(points[1:-1], 1):
        px, py = x - a[0], y - a[1]
        t = max(0, min(1, (px * dx + py * dy) / length_squared))
        score = (px - t * dx) ** 2 + (py - t * dy) ** 2
        if score > best:
            best, index = score, i
    if not index:
        return [a, b]
    return simplify(points[:index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)


def compact_ring(ring):
    points = []
    for raw in ring:
        point = grid_point(raw)
        if not points or point != points[-1]:
            points.append(point)
    if points and points[-1] != points[0]:
        points.append(points[0])
    return points


def edge_key(a, b):
    return (a, b) if a < b else (b, a)


def topology(regions):
    owners = defaultdict(set)
    polygons_by_region = []
    for i, (name, kind, polygons) in enumerate(regions):
        cleaned = []
        for polygon in polygons:
            rings = [ring for raw in polygon if len(ring := compact_ring(raw)) >= 4]
            if not rings:
                continue
            xs, ys = zip(*rings[0])
            if max(xs) - min(xs) < 170 and max(ys) - min(ys) < 170:
                continue
            cleaned.append(rings)
            for ring in rings:
                for a, b in zip(ring, ring[1:]):
                    owners[edge_key(a, b)].add(i)
        polygons_by_region.append(cleaned)

    incidence = defaultdict(list)
    for (a, b), regions_at_edge in owners.items():
        incidence[a].append(regions_at_edge)
        incidence[b].append(regions_at_edge)
    # Split every ring at the same junctions. A ring can pass a third
    # boundary without changing its own neighbours, so its local edge
    # ownership alone doesn't always identify a shared arc's endpoints.
    junctions = {point for point, sides in incidence.items()
                 if (len(sides) != 2 or sides[0] != sides[1])
                 and any(len(side) > 1 for side in sides)}

    arcs, index = [], {}
    def arc_reference(points, shared):
        reverse = list(reversed(points))
        canonical = tuple(min(points, reverse))
        if canonical not in index:
            index[canonical] = len(arcs)
            # Simplify once for both sides. Keep the original shared endpoints.
            line = simplify(list(canonical), 220 if shared else 100)
            if line[0] == line[-1] and len(line) < 4:
                line = canonical
            arcs.append([shared, [[p / SCALE for p in point] for point in line]])
        offset = index[canonical]
        return offset if points <= reverse else ~offset

    def split(ring):
        sides = [owners[edge_key(a, b)] for a, b in zip(ring, ring[1:])]
        changes = [i for i, point in enumerate(ring[:-1]) if point in junctions]
        if not changes:
            if len(sides[0]) == 1:
                return [arc_reference(ring, False)]
            # An enclave has no junction at which to start. Rotate both
            # rings to the same vertex before comparing their directions.
            start = min(range(len(sides)), key=ring.__getitem__)
            loop = ring[start:-1] + ring[:start + 1]
            return [arc_reference(loop, len(sides[0]) > 1)]
        loop = ring[:-1] * 2
        changes.append(changes[0] + len(sides))
        return [arc_reference(loop[a:b + 1], len(sides[a]) > 1) for a, b in zip(changes, changes[1:])]

    return {
        "regions": [[name, kind, [[split(ring) for ring in polygon] for polygon in polygons]]
                    for (name, kind, _), polygons in zip(regions, polygons_by_region) if polygons],
        "arcs": arcs
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("england", type=Path)
    parser.add_argument("wales", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    english = [(NAMES.get(name, name), "Territory" if name in NORTHERN_LANDS else "Shire", polygons)
               for name, polygons in features(args.england, "ACTY1921NM") if name in ENGLISH]
    welsh = [(WELSH_TERRITORIES.get(name, name), "Territory" if name.startswith("Powys ") else "Cantref", polygons)
             for name, polygons in features(args.wales, "CANTREF") if name]
    result = topology(english + welsh + [(name, kind, [[ring]]) for name, kind, ring in AUTHORED])
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(result['regions'])} sub-regions, {sum(shared for shared, _ in result['arcs'])} shared arcs")


if __name__ == "__main__":
    main()
