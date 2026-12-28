// Pure Fleet logic shared by Flow Web (public/fleet.js) and unit tests.
// Keeps machine configs device-local and schema-compatible with Flow iOS (FleetStore.swift).

export const FLEET_STORAGE_KEY = 'flow.fleet.machines.v1';
export const FLEET_BUNDLE_FORMAT = 'flow-fleet-v1';

export const MACHINE_KINDS = [
  { id: 'macBook', title: 'MacBook', image: '/fleet/FleetMacBook.png', defaultScreen: 'vnc', defaultPort: 5900 },
  { id: 'macStudio', title: 'Mac Studio', image: '/fleet/FleetMacStudio.png', defaultScreen: 'vnc', defaultPort: 5900 },
  { id: 'macMini', title: 'Mac mini', image: '/fleet/FleetMacMini.png', defaultScreen: 'vnc', defaultPort: 5900 },
  { id: 'imac', title: 'iMac', image: '/fleet/FleetIMac.png', defaultScreen: 'vnc', defaultPort: 5900 },
  { id: 'windowsPC', title: 'Windows PC', image: '/fleet/FleetWindowsPC.png', defaultScreen: 'rdp', defaultPort: 3389 },
  { id: 'linuxServer', title: 'Linux Server', image: '/fleet/FleetLinuxServer.png', defaultScreen: 'none', defaultPort: 22 },
  { id: 'nas', title: 'NAS', image: '/fleet/FleetNAS.png', defaultScreen: 'none', defaultPort: 443 },
];

const KIND_MAP = new Map(MACHINE_KINDS.map(k => [k.id, k]));

export const ROUTE_POLICIES = [
  { id: 'autoTailscaleFirst', title: 'Automatic', badge: 'Tailscale first', auto: true },
  { id: 'autoLocalFirst', title: 'Automatic', badge: 'Local first', auto: true },
  { id: 'tailscale', title: 'Tailscale', badge: 'Tailscale', auto: false },
  { id: 'local', title: 'Local', badge: 'Local', auto: false },
];

const ROUTE_IDS = new Set(ROUTE_POLICIES.map(r => r.id));
const SCREEN_PROTOCOLS = new Set(['none', 'vnc', 'rdp']);
const SCREEN_CLIENTS = new Set(['automatic', 'jumpDesktop', 'screens', 'windowsApp']);
const SSH_CLIENTS = new Set(['automatic', 'termius', 'blink']);

export function kindMeta(id) {
  return KIND_MAP.get(id) || KIND_MAP.get('macBook');
}

export function routeMeta(id) {
  return ROUTE_POLICIES.find(r => r.id === id) || ROUTE_POLICIES[0];
}

export function guessKind(name) {
  const s = String(name || '').toLowerCase();
  if (s.includes('studio')) return 'macStudio';
  if (s.includes('mini')) return 'macMini';
  if (s.includes('imac')) return 'imac';
  if (s.includes('desktop') || s.includes('win') || /\bpc\b/.test(s)) return 'windowsPC';
  if (s.includes('nas') || s.includes('synology')) return 'nas';
  if (s.includes('server') || s.includes('vps') || s.includes('linux')) return 'linuxServer';
  return 'macBook';
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'm-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

const cleanStr = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const cleanPort = (v, fallback) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : fallback;
};

export function parseMAC(raw) {
  const hex = String(raw || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) return null;
  return hex.match(/.{2}/g).join(':');
}

// Cleans pasted addresses ("https://studio.ts.example/" -> "studio.ts.example") and rejects whitespace.
export function cleanHost(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  s = s.replace(/\/.*$/, '');
  return s.slice(0, 200);
}

