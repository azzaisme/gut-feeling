/**
 * M13 render audit (debug hook only, never in a timing run): what the renderer is configured to do
 * and what the current camera actually draws, grouped per mesh. Evidence for docs/RENDER_AUDIT.md.
 */
import { Frustum, Matrix4, Mesh, Points, Sphere, type Material, type Object3D, type Scene, type BufferGeometry, InstancedMesh } from 'three';
import type { GameRenderer } from './GameRenderer';

export interface AuditRow {
  name: string;
  kind: string;
  material: string;
  key: string;
  transparent: boolean;
  blending: number;
  side: number;
  tris: number;
  instances: number;
  indexed: boolean;
  flatShading: boolean;
  toneMapped: boolean;
  roughness: number | null;
  metalness: number | null;
  emissiveIntensity: number | null;
  envMapIntensity: number | null;
}

const _f = new Frustum();
const _m = new Matrix4();
const _s = new Sphere();

function triCount(g: BufferGeometry): number {
  const n = g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0);
  const dr = g.drawRange;
  const c = Math.min(n, dr.count === Infinity ? n : dr.count);
  return Math.floor(c / 3);
}

export function renderAuditOf(r: GameRenderer, scene: Scene) {
  const renderer = r.renderer;
  const cam = r.camera;
  cam.updateMatrixWorld();
  _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const rows: AuditRow[] = [];
  const visible = (o: Object3D): boolean => {
    for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!(mesh as Mesh).isMesh && !(o as Points).isPoints) return;
    if (!visible(o)) return;
    const g = mesh.geometry;
    if (!g) return;
    const inst = (o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : 1;
    if (inst === 0) return;
    if (o.frustumCulled && !(o as InstancedMesh).isInstancedMesh) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      _s.copy(g.boundingSphere!).applyMatrix4(o.matrixWorld);
      if (!_f.intersectsSphere(_s)) return;
    }
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as (Material & Record<string, unknown>)[];
    const m = mats[0]!;
    const num = (k: string) => (typeof m[k] === 'number' ? (m[k] as number) : null);
    rows.push({
      name: o.name || o.parent?.name || '(unnamed)',
      kind: (o as Points).isPoints ? 'points' : (o as InstancedMesh).isInstancedMesh ? 'instanced' : 'mesh',
      material: m.type,
      key: (m as unknown as { customProgramCacheKey: () => string }).customProgramCacheKey?.() ?? '',
      transparent: !!m.transparent,
      blending: m.blending,
      side: m.side,
      tris: (o as Points).isPoints ? 0 : triCount(g) * inst,
      instances: inst,
      indexed: !!g.index,
      flatShading: !!m.flatShading,
      toneMapped: m.toneMapped !== false,
      roughness: num('roughness'),
      metalness: num('metalness'),
      emissiveIntensity: num('emissiveIntensity'),
      envMapIntensity: num('envMapIntensity'),
    });
  });
  rows.sort((a, b) => b.tris - a.tris);
  const gl = renderer.getContext();
  return {
    renderer: {
      toneMapping: renderer.toneMapping,
      exposure: renderer.toneMappingExposure,
      outputColorSpace: renderer.outputColorSpace,
      pixelRatio: renderer.getPixelRatio(),
      drawingBuffer: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`,
      canvasCss: `${renderer.domElement.clientWidth}x${renderer.domElement.clientHeight}`,
      contextAntialias: gl.getContextAttributes()?.antialias ?? null,
      maxSamples: (gl as WebGL2RenderingContext).getParameter((gl as WebGL2RenderingContext).MAX_SAMPLES),
      tier: r.preset.level,
      environment: scene.environment ? 'set' : null,
      fog: scene.fog ? scene.fog.constructor.name : null,
    },
    post: r.post.describe(),
    info: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length ?? 0, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures },
    totals: {
      tris: rows.reduce((a, b) => a + b.tris, 0),
      meshes: rows.length,
      transparentMeshes: rows.filter((x) => x.transparent).length,
      transparentTris: rows.filter((x) => x.transparent).reduce((a, b) => a + b.tris, 0),
    },
    rows,
  };
}
