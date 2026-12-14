// Arnés de diagnóstico: ejecuta outputs/game.js en Node con un DOM simulado
// para reproducir errores de arranque y localizar la línea exacta.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const gamePath = path.join(__dirname, '..', 'outputs', 'game.js');
let src = fs.readFileSync(gamePath, 'utf8');
let canvasDrawImageCalls = 0;
// Exponer estado interno para inspección (los `let` de nivel superior no van a globalThis).
src += '\n;function __peek(){return {state,pl,sessions,saveData,gameMode,en,activeSessionId}}';
src += '\n;function __newGame(r,s){return newGame(r,s)}';
src += '\n;function __setSave(v){saveData=v}';
src += '\n;function __continue(id){return continueSavedGame(id)}';
src += '\n;function __grassMarks(){return grassTracks.map(mark=>({...mark}))}';
src += '\n;function __updateGrassTracks(dt){updateGrassTracks(dt)}';
src += '\n;function __drawGrassTracks(){drawGrassTracks()}';
src += '\n;function __previewEclipse(t){skillFx.length=0;skillFx.push({type:"eclipse",x:WORLD_W/2,y:WORLD_H/2,t,d:ECLIPSE_DURATION});drawSkillFx(1000+t*1000);drawEclipseForeground(1000+t*1000)}';
src += '\n;function __previewTitan(){const oldGrowth=growthStacks,oldTitan={...titan};try{growthStacks=3;titan={...titan,active:5,cooldown:30,pulse:.14};drawDemon(2400);drawTitanPulse(2400);drawTitanOverlay(2400);new Snake(WORLD_W/2,WORLD_H/2,CF.basic,"basic").drawBone()}finally{growthStacks=oldGrowth;titan=oldTitan}}';
src += '\n;function __eclipseWaveBoundary(){skillLoadout[3]="eclipse";if(!ownedSkills.includes("eclipse"))ownedSkills.push("eclipse");lvl=1;cd.f=37;fields.push({type:"eclipse",t:2},{type:"ember",t:2});skillFx.push({type:"eclipse",t:2,d:ECLIPSE_DURATION},{type:"frost_bloom",t:2,d:9.4});nextLevel();return {remainingCooldown:cd.f,eclipseFields:fields.filter(field=>field.type==="eclipse").length,otherFields:fields.filter(field=>field.type==="ember").length,eclipseFx:skillFx.filter(effect=>effect.type==="eclipse").length,otherFx:skillFx.filter(effect=>effect.type==="frost_bloom").length,duration:ECLIPSE_DURATION,baseCooldown:skillById("eclipse").cooldown}}';
src += '\n;function __mapObstacleBoundary(){buildMapObstacles(21);if(!mapObstacles.length)return {obstacles:0,collision:false,rect:false};const o=mapObstacles.find(item=>item.shape==="circle")||mapObstacles[0];const r=mapObstacles.find(item=>item.shape==="rect");const entity={P:[{x:o.x,y:o.y}],R:[12],sc:1};resolveEntityObstacles(entity,6);const rectEntity=r?{P:[{x:r.x+r.w/2,y:r.y+r.h/2}],R:[12],sc:1}:null;if(rectEntity)resolveEntityObstacles(rectEntity,6);return {obstacles:mapObstacles.length,collision:entity.P[0].x!==o.x||entity.P[0].y!==o.y,rect:!!r&&rectEntity.P[0].x!==r.x+r.w/2||rectEntity.P[0].y!==r.y+r.h/2,blockedSpawn:spawnPointBlocked(o.x,o.y)}}';
src += '\n;function __settingsSnapshot(){return {values:{...settings},quality:gfxLevel(),resolution:settings.resolution,dpr,lowEndDevice,reduceMotion:RM,fpsDisplay:$("fpsMeter").style.display,radarDisplay:$("radar").style.display,radarSize:$("radar").width,background:bgc,mapTheme:currentMapTheme}}';
src += '\n;function __applySettingsProbe(patch){settings={...settings,...patch};applySettings();return __settingsSnapshot()}';

const args = process.argv.slice(2);
const seed = args.includes('--seed');

