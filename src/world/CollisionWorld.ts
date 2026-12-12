import { Triangle, Vector3, type BufferGeometry, type Mesh, type Object3D, type Ray } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import type { Capsule } from 'three/addons/math/Capsule.js';
import type { CapsuleCollider } from '../player/Controller';

/**
 * Static collision world built from dedicated collision proxies (spec §15.3), never from
 * decorative render meshes. Backed by three's Octree spatial index.
 *
 * We add triangles ourselves instead of `Octree.fromGraphNode` because three's `calcBox()` pads
 * only the minimum corner of the root box: a triangle lying exactly on the scene's top boundary
 * (e.g. the top of the highest step) can fall outside every child box through float error and
 * silently vanish. Padding the whole root box keeps every triangle indexed (see Controller tests).
 */
export class CollisionWorld implements CapsuleCollider {
  private octree = new Octree();
  triangleCount = 0;

  build(proxies: Object3D): void {
    const octree = new Octree();
    proxies.updateWorldMatrix(true, true);
    let count = 0;
    proxies.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.geometry as BufferGeometry;
      const geometry = src.index ? src.toNonIndexed() : src;
      const pos = geometry.getAttribute('position');
      for (let i = 0; i + 2 < pos.count; i += 3) {
        const a = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const b = new Vector3().fromBufferAttribute(pos, i + 1).applyMatrix4(mesh.matrixWorld);
        const c = new Vector3().fromBufferAttribute(pos, i + 2).applyMatrix4(mesh.matrixWorld);
        octree.addTriangle(new Triangle(a, b, c));
        count++;
      }
      if (geometry !== src) geometry.dispose();
    });
    octree.bounds.expandByScalar(0.05);
    octree.build();
    this.octree = octree;
    this.triangleCount = count;
  }

  capsuleIntersect(capsule: Capsule) {
    return this.octree.capsuleIntersect(capsule);
  }

  rayIntersect(ray: Ray) {
    return this.octree.rayIntersect(ray);
  }

  clear(): void {
    this.octree = new Octree();
    this.triangleCount = 0;
  }
}
