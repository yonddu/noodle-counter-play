import * as T from './vendor/three.module.min.js';
import { NoodleWorld, JAW, AIM_CENTER, OVERPRESS_LIMIT, aimFromRay } from './world.js';
import { STEP, SOURCE, overBowl, floorHeight } from './physics.js';
import { CounterScene, WIDTH, HEIGHT } from './scene.js';
import { PhotoHand } from './hand.js';
import { savedLanguage, saveLanguage, translate } from './i18n.js';

const get = id => document.getElementById(id);
const stage = get('stage');
const surface = get('game');
const labels = get('labels');
const status = get('status');
const languages = get('languages');
let language = savedLanguage();
const t = (key, values) => translate(language, key, values);
const tip = document.createElement('div');
const landing = document.createElement('div');
const stem = document.createElement('div');
const pickDot = document.createElement('div');
tip.className = 'aim';
landing.className = 'aim landing';
stem.className = 'guide';
pickDot.className = 'pick-dot';
labels.append(stem, landing, tip, pickDot);

function put(element, at) {
  element.style.left = `${100 * at.x / WIDTH}%`;
  element.style.top = `${100 * at.y / HEIGHT}%`;
}

const vector = new T.Vector3();
function screen(point, camera) {
  vector.copy(point).project(camera);
  return { x: (vector.x + 1) * WIDTH / 2, y: (1 - vector.y) * HEIGHT / 2 };
}

function drawLabels(world, camera) {
  const carrying = world.held.length > 0;
  const warning = carrying && (world.spilling || world.overpressure >= OVERPRESS_LIMIT * .67);
  const color = warning ? '#ff9b80' : carrying ? '#a4e3bd' : world.candidate ? '#f5ca7b' : '#fff2d9';
  tip.style.color = landing.style.color = stem.style.color = color;
  tip.hidden = world.finished;
  put(tip, screen(world.tip.clone().addScaledVector(JAW, AIM_CENTER), camera));

  pickDot.hidden = !world.candidate || world.finished;
  if (world.candidate) put(pickDot, screen(world.candidate, camera));
  const showGuide = carrying && world.tip.y > .64 && !world.finished;
  stem.hidden = landing.hidden = !showGuide;
  if (showGuide) {
    const center = world.loadCenter();
    const start = screen(center, camera);
    const customer = world.hoveredCustomer || world.customerBelow(center);
    center.y = customer ? customer.bowl.y + customer.bowl.height * .3 : overBowl(center, SOURCE) ? .285 : floorHeight(center) + .04;
    const end = screen(center, camera);
    put(stem, start);
    put(landing, end);
    stem.style.height = `${100 * Math.max(0, end.y - start.y) / HEIGHT}%`;
  }

  get('score').textContent = `${world.success} / ${world.served}`;
  get('stock').textContent = t('stock', { stock: world.remaining, lost: world.lost });
  get('pressure').style.width = `${100 * world.pressure}%`;
  get('pressure').classList.toggle('warning', warning);
  get('index').style.transform = `scaleX(${world.index})`;
  get('thumb').style.transform = `scaleX(${world.thumb})`;

  const count = world.held.length;
  let text = t('look');
  let tone = '';
  if (world.finished) {
    text = t('empty');
  } else if (world.spilling) {
    text = t('falling', { count });
    tone = 'warn';
  } else if (world.messageUntil > world.time) {
    text = t(world.message);
    tone = world.messageTone;
  } else if (carrying) {
    const target = world.hoveredCustomer || world.customerBelow(world.loadCenter());
    text = t(warning ? 'tight' : target ? 'dropHere' : 'carry', { count });
    tone = warning ? 'warn' : 'grip';
  } else if (world.supported.length) {
    text = t('supported', { count: world.supported.length });
    tone = 'ready';
  } else if (world.candidate) {
    text = t('pick');
    tone = 'ready';
  }
  if (status.textContent !== text) status.textContent = text;
  status.className = `pill status ${tone}`;
  get('result').hidden = !world.finished;
  if (world.finished) get('summary').textContent = t('summary', world);
}

function localize() {
  document.documentElement.lang = language ?? 'ko';
  document.title = t('title');
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = t(element.dataset.text);
  for (const element of document.querySelectorAll('[data-text-aria]')) element.setAttribute('aria-label', t(element.dataset.textAria));
  languages.querySelector('[role="dialog"]').setAttribute('aria-description', t('choose'));
}

function showLanguageMenu(open) {
  languages.hidden = !open;
  for (const part of stage.children) {
    if (part !== languages) part.inert = open;
  }
  if (open) languages.querySelector(`[data-language="${language ?? 'ko'}"]`).focus();
}

