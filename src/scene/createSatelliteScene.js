import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  createEarth,
  EARTH_AXIAL_TILT,
  updateEarthRotation,
} from "./createEarth.js";
import {
  createMoon,
  updateMoonOrbit,
} from "./createMoon.js";
import { createSun, SUN_DISTANCE } from "./createSun.js";
import {
  createLaserBeam,
  updateLaserPulse,
} from "./laserRelay.js";
import { disposeMaterial } from "./disposeMaterial.js";
import { createStarField } from "./createStarField.js";
import { GHOST_MESSAGES } from "../content/ghostMessages.js";

const CYAN = 0x04dbe9;
const SATELLITE_COUNT = 7;
const SATELLITE_ORBIT_RADIUS = 5.22;
const CONSTELLATION_ORBIT_SPEED = 0.105;
const CONSTELLATION_TILT = EARTH_AXIAL_TILT + THREE.MathUtils.degToRad(18);
const CONSTELLATION_TILT_QUATERNION = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(0, 0, 1),
  -CONSTELLATION_TILT
);
const CONSTELLATION_ORBIT_AXIS = new THREE.Vector3(0, 1, 0)
  .applyQuaternion(CONSTELLATION_TILT_QUATERNION)
  .normalize();
const SATELLITE_DIRECTIONS = [
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  ...Array.from({ length: 5 }, (_, index) => {
    const angle = (index * Math.PI * 2) / 5;
    return new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  }),
].map((direction) => direction.applyQuaternion(CONSTELLATION_TILT_QUATERNION));
const MAX_SATELLITE_BOUNCES = 5;
const MIN_LASER_CHANNELS = 3;
const MAX_LASER_CHANNELS = 7;
const MISS_LASER_DISTANCE = 75;
const MISS_LASER_DURATION = 1.8;
const SATELLITE_LINK_COUNT = 3;
const SURFACE_LINK_OFFSET = 1.003;
const EARTH_CAMERA_DISTANCE = 18.5;
const SATELLITE_CAMERA_DISTANCE = 0.9;
const SATELLITE_MODEL_PIVOT_OFFSET = new THREE.Vector3(.067, .098, 0.017);
const SATELLITE_BEACON_POSITION = new THREE.Vector3(0, -.008, 0);
const SATELLITE_BEACON_LIGHT_INTENSITY = .3;
const SATELLITE_MODEL_ROTATION = new THREE.Euler(
  THREE.MathUtils.degToRad(0),
  THREE.MathUtils.degToRad(90),
  THREE.MathUtils.degToRad(-90)
);

function createDot(radius = 0.075) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 20),
    new THREE.MeshBasicMaterial({ color: CYAN, toneMapped: false })
  );
}

function getOrbitPosition(target, earthPosition, satelliteState, elapsed) {
  const constellationPhase = elapsed * CONSTELLATION_ORBIT_SPEED;

  return target
    .copy(satelliteState.direction)
    .applyAxisAngle(CONSTELLATION_ORBIT_AXIS, constellationPhase)
    .multiplyScalar(SATELLITE_ORBIT_RADIUS)
    .add(earthPosition);
}

function createSatelliteLinks() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(SATELLITE_LINK_COUNT * 2 * 3, 3)
  );
  const links = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      toneMapped: false,
    })
  );
  links.frustumCulled = false;
  links.renderOrder = 2;
  return links;
}

function updateSatelliteLinks(links, earth, satellite) {
  const satelliteLocal = earth.worldToLocal(
    satellite.getWorldPosition(new THREE.Vector3())
  );
  const visibleCells = earth.userData.cells
    .filter((cell) => {
      return cell.position.dot(satelliteLocal) > cell.position.lengthSq();
    })
    .sort(
      (first, second) =>
        first.position.distanceToSquared(satelliteLocal) -
        second.position.distanceToSquared(satelliteLocal)
    )
    .slice(0, SATELLITE_LINK_COUNT);

  const positions = links.geometry.attributes.position;
  visibleCells.forEach((cell, index) => {
    const vertex = cell.position;
    const offset = index * 2;
    positions.setXYZ(
      offset,
      satelliteLocal.x,
      satelliteLocal.y,
      satelliteLocal.z
    );
    positions.setXYZ(
      offset + 1,
      vertex.x * SURFACE_LINK_OFFSET,
      vertex.y * SURFACE_LINK_OFFSET,
      vertex.z * SURFACE_LINK_OFFSET
    );
  });

  positions.needsUpdate = true;
  return visibleCells;
}

