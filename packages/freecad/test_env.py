import FreeCAD
import FreeCADGui
import Part
import TechDraw
from FreeCAD import Vector

doc = FreeCAD.newDocument("TestEnv")

box = doc.addObject("Part::Box", "TestBox")
box.Length = 100
box.Width = 50
box.Height = 30

doc.recompute()
FreeCADGui.activeDocument().activeView().viewIsometric()
FreeCADGui.activeDocument().activeView().fitAll()

print("=" * 40)
print(f"FreeCAD version: {FreeCAD.Version()}")
print(f"Python version:  {__import__('sys').version}")
print(f"Box creada: {box.Length}x{box.Width}x{box.Height} mm")
print("Entorno OK")
print("=" * 40)
