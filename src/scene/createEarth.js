import * as THREE from "three";

export const EARTH_RADIUS = 3.25;
export const EARTH_AXIAL_TILT = THREE.MathUtils.degToRad(23.44);

export function updateEarthRotation(earth, delta) {
  earth.userData.spinAngle += delta * 0.085;
  earth.quaternion
    .copy(earth.userData.tiltQuaternion)
    .multiply(
      earth.userData.spinQuaternion.setFromAxisAngle(
        earth.userData.spinAxis,
        earth.userData.spinAngle
      )
    );
}

function vertexKey(vertex) {
  return `${vertex.x.toFixed(4)},${vertex.y.toFixed(4)},${vertex.z.toFixed(4)}`;
}

function sortRing(center, neighbors) {
  const normal = center.clone().normalize();
  const reference = Math.abs(normal.y) < 0.9
    ? new THREE.Vector3(0, 1, 0)
    : new THREE.Vector3(1, 0, 0);
  const tangent = new THREE.Vector3().crossVectors(reference, normal).normalize();
  const bitangent = new THREE.Vector3().crossVectors(normal, tangent).normalize();

  return neighbors.sort((first, second) => {
    const firstOffset = first.clone().sub(center);
    const secondOffset = second.clone().sub(center);
    const firstAngle = Math.atan2(
      firstOffset.dot(bitangent),
      firstOffset.dot(tangent)
    );
    const secondAngle = Math.atan2(
      secondOffset.dot(bitangent),
      secondOffset.dot(tangent)
    );
    return firstAngle - secondAngle;
  });
}

export function createEarth() {
  const earth = new THREE.Group();
  const geometry = new THREE.IcosahedronGeometry(EARTH_RADIUS, 3);
  const positionAttribute = geometry.getAttribute("position");
  const uniqueVertices = new Map();
  const adjacency = new Map();

  for (let index = 0; index < positionAttribute.count; index += 1) {
    const vertex = new THREE.Vector3().fromBufferAttribute(
      positionAttribute,
      index
    );
    const key = vertexKey(vertex);
    uniqueVertices.set(key, vertex);
    if (!adjacency.has(key)) adjacency.set(key, new Set());
  }

  for (let index = 0; index < positionAttribute.count; index += 3) {
    const triangle = [0, 1, 2].map((offset) =>
      new THREE.Vector3().fromBufferAttribute(positionAttribute, index + offset)
    );

    for (let corner = 0; corner < 3; corner += 1) {
      const centerKey = vertexKey(triangle[corner]);
      adjacency.get(centerKey).add(vertexKey(triangle[(corner + 1) % 3]));
      adjacency.get(centerKey).add(vertexKey(triangle[(corner + 2) % 3]));
    }
  }

  const cells = Array.from(uniqueVertices.entries())
    .map(([key, position]) => ({
      position,
      ring: sortRing(
        position,
        Array.from(adjacency.get(key), (neighborKey) =>
          uniqueVertices.get(neighborKey)
        )
      ),
    }))
    .filter((cell) => cell.ring.length === 6);

  const facets = new THREE.LineSegments(
    new THREE.WireframeGeometry(geometry),
    new THREE.LineBasicMaterial({
      color: 0x04dbe9,
      transparent: true,
      opacity: 0.24,
    })
  );
  geometry.dispose();

  const loader = new THREE.TextureLoader();
  const day = loader.load("/images/2k_earth_daymap.jpg");
  const night = loader.load("/images/2k_earth_nightmap.jpg");
  const clouds = loader.load("/images/2k_earth_clouds.jpg");
  const specular = loader.load("/images/2k_earth_specular_map.png");
  day.colorSpace = THREE.SRGBColorSpace;
  night.colorSpace = THREE.SRGBColorSpace;
  clouds.colorSpace = THREE.SRGBColorSpace;

  const rendered = new THREE.Group();
  const cloudLayer = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS + 0.025, 96, 96),
    new THREE.MeshPhongMaterial({
      map: clouds,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  rendered.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_RADIUS, 96, 96),
      new THREE.MeshPhongMaterial({
        map: day,
        specularMap: specular,
        specular: new THREE.Color(0x4d5966),
        shininess: 22,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: night,
        emissiveIntensity: 0.72,
      })
    ),
    cloudLayer
  );
  rendered.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
  rendered.visible = false;

  earth.add(facets, rendered);
  earth.position.set(0, -3.55, -1.8);
  const tiltQuaternion = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    -EARTH_AXIAL_TILT
  );
  const spinQuaternion = new THREE.Quaternion();
  earth.userData = {
    facets,
    rendered,
    cloudLayer,
    cells,
    vertices: Array.from(uniqueVertices.values()),
    spinAngle: THREE.MathUtils.degToRad(-33),
    tiltQuaternion,
    spinQuaternion,
    spinAxis: new THREE.Vector3(0, 1, 0),
  };
  updateEarthRotation(earth, 0);

  return earth;
}