function createVertexHighlight() {
  const highlight = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 6 }, () => new THREE.Vector3())
    ),
    new THREE.LineBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );
  highlight.scale.setScalar(1.006);
  highlight.renderOrder = 4;
  return highlight;
}

function createVertexFlash() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(new Float32Array(6 * 3 * 3), 3)
  );

  const materials = Array.from({ length: 6 }, () =>
    new THREE.MeshBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );

  for (let index = 0; index < 6; index += 1) {
    geometry.addGroup(index * 3, 3, index);
  }

  const flash = new THREE.Mesh(geometry, materials);
  flash.scale.setScalar(1.004);
  flash.renderOrder = 3;
  flash.visible = false;
  return flash;
}

function setHighlightCell(highlight, cell) {
  const positions = highlight.geometry.attributes.position;
  cell.ring.forEach((vertex, index) => {
    positions.setXYZ(index, vertex.x, vertex.y, vertex.z);
  });
  positions.needsUpdate = true;
  highlight.geometry.computeBoundingSphere();
}

function setFlashCell(flash, cell) {
  const positions = flash.geometry.attributes.position;

  for (let index = 0; index < 6; index += 1) {
    const offset = index * 3;
    const first = cell.ring[index];
    const second = cell.ring[(index + 1) % 6];
    positions.setXYZ(offset, cell.position.x, cell.position.y, cell.position.z);
    positions.setXYZ(offset + 1, first.x, first.y, first.z);
    positions.setXYZ(offset + 2, second.x, second.y, second.z);
  }

  positions.needsUpdate = true;
  flash.geometry.computeVertexNormals();
  flash.geometry.computeBoundingSphere();
}

function updateHighlight(highlight, age, maxOpacity = 1) {
  const duration = 0.48;
  const intensity = age >= 0 && age < duration
    ? Math.sin((age / duration) * Math.PI) * maxOpacity
    : 0;
  highlight.material.opacity = intensity;
  highlight.visible = intensity > 0;
}

function updateVertexFlash(flash, age) {
  const stagger = 0.055;
  const flashDuration = 0.17;
  let isVisible = false;

  flash.material.forEach((material, index) => {
    const triangleAge = age - index * stagger;
    const intensity = triangleAge >= 0 && triangleAge < flashDuration
      ? Math.sin((triangleAge / flashDuration) * Math.PI) * 0.58
      : 0;
    material.opacity = intensity;
    isVisible ||= intensity > 0;
  });

  flash.visible = isVisible;
}

