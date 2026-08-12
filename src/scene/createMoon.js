import * as THREE from "three";
import { EARTH_RADIUS } from "./createEarth.js";

// Mean physical dimensions, expressed relative to the scene's Earth radius.
const MOON_TO_EARTH_RADIUS_RATIO = 1737.4 / 6371;
const EARTH_MOON_DISTANCE_IN_EARTH_RADII = 384400 / 6371;
export const MOON_RADIUS = EARTH_RADIUS * MOON_TO_EARTH_RADIUS_RATIO;
export const MOON_ORBIT_RADIUS =
  EARTH_RADIUS * EARTH_MOON_DISTANCE_IN_EARTH_RADII;
const MOON_START_DIRECTION = new THREE.Vector3(-0.34, 0.1, -1).normalize();
const MOON_ORBIT_AXIS = new THREE.Vector3(0, 1, 0);
const ORBIT_SPEED = 0.08;

export function createMoon() {
  const texture = new THREE.TextureLoader().load("/images/2k_moon.jpg");
  texture.colorSpace = THREE.SRGBColorSpace;
  const schematicMaterial = new THREE.MeshBasicMaterial({
    color: 0x04dbe9,
    toneMapped: false,
  });
  const renderedMaterial = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.92,
  });
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(MOON_RADIUS, 64, 64),
    schematicMaterial
  );
  moon.userData = { schematicMaterial, renderedMaterial };

  moon.position.set(-5.8, 2.8, -10);
  moon.rotation.set(
    THREE.MathUtils.degToRad(8),
    THREE.MathUtils.degToRad(-25),
    THREE.MathUtils.degToRad(-4)
  );

  return moon;
}

export function updateMoonOrbit(moon, earth, elapsed, delta) {
  moon.position
    .copy(MOON_START_DIRECTION)
    .applyAxisAngle(MOON_ORBIT_AXIS, elapsed * ORBIT_SPEED)
    .multiplyScalar(MOON_ORBIT_RADIUS)
    .add(earth.position);

  moon.rotation.y += delta * 0.012;
}
