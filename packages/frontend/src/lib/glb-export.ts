import {
  Engine,
  MeshBuilder,
  NullEngine,
  Scene,
  Vector3,
} from "@babylonjs/core";
import { GLTF2Export } from "@babylonjs/serializers";
import type { Pieza } from "shared/furniture-schemas";

const SCENE_SCALE = 0.01;

function slug(input: string): string {
  return (
    input
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/ñ/gi, "n")
      .replace(/[^a-zA-Z0-9-_]+/g, "-")
      .replace(/-+/g, "-")
      .toLowerCase()
      .replace(/^-|-$/g, "") || "pieza"
  );
}

export async function exportPiezaGLB(pieza: Pieza): Promise<void> {
  let engine: Engine | NullEngine;
  try {
    engine = new NullEngine();
  } catch {
    const canvas = document.createElement("canvas");
    engine = new Engine(canvas, false);
  }
  const scene = new Scene(engine);

  const isCylinder = pieza.radio > 0;
  const lengthM = (isCylinder ? pieza.radio * 2 : pieza.ancho) * SCENE_SCALE;
  const widthM = (isCylinder ? pieza.radio * 2 : pieza.grosor) * SCENE_SCALE;
  const heightM = pieza.alto * SCENE_SCALE;
  const diameterM = pieza.radio * 2 * SCENE_SCALE;

  if (isCylinder) {
    MeshBuilder.CreateCylinder(
      pieza.nombre ?? `pieza-${pieza.id}`,
      { diameter: diameterM || 0.01, height: heightM || 0.01, tessellation: 48 },
      scene,
    );
  } else {
    const mesh = MeshBuilder.CreateBox(
      pieza.nombre ?? `pieza-${pieza.id}`,
      { width: lengthM || 0.01, height: heightM || 0.01, depth: widthM || 0.01 },
      scene,
    );
    mesh.position = Vector3.Zero();
  }

  const fileName = slug(pieza.nombre ?? `pieza-${pieza.id}`);
  try {
    const result = await GLTF2Export.GLBAsync(scene, fileName, { shouldExportNode: () => true });
    result.downloadFiles();
  } finally {
    scene.dispose();
    engine.dispose();
  }
}