const htmlPath = path.join(__dirname, '..', 'outputs', 'index.html');
const htmlSource = fs.readFileSync(htmlPath, 'utf8');
const htmlIds = new Set([...htmlSource.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]));
const dynamicIds = new Set(['skinPreviewCanvas', 'runtimeError']);
const requestedIds = new Set();
let bootError = null;

function ctxProxy() {
  const t = {};
  return new Proxy(t, {
    get(o, p) {
      if (p in o) return o[p];
      if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (p === 'createPattern') return () => ({});
      if (p === 'measureText') return () => ({ width: 10 });
      if (p === 'getImageData') return () => ({ data: [] });
      if (p === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (p === 'drawImage') return () => { canvasDrawImageCalls++; };
      if (typeof p === 'symbol') return undefined;
      return () => {};
    },
    set(o, p, v) { o[p] = v; return true; }
  });
}

function strProxy(extra) {
  const t = Object.assign({}, extra);
  return new Proxy(t, {
    get(o, p) {
      if (p in o) return o[p];
      if (typeof p === 'symbol') return undefined;
      return '';
    },
    set(o, p, v) { o[p] = v; return true; }
  });
}

function styleProxy() {
  const t = {};
  return new Proxy(t, {
    get(o, p) {
      if (p in o) return o[p];
      if (p === 'setProperty' || p === 'getPropertyValue' || p === 'removeProperty') return () => '';
      if (typeof p === 'symbol') return undefined;
      return '';
    },
    set(o, p, v) { o[p] = v; return true; }
  });
}

function classList() {
  return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
}

function makeNode(tag) {
  const store = { tagName: String(tag || 'div').toUpperCase(), children: [], _parent: null };
  store.style = styleProxy();
  store.dataset = strProxy({});
  store._classList = classList();
  const handler = {
    get(t, p) {
      if (p in t) return t[p];
      switch (p) {
        case 'classList': return t._classList;
        case 'children': return t.children;
        case 'firstChild': return t.children[0] || null;
        case 'lastChild': return t.children[t.children.length - 1] || null;
        case 'lastElementChild': return t.children[t.children.length - 1] || null;
        case 'parentElement': case 'parentNode': return t._parent || null;
        case 'width': case 'height': return t[p] !== undefined ? t[p] : 300;
        case 'value': return t._value !== undefined ? t._value : '';
        case 'disabled': case 'hidden': return !!t['_' + p];
        case 'offsetWidth': return 100;
        case 'textContent': case 'innerHTML': case 'className': case 'id': return t['_' + p] || '';
        case 'getContext': return () => (t._ctx || (t._ctx = ctxProxy()));
        case 'getBoundingClientRect': return () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 });
        case 'querySelector': return () => makeNode('div');
        case 'querySelectorAll': return () => [];
        case 'appendChild': case 'append': return (c) => { if (c && typeof c === 'object') { c._parent = t; t.children.push(c); } return c; };
        case 'removeChild': return (c) => { const i = t.children.indexOf(c); if (i >= 0) t.children.splice(i, 1); return c; };
        case 'replaceWith': case 'remove': case 'focus': case 'blur':
        case 'addEventListener': case 'removeEventListener':
        case 'setAttribute': case 'removeAttribute':
        case 'setPointerCapture': case 'releasePointerCapture':
        case 'preventDefault': case 'stopPropagation': case 'stopImmediatePropagation':
          return () => {};
        case 'closest': return () => null;
        case 'matches': return () => false;
        case 'getAttribute': return () => null;
        case 'requestFullscreen': return () => Promise.resolve();
        case 'scrollTop': return 0;
        case 'scrollIntoView': return () => {};
        default: return () => {};
      }
    },
    set(t, p, v) { t[p] = v; return true; }
  };
  return new Proxy(store, handler);
}

function keyButton(k) {
  const b = makeNode('button');
  b.dataset.k = k;
  b.append(makeNode('b'), makeNode('span'), makeNode('small'));
  return b;
}
function comboNode(pair) {
  const s = makeNode('span');
  s.dataset.pair = pair;
  return s;
}
const selectors = {
  '.k': () => ['a', 's', 'd', 'f'].map(keyButton),
  '#combos span': () => ['as', 'ad', 'af', 'ds', 'fs', 'df'].map(comboNode)
};

