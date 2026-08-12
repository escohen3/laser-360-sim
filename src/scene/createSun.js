import * as THREE from "three";
import { EARTH_RADIUS } from "./createEarth.js";
import { createRadialGlowTexture } from "./createRadialGlowTexture.js";

// Mean physical dimensions, expressed relative to the scene's Earth radius.
const SUN_TO_EARTH_RADIUS_RATIO = 696340 / 6371;
const EARTH_SUN_DISTANCE_IN_EARTH_RADII = 149597870.7 / 6371;
export const SUN_RADIUS = EARTH_RADIUS * SUN_TO_EARTH_RADIUS_RATIO;
export const SUN_DISTANCE =
  EARTH_RADIUS * EARTH_SUN_DISTANCE_IN_EARTH_RADII;

const SUN_DIRECTION = new THREE.Vector3(0.34, 0.1, -1).normalize();

export function createSun(earthPosition) {
  const texture = new THREE.TextureLoader().load("/images/2k_sun.jpg");
  texture.colorSpace = THREE.SRGBColorSpace;
  const schematicMaterial = new THREE.MeshBasicMaterial({
    color: 0x04dbe9,
    toneMapped: false,
  });
  const renderedMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
  });
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(SUN_RADIUS, 64, 64),
    schematicMaterial
  );
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createRadialGlowTexture(256),
      color: 0xffb45c,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );
  glow.scale.setScalar(SUN_RADIUS * 3.4);
  glow.visible = false;
  sun.add(glow);
  sun.userData = { schematicMaterial, renderedMaterial, glow };

  sun.position.copy(earthPosition).addScaledVector(SUN_DIRECTION, SUN_DISTANCE);
  return sun;
}
