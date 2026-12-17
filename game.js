import { createScene } from './scene.js?v=2';
import { createSession } from './session.js';

if (window.self !== window.top) document.documentElement.classList.add('embedded');

const BEST_KEY = 'cubo.bestMs.v1';
// Eje, capa y sentido de mano derecha. M sigue a L, E a D y S a F.
const TURNS = {
  r: [0, 1, -1],
  l: [0, -1, 1],
  m: [0, 0, 1],
  u: [1, 1, -1],
  d: [1, -1, 1],
  e: [1, 0, 1],
  f: [2, 1, -1],
  b: [2, -1, 1],
  s: [2, 0, -1],
};

function formatTime(ms) {
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  return `${pad(ms / 60000)}:${pad((ms / 1000) % 60)}.${pad((ms / 10) % 100)}`;
}

function readBest() {
  try {
    const value = Number(localStorage.getItem(BEST_KEY) ?? NaN);
    return Number.isFinite(value) && value >= 0 ? value : Infinity;
  } catch {
    return Infinity;
  }
}

const session = createSession();
const canvas = document.querySelector('canvas');
const moves = document.querySelector('#moves');
const time = document.querySelector('#time');
const best = document.querySelector('#best');
const status = document.querySelector('[role="status"]');
const shuffle = document.querySelector('#shuffle');
const reset = document.querySelector('#reset');
const undo = document.querySelector('#undo');
let record = readBest();
let scene;
let busy = false;
let frame;
let hiddenSince = document.hidden ? performance.now() : null;
let paused = 0;

function now() {
  return (hiddenSince ?? performance.now()) - paused;
}

function clock() {
  cancelAnimationFrame(frame);
  if (session.startedAt !== null) {
    time.textContent = formatTime(now() - session.startedAt);
    if (!document.hidden) frame = requestAnimationFrame(clock);
  } else {
    time.textContent = formatTime(session.result?.elapsed ?? 0);
  }
}

function draw() {
  scene.draw(session.state);
  moves.textContent = session.moves;
  best.textContent = Number.isFinite(record) ? formatTime(record) : '—';
  undo.disabled = !session.canUndo;
  reset.disabled = shuffle.disabled = false;
  clock();
}

function finish({ elapsed, moves, eligible }) {
  let message = `¡Resuelto en ${formatTime(elapsed)} con ${moves} movimientos!`;
  record = Math.min(record, readBest());
  if (eligible && elapsed < record) {
    record = elapsed;
    try {
      localStorage.setItem(BEST_KEY, String(record));
      message += ' Nueva mejor marca.';
    } catch {
      message += ' Marca solo en esta partida.';
    }
  }
  status.textContent = `${message} Sigues en práctica.`;
}

async function play(move) {
  if (busy || document.hidden) return;
  const previous = session.result;
  const starting = session.startedAt === null;
  if (move) session.play(move, now());
  else move = session.undo(now());
  if (!move) return;

  busy = true;
  if (starting && session.startedAt !== null) {
    status.textContent = 'Deja cada cara de un solo color.';
  }
  clock();
  // La escena conserva la posición anterior hasta terminar el giro.
  await scene.animate(move);
  if (!previous && session.result) finish(session.result);
  draw();
  busy = false;
}

function start() {
  try {
    scene = createScene(canvas, play);
  } catch {
    canvas.hidden = true;
    document.querySelector('[role="alert"]').hidden = false;
    return;
  }
  draw();
  shuffle.addEventListener('click', () => {
    if (busy) return;
    session.shuffle();
    status.textContent = 'Reto. El reloj empieza con el primer giro.';
    draw();
  });
  reset.addEventListener('click', () => {
    if (busy) return;
    session.reset();
    status.textContent = 'Práctica sin récord. Pulsa Mezclar para otro reto.';
    draw();
  });
  undo.addEventListener('click', () => play());
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (!Object.hasOwn(TURNS, key)) return;
    event.preventDefault();
    const [axis, layer, dir] = TURNS[key];
    play({ axis, layer, dir: event.shiftKey ? -dir : dir });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenSince = performance.now();
    else if (hiddenSince !== null) {
      paused += performance.now() - hiddenSince;
      hiddenSince = null;
    }
    clock();
  });
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    cancelAnimationFrame(frame);
    scene.dispose();
  });
}

start();