export function createSatelliteScene(mount, onTelemetry, onMessage) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  let stars = null;
  let messageIndex = Math.floor(Math.random() * GHOST_MESSAGES.length);

  const camera = new THREE.PerspectiveCamera(
    38,
    mount.clientWidth / mount.clientHeight,
    0.1,
    SUN_DISTANCE * 2
  );
  camera.position.set(0, 1.2, 11);
  camera.lookAt(0, -0.6, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  mount.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 0;
  controls.maxDistance = Infinity;
  controls.target.set(0, -0.6, 0);
  controls.update();

  const schematicLight = new THREE.HemisphereLight(0x2d7180, 0x000000, 1.6);
  scene.add(schematicLight);
  const keyLight = new THREE.DirectionalLight(CYAN, 2.4);
  keyLight.position.set(5, 6, 8);
  scene.add(keyLight);

  const earth = createEarth();
  scene.add(earth);
  const schematicOverlays = new THREE.Group();
  earth.add(schematicOverlays);
  const earthHitTarget = new THREE.Mesh(
    new THREE.SphereGeometry(3.25, 32, 32),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    })
  );
  earthHitTarget.userData.focusObject = earth;
  earth.add(earthHitTarget);
  camera.position.set(
    earth.position.x + EARTH_CAMERA_DISTANCE,
    earth.position.y,
    earth.position.z
  );
  camera.lookAt(earth.position);
  controls.target.copy(earth.position);
  controls.update();
  const stepHighlights = Array.from(
    { length: SATELLITE_LINK_COUNT },
    createVertexHighlight
  );
  schematicOverlays.add(...stepHighlights);

  const satellites = Array.from({ length: SATELLITE_COUNT }, (_, index) => {
    const node = new THREE.Group();
    const marker = createDot(0.04);
    const hitTarget = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 16, 16),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      })
    );
    hitTarget.userData.focusObject = node;
    node.add(marker, hitTarget);
    return {
      direction: SATELLITE_DIRECTIONS[index],
      dot: node,
      marker,
      hitTarget,
      model: null,
      beacon: null,
      beaconLight: null,
      links: createSatelliteLinks(),
      linkedVertices: new Set(),
    };
  });

  const sun = createSun(earth.position);
  const sunLight = new THREE.DirectionalLight(0xfff2d6, 4.2);
  sunLight.position
    .subVectors(sun.position, earth.position)
    .normalize()
    .multiplyScalar(30)
    .add(earth.position);
  sunLight.target = earth;
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -8;
  sunLight.shadow.camera.right = 8;
  sunLight.shadow.camera.top = 8;
  sunLight.shadow.camera.bottom = -8;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 60;
  sunLight.shadow.bias = -0.0002;
  sunLight.visible = false;
  scene.add(sunLight);

  const moon = createMoon();
  scene.add(sun, moon);
  satellites.forEach(({ dot, links }) => {
    scene.add(dot);
    schematicOverlays.add(links);
  });

  let renderedStyle = false;
  let modelLoadStarted = false;

  function ensureRenderedAssets() {
    if (!stars) {
      stars = createStarField();
      scene.add(stars);
    }
    stars.visible = renderedStyle;
    if (modelLoadStarted) return;
    modelLoadStarted = true;

    new GLTFLoader().load(
      "/models/satellite.glb",
      (gltf) => {
        satellites.forEach((satelliteState) => {
          const model = gltf.scene.clone(true);
          const modelPivot = new THREE.Group();
          model.traverse((object) => {
            if (!object.isMesh) return;
            object.castShadow = true;
            object.receiveShadow = true;
          });
          const bounds = new THREE.Box3().setFromObject(model);
          const center = bounds.getCenter(new THREE.Vector3());
          const size = bounds.getSize(new THREE.Vector3());
          const largestDimension = Math.max(size.x, size.y, size.z);
          if (Number.isFinite(largestDimension) && largestDimension > 0) {
            const modelScale = 0.34 / largestDimension;
            model.scale.setScalar(modelScale);
            model.position.copy(center).multiplyScalar(-modelScale);
          }
          model.position.add(SATELLITE_MODEL_PIVOT_OFFSET);
          modelPivot.rotation.copy(SATELLITE_MODEL_ROTATION);
          modelPivot.add(model);
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.01, 16, 16),
            new THREE.MeshBasicMaterial({
              color: 0xff1808,
              transparent: true,
              toneMapped: false,
            })
          );
          beacon.position.copy(SATELLITE_BEACON_POSITION);
          const beaconLight = new THREE.PointLight(0xff1808, 0, 0.15, 2);
          beaconLight.position.copy(SATELLITE_BEACON_POSITION);
          beaconLight.castShadow = true;
          beaconLight.shadow.mapSize.set(256, 256);
          beaconLight.shadow.camera.near = 0.005;
          beaconLight.shadow.camera.far = 0.35;
          beaconLight.shadow.bias = -0.0005;
          modelPivot.add(beacon, beaconLight);
          modelPivot.visible = renderedStyle;
          satelliteState.marker.visible = !renderedStyle;
          satelliteState.model = modelPivot;
          satelliteState.beacon = beacon;
          satelliteState.beaconLight = beaconLight;
          satelliteState.dot.add(modelPivot);
        });
      },
      undefined,
      () => {
        modelLoadStarted = false;
      }
    );
  }

  function setStyle(style) {
    renderedStyle = style === "rendered";
    if (renderedStyle) ensureRenderedAssets();
    schematicLight.visible = !renderedStyle;
    keyLight.visible = !renderedStyle;
    sunLight.visible = renderedStyle;
    schematicOverlays.visible = !renderedStyle;
    earth.userData.facets.visible = !renderedStyle;
    earth.userData.rendered.visible = renderedStyle;
    moon.material = renderedStyle
      ? moon.userData.renderedMaterial
      : moon.userData.schematicMaterial;
    sun.material = renderedStyle
      ? sun.userData.renderedMaterial
      : sun.userData.schematicMaterial;
    sun.userData.glow.visible = renderedStyle;
    if (stars) stars.visible = renderedStyle;
    satellites.forEach((satelliteState) => {
      satelliteState.marker.visible = !renderedStyle;
      if (satelliteState.model) satelliteState.model.visible = renderedStyle;
    });
  }

  const laserChannelCount = THREE.MathUtils.randInt(
    MIN_LASER_CHANNELS,
    MAX_LASER_CHANNELS
  );
  const laserChannels = Array.from({ length: laserChannelCount }, (_, index) => {
    const channel = {
      uplink: createLaserBeam(),
      relayBeams: Array.from(
        { length: MAX_SATELLITE_BOUNCES },
        createLaserBeam
      ),
      sourceHighlight: createVertexHighlight(),
      targetHighlight: createVertexHighlight(),
      sourceFlash: createVertexFlash(),
      targetFlash: createVertexFlash(),
      nextPulseAt: 0.35 + index * 0.16,
      pulseStartedAt: -10,
      missesSatellite: false,
      textEmitted: false,
      relayMessagesEmitted: new Set(),
      activeSatellite: satellites[index % satellites.length],
      relayRoute: [],
      earthCellA: earth.userData.cells[index],
      earthCellB: earth.userData.cells[index + 1],
      missOffset: new THREE.Vector3(),
    };
    scene.add(channel.uplink, ...channel.relayBeams);
    schematicOverlays.add(
      channel.sourceFlash,
      channel.targetFlash,
      channel.sourceHighlight,
      channel.targetHighlight
    );
    return channel;
  });

  const clock = new THREE.Clock();
  let frameId;
  let successfulConnections = 0;
  let failedConnections = 0;
  let lastTelemetryAt = -Infinity;
  let frameSampleStartedAt = 0;
  let sampledFrames = 0;
  let sampledFps = 0;
  const earthPointA = new THREE.Vector3();
  const satellitePoint = new THREE.Vector3();
  const relayStart = new THREE.Vector3();
  const relayEnd = new THREE.Vector3();
  const uplinkTarget = new THREE.Vector3();
  const missDirection = new THREE.Vector3();
  const lastStepFlashAt = new Map();
  let focusedObject = earth;
  let focusedDistance = EARTH_CAMERA_DISTANCE;
  let focusTransitioning = false;
  let focusTransitionEndsAt = 0;
  const focusedPosition = new THREE.Vector3();
  const focusDelta = new THREE.Vector3();
  const cameraOffset = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pointerDown = new THREE.Vector2();
  const focusTargets = [
    earthHitTarget,
    ...satellites.map((satelliteState) => satelliteState.hitTarget),
  ];

  function handlePointerDown(event) {
    pointerDown.set(event.clientX, event.clientY);
  }

  function handlePointerUp(event) {
    const movement = Math.hypot(
      event.clientX - pointerDown.x,
      event.clientY - pointerDown.y
    );
    if (movement > 5) return;

    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1
    );
    raycaster.setFromCamera(pointer, camera);
    const [intersection] = raycaster.intersectObjects(focusTargets, false);
    if (!intersection) return;

    focusedObject = intersection.object.userData.focusObject;
    focusedDistance = focusedObject === earth
      ? EARTH_CAMERA_DISTANCE
      : SATELLITE_CAMERA_DISTANCE;
    focusTransitioning = true;
    focusTransitionEndsAt = clock.elapsedTime + 0.9;
  }

  function handleWheel() {
    focusTransitioning = false;
  }

  renderer.domElement.addEventListener("pointerdown", handlePointerDown);
  renderer.domElement.addEventListener("pointerup", handlePointerUp);
  renderer.domElement.addEventListener("wheel", handleWheel, { passive: true });

  function flashNewLinkedVertices(satelliteState, cells, elapsed) {
    const nextLinkedVertices = new Set(cells.map((cell) => cell.position));

    if (satelliteState.linkedVertices.size > 0) {
      cells.forEach((cell) => {
        if (satelliteState.linkedVertices.has(cell.position)) return;
        const lastFlashAt = lastStepFlashAt.get(cell.position) ?? -Infinity;
        if (elapsed - lastFlashAt < 0.7) return;

        const highlight = stepHighlights.reduce((oldest, candidate) =>
          (candidate.userData.startedAt ?? -Infinity) <
          (oldest.userData.startedAt ?? -Infinity)
            ? candidate
            : oldest
        );
        setHighlightCell(highlight, cell);
        highlight.userData.startedAt = elapsed;
        lastStepFlashAt.set(cell.position, elapsed);
      });
    }

    satelliteState.linkedVertices = nextLinkedVertices;
  }

  function chooseLaserVertices(channel) {
    earth.updateWorldMatrix(true, false);
    channel.activeSatellite =
      satellites[Math.floor(Math.random() * satellites.length)];
    channel.activeSatellite.dot.updateWorldMatrix(true, false);

    const getVisibleCells = (satelliteState) => {
      const satelliteLocal = earth.worldToLocal(
        satelliteState.dot.getWorldPosition(new THREE.Vector3())
      );
      return earth.userData.cells.filter(
        (cell) =>
          cell.position.dot(satelliteLocal) > cell.position.lengthSq()
      );
    };
    const cells = getVisibleCells(channel.activeSatellite);
    const firstIndex = Math.floor(Math.random() * cells.length);

    channel.earthCellA = cells[firstIndex];
    channel.missesSatellite = Math.random() < 0.25;
    channel.textEmitted = false;
    channel.relayMessagesEmitted.clear();
    if (channel.missesSatellite) {
      failedConnections += 1;
    } else {
      successfulConnections += 1;
    }
    channel.relayRoute = [];

    if (!channel.missesSatellite) {
      let currentSatellite = channel.activeSatellite;
      for (let bounce = 0; bounce < MAX_SATELLITE_BOUNCES; bounce += 1) {
        const mustReturnToEarth = bounce === MAX_SATELLITE_BOUNCES - 1;
        if (mustReturnToEarth || Math.random() < 0.5) {
          const destinationCells = getVisibleCells(currentSatellite);
          channel.earthCellB =
            destinationCells[Math.floor(Math.random() * destinationCells.length)];
          channel.relayRoute.push({
            from: currentSatellite,
            earthCell: channel.earthCellB,
          });
          break;
        }

        const candidates = satellites.filter(
          (candidate) => candidate !== currentSatellite
        );
        const nextSatellite =
          candidates[Math.floor(Math.random() * candidates.length)];
        channel.relayRoute.push({ from: currentSatellite, to: nextSatellite });
        currentSatellite = nextSatellite;
      }
    }
    channel.missOffset.set(
      (Math.random() < 0.5 ? -1 : 1) * THREE.MathUtils.randFloat(0.28, 0.48),
      THREE.MathUtils.randFloat(-0.18, 0.22),
      0
    );
    setHighlightCell(channel.sourceHighlight, channel.earthCellA);
    if (!channel.missesSatellite) {
      setHighlightCell(channel.targetHighlight, channel.earthCellB);
    }
    setFlashCell(channel.sourceFlash, channel.earthCellA);
    if (!channel.missesSatellite) {
      setFlashCell(channel.targetFlash, channel.earthCellB);
    }
    return channel.relayRoute.length;
  }

  function logSatelliteHit(satelliteState, elapsed) {
    const satellite = satellites.indexOf(satelliteState) + 1;
    const acceptsMessage =
      focusedObject === earth || focusedObject === satelliteState.dot;
    if (!acceptsMessage) return;

    const message = GHOST_MESSAGES[messageIndex];
    messageIndex = (messageIndex + 1) % GHOST_MESSAGES.length;
    onMessage?.({ ...message, receivedAt: elapsed, satellite });
  }

  function animate() {
    frameId = requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.1);
    const elapsed = clock.elapsedTime;
    sampledFrames += 1;
    if (elapsed - frameSampleStartedAt >= 0.5) {
      sampledFps = sampledFrames / (elapsed - frameSampleStartedAt);
      sampledFrames = 0;
      frameSampleStartedAt = elapsed;
    }

    updateEarthRotation(earth, delta);
    earth.userData.cloudLayer.rotation.y += delta * 0.014;

    earth.updateWorldMatrix(true, false);
    satellites.forEach((satelliteState, index) => {
      getOrbitPosition(
        satelliteState.dot.position,
        earth.position,
        satelliteState,
        elapsed
      );
      satelliteState.dot.lookAt(earth.position);
      if (satelliteState.beacon) {
        const blink = 0.5 + 0.5 * Math.sin(elapsed * 6.5 + index * 0.38);
        satelliteState.beacon.material.opacity = 0.18 + blink * 0.82;
        satelliteState.beaconLight.intensity =
          blink * SATELLITE_BEACON_LIGHT_INTENSITY;
      }
      satelliteState.dot.updateWorldMatrix(true, false);
      const connectedCells = updateSatelliteLinks(
        satelliteState.links,
        earth,
        satelliteState.dot
      );
      flashNewLinkedVertices(satelliteState, connectedCells, elapsed);
    });
    stepHighlights.forEach((highlight) =>
      updateHighlight(
        highlight,
        elapsed - (highlight.userData.startedAt ?? -10),
        0.55
      )
    );

    updateMoonOrbit(moon, earth, elapsed, delta);

    laserChannels.forEach((channel) => {
      if (elapsed >= channel.nextPulseAt) {
        channel.pulseStartedAt = elapsed;
        const relayCount = chooseLaserVertices(channel);
        channel.nextPulseAt =
          elapsed + Math.max(
            channel.missesSatellite ? MISS_LASER_DURATION + 0.35 : 0.7,
            relayCount * 0.62 + 0.52
          );
      }

      earthPointA.copy(channel.earthCellA.position);
      earth.localToWorld(earthPointA);
      channel.activeSatellite.dot.getWorldPosition(satellitePoint);

      uplinkTarget.copy(satellitePoint);
      if (channel.missesSatellite) {
        uplinkTarget.add(channel.missOffset);
        missDirection.subVectors(uplinkTarget, earthPointA).normalize();
        uplinkTarget.addScaledVector(missDirection, MISS_LASER_DISTANCE);
      }

      const pulseAge = elapsed - channel.pulseStartedAt;
      if (channel.missesSatellite) {
        updateLaserPulse(
          channel.uplink,
          earthPointA,
          uplinkTarget,
          pulseAge,
          MISS_LASER_DURATION,
          0.045
        );
      } else {
        updateLaserPulse(
          channel.uplink,
          earthPointA,
          uplinkTarget,
          pulseAge,
          0.55,
          0.16
        );
      }
      if (
        !channel.missesSatellite &&
        !channel.textEmitted &&
        pulseAge >= 0.55
      ) {
        logSatelliteHit(channel.activeSatellite, elapsed);
        channel.textEmitted = true;
      }
      channel.relayBeams.forEach((beam, index) => {
        const hop = channel.relayRoute[index];
        if (channel.missesSatellite || !hop) {
          beam.visible = false;
          return;
        }

        hop.from.dot.getWorldPosition(relayStart);
        if (hop.to) {
          hop.to.dot.getWorldPosition(relayEnd);
        } else {
          relayEnd.copy(hop.earthCell.position);
          earth.localToWorld(relayEnd);
        }
        updateLaserPulse(
          beam,
          relayStart,
          relayEnd,
          pulseAge - (index + 1) * 0.62,
          0.55,
          0.16
        );
        const relayArrivalAt = (index + 1) * 0.62 + 0.55;
        if (
          hop.to &&
          pulseAge >= relayArrivalAt &&
          !channel.relayMessagesEmitted.has(index)
        ) {
          logSatelliteHit(hop.to, elapsed);
          channel.relayMessagesEmitted.add(index);
        }
      });
      const earthReturnAge =
        pulseAge - channel.relayRoute.length * 0.62 - 0.55;
      updateHighlight(channel.sourceHighlight, pulseAge);
      updateHighlight(
        channel.targetHighlight,
        channel.missesSatellite ? -1 : earthReturnAge
      );
      updateVertexFlash(channel.sourceFlash, pulseAge);
      updateVertexFlash(
        channel.targetFlash,
        channel.missesSatellite ? -1 : earthReturnAge
      );
    });

    focusedObject.getWorldPosition(focusedPosition);
    if (focusTransitioning && elapsed >= focusTransitionEndsAt) {
      focusTransitioning = false;
    }
    if (focusTransitioning) {
      const focusEase = 1 - Math.exp(-delta * 4.5);
      focusDelta
        .subVectors(focusedPosition, controls.target)
        .multiplyScalar(focusEase);
      controls.target.add(focusDelta);
      camera.position.add(focusDelta);

      cameraOffset.subVectors(camera.position, controls.target);
      const currentDistance = cameraOffset.length();
      if (currentDistance > 0) {
        cameraOffset.setLength(
          THREE.MathUtils.lerp(currentDistance, focusedDistance, focusEase)
        );
        camera.position.copy(controls.target).add(cameraOffset);
      }

    } else {
      const trackingEase = 1 - Math.exp(-delta * 4.5);
      focusDelta
        .subVectors(focusedPosition, controls.target)
        .multiplyScalar(trackingEase);
      controls.target.add(focusDelta);
      camera.position.add(focusDelta);
    }

    controls.update();

    if (onTelemetry && elapsed - lastTelemetryAt >= 0.125) {
      lastTelemetryAt = elapsed;
      const activeChannels = laserChannels.filter((channel) =>
        channel.uplink.visible || channel.relayBeams.some((beam) => beam.visible)
      );
      const totalConnections = successfulConnections + failedConnections;
      const focusIndex = satellites.findIndex(
        (satelliteState) => satelliteState.dot === focusedObject
      );
      const worldSpinAxis = earth.userData.spinAxis
        .clone()
        .applyQuaternion(earth.userData.tiltQuaternion)
        .normalize();

      onTelemetry({
        uptime: elapsed,
        fps: sampledFps,
        style: renderedStyle ? "rendered" : "schematic",
        satellites: SATELLITE_COUNT,
        surfaceLinks: satellites.reduce(
          (total, satelliteState) => total + satelliteState.linkedVertices.size,
          0
        ),
        laserChannels: laserChannelCount,
        activeChannels: activeChannels.length,
        activeRelayHops: activeChannels.reduce(
          (total, channel) => total + channel.relayBeams.filter((beam) => beam.visible).length,
          0
        ),
        successfulConnections,
        failedConnections,
        successRate: totalConnections
          ? (successfulConnections / totalConnections) * 100
          : 100,
        earthRotation: THREE.MathUtils.radToDeg(earth.userData.spinAngle) % 360,
        axialTilt: THREE.MathUtils.radToDeg(EARTH_AXIAL_TILT),
        rotationAxis: worldSpinAxis.toArray(),
        orbitPhase: THREE.MathUtils.radToDeg(
          (elapsed * CONSTELLATION_ORBIT_SPEED) % (Math.PI * 2)
        ),
        orbitRadius: SATELLITE_ORBIT_RADIUS,
        orbitSpeed: CONSTELLATION_ORBIT_SPEED,
        maxRelayHops: MAX_SATELLITE_BOUNCES,
        cameraDistance: camera.position.distanceTo(controls.target),
        focus: focusIndex >= 0 ? `SAT-${String(focusIndex + 1).padStart(2, "0")}` : "EARTH",
      });
    }
    renderer.render(scene, camera);
  }

  animate();

  function handleResize() {
    const width = mount.clientWidth;
    const height = mount.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }

  window.addEventListener("resize", handleResize);

  function dispose() {
    cancelAnimationFrame(frameId);
    window.removeEventListener("resize", handleResize);
    renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
    renderer.domElement.removeEventListener("pointerup", handlePointerUp);
    renderer.domElement.removeEventListener("wheel", handleWheel);
    controls.dispose();
    scene.traverse((object) => {
      object.geometry?.dispose();
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      materials.filter(Boolean).forEach(disposeMaterial);
    });
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { dispose, setStyle };
}