async function start() {
  localize();
  showLanguageMenu(language === null);
  const renderer = new T.WebGLRenderer({ canvas: surface, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.autoClear = false;
  const counter = new CounterScene();
  const camera = counter.camera;
  const loader = new T.TextureLoader();
  const [open, plate] = await Promise.all([
    loader.loadAsync('./assets/grip-open.png'),
    loader.loadAsync('./assets/grip-without-upper-stick.png'),
  ]);
  const hand = new PhotoHand(open, plate);
  const world = new NoodleWorld();
  for (const button of languages.querySelectorAll('[data-language]')) {
    button.addEventListener('click', () => {
      const firstChoice = language === null;
      language = button.dataset.language;
      saveLanguage(language);
      localize();
      showLanguageMenu(false);
      if (!firstChoice) get('language').focus();
    });
  }
  get('language').addEventListener('click', () => {
    cancelGrip();
    showLanguageMenu(true);
  });
  const origin = new T.Vector3();
  const direction = new T.Vector3();
  const hit = new T.Vector3();
  const pointer = new T.Vector2();
  const pointerClient = new T.Vector2();
  let hasPointer = false;
  let activePointer = null;
  camera.getWorldDirection(direction);
  function rememberPointer(event) {
    pointerClient.set(event.clientX, event.clientY);
    syncPointer();
  }
  function syncPointer() {
    const rect = surface.getBoundingClientRect();
    if (pointerClient.x < rect.left || pointerClient.x >= rect.right ||
        pointerClient.y < rect.top || pointerClient.y >= rect.bottom) return;
    pointer.set((pointerClient.x - rect.left) / rect.width * 2 - 1,
      1 - (pointerClient.y - rect.top) / rect.height * 2);
    hasPointer = true;
    aim();
  }
  function aim() {
    if (!hasPointer || world.finished) return;
    origin.set(pointer.x, pointer.y, -1).unproject(camera);
    aimFromRay(origin, direction, hit);
    world.hoveredCustomer = world.held.length ? world.customerBelow(hit, -.04) : null;
    world.setAim(hit.x - JAW.x * AIM_CENTER, hit.z - JAW.z * AIM_CENTER);
  }
  function gameTarget(event) {
    if (world.finished || !languages.hidden) return false;
    return event.target instanceof Element && stage.contains(event.target) && !event.target.closest('button');
  }
  function updateCursor() {
    document.body.classList.toggle('aiming', world.indexDown && !world.finished);
  }
  function releaseGrip(pointerId = activePointer) {
    if (pointerId === null || pointerId !== activePointer) return;
    activePointer = null;
    world.setButton(0, false);
    if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
    updateCursor();
  }
  function cancelGrip() {
    world.hoveredCustomer = null;
    releaseGrip();
  }
  function restart() {
    cancelGrip();
    world.reset();
  }
  function trackPointer(event) {
    if (!event.isPrimary || (activePointer !== null && event.pointerId !== activePointer)) return;
    rememberPointer(event);
    if (!(event.buttons & 1)) releaseGrip(event.pointerId);
  }
  stage.addEventListener('pointerenter', trackPointer);
  stage.addEventListener('pointermove', trackPointer);
  stage.addEventListener('pointerdown', event => {
    if (!gameTarget(event)) return;
    event.preventDefault();
    if (event.button !== 0 || !event.isPrimary || activePointer !== null) return;
    activePointer = event.pointerId;
    stage.setPointerCapture(activePointer);
    rememberPointer(event);
    world.setButton(event.button, true);
    updateCursor();
  }, true);
  window.addEventListener('pointerup', event => {
    if (event.pointerId !== activePointer || event.buttons & 1) return;
    rememberPointer(event);
    releaseGrip(event.pointerId);
  }, true);
  stage.addEventListener('pointercancel', event => releaseGrip(event.pointerId));
  stage.addEventListener('lostpointercapture', event => releaseGrip(event.pointerId));
  window.addEventListener('blur', cancelGrip);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelGrip(); });
  function preventNativeMenu(event) {
    const inside = event.target instanceof Node && stage.contains(event.target);
    if (!inside && !world.indexDown) return;
    event.preventDefault();
    event.stopPropagation();
  }
  window.addEventListener('contextmenu', preventNativeMenu, true);
  stage.addEventListener('auxclick', preventNativeMenu, true);
  stage.addEventListener('dragstart', preventNativeMenu, true);
  document.addEventListener('keydown', event => {
    if (!languages.hidden) {
      if (language && event.key === 'Escape') { showLanguageMenu(false); get('language').focus(); }
      return;
    }
    if (event.key.toLowerCase() === 'r' && !event.repeat) restart();
  });
  get('reset').addEventListener('click', restart);
  get('again').addEventListener('click', restart);

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    if (hasPointer) syncPointer();
  }
  new ResizeObserver(resize).observe(stage);
  resize();
  let last = performance.now();
  let accumulator = 0;
  renderer.setAnimationLoop(now => {
    const dt = Math.min(.055, (now - last) / 1000);
    last = now;
    accumulator += Math.max(dt, 0);
    if (languages.hidden && !world.finished) {
      aim();
      while (accumulator >= STEP && !world.finished) {
        world.step();
        accumulator -= STEP;
      }
      if (world.finished) releaseGrip();
    } else {
      accumulator = 0;
    }
    counter.show(world);
    hand.show(world, camera, Math.max(dt, 0));
    renderer.clear();
    renderer.render(counter.scene, camera);
    renderer.render(hand.scene, hand.camera);
    drawLabels(world, camera);
  });
}

start().catch(error => {
  console.error(error);
  get('fallback').hidden = false;
});
