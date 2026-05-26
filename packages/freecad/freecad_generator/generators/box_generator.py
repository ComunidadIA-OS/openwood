import FreeCAD
import Part
from FreeCAD import Vector


def generate_box(doc, piece):
    dims = piece["dimensions"]
    length = dims["length"]
    width = dims["width"]
    height = dims["height"]

    shape = Part.makeBox(length, width, height)

    obj = doc.addObject("Part::Feature", piece["piece_id"])
    obj.Shape = shape
    obj.Label = piece["name"]

    return obj