export function isValidHost(raw) {
  const s = cleanHost(raw);
  if (!s) return false;
  if (/\s/.test(s)) return false;
  // Disallow stray credentials or illegal URL host chars
  if (/[@?#\\]/.test(s)) return false;
  return true;
}

// Auto-detects Tailscale addresses (*.ts.net, CGNAT 100.64.0.0/10) vs explicit local addresses
// (IPv4, *.local, localhost). Short bare hostnames without dots return 'ambiguous' so the UI lets
// users confirm Local vs Tailscale MagicDNS cleanly.
export function classifyHost(raw) {
  const s = cleanHost(raw).toLowerCase();
  if (!s) return null;
  if (s.endsWith('.ts.net')) return 'tailscale';
  const m = /^100\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (m) {
    const second = Number(m[1]);
    if (second >= 64 && second <= 127) return 'tailscale';
  }
  if (s === 'localhost' || s.endsWith('.local') || /^\d{1,3}(\.\d{1,3}){3}$/.test(s) || s.includes(':')) {
    return 'local';
  }
  return s.includes('.') ? 'local' : 'ambiguous';
}

function cleanLinks(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list.slice(0, 12)) {
    const target = cleanStr(item?.target, 300);
    if (!target) continue;
    out.push({
      id: cleanStr(item?.id, 64) || uid(),
      label: cleanStr(item?.label, 60) || target,
      target,
    });
  }
  return out;
}

function cleanCommands(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list.slice(0, 12)) {
    const command = cleanStr(item?.command, 500);
    if (!command) continue;
    out.push({
      id: cleanStr(item?.id, 64) || uid(),
      label: cleanStr(item?.label, 60) || command.slice(0, 32),
      command,
    });
  }
  return out;
}

export function newMachine(overrides = {}) {
  const kind = KIND_MAP.has(overrides.kind) ? overrides.kind : 'macBook';
  const meta = kindMeta(kind);
  const screenProtocol = SCREEN_PROTOCOLS.has(overrides.screenProtocol) ? overrides.screenProtocol : meta.defaultScreen;
  const defaultScreenPort = screenProtocol === 'rdp' ? 3389 : 5900;
  return normalizeMachine({
    id: uid(),
    name: '',
    subtitle: '',
    kind,
    runnerMatch: '',
    localHost: '',
    tailscaleHost: '',
    routePolicy: 'autoTailscaleFirst',
    screenProtocol,
    screenPort: defaultScreenPort,
    screenUsername: '',
    screenUsesSSH: screenProtocol === 'vnc',
    screenClient: 'automatic',
    sshEnabled: true,
    sshPort: 22,
    sshUsername: '',
    sshClient: 'automatic',
    macAddress: '',
    webEndpoint: '',
    quickLinks: [],
    quickCommands: [],
    ...overrides,
  });
}

export function normalizeMachine(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = KIND_MAP.has(raw.kind) ? raw.kind : 'macBook';
  const meta = kindMeta(kind);
  const screenProtocol = SCREEN_PROTOCOLS.has(raw.screenProtocol) ? raw.screenProtocol : meta.defaultScreen;
  const defaultScreenPort = screenProtocol === 'rdp' ? 3389 : 5900;
  const webEndpoint = cleanStr(raw.webEndpoint, 300);
  let quickLinks = cleanLinks(raw.quickLinks);
  // Migrate single webEndpoint from iOS into quickLinks view helper without losing webEndpoint field.
  return {
    id: cleanStr(raw.id, 64) || uid(),
    name: cleanStr(raw.name, 120),
    subtitle: cleanStr(raw.subtitle, 160),
    kind,
    runnerMatch: cleanStr(raw.runnerMatch, 120),
    localHost: cleanStr(raw.localHost, 200),
    tailscaleHost: cleanStr(raw.tailscaleHost, 200),
    routePolicy: ROUTE_IDS.has(raw.routePolicy) ? raw.routePolicy : 'autoTailscaleFirst',
    screenProtocol,
    screenPort: cleanPort(raw.screenPort, defaultScreenPort),
    screenUsername: cleanStr(raw.screenUsername, 120),
    screenUsesSSH: Boolean(raw.screenUsesSSH),
    screenClient: SCREEN_CLIENTS.has(raw.screenClient) ? raw.screenClient : 'automatic',
    sshEnabled: raw.sshEnabled !== false,
    sshPort: cleanPort(raw.sshPort, 22),
    sshUsername: cleanStr(raw.sshUsername, 120),
    sshClient: SSH_CLIENTS.has(raw.sshClient) ? raw.sshClient : 'automatic',
    macAddress: cleanStr(raw.macAddress, 32),
    webEndpoint,
    quickLinks,
    quickCommands: cleanCommands(raw.quickCommands),
  };
}

