import * as THREE from "three";
import { createRadialGlowTexture } from "./createRadialGlowTexture.js";

const LASER_COLOR = 0x04dbe9;

export function createLaserBeam() {
  const group = new THREE.Group();
  const coreMaterial = new THREE.MeshBasicMaterial({
    color: LASER_COLOR,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: LASER_COLOR,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 1, 10, 1, true),
    coreMaterial
  );
  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(
      0.0175,
      0.0175,
      1,
      12,
      1,
      true
    ),
    glowMaterial
  );

  group.add(glow, core);
  group.userData = { core, glow, coreMaterial, glowMaterial };
  return group;
}

export function updateLaserBeam(beam, start, end) {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();

  if (length <= 0.0001) {
    beam.visible = false;
    return;
  }

  beam.visible = true;
  beam.position.copy(
    new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5)
  );
  beam.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );
  beam.userData.core.scale.set(1, length, 1);
  beam.userData.glow.scale.set(1, length, 1);
}

export function updateLaserPulse(
  beam,
  start,
  end,
  elapsed,
  duration = 0.28,
  trailDuration = 0.1
) {
  if (elapsed < 0 || elapsed >= duration + trailDuration) {
    beam.visible = false;
    return false;
  }

  const pulseStart = new THREE.Vector3().lerpVectors(
    start,
    end,
    smoothStep((elapsed - trailDuration) / duration)
  );
  const pulseEnd = new THREE.Vector3().lerpVectors(
    start,
    end,
    smoothStep(elapsed / duration)
  );

  updateLaserBeam(beam, pulseStart, pulseEnd);
  return true;
}

export function createLaserImpact() {
  const group = new THREE.Group();
  const point = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 20, 20),
    new THREE.MeshBasicMaterial({
      color: LASER_COLOR,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createRadialGlowTexture(64),
      color: LASER_COLOR,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );

  halo.scale.set(0.42, 0.42, 0.42);
  group.add(halo, point);
  group.userData = { point, halo };
  return group;
}

export function getRandomVisibleEarthDirection(earth, camera) {
  earth.updateWorldMatrix(true, false);
  const earthCenter = earth.getWorldPosition(new THREE.Vector3());
  const cameraDirectionWorld = new THREE.Vector3()
    .subVectors(camera.position, earthCenter)
    .normalize();
  const inverseEarthQuaternion = earth
    .getWorldQuaternion(new THREE.Quaternion())
    .invert();
  const hemisphereCenter = cameraDirectionWorld
    .clone()
    .applyQuaternion(inverseEarthQuaternion)
    .normalize();
  const reference =
    Math.abs(hemisphereCenter.y) < 0.9
      ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(1, 0, 0);
  const tangentA = new THREE.Vector3()
    .crossVectors(reference, hemisphereCenter)
    .normalize();
  const tangentB = new THREE.Vector3()
    .crossVectors(hemisphereCenter, tangentA)
    .normalize();
  const maximumAngle = THREE.MathUtils.degToRad(62);
  const angle = Math.acos(
    THREE.MathUtils.lerp(Math.cos(maximumAngle), 1, Math.random())
  );
  const rotation = Math.random() * Math.PI * 2;

  return hemisphereCenter
    .clone()
    .multiplyScalar(Math.cos(angle))
    .add(
      tangentA
        .clone()
        .multiplyScalar(Math.sin(angle) * Math.cos(rotation))
    )
    .add(
      tangentB
        .clone()
        .multiplyScalar(Math.sin(angle) * Math.sin(rotation))
    )
    .normalize();
}

export function ensureDifferentDirection(first, second) {
  let result = second.clone();
  let attempts = 0;

  while (
    first.angleTo(result) < THREE.MathUtils.degToRad(28) &&
    attempts < 20
  ) {
    result = new THREE.Vector3().randomDirection().normalize();
    attempts += 1;
  }

  return result;
}

export function smoothStep(value) {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}
