import {
  type AbstractMesh,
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
  TransformNode,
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

// Escena en metros: los .glb que produce FreeCAD ya vienen en metros (estandar
// glTF), asi que el container del GLB usa scaling=1. SCENE_SCALE solo convierte
// las dimensiones en mm de la pieza (fallback primitive, camera init) a metros.
const SCENE_SCALE = 0.001;

type Props = {
  pieza: Pieza;
  glbUrl?: string | null;
};

export default function Pieza3DViewer({ pieza, glbUrl }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<
    "loading" | "fallback" | "glb" | "error"
  >(glbUrl ? "loading" : "fallback");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
    });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.96, 0.96, 0.96, 1);
    scene.imageProcessingConfiguration.exposure = 1.0;
    scene.imageProcessingConfiguration.contrast = 1.0;
    scene.imageProcessingConfiguration.toneMappingEnabled = true;

    const isCylinder = pieza.radio > 0;
    const lengthM = (isCylinder ? pieza.radio * 2 : pieza.ancho) * SCENE_SCALE;
    const widthM = (isCylinder ? pieza.radio * 2 : pieza.grosor) * SCENE_SCALE;
    const heightM = pieza.alto * SCENE_SCALE;
    const diameterM = pieza.radio * 2 * SCENE_SCALE;
    const fallbackMax = Math.max(lengthM, widthM, heightM, diameterM, 0.1);

    const camera = new ArcRotateCamera(
      "camera",
      Math.PI / 3,
      Math.PI / 2.6,
      fallbackMax * 3.5,
      Vector3.Zero(),
      scene,
    );
    camera.attachControl(canvas, true);
    camera.wheelDeltaPercentage = 0.01;
    // minZ/maxZ se ajustan proporcionales al tamaño real de la escena dentro
    // de frameCameraOn, una vez se conoce el bbox. Aquí defaults razonables.
    camera.minZ = 0.05;
    camera.maxZ = 500;

    // Sin IBL (quitamos el HDR para evitar dependencia con assets.babylonjs.com
    // y los errores de carga). Subimos las luces analiticas para compensar.
    const hemi = new HemisphericLight("hemi", new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.8;
    hemi.groundColor = new Color3(0.55, 0.5, 0.45);
    const sun = new DirectionalLight(
      "sun",
      new Vector3(-0.4, -0.8, -0.5),
      scene,
    );
    sun.intensity = 1.1;
    const fill = new DirectionalLight(
      "fill",
      new Vector3(0.5, -0.3, 0.6),
      scene,
    );
    fill.intensity = 0.5;

    const material = new PBRMetallicRoughnessMaterial("mat", scene);
    material.baseColor = colorFor(pieza.material);
    material.metallic = pieza.material === "acero" ? 0.7 : 0.0;
    material.roughness = pieza.material === "acero" ? 0.35 : 0.55;

    function frameCameraOn(meshes: AbstractMesh[]) {
      let min = new Vector3(Infinity, Infinity, Infinity);
      let max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const m of meshes) {
        m.computeWorldMatrix(true);
        const info = m.getBoundingInfo();
        const b = info.boundingBox;
        min = Vector3.Minimize(min, b.minimumWorld);
        max = Vector3.Maximize(max, b.maximumWorld);
      }
      if (!isFinite(min.x) || !isFinite(max.x)) return;
      const size = max.subtract(min);
      const center = min.add(size.scale(0.5));
      const maxSide = Math.max(size.x, size.y, size.z, 0.001);
      camera.setTarget(center);
      camera.radius = maxSide * 2.2;
      camera.lowerRadiusLimit = maxSide * 0.8;
      camera.upperRadiusLimit = maxSide * 8;
      camera.minZ = Math.max(0.001, maxSide * 0.05);
      camera.maxZ = Math.max(camera.minZ * 1000, maxSide * 50);
    }

    function buildFallbackMesh() {
      const mesh = isCylinder
        ? MeshBuilder.CreateCylinder(
            "pieza",
            {
              diameter: diameterM || 0.1,
              height: heightM || 0.1,
              tessellation: 48,
            },
            scene,
          )
        : MeshBuilder.CreateBox(
            "pieza",
            {
              width: lengthM || 0.1,
              height: heightM || 0.1,
              depth: widthM || 0.1,
            },
            scene,
          );
      mesh.material = material;
      frameCameraOn([mesh]);
    }

    let disposed = false;

    async function loadGlb(url: string) {
      try {
        // pluginExtension obligatorio: la URL del backend (/api/.../file) no
        // tiene extension, asi que Babylon caeria al loader .babylon por defecto.
        const result = await SceneLoader.ImportMeshAsync(
          "",
          "",
          url,
          scene,
          null,
          ".glb",
        );
        if (disposed) return;

        // El loader de glTF inserta un nodo __root__ con la conversion RHS->LHS
        // de coord systems. Si reparentamos los meshes fuera de __root__ se
        // pierde la correccion y los triangulos quedan con winding inverso
        // (backface culling se come la mitad de la pieza). Conservamos __root__
        // y lo metemos bajo nuestro container. Sin re-escalado: el .glb ya
        // viene en metros desde FreeCAD.
        const root = new TransformNode("glbContainer", scene);
        const gltfRoot =
          result.meshes.find((m) => m.name === "__root__") ??
          scene.getTransformNodeByName("__root__");
        if (gltfRoot) {
          gltfRoot.parent = root;
        }

        const realMeshes: AbstractMesh[] = [];
        for (const m of result.meshes) {
          if (!m.getTotalVertices || m.getTotalVertices() === 0) continue;
          if (!gltfRoot && !m.parent) {
            m.parent = root;
          }
          // Forzar nuestro material PBR: el loader de glTF asigna uno por
          // defecto a cada mesh, asi que `if (!m.material)` nunca dispara y
          // se perdia el color de madera.
          m.material = material;
          realMeshes.push(m);
        }

        if (realMeshes.length === 0) {
          throw new Error("El GLB no contiene mallas");
        }

        scene.render(); // forzar computeWorldMatrix antes de medir
        frameCameraOn(realMeshes);
        setStatus("glb");
      } catch (err) {
        if (disposed) return;
        console.warn("[Pieza3DViewer] fallback por error al cargar GLB:", err);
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
    </div>
  );
}