const idCache = new Map();
const documentStub = {
  createElement: (tag) => makeNode(tag),
  getElementById: (id) => {
    requestedIds.add(id);
    if (!htmlIds.has(id) && !dynamicIds.has(id)) {
      return null;
    }
    if (!idCache.has(id)) idCache.set(id, makeNode('div'));
    return idCache.get(id);
  },
  querySelector: () => makeNode('div'),
  querySelectorAll: (sel) => (selectors[sel] ? selectors[sel]() : []),
  addEventListener: () => {},
  removeEventListener: () => {},
  hidden: false,
  visibilityState: 'visible',
  fullscreenElement: null
};
documentStub.body = makeNode('body');
documentStub.documentElement = makeNode('html');
documentStub.head = makeNode('head');

const LS = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
  clear() { this._d = {}; }
};

if (seed) {
  // Simula un guardado antiguo: checkpoint con player sin arreglo P.
  LS.setItem('arena_serpientes_save_v2', JSON.stringify({
    version: 2, best: 100, coins: 500, ownedSkills: ['dash'], skillLoadout: ['dash', '', '', ''],
    stats: {}, sessions: [{ id: 'survival-x', name: 'Supervivencia', mode: 'survival', createdAt: 1, updatedAt: 2, level: 3, score: 50, ended: false, checkpoint: { mode: 'survival', level: 3, score: 50, player: { n: 30, max: 100, hp: 100, sc: 1.2, h: 0, col: '#fff' }, enemies: [], spawnQ: [], U: {} } }],
    activeSessionId: 'survival-x', achievements: [], skillFragments: 0, skillMasteries: {}, campaignResults: {}
  }));
}

let now = 1000;
const rafQueue = [];
const sandbox = {
  console,
  Math, Date, JSON, Object, Array, Number, String, Boolean, Set, Map, Promise, Error, TypeError, isNaN, parseInt, parseFloat, Infinity, NaN, undefined,
  setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h),
  setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (h) => clearInterval(h),
  performance: { now: () => now },
  requestAnimationFrame: (cb) => { rafQueue.push(cb); return rafQueue.length; },
  cancelAnimationFrame: () => {},
  devicePixelRatio: 1,
  document: documentStub,
  localStorage: LS,
  navigator: { maxTouchPoints: 0, deviceMemory: 8, hardwareConcurrency: 8, userAgent: 'node-harness' },
  matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {}, removeEventListener() {}, removeListener() {} }),
  location: { href: 'http://localhost/', replace() {}, origin: 'http://localhost' },
  confirm: () => false,
  alert: () => {},
  getComputedStyle: () => strProxy({}),
  AudioContext: function () { return { createGain: () => ({ gain: { value: 1 }, connect() {}, disconnect() {} }), destination: {}, currentTime: 0, state: 'running', resume() {}, suspend() {} }; }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.addEventListener = () => {};
sandbox.removeEventListener = () => {};

const context = vm.createContext(sandbox);
const script = new vm.Script(src, { filename: 'game.js' });

function runFrame(label) {
  now += 16.7;
  const q = rafQueue.splice(0, rafQueue.length);
  for (const cb of q) {
    try { cb(now); } catch (e) {
      bootError = e;
      process.exitCode = 1;
      console.log('[' + label + '] ERROR en rAF:', e && e.stack ? e.stack : e);
      return e;
    }
  }
  return null;
}

try {
  script.runInContext(context, { filename: 'game.js' });
  console.log('BOOT OK (sin excepción sincrona)');
} catch (e) {
  bootError = e;
  process.exitCode = 1;
  console.log('ERROR en arranque sincrono:', e && e.stack ? e.stack : e);
}

// Simular 5 fotogramas (el loader y el bucle principal).
if (!bootError) {
  for (let i = 0; i < 5; i++) { const e = runFrame('frame' + i); if (e) break; }
}
if (bootError) throw bootError;

