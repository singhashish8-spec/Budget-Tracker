import test from 'node:test';
import assert from 'node:assert/strict';
import { validManifest, matchesBundle, isNewerVersion } from './liveUpdate.js';

test('update requires exact release URL, stable version, matching cached digest', () => {
  const m = { channel:'original', version: '1.8.0', checksum: 'a'.repeat(64),
    url: 'https://singhashish8-spec.github.io/Budget-Tracker/budget-tracker-web-1.8.0.zip' };
  assert.ok(validManifest(m));
  for (const patch of [{channel:undefined}, {channel:'android7'}, {checksum:undefined}, {checksum:'bad'}, {version:'2.0.0'},
    {url:m.url + '?other'}, {url:m.url.replace('https:', 'http:')}, {url:m.url.replace('github.io','example.org')}]) {
    assert.equal(validManifest({...m, ...patch}), false);
  }
  assert.equal(isNewerVersion('2.0.0bad', '1.7.1'), false);
  const bundle = { id:'local', version:m.version, checksum:m.checksum };
  assert.ok(matchesBundle(bundle, m));
  assert.equal(matchesBundle({...bundle, checksum:'b'.repeat(64)}, m), false);
  assert.equal(matchesBundle({...bundle, status:'error'}, m), false);
});

test('diagnostics scrub old records and discard sensitive exception strings before storage', async t => {
  const secret = 'SyntheticStore ₹123.45';
  let saved = JSON.stringify([{at:1, scope:secret, message:secret, detail:secret, other:secret}]);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    getItem: () => saved, setItem: (_, value) => { saved = value; },
  }});
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const { logError, formatErrors } = await import('./errorLog.js');
  assert.ok(!saved.includes(secret));
  logError('bootstrap.dbOpen', new Error(secret), secret);
  logError('bootstrap.autoRestore', new Error('restore-timeout'), 'snapshotRows=42');
  assert.ok(!saved.includes(secret));
  assert.ok(!formatErrors().includes(secret));
  assert.match(formatErrors(), /Operation timed out.*snapshotRows=42/);
});

test('device authentication cancellation and errors never grant access', async t => {
  const { registerHooks } = await import('node:module');
  const hooks = registerHooks({ resolve(name, context, next) {
    if (name !== '@aparajita/capacitor-biometric-auth') return next(name, context);
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(
      'export const BiometryErrorType={userCancel:1,systemCancel:2}, BiometricAuth={authenticate: opts=>globalThis.authStub(opts)}'
    ) };
  } });
  t.after(() => { hooks.deregister(); delete globalThis.authStub; });
  const { unlock } = await import('./appLock.js');
  for (const code of [1, 2, 3]) {
    globalThis.authStub = () => { throw Object.assign(new Error('Test failure'), {code}); };
    const result = await unlock();
    assert.equal(result.success, false);
    assert.equal(result.cancelled, code !== 3);
  }
  globalThis.authStub = opts => assert.equal(opts.allowDeviceCredential, true);
  assert.equal((await unlock()).success, true);
});
