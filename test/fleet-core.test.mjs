import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newMachine,
  draftFromName,
  parseMAC,
  cleanHost,
  isValidHost,
  classifyHost,
  resolveEndpoint,
  screenShareURL,
  buildRdpFile,
  sshURL,
  sshCommand,
  resolveQuickLink,
  discoverMachines,
  exportFleetBundle,
  importFleetBundle,
  matchRunner,
  matchLiveAgents,
} from '../public/fleet-core.js';

test('guessKind and draftFromName pick sensible defaults per OS', () => {
  const win = draftFromName('Workstation PC');
  assert.equal(win.kind, 'windowsPC');
  assert.equal(win.screenProtocol, 'rdp');
  assert.equal(win.screenPort, 3389);
  assert.equal(win.screenUsesSSH, false);

  const mac = draftFromName('Mac Studio');
  assert.equal(mac.kind, 'macStudio');
  assert.equal(mac.screenProtocol, 'vnc');
  assert.equal(mac.screenPort, 5900);
  assert.equal(mac.screenUsesSSH, true);

  const nas = draftFromName('Home NAS');
  assert.equal(nas.kind, 'nas');
  assert.equal(nas.screenProtocol, 'none');
});

test('parseMAC accepts colon, dash, and bare hex formats', () => {
  assert.equal(parseMAC('aa:bb:cc:dd:ee:ff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(parseMAC('00-00-5E-00-53-01'), '00:00:5E:00:53:01');
  assert.equal(parseMAC('00005e005301'), '00:00:5E:00:53:01');
  assert.equal(parseMAC('not-a-mac'), null);
});

test('cleanHost, isValidHost, and classifyHost auto-detect Tailscale vs Local cleanly', () => {
  assert.equal(cleanHost('https://studio.ts.net/foo'), 'studio.ts.net');
  assert.equal(isValidHost('studio.ts.net'), true);
  assert.equal(isValidHost('http://bad host/'), false);
  assert.equal(classifyHost('studio.tailnet.ts.net'), 'tailscale');
  assert.equal(classifyHost('100.88.12.5'), 'tailscale');
  assert.equal(classifyHost('192.168.1.42'), 'local');
  assert.equal(classifyHost('macbook.local'), 'local');
  assert.equal(classifyHost('studio'), 'ambiguous');
});

test('resolveEndpoint honors routePolicy and falls back to reachable endpoint', () => {
  const m = newMachine({
    name: 'Box',
    localHost: '192.0.2.20',
    tailscaleHost: 'box.ts.example',
    routePolicy: 'autoLocalFirst',
  });

  // Both reachable: prefers local
  assert.deepEqual(
    resolveEndpoint(m, { local: { ms: 4 }, tailscale: { ms: 22 } }),
    { host: '192.0.2.20', route: 'local', ms: 4 }
  );

  // Local unreachable, Tailscale reachable: automatically falls back to Tailscale
  assert.deepEqual(
    resolveEndpoint(m, { local: { ms: null }, tailscale: { ms: 22 } }),
    { host: 'box.ts.example', route: 'tailscale', ms: 22 }
  );

  // Pinned to Tailscale even when Local is faster
  const pinned = { ...m, routePolicy: 'tailscale' };
  assert.deepEqual(
    resolveEndpoint(pinned, { local: { ms: 2 }, tailscale: { ms: 25 } }),
    { host: 'box.ts.example', route: 'tailscale', ms: 25 }
  );
});

test('protocol URLs, RDP file generation, SSH commands, and quick links', () => {
  const win = newMachine({
    name: 'Workstation',
    kind: 'windowsPC',
    screenProtocol: 'rdp',
    screenPort: 3389,
    screenUsername: 'admin',
    sshPort: 2222,
    sshUsername: 'dev',
  });
  assert.equal(screenShareURL(win, '192.0.2.20'), 'rdp://full%20address=s:192.0.2.20:3389&username=s:admin');
  const rdp = buildRdpFile(win, '192.0.2.20');
  assert.match(rdp, /full address:s:192\.0\.2\.20:3389\r\n/);
  assert.match(rdp, /username:s:admin\r\n/);

  assert.equal(sshURL(win, '192.0.2.20'), 'ssh://dev@192.0.2.20:2222');
  assert.equal(sshCommand(win, '192.0.2.20'), 'ssh -p 2222 dev@192.0.2.20');
  assert.equal(sshCommand(win, '192.0.2.20', "echo 'hi'"), "ssh -p 2222 dev@192.0.2.20 'echo '\\''hi'\\'''");

  assert.equal(resolveQuickLink(':5000', 'nas.ts.example'), 'http://nas.ts.example:5000');
  assert.equal(resolveQuickLink('/status', 'nas.ts.example'), 'http://nas.ts.example/status');
  assert.equal(resolveQuickLink('https://example.com/app', 'nas.ts.example'), 'https://example.com/app');
});

test('discoverMachines, runner/agent matching, and Web<->iOS bundle round-trip', () => {
  const saved = [newMachine({ name: 'Mac Studio', runnerMatch: 'Mac Studio', localHost: 'studio.local' })];
  const runners = [
    { name: 'Mac Studio', models: [{ id: 'claude' }], jobs: [{ id: 'j1' }] },
    { name: 'Build Mini', models: [{ id: 'codex' }], jobs: [] },
  ];
  const live = [
    { id: 'a1', hostLabel: 'Mac Studio', status: 'running' },
    { id: 'a2', hostLabel: 'Build Mini', status: 'waiting' },
    { id: 'a3', hostLabel: 'Office PC', status: 'running' },
  ];

  assert.equal(matchRunner(saved[0], runners)?.name, 'Mac Studio');
  assert.equal(matchLiveAgents(saved[0], live).length, 1);

  const disc = discoverMachines(saved, runners, live);
  assert.deepEqual(disc.map(d => d.name), ['Build Mini', 'Office PC']);
  assert.equal(disc[0].isRunner, true);
  assert.equal(disc[0].agents, 1);

  const bundle = exportFleetBundle(saved);
  const imported = importFleetBundle(bundle, []);
  assert.equal(imported.added, 1);
  assert.equal(imported.updated, 0);
  assert.equal(imported.machines[0].name, 'Mac Studio');

  // Re-importing merges by name without duplicating
  const merged = importFleetBundle(bundle, imported.machines);
  assert.equal(merged.added, 0);
  assert.equal(merged.updated, 1);
  assert.equal(merged.machines.length, 1);
});