export function draftFromName(name) {
  const kind = guessKind(name);
  const meta = kindMeta(kind);
  return newMachine({
    name: cleanStr(name, 120),
    kind,
    runnerMatch: cleanStr(name, 120),
    screenProtocol: meta.defaultScreen,
    screenPort: meta.defaultScreen === 'rdp' ? 3389 : 5900,
    screenUsesSSH: meta.defaultScreen === 'vnc',
  });
}

export function probePortOf(m) {
  if (m.sshEnabled && m.sshPort) return m.sshPort;
  if (m.screenProtocol !== 'none' && m.screenPort) return m.screenPort;
  const firstLink = m.webEndpoint || m.quickLinks?.[0]?.target || '';
  const match = /^:(\d{1,5})/.exec(firstLink);
  if (match) return cleanPort(Number(match[1]), 22);
  return 22;
}

export function matchesMachineName(machine, targetName) {
  const target = cleanStr(targetName).toLowerCase();
  if (!target) return false;
  const rm = cleanStr(machine.runnerMatch).toLowerCase();
  if (rm && rm === target) return true;
  return cleanStr(machine.name).toLowerCase() === target;
}

export function resolveEndpoint(machine, probe) {
  const local = cleanStr(machine.localHost);
  const ts = cleanStr(machine.tailscaleHost);
  const localMs = typeof probe?.local?.ms === 'number' ? probe.local.ms : null;
  const tsMs = typeof probe?.tailscale?.ms === 'number' ? probe.tailscale.ms : null;

  switch (machine.routePolicy) {
    case 'tailscale':
      if (ts) return { host: ts, route: 'tailscale', ms: tsMs };
      if (local) return { host: local, route: 'local', ms: localMs };
      return null;
    case 'local':
      if (local) return { host: local, route: 'local', ms: localMs };
      if (ts) return { host: ts, route: 'tailscale', ms: tsMs };
      return null;
    case 'autoLocalFirst':
      if (local && localMs !== null) return { host: local, route: 'local', ms: localMs };
      if (ts && tsMs !== null) return { host: ts, route: 'tailscale', ms: tsMs };
      if (local) return { host: local, route: 'local', ms: localMs };
      if (ts) return { host: ts, route: 'tailscale', ms: tsMs };
      return null;
    case 'autoTailscaleFirst':
    default:
      if (ts && tsMs !== null) return { host: ts, route: 'tailscale', ms: tsMs };
      if (local && localMs !== null) return { host: local, route: 'local', ms: localMs };
      if (ts) return { host: ts, route: 'tailscale', ms: tsMs };
      if (local) return { host: local, route: 'local', ms: localMs };
      return null;
  }
}

export function screenShareURL(machine, host) {
  if (!host || machine.screenProtocol === 'none') return null;
  const user = cleanStr(machine.screenUsername);
  const encUser = user ? `${encodeURIComponent(user)}@` : '';
  const encHost = encodeURIComponent(host);
  if (machine.screenClient === 'screens') {
    const port = machine.screenPort !== 5900 ? `:${machine.screenPort}` : '';
    return `screens://${encUser}${encHost}${port}`;
  }
  if (machine.screenClient === 'jumpDesktop') {
    const proto = machine.screenProtocol === 'rdp' ? 'rdp' : 'vnc';
    return `jump://${proto}/${encUser}${encHost}:${machine.screenPort}`;
  }
  if (machine.screenProtocol === 'rdp') {
    const parts = [`full%20address=s:${encHost}:${machine.screenPort}`];
    if (user) parts.push(`username=s:${encodeURIComponent(user)}`);
    return `rdp://${parts.join('&')}`;
  }
  const port = machine.screenPort !== 5900 ? `:${machine.screenPort}` : '';
  return `vnc://${encUser}${encHost}${port}`;
}

export function buildRdpFile(machine, host) {
  const safeHost = cleanStr(host).replace(/[\r\n]/g, '');
  if (!safeHost) return '';
  const port = cleanPort(machine.screenPort, 3389);
  const user = cleanStr(machine.screenUsername).replace(/[\r\n]/g, '');
  const lines = [
    `full address:s:${safeHost}:${port}`,
    'prompt for credentials:i:1',
    'administrative session:i:0',
    'dynamic resolution:i:1',
    'audiomode:i:0',
  ];
  if (user) lines.push(`username:s:${user}`);
  return lines.join('\r\n') + '\r\n';
}

