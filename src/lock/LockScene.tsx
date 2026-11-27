import { useMemo } from "react";
import * as THREE from "three";
import {
  CHAMBER_TOP,
  COLORS,
  DRIVER_LEN,
  PIN_X,
  RIGHT_CUTS,
  WRONG_CUTS,
} from "./constants";
import {
  driverGeometry,
  housingGeometry,
  keyGeometry,
  keyPinGeometry,
  plugGeometry,
  springGeometry,
} from "./geometry";
import {
  makeCap,
  makeCapData,
  makeData,
  makeStencilWriter,
  makeToon,
  srgb,
} from "./materials";
import type { Flash, LockState } from "./state";

const ID = {
  housing: 1,
  plug: 2,
  keyPin: (i: number) => 3 + i,
  driver: (i: number) => 8 + i,
  spring: (i: number) => 13 + i,
  key: 18,
  hero: 19,
};

const FLASH = { red: srgb(COLORS.red), green: srgb(COLORS.green) };

const applyFlash = (m: THREE.ShaderMaterial, f?: Flash) => {
  m.uniforms.uFlashAmt.value = f?.amt ?? 0;
  if (f) m.uniforms.uFlash.value.copy(FLASH[f.color]);
};

type CelMeshProps = {
  geometry: THREE.BufferGeometry;
  color: string;
  shadow: string;
  id: number;
  spec?: number;
  flash?: Flash;
  position?: [number, number, number];
  scale?: [number, number, number];
  visible?: boolean;
};

/** A toon-shaded mesh that also knows how to draw itself in the data pass */
const CelMesh: React.FC<CelMeshProps> = ({
  geometry,
  color,
  shadow,
  id,
  spec = 0,
  flash,
  position,
  scale,
  visible = true,
}) => {
  const { mat, data } = useMemo(
    () => ({ mat: makeToon({ color, shadow, spec }), data: makeData(id) }),
    [color, shadow, spec, id],
  );
  applyFlash(mat, flash);
  return (
    <mesh
      geometry={geometry}
      material={mat}
      userData={{ dataMat: data }}
      position={position}
      scale={scale}
      visible={visible}
    />
  );
};

/**
 * A solid cut open by a world-space plane. Its cut face is filled with a
 * hatched cap using the stencil-parity trick (three.js clipping-stencil example).
 */
