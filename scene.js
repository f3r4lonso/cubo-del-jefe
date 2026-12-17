import * as THREE from './lib/three.module.min.js';

const TURN_MS = 340;
const SHORT_TURN_MS = 240;
const DRAG_PX = 8;
const VIEW_SPEED = 0.009;
// Orden de solved(): +X, -X, +Y, -Y, +Z, -Z.
const COLORS = [0xf51b38, 0xff7310, 0xfafcff, 0xffda08, 0x00c778, 0x166aff];
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const HALF = 0.49;
const BEVEL = 0.075;
const BOUNDS = new THREE.Box3(
  new THREE.Vector3(-1.5, -1.5, -1.5),
  new THREE.Vector3(1.5, 1.5, 1.5),
);

function pieceGeometry() {
  // Proyecta los vértices del borde sobre un núcleo de aristas redondeadas.
  const box = new THREE.BoxGeometry(5, 5, 5, 5, 5, 5);
  const { position, normal } = box.attributes;
  const core = HALF - BEVEL;
  for (let i = 0; i < position.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(position, i);
    for (const axis of ['x', 'y', 'z']) {
      const value = point[axis];
      point[axis] = Math.sign(value) * (core + ((Math.abs(value) - 0.5) * BEVEL) / 2);
    }
    const center = point.clone().clampScalar(-core, core);
    const outward = point.sub(center).normalize();
    center.addScaledVector(outward, BEVEL);
    position.setXYZ(i, center.x, center.y, center.z);
    normal.setXYZ(i, outward.x, outward.y, outward.z);
  }
  return box;
}

function stickerGeometry() {
  const shape = new THREE.Shape();
  const side = 0.428;
  const corner = 0.32;
  shape.moveTo(-corner, -side);
  shape.lineTo(corner, -side);
  shape.quadraticCurveTo(side, -side, side, -corner);
  shape.lineTo(side, corner);
  shape.quadraticCurveTo(side, side, corner, side);
  shape.lineTo(-corner, side);
  shape.quadraticCurveTo(-side, side, -side, corner);
  shape.lineTo(-side, -corner);
  shape.quadraticCurveTo(-side, -side, -corner, -side);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.006,
    bevelSize: 0.009,
    bevelThickness: 0.009,
    bevelSegments: 2,
    curveSegments: 5,
  });
}

// La velocidad tangencial de un giro positivo es eje × normal.
function moveForDrag(point, delta, project) {
  const distances = point.toArray().map(Math.abs);
  const face = distances.indexOf(Math.max(...distances));
  const normal = AXES[face].clone().multiplyScalar(Math.sign(point.getComponent(face)));
  const origin = project(point);
  let best = 0;
  let move;
  AXES.forEach((unit, axis) => {
    if (axis === face) return;
    const tangent = unit.clone().cross(normal);
    const direction = project(tangent.add(point)).sub(origin).normalize();
    const score = direction.dot(delta);
    if (Math.abs(score) <= best) return;
    best = Math.abs(score);
    const layer = THREE.MathUtils.clamp(Math.round(point.getComponent(axis)), -1, 1) || 0;
    move = { axis, layer, dir: Math.sign(score) };
  });
  return move;
}

