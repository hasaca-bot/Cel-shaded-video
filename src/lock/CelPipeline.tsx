import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { compositeMaterial } from "./materials";

export type CameraState = {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
};

/**
 * Takes over R3F's render loop (priority 1) to draw:
 *   1. toon color pass
 *   2. data pass (normal + object id + depth)
 *   3. fullscreen composite that inks every discontinuity.
 *
 * This hook only defines HOW a frame is drawn — every animated value comes from
 * useCurrentFrame() via props, so Remotion renders stay deterministic.
 */
export const CelPipeline: React.FC<{ camera: CameraState; lineWidth: number }> = ({
  camera,
  lineWidth,
}) => {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const viewport = useThree((s) => s.viewport);
  const cam = useThree((s) => s.camera) as THREE.PerspectiveCamera;

  const camRef = useRef(camera);
  camRef.current = camera;

  const res = useMemo(() => {
    const v = new THREE.Vector2();
    gl.getDrawingBufferSize(v);
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, size.width, size.height, viewport.dpr]);

  const targets = useMemo(() => {
    const w = res.x;
    const h = res.y;
    const color = new THREE.WebGLRenderTarget(w, h, {
      // at 2x supersampling the downscale already antialiases; MSAA would only cost time
      samples: viewport.dpr > 1 ? 0 : 4,
      stencilBuffer: true,
      depthBuffer: true,
    });
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type);
    depthTexture.format = THREE.DepthStencilFormat;
    const data = new THREE.WebGLRenderTarget(w, h, {
      stencilBuffer: true,
      depthBuffer: true,
      depthTexture,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    return { color, data, depthTexture };
  }, [res]);

  useEffect(() => {
    return () => {
      targets.color.dispose();
      targets.data.dispose();
      targets.depthTexture.dispose();
    };
  }, [targets]);

  const quad = useMemo(() => {
    const scene = new THREE.Scene();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const mat = compositeMaterial();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { scene, mat, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }, []);

  useFrame(({ scene }) => {
    const c = camRef.current;
    cam.fov = c.fov;
    cam.near = 0.5;
    cam.far = 120;
    cam.position.set(...c.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(...c.target);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    gl.localClippingEnabled = true;
    gl.autoClear = false;

    // 1. color
    gl.setRenderTarget(targets.color);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, true);
    gl.render(scene, cam);

    // 2. data: swap in per-mesh data materials, hide what has none
    const swapped: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.userData.dataMat) {
        swapped.push([m, m.material]);
        m.material = m.userData.dataMat;
      } else if (!m.userData.keepInDataPass && m.visible) {
        hidden.push(m);
        m.visible = false;
      }
    });
    gl.setRenderTarget(targets.data);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, true);
    gl.render(scene, cam);
    for (const [m, mat] of swapped) m.material = mat;
    for (const o of hidden) o.visible = true;

    // 3. composite to screen
    const u = quad.mat.uniforms;
    u.tColor.value = targets.color.texture;
    u.tData.value = targets.data.texture;
    u.tDepth.value = targets.depthTexture;
    u.uRes.value.copy(res);
    u.uRadius.value = Math.max(1, (lineWidth * viewport.dpr) / 2 - 0.5);
    u.uNear.value = cam.near;
    u.uFar.value = cam.far;
    gl.setRenderTarget(null);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, true);
    gl.render(quad.scene, quad.cam);
  }, 1);

  return null;
};
