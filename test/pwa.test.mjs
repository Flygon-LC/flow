// Flow installs as an app (public/manifest.webmanifest). launch_handler focus-existing makes a Flow link opened from
// elsewhere bring the open Flow window forward, and app.js's launchQueue consumer moves it to the link's place.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
const read=p=>readFileSync(join(ROOT,p),'utf8');

test('the manifest is installable and focuses an open Flow window',()=>{
  const m=JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.display,'standalone');
  assert.equal(m.start_url,'/');
  assert.deepEqual(m.launch_handler.client_mode,['focus-existing','auto']);
  for(const size of ['192x192','512x512'])assert.ok(m.icons.some(i=>i.sizes===size&&i.type==='image/png'),`a ${size} PNG icon`);
  for(const i of m.icons)assert.ok(existsSync(join(ROOT,'public',i.src)),`${i.src} exists`);
});

test('index.html links the manifest and the server serves it with its type',()=>{
  assert.match(read('public/index.html'),/<link rel="manifest" href="\/manifest\.webmanifest">/);
  assert.match(read('server.mjs'),/'\.webmanifest':'application\/manifest\+json'/);
});

test('app.js handles a focused launch',()=>{
  assert.match(read('public/app.js'),/launchQueue\?\.setConsumer/);
});
