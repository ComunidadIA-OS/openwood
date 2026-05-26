import Part
from FreeCAD import Vector


def generate_cylinder(doc, piece):
    dims = piece["dimensions"]
    radius = dims["radius"]
    height = dims["height"]

    shape = Part.makeCylinder(radius, height, Vector(0, 0, 0), Vector(0, 0, 1))

    obj = doc.addObject("Part::Feature", piece["piece_id"])
    obj.Shape = shape
    obj.Label = piece["name"]

    return obj