const peek = sandbox.__peek;
if (typeof peek === 'function') console.log('estado:', JSON.stringify(peek().state));

if (typeof sandbox.__grassMarks === 'function') {
  const head = peek().pl.P[0];
  sandbox.__updateGrassTracks(0);
  head.x += 40;
  sandbox.__updateGrassTracks(.016);
  const marks = sandbox.__grassMarks();
  if (!marks.length) throw new Error('No se creó la huella temporal del césped');
  sandbox.__drawGrassTracks();
  sandbox.__updateGrassTracks(2.81);
  if (sandbox.__grassMarks().length) throw new Error('La huella del césped no se desvaneció');
  console.log('OK césped: huella creada, renderizada y desvanecida');
}

if (typeof sandbox.__previewEclipse === 'function') {
  const imageCallsBefore = canvasDrawImageCalls;
  for (const phase of [0.2, 1.8, 3.8, 5.7]) sandbox.__previewEclipse(phase);
  if (canvasDrawImageCalls <= imageCallsBefore) throw new Error('No se generó la refracción de la lente gravitacional');
  console.log('OK Eclipse Absoluto: refracción, ecos de imagen y fases visuales renderizados');
}

if (typeof sandbox.__previewTitan === 'function') {
  sandbox.__previewTitan();
  console.log('OK Titán Despierto: espinas, cuernos, ondas y overlay renderizados');
}

if (typeof sandbox.__settingsSnapshot === 'function') {
  const original = sandbox.__settingsSnapshot();
  const toggled = sandbox.__applySettingsProbe({ fps: true, minimap: false, reduceMotion: true });
  if (toggled.fpsDisplay !== 'block' || toggled.radarDisplay !== 'none' || !toggled.reduceMotion ||
      toggled.background !== original.background || toggled.dpr !== original.dpr) {
    throw new Error('Los ajustes FPS, minimapa o movimiento no se aplican sin reconstrucciones innecesarias');
  }
  const low = sandbox.__applySettingsProbe({ quality: 'low', resolution: 50, fps: false, minimap: true, reduceMotion: false });
  if (!low.lowEndDevice || low.dpr >= original.dpr || low.radarSize !== 144 || low.mapTheme !== original.mapTheme) {
    throw new Error('El perfil bajo no reduce resolución/carga ni conserva el tema del mapa');
  }
  const high = sandbox.__applySettingsProbe({ quality: 'high', resolution: 100 });
  if (high.lowEndDevice || high.dpr <= low.dpr || high.radarSize !== 200 || high.mapTheme !== original.mapTheme) {
    throw new Error('La resolución/calidad alta no se restaura correctamente');
  }
  sandbox.__applySettingsProbe(original.values);
  console.log('OK Ajustes: FPS visible, reducción de movimiento, minimapa y escalas gráficas aplicadas');
}

if (typeof sandbox.__mapObstacleBoundary === 'function') {
  const result = sandbox.__mapObstacleBoundary();
  if (!result.obstacles || !result.collision || !result.rect || !result.blockedSpawn) {
    throw new Error('Los obstáculos del mapa no tienen colisión ni bloqueo de aparición');
  }
  console.log('OK Mapas: obstáculo generado, colisión aplicada y aparición bloqueada');
}

if (typeof sandbox.__eclipseWaveBoundary === 'function') {
  const result = sandbox.__eclipseWaveBoundary();
  if (result.remainingCooldown !== 37 || result.eclipseFields !== 0 || result.eclipseFx !== 0 ||
      result.otherFields !== 1 || result.otherFx !== 1 || result.duration !== 6 || result.baseCooldown !== 75) {
    throw new Error('Eclipse Absoluto no respeta su duración, recarga o límite de oleada');
  }
  console.log('OK Eclipse Absoluto: limpieza entre oleadas, recarga preservada y otros efectos intactos');
}

if (seed) {
  console.log('--- probando continueSavedGame con checkpoint parcial ---');
  try { sandbox.__continue('survival-x'); console.log('continue OK'); }
  catch (e) { console.log('ERROR en continueSavedGame:', e && e.stack ? e.stack : e); }
}
