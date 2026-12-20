import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildEmbeddedSceneUrl,
  getNextSceneIndex,
  getSceneById,
  hasExplicitSceneQuery,
  LOW_CORTISOL_SCENES,
  resolveSceneFromQuery,
  wrapGalleryOffset,
} from './sceneCatalog';

test('LOW_CORTISOL_SCENES puts Moss & Pappus first and includes all thirteen scenes', () => {
  const ids = LOW_CORTISOL_SCENES.map((s) => s.id);
  assert.deepEqual(ids, [
    'moss',
    'snow',
    'dog',
    'film',
    'arc',
    'rocky',
    'yeti',
    'stephenson',
    'telomere',
    'eagle',
    'mirror',
    'bonfire',
    'scenery',
  ]);
  assert.equal(getSceneById('moss').name, 'Moss & Pappus');
  assert.equal(getSceneById('arc').name, 'Arc String');
  assert.equal(getSceneById('rocky').name, 'Rocky');
  assert.equal(getSceneById('yeti').name, 'Cryptid');
  assert.equal(getSceneById('stephenson').name, 'Stephenson Bot');
  assert.equal(getSceneById('telomere').name, 'Telomere');
  assert.equal(getSceneById('eagle').name, 'Winter Eagle');
  assert.equal(getSceneById('mirror').name, 'Fogged Mirror');
  assert.equal(getSceneById('bonfire').name, 'Bonfire');
  assert.equal(getSceneById('scenery').name, 'Scenery');
});

test('getNextSceneIndex wraps cleanly in both directions for keyboard listbox navigation', () => {
  assert.equal(getNextSceneIndex(0, -1, 5), 4);
  assert.equal(getNextSceneIndex(4, 1, 5), 0);
  assert.equal(getNextSceneIndex(2, 1, 5), 3);
});

test('resolveSceneFromQuery maps URL aliases cleanly and defaults to moss', () => {
  assert.equal(resolveSceneFromQuery('moss-tree'), 'moss');
  assert.equal(resolveSceneFromQuery('snow'), 'snow');
  assert.equal(resolveSceneFromQuery('petting'), 'dog');
  assert.equal(resolveSceneFromQuery('film-bloom'), 'film');
  assert.equal(resolveSceneFromQuery('arc'), 'arc');
  assert.equal(resolveSceneFromQuery('arc-string'), 'arc');
  assert.equal(resolveSceneFromQuery('rocky'), 'rocky');
  assert.equal(resolveSceneFromQuery('eridian'), 'rocky');
  assert.equal(resolveSceneFromQuery('cryptid'), 'yeti');
  assert.equal(resolveSceneFromQuery('yeti'), 'yeti');
  assert.equal(resolveSceneFromQuery('bigfoot'), 'yeti');
  assert.equal(resolveSceneFromQuery('stephenson'), 'stephenson');
  assert.equal(resolveSceneFromQuery('neal'), 'stephenson');
  assert.equal(resolveSceneFromQuery('diamond-age'), 'stephenson');
  assert.equal(resolveSceneFromQuery('telomere'), 'telomere');
  assert.equal(resolveSceneFromQuery('dna'), 'telomere');
  assert.equal(resolveSceneFromQuery('shelterin'), 'telomere');
  assert.equal(resolveSceneFromQuery('eagle'), 'eagle');
  assert.equal(resolveSceneFromQuery('canopy'), 'eagle');
  assert.equal(resolveSceneFromQuery('winter-eagle'), 'eagle');
  assert.equal(resolveSceneFromQuery('mirror'), 'mirror');
  assert.equal(resolveSceneFromQuery('fog'), 'mirror');
  assert.equal(resolveSceneFromQuery('vcam'), 'mirror');
  assert.equal(resolveSceneFromQuery('neon-glass'), 'mirror');
  assert.equal(resolveSceneFromQuery('bonfire'), 'bonfire');
  assert.equal(resolveSceneFromQuery('campfire'), 'bonfire');
  assert.equal(resolveSceneFromQuery('hearth'), 'bonfire');
  assert.equal(resolveSceneFromQuery('flames'), 'bonfire');
  assert.equal(resolveSceneFromQuery('scenery'), 'scenery');
  assert.equal(resolveSceneFromQuery('serenity'), 'scenery');
  assert.equal(resolveSceneFromQuery('camas'), 'scenery');
  assert.equal(resolveSceneFromQuery('sawtooth'), 'scenery');
  assert.equal(resolveSceneFromQuery('idaho'), 'scenery');
  assert.equal(resolveSceneFromQuery(null), 'moss');
});

test('buildEmbeddedSceneUrl targets self-hosted /scenes/ and forwards allowlisted flags only', () => {
  assert.equal(buildEmbeddedSceneUrl('moss'), '/scenes/?demo=moss');
  assert.equal(
    buildEmbeddedSceneUrl('dog', '?demo=dog&breed=husky&webgl=1&q=high&evil=drop'),
    '/scenes/?demo=dog&breed=husky&webgl=1&q=high'
  );
});

test('hasExplicitSceneQuery opens the main gallery on bare / and routes directly when ?demo= is present', () => {
  assert.equal(hasExplicitSceneQuery(''), false);
  assert.equal(hasExplicitSceneQuery('?vcam=1'), false);
  assert.equal(hasExplicitSceneQuery('?demo='), false);
  assert.equal(hasExplicitSceneQuery('?demo=moss'), true);
  assert.equal(hasExplicitSceneQuery('?q=high&demo=bonfire'), true);
});

test('wrapGalleryOffset computes shortest signed circular distance for infinite drift', () => {
  assert.equal(wrapGalleryOffset(0, 0, 12), 0);
  assert.equal(wrapGalleryOffset(1, 0, 12), 1);
  assert.equal(wrapGalleryOffset(11, 0, 12), -1);
  assert.equal(wrapGalleryOffset(0, 11, 12), 1);
  assert.equal(wrapGalleryOffset(10, 0, 12), -2);
  assert.ok(Math.abs(wrapGalleryOffset(0, 11.7, 12) - 0.3) < 1e-9);
});

test('every scene ships paired 3-layer gallery backdrop and foreground WebP assets', () => {
  const publicDir = path.join(process.cwd(), 'public');
  for (const scene of LOW_CORTISOL_SCENES) {
    assert.ok(scene.gallery.backdropSrc.startsWith('/gallery/'));
    assert.ok(scene.gallery.foregroundSrc.startsWith('/gallery/'));
    const bgFile = path.join(publicDir, scene.gallery.backdropSrc.replace(/^\//, ''));
    const fgFile = path.join(publicDir, scene.gallery.foregroundSrc.replace(/^\//, ''));
    assert.ok(fs.existsSync(bgFile), `missing backdrop asset for ${scene.id}: ${bgFile}`);
    assert.ok(fs.existsSync(fgFile), `missing foreground asset for ${scene.id}: ${fgFile}`);
  }
});