export function createScene(canvas, onMove) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('WebGL 2 no está disponible.');
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const cube = new THREE.Group();
  const pivot = new THREE.Group();
  cube.rotation.set(0.47, -0.62, 0);
  cube.add(pivot);
  scene.add(cube);
  const key = new THREE.DirectionalLight(0xfff6eb, 1.8);
  key.position.set(-4, 7, 5);
  const rim = new THREE.DirectionalLight(0xc2dcff, 1.65);
  rim.position.set(6, 2, -3);
  scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0xd5dcff, 2.1));

  const body = pieceGeometry();
  const label = stickerGeometry();
  const plastic = new THREE.MeshPhongMaterial({
    color: 0x151925,
    specular: 0x535867,
    shininess: 65,
  });
  const palette = COLORS.map((color) => new THREE.MeshPhongMaterial({ color, shininess: 50 }));
  const pieces = new Map();
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        const mesh = new THREE.Mesh(body, plastic);
        mesh.position.set(x, y, z);
        pieces.set([x, y, z].join(), mesh);
        cube.add(mesh);
      }
    }
  }
  const stickers = Array.from({ length: 54 }, () => new THREE.Mesh(label, palette[0]));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const options = { signal: events.signal };
  let gesture;
  let pending = false;
  let animation;
  let disposed = false;

  function render() {
    if (!disposed && !document.hidden) renderer.render(scene, camera);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (disposed || !width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Encuadra la esfera circunscrita incluso durante un giro y en formato vertical.
    const halfAngle = Math.atan(
      Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect),
    );
    camera.position.z = 2.68 / Math.sin(halfAngle);
    camera.updateProjectionMatrix();
    render();
  }

  function draw(state) {
    if (disposed) return;
    gesture = null;
    for (const piece of pieces.values()) {
      if (piece.parent === pivot) cube.add(piece);
    }
    pivot.quaternion.identity();
    state.forEach(({ position, normal, color }, i) => {
      const sticker = stickers[i];
      const direction = new THREE.Vector3().fromArray(normal);
      sticker.material = palette[color];
      sticker.position.copy(direction).multiplyScalar(HALF);
      sticker.quaternion.setFromUnitVectors(AXES[2], direction);
      pieces.get(position.join()).add(sticker);
    });
    render();
  }

  function tick(now) {
    const turn = animation;
    // Un fotograma lento no debe saltarse el giro completo.
    turn.elapsed += Math.min(40, now - (turn.last ?? now));
    turn.last = now;
    const t = Math.min(1, turn.elapsed / turn.duration);
    const ease = t * t * (3 - 2 * t);
    pivot.setRotationFromAxisAngle(AXES[turn.axis], ((turn.dir * Math.PI) / 2) * ease);
    render();
    if (t < 1) turn.frame = requestAnimationFrame(tick);
    else {
      animation = null;
      turn.resolve();
    }
  }

  async function animate({ axis, layer, dir }) {
    if (disposed || animation) return;
    gesture = null;
    // El giro identifica la capa movida y su sentido, incluso con movimiento reducido.
    const duration = reduced.matches ? SHORT_TURN_MS : TURN_MS;
    for (const piece of pieces.values()) {
      if (piece.position.getComponent(axis) === layer) pivot.add(piece);
    }
    return new Promise((resolve) => {
      animation = { axis, dir, duration, elapsed: 0, resolve };
      if (!document.hidden) animation.frame = requestAnimationFrame(tick);
    });
  }

  function visibility() {
    gesture = null;
    if (animation) {
      cancelAnimationFrame(animation.frame);
      animation.last = null;
      if (!document.hidden) animation.frame = requestAnimationFrame(tick);
    }
    render();
  }

  function start(event) {
    if (gesture || animation || pending || event.button !== 0 || !event.isPrimary) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(2 * x - 1, 1 - 2 * y), camera);
    const ray = raycaster.ray.applyMatrix4(cube.matrixWorld.clone().invert());
    const hit = ray.intersectBox(BOUNDS, new THREE.Vector3());
    canvas.setPointerCapture(event.pointerId);
    gesture = { id: event.pointerId, hit, x: event.clientX, y: event.clientY };
  }

  function project(point) {
    const p = cube.localToWorld(point.clone()).project(camera);
    return new THREE.Vector2(p.x * canvas.clientWidth, -p.y * canvas.clientHeight);
  }

  async function drag(event) {
    if (gesture?.id !== event.pointerId) return;
    const delta = new THREE.Vector2(event.clientX - gesture.x, event.clientY - gesture.y);
    if (!gesture.hit) {
      cube.rotateOnWorldAxis(AXES[1], delta.x * VIEW_SPEED);
      cube.rotateOnWorldAxis(AXES[0], delta.y * VIEW_SPEED);
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      render();
      return;
    }
    if (delta.length() < DRAG_PX) return;
    const move = moveForDrag(gesture.hit, delta, project);
    gesture = null;
    pending = true;
    try {
      if (move) await onMove(move);
    } finally {
      pending = false;
    }
  }

  function cancel(event) {
    if (gesture?.id === event.pointerId) gesture = null;
  }

  const previousTouch = canvas.style.touchAction;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', start, options);
  canvas.addEventListener('pointermove', drag, options);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, cancel, options);
  }
  document.addEventListener('visibilitychange', visibility, options);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    observer.disconnect();
    canvas.style.touchAction = previousTouch;
    if (animation) {
      cancelAnimationFrame(animation.frame);
      animation.resolve();
      animation = null;
    }
    for (const resource of [body, label, plastic, ...palette, renderer]) resource.dispose();
  }

  return { draw, animate, dispose };
}