const useClippedSolid = (opts: {
  color: string;
  shadow: string;
  cutColor: string;
  id: number;
  order: number;
  plane: THREE.Plane;
}) =>
  useMemo(() => {
    const clip = [opts.plane];
    return {
      mat: makeToon({ color: opts.color, shadow: opts.shadow, clip, spec: 0.35 }),
      data: makeData(opts.id, clip),
      back: makeStencilWriter(THREE.BackSide, clip),
      front: makeStencilWriter(THREE.FrontSide, clip),
      cap: makeCap(opts.cutColor),
      capData: makeCapData(opts.id),
      order: opts.order,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

type Solid = ReturnType<typeof useClippedSolid>;

const SolidBody: React.FC<{ geometry: THREE.BufferGeometry; solid: Solid; flash?: Flash }> = ({
  geometry,
  solid,
  flash,
}) => {
  applyFlash(solid.mat, flash);
  return (
    <>
      <mesh geometry={geometry} material={solid.mat} userData={{ dataMat: solid.data }} />
      <mesh
        geometry={geometry}
        material={solid.back}
        renderOrder={solid.order}
        userData={{ keepInDataPass: true }}
      />
      <mesh
        geometry={geometry}
        material={solid.front}
        renderOrder={solid.order}
        userData={{ keepInDataPass: true }}
      />
    </>
  );
};

const capGeometry = new THREE.PlaneGeometry(40, 40);
const clearStencil = (renderer: THREE.WebGLRenderer) => renderer.clearStencil();

const SolidCap: React.FC<{ solid: Solid; z: number }> = ({ solid, z }) => (
  <mesh
    geometry={capGeometry}
    material={solid.cap}
    position={[0, 0, z]}
    renderOrder={solid.order + 0.5}
    onAfterRender={clearStencil}
    userData={{ dataMat: solid.capData }}
  />
);

export const LockScene: React.FC<{ s: LockState }> = ({ s }) => {
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 2.4), []);
  plane.constant = s.sliceZ;

  const housing = useClippedSolid({
    color: COLORS.housing,
    shadow: COLORS.housingShadow,
    cutColor: COLORS.housingCut,
    id: ID.housing,
    order: 10,
    plane,
  });
  const plug = useClippedSolid({
    color: COLORS.plug,
    shadow: COLORS.plugShadow,
    cutColor: COLORS.plugCut,
    id: ID.plug,
    order: 20,
    plane,
  });

  const geo = useMemo(
    () => ({
      housing: housingGeometry(),
      plug: plugGeometry(),
      driver: driverGeometry(),
      spring: springGeometry(),
      key: keyGeometry(RIGHT_CUTS),
      wrongKey: keyGeometry(WRONG_CUTS),
    }),
    [],
  );

  const lockVisible = s.lockScale > 0.001;
  const sc = Math.max(s.lockScale, 0.0001);

  return (
    <>
      {/* hero key for the opening shot */}
      <group matrixAutoUpdate={false} matrix={s.hero.matrix} visible={s.hero.visible}>
        <CelMesh geometry={geo.key} color={COLORS.key} shadow={COLORS.keyShadow} id={ID.hero} spec={1} />
      </group>

      <group scale={[sc, sc, sc]} position={[0, 0.9 * (1 - sc), 0]} visible={lockVisible}>
        <SolidBody geometry={geo.housing} solid={housing} />

        <group rotation={[s.plugAngle, 0, 0]}>
          <SolidBody geometry={geo.plug} solid={plug} />
          {PIN_X.map((x, i) => (
            <CelMesh
              key={`kp${i}`}
              geometry={keyPinGeometry(s.keyPinLen[i])}
              color={COLORS.keyPin}
              shadow={COLORS.keyPinShadow}
              id={ID.keyPin(i)}
              spec={0.8}
              flash={s.keyPinFlash[i]}
              position={[x, s.keyPinBottom[i], 0]}
              scale={[s.pinsScale[i], s.pinsScale[i], s.pinsScale[i]]}
              visible={s.pinsScale[i] > 0.001}
            />
          ))}
          <group position={[s.key.x, 0, 0]} visible={s.key.visible}>
            <CelMesh
              geometry={s.key.wrong ? geo.wrongKey : geo.key}
              color={s.key.wrong ? COLORS.wrongKey : COLORS.key}
              shadow={s.key.wrong ? COLORS.wrongKeyShadow : COLORS.keyShadow}
              id={ID.key}
              spec={1}
            />
          </group>
        </group>

        {PIN_X.map((x, i) => {
          const ps = s.pinsScale[i];
          const dTop = s.driverBottom[i] + DRIVER_LEN;
          const springLen = Math.max(CHAMBER_TOP - dTop, 0.05);
          return (
            <group key={`st${i}`}>
              <CelMesh
                geometry={geo.driver}
                color={COLORS.driver}
                shadow={COLORS.driverShadow}
                id={ID.driver(i)}
                spec={0.8}
                flash={s.driverFlash[i]}
                position={[x, s.driverBottom[i] + (DRIVER_LEN / 2) * (1 - ps), 0]}
                scale={[ps, ps, ps]}
                visible={ps > 0.001}
              />
              <CelMesh
                geometry={geo.spring}
                color={COLORS.spring}
                shadow={COLORS.springShadow}
                id={ID.spring(i)}
                spec={0.6}
                position={[x, dTop, 0]}
                scale={[ps, springLen * ps, ps]}
                visible={ps > 0.001}
              />
            </group>
          );
        })}
      </group>

      {lockVisible ? (
        <>
          <SolidCap solid={housing} z={s.sliceZ} />
          <SolidCap solid={plug} z={s.sliceZ} />
        </>
      ) : null}
    </>
  );
};
