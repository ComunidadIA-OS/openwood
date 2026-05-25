import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  MeshBuilder,
  PBRMetallicRoughnessMaterial,
  Scene,
  SceneLoader,
  Vector3,
} from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { useEffect, useRef, useState } from "react";
import type { Pieza } from "shared/furniture-schemas";

const WOOD_COLORS: Record<string, [number, number, number]> = {
  pino: [0.93, 0.8, 0.51],
  roble: [0.78, 0.62, 0.42],
  haya: [0.92, 0.8, 0.66],
  nogal: [0.45, 0.3, 0.18],
  cerezo: [0.78, 0.5, 0.36],
  castano: [0.7, 0.5, 0.3],
  contrachapado: [0.85, 0.7, 0.5],
  mdf: [0.72, 0.55, 0.36],
  aglomerado: [0.8, 0.65, 0.45],
  tablero_alistonado: [0.85, 0.7, 0.5],
  acero: [0.7, 0.7, 0.72],
};

function colorFor(material: string): Color3 {
  const v = WOOD_COLORS[material] ?? WOOD_COLORS.pino;
  return new Color3(v[0], v[1], v[2]);
}

const SCENE_SCALE = 0.01;

type Props = {
  pieza: Pieza;
  glbUrl?: string | null;
};

export default function Pieza3DViewer({ pieza, glbUrl }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "fallback" | "glb" | "error">(
    glbUrl ? "loading" : "fallback",
  );
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.96, 0.96, 0.96, 1);

    const isCylinder = pieza.radio > 0;
    const lengthM = (isCylinder ? pieza.radio * 2 : pieza.ancho) * SCENE_SCALE;
    const widthM = (isCylinder ? pieza.radio * 2 : pieza.grosor) * SCENE_SCALE;
    const heightM = pieza.alto * SCENE_SCALE;
    const diameterM = pieza.radio * 2 * SCENE_SCALE;
    const maxDim = Math.max(lengthM, widthM, heightM, diameterM, 0.1);

    const camera = new ArcRotateCamera(
      "camera",
      Math.PI / 3,
      Math.PI / 2.6,
      maxDim * 3.5,
      Vector3.Zero(),
      scene,
    );
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = maxDim * 1.2;
    camera.upperRadiusLimit = maxDim * 8;
    camera.wheelDeltaPercentage = 0.01;
    camera.minZ = 0.01;

    const hemi = new HemisphericLight("hemi", new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.75;
    const sun = new DirectionalLight("sun", new Vector3(-0.4, -0.8, -0.5), scene);
    sun.intensity = 0.6;

    const material = new PBRMetallicRoughnessMaterial("mat", scene);
    material.baseColor = colorFor(pieza.material);
    material.metallic = pieza.material === "acero" ? 0.7 : 0.05;
    material.roughness = pieza.material === "acero" ? 0.4 : 0.7;

    function buildFallbackMesh() {
      const mesh = isCylinder
        ? MeshBuilder.CreateCylinder(
            "pieza",
            { diameter: diameterM || 0.1, height: heightM || 0.1, tessellation: 48 },
            scene,
          )
        : MeshBuilder.CreateBox(
            "pieza",
            { width: lengthM || 0.1, height: heightM || 0.1, depth: widthM || 0.1 },
            scene,
          );
      mesh.material = material;
    }

    const ground = MeshBuilder.CreateGround(
      "ground",
      { width: maxDim * 6, height: maxDim * 6 },
      scene,
    );
    const groundMat = new PBRMetallicRoughnessMaterial("ground", scene);
    groundMat.baseColor = new Color3(0.94, 0.94, 0.94);
    groundMat.metallic = 0;
    groundMat.roughness = 1;
    ground.material = groundMat;
    ground.position.y = -(heightM / 2) - 0.001;

    let disposed = false;

    async function loadGlb(url: string) {
      try {
        const result = await SceneLoader.ImportMeshAsync("", "", url, scene);
        if (disposed) return;
        // El GLB de FreeCAD viene en mm; lo escalamos al sistema en m
        result.meshes.forEach((m) => {
          m.scaling = new Vector3(SCENE_SCALE, SCENE_SCALE, SCENE_SCALE);
          if (!m.material) m.material = material;
        });
        // Recentrar la camara en el bbox real importado
        scene.createDefaultCameraOrLight = undefined as never;
        setStatus("glb");
      } catch (err) {
        if (disposed) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        buildFallbackMesh();
        setStatus("fallback");
      }
    }

    if (glbUrl) {
      loadGlb(glbUrl);
    } else {
      buildFallbackMesh();
    }

    engine.runRenderLoop(() => scene.render());
    const onResize = () => engine.resize();
    window.addEventListener("resize", onResize);

    return () => {
      disposed = true;
      window.removeEventListener("resize", onResize);
      scene.dispose();
      engine.dispose();
    };
  }, [pieza, glbUrl]);

  return (
    <div className="relative h-full w-full">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none outline-none"
        tabIndex={0}
      />
      {status === "loading" && glbUrl && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/60 text-xs text-muted-foreground">
          Cargando modelo de FreeCAD…
        </div>
      )}
      {status === "fallback" && glbUrl && (
        <div className="pointer-events-none absolute right-2 bottom-2 rounded-md bg-warning/15 px-2 py-1 text-[10px] text-warning-foreground">
          GLB no disponible, mostrando aproximación
          {errorMsg ? ` (${errorMsg.slice(0, 60)})` : ""}
        </div>
      )}
    </div>
  );
}
