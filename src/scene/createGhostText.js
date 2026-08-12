import * as THREE from "three";
import { GHOST_MESSAGES } from "../content/ghostMessages.js";

const TEXTURE_WIDTH = 1024;
const MAX_LINE_WIDTH = 900;
const HORIZONTAL_PADDING = 62;
const VERTICAL_PADDING = 18;
const FONT_SIZE = 11;
const LINE_HEIGHT = 12;
const HEADING_HEIGHT = 16;
const LIFETIME = 3.6;
const FADE_IN_DURATION = 0.15;
const FADE_OUT_DURATION = 0.15;
const SUPERSEDED_FADE_DURATION = 0.15;

function wrapText(context, text) {
  const words = text.split(" ");
  const lines = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;

    if (
      context.measureText(candidate).width > MAX_LINE_WIDTH &&
      line
    ) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }

  if (line) lines.push(line);
  return lines;
}

function createTextTexture(message) {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_WIDTH;
  const context = canvas.getContext("2d");
  context.font =
    `400 ${FONT_SIZE}px "SFMono-Regular", Consolas, "Liberation Mono", monospace`;
  const lines = wrapText(context, message.body);
  canvas.height =
    VERTICAL_PADDING * 2 + HEADING_HEIGHT + lines.length * LINE_HEIGHT;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.textBaseline = "top";

  context.fillStyle = "rgba(137, 218, 238, 0.78)";
  context.font =
    `600 ${FONT_SIZE}px "SFMono-Regular", Consolas, "Liberation Mono", monospace`;
  context.fillText(
    message.recipient.toUpperCase(),
    HORIZONTAL_PADDING,
    VERTICAL_PADDING
  );

  context.fillStyle = "rgba(231, 242, 248, 0.94)";
  context.font =
    `400 ${FONT_SIZE}px "SFMono-Regular", Consolas, "Liberation Mono", monospace`;
  for (let index = 0; index < lines.length; index += 1) {
    context.fillText(
      lines[index],
      HORIZONTAL_PADDING,
      VERTICAL_PADDING + HEADING_HEIGHT + index * LINE_HEIGHT
    );
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return { texture, aspect: canvas.height / canvas.width };
}

function createGhost(message, position, startedAt) {
  const { texture, aspect } = createTextTexture(message);
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);

  sprite.position.copy(position);
  sprite.position.y -= 0.2;
  sprite.position.z += 0.08;
  sprite.scale.set(1.15, 1.15 * aspect, 1);
  sprite.renderOrder = 20;
  sprite.userData.startedAt = startedAt;
  sprite.userData.supersededAt = null;
  sprite.userData.supersededOpacity = 0;

  return sprite;
}

function fadeOpacity(age) {
  if (age < FADE_IN_DURATION) {
    return age / FADE_IN_DURATION;
  }

  const fadeOutStartedAt = LIFETIME - FADE_OUT_DURATION;
  if (age > fadeOutStartedAt) {
    return Math.max(
      0,
      1 - (age - fadeOutStartedAt) / FADE_OUT_DURATION
    );
  }

  return 1;
}

export function createGhostTextSystem(scene) {
  const ghosts = [];
  let passageIndex = Math.floor(
    Math.random() * GHOST_MESSAGES.length
  );

  function spawn(position, elapsed) {
    for (const ghost of ghosts) {
      if (ghost.userData.supersededAt === null) {
        ghost.userData.supersededAt = elapsed;
        ghost.userData.supersededOpacity =
          ghost.material.opacity;
      }
    }

    const message = GHOST_MESSAGES[passageIndex];
    passageIndex =
      (passageIndex + 1) % GHOST_MESSAGES.length;

    const ghost = createGhost(message, position, elapsed);
    ghosts.push(ghost);
    scene.add(ghost);
    return message;
  }

  function update(elapsed) {
    for (let index = ghosts.length - 1; index >= 0; index -= 1) {
      const ghost = ghosts[index];
      const age = elapsed - ghost.userData.startedAt;
      const supersededAt = ghost.userData.supersededAt;

      if (supersededAt !== null) {
        const supersededAge = elapsed - supersededAt;

        if (supersededAge >= SUPERSEDED_FADE_DURATION) {
          scene.remove(ghost);
          ghost.material.map.dispose();
          ghost.material.dispose();
          ghosts.splice(index, 1);
          continue;
        }

        ghost.material.opacity =
          ghost.userData.supersededOpacity *
          (1 - supersededAge / SUPERSEDED_FADE_DURATION);
        continue;
      }

      if (age >= LIFETIME) {
        scene.remove(ghost);
        ghost.material.map.dispose();
        ghost.material.dispose();
        ghosts.splice(index, 1);
        continue;
      }

      ghost.material.opacity = fadeOpacity(age) * 0.72;
      ghost.position.y += 0.00015;
    }
  }

  return { spawn, update };
}
