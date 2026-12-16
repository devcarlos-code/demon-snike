'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function read(relativePath) {
  const absolutePath = path.join(root, relativePath);
  if (!fs.existsSync(absolutePath)) throw new Error('Falta el archivo: ' + relativePath);
  return fs.readFileSync(absolutePath, 'utf8');
}

function checkJavaScript(relativePath) {
  new Function(read(relativePath));
  console.log('OK JavaScript: ' + relativePath);
}

function checkHtml() {
  const html = read('outputs/index.html');
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) throw new Error('IDs HTML duplicados: ' + [...new Set(duplicates)].join(', '));

  const localAssets = [...html.matchAll(/(?:src|href)=["'](\.\/[^"'#?]+)["']/g)].map(match => match[1]);
  for (const asset of localAssets) read(path.posix.join('outputs', asset.slice(2)));
  if (!(html.indexOf('src="./auth.js"') < html.indexOf('src="./game.js"'))) {
    throw new Error('auth.js debe cargarse antes de game.js');
  }
  console.log('OK HTML: ' + ids.length + ' IDs únicos; ' + localAssets.length + ' referencias locales válidas');
}

function checkGameDomReferences() {
  const html = read('outputs/index.html');
  const game = read('outputs/game.js');
  const htmlIds = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]));
  const dynamicIds = new Set([
    'skinPreviewCanvas',
    'runtimeError',
  ]);
  const optionalIds = new Set([
    'tbest',
  ]);
  const references = [...game.matchAll(/\$\(\s*['"]([A-Za-z][\w:-]*)['"]\s*\)/g)].map(match => match[1]);
  const counts = new Map();
  references.forEach(id => counts.set(id, (counts.get(id) || 0) + 1));
  const missingMandatory = [...counts.keys()].filter(id =>
    !htmlIds.has(id) && !dynamicIds.has(id) && !optionalIds.has(id)
  );
  const missingOptional = [...counts.keys()].filter(id =>
    !htmlIds.has(id) && optionalIds.has(id)
  );
  if (missingMandatory.length) {
    throw new Error(
      'Referencias DOM obligatorias inexistentes: ' + missingMandatory.join(', ') +
      '\nIDs presentes: ' + [...htmlIds].join(', ')
    );
  }
  if (missingOptional.length) {
    console.log('INFO DOM opcional: ' + missingOptional.join(', ') + ' no está en el HTML inicial');
  }
  console.log('OK DOM: ' + counts.size + ' IDs referenciados; sin IDs obligatorios ausentes');
}

function checkServiceWorker() {
  const worker = read('outputs/service-worker.js');
  const match = worker.match(/const CACHE\s*=\s*'([^']+)'/);
  if (!match || !/^arena-serpientes-v\d+$/.test(match[1])) {
    throw new Error('Versión de caché del Service Worker inválida');
  }
  const filesMatch = worker.match(/const FILES\s*=\s*(\[[\s\S]*?\]);/);
  if (!filesMatch) throw new Error('No se encontró la lista FILES del Service Worker');
  const files = [...filesMatch[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  for (const file of files) {
    if (file === './') continue;
    read(path.posix.join('outputs', file.replace(/^\.\//, '')));
  }
  console.log('OK Service Worker: ' + match[1] + '; ' + files.length + ' recursos existentes');
}

function checkCss() {
  const css = read('outputs/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const opens = (css.match(/{/g) || []).length;
  const closes = (css.match(/}/g) || []).length;
  if (opens !== closes) throw new Error('Llaves CSS desbalanceadas: ' + opens + ' abiertas / ' + closes + ' cerradas');
  console.log('OK CSS: llaves balanceadas (' + opens + ' bloques)');
}

function checkLandscapeOnly() {
  const manifest = JSON.parse(read('outputs/manifest.webmanifest'));
  const html = read('outputs/index.html');
  const css = read('outputs/styles.css');
  if (manifest.orientation !== 'landscape') throw new Error('La PWA debe declarar orientación landscape');
  if (!html.includes('id="orientationNotice"')) throw new Error('Falta el aviso para orientación vertical');
  if (!css.includes('@media (orientation:portrait)')) throw new Error('Falta el bloqueo visual de orientación vertical');
  console.log('OK Orientación: PWA horizontal y aviso vertical presentes');
}

function checkManifest() {
  JSON.parse(read('outputs/manifest.webmanifest'));
  console.log('OK Manifest: JSON válido');
}

try {
  checkJavaScript('outputs/game.js');
  checkJavaScript('outputs/auth.js');
  checkJavaScript('outputs/cloud-sync.js');
  checkJavaScript('outputs/service-worker.js');
  checkHtml();
  checkGameDomReferences();
  checkServiceWorker();
  checkCss();
  checkManifest();
  checkLandscapeOnly();
  console.log('VALIDACIÓN COMPLETA: sin errores estáticos detectados.');
} catch (error) {
  console.error('VALIDACIÓN FALLIDA: ' + error.message);
  process.exitCode = 1;
}