export function sshURL(machine, host) {
  if (!host || !machine.sshEnabled) return null;
  const user = cleanStr(machine.sshUsername);
  const auth = user ? `${encodeURIComponent(user)}@` : '';
  const port = machine.sshPort !== 22 ? `:${machine.sshPort}` : '';
  return `ssh://${auth}${encodeURIComponent(host)}${port}`;
}

export function sshCommand(machine, host, remoteCmd = '') {
  if (!host) return '';
  const user = cleanStr(machine.sshUsername);
  const target = user ? `${user}@${host}` : host;
  const base = machine.sshPort === 22 ? `ssh ${target}` : `ssh -p ${machine.sshPort} ${target}`;
  const cmd = cleanStr(remoteCmd, 500);
  if (!cmd) return base;
  const escaped = cmd.replace(/'/g, "'\\''");
  return `${base} '${escaped}'`;
}

export function resolveQuickLink(target, host) {
  const raw = cleanStr(target, 300);
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (!host) return null;
  if (raw.startsWith(':') || raw.startsWith('/')) return `http://${host}${raw}`;
  return `http://${host}/${raw}`;
}

export function allQuickLinks(machine) {
  const list = [...(machine.quickLinks || [])];
  if (machine.webEndpoint && !list.some(l => l.target === machine.webEndpoint)) {
    list.unshift({ id: 'web-endpoint', label: 'Web Console', target: machine.webEndpoint, legacy: true });
  }
  return list;
}

export function matchRunner(machine, runners = []) {
  return (runners || []).find(r => matchesMachineName(machine, r.name)) || null;
}

export function matchLiveAgents(machine, liveAgents = []) {
  return (liveAgents || []).filter(a => {
    const label = a.hostLabel || a.host || '';
    return matchesMachineName(machine, label);
  });
}

export function discoverMachines(saved = [], runners = [], liveAgents = []) {
  const byKey = new Map();
  const isSaved = name => saved.some(m => matchesMachineName(m, name));

  for (const r of runners || []) {
    const name = cleanStr(r?.name);
    if (!name || isSaved(name)) continue;
    byKey.set(name.toLowerCase(), {
      name,
      isRunner: true,
      models: Array.isArray(r.models) ? r.models.length : 0,
      jobs: Array.isArray(r.jobs) ? r.jobs.length : 0,
      agents: 0,
    });
  }

  for (const a of liveAgents || []) {
    const name = cleanStr(a?.hostLabel || a?.host);
    if (!name || isSaved(name)) continue;
    const key = name.toLowerCase();
    const prev = byKey.get(key);
    if (prev) {
      prev.agents += 1;
    } else {
      byKey.set(key, { name, isRunner: false, models: 0, jobs: 0, agents: 1 });
    }
  }

  return [...byKey.values()].sort((a, b) => (b.agents - a.agents) || a.name.localeCompare(b.name));
}

export function exportFleetBundle(machines = []) {
  return JSON.stringify({
    format: FLEET_BUNDLE_FORMAT,
    machines: machines.map(normalizeMachine).filter(m => m && m.name),
  }, null, 2);
}

export function importFleetBundle(rawText, existing = []) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || ''));
  } catch {
    throw new Error('Could not parse Fleet JSON.');
  }
  const incomingRaw = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.machines)
      ? parsed.machines
      : null;
  if (!incomingRaw) throw new Error('Expected a Fleet bundle or array of machines.');

  const out = existing.map(normalizeMachine).filter(Boolean);
  let added = 0;
  let updated = 0;

  for (const item of incomingRaw) {
    const clean = normalizeMachine(item);
    if (!clean || !clean.name) continue;
    const byId = out.findIndex(m => m.id === clean.id);
    const byName = byId >= 0 ? byId : out.findIndex(m => m.name.toLowerCase() === clean.name.toLowerCase());
    if (byName >= 0) {
      out[byName] = { ...clean, id: out[byName].id };
      updated += 1;
    } else {
      out.push(clean);
      added += 1;
    }
  }

  return { machines: out, added, updated };
}
