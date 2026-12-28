// AgentFlow › Fleet: device-local machine connections for Flow Web & Flow Desktop.
// Guided 3-field Quick Setup, progressive-disclosure #inspector, 1-click card launch,
// Flow-native controls, Runner models/jobs, Wake & Connect, and Web <-> iOS transfer.

import {icon} from './icons.js';
import {$,esc,ib} from './ui.js';
import {detailModal,paintDetail,ask} from './modal.js';
import {
  FLEET_STORAGE_KEY,
  MACHINE_KINDS,
  kindMeta,
  routeMeta,
  newMachine,
  normalizeMachine,
  draftFromName,
  parseMAC,
  cleanHost,
  isValidHost,
  classifyHost,
  probePortOf,
  resolveEndpoint,
  screenShareURL,
  buildRdpFile,
  sshURL,
  sshCommand,
  resolveQuickLink,
  allQuickLinks,
  matchRunner,
  matchLiveAgents,
  discoverMachines,
  exportFleetBundle,
  importFleetBundle,
  uid,
} from './fleet-core.js';

let machines = loadMachines();
let liveAgents = [];
let probes = new Map();       // id -> { local: { ms, checking }, tailscale: { ms, checking }, checkedAt }
let waking = new Map();       // id -> { connectAfter, attempt, timer }
let detailsOpen = new Set();  // machine ids with Connection details expanded
let addingLinkFor = null;     // machine id currently showing inline Add link form
let addingCmdFor = null;      // machine id currently showing inline Add command form
let addingFallbackFor = null; // machine id currently showing inline Add fallback route form
let draftNewIds = new Set();  // brand-new machines never saved with a host yet (safe to discard on Cancel)
let setupRouteChoice = new Map(); // id -> 'tailscale' | 'local' (explicit override in Quick Setup)
let draftSetup = new Map();   // id -> { name, host, user } preserved across kind switches
let draftLink = { label: '', target: '' };
let draftCmd = { label: '', command: '' };
let draftFallback = '';
let pendingFocus = null;      // element id to focus after next inspector render

let onUpdate = () => {};
let showToast = () => {};
let openOffice = () => {};
let selectMachineCb = () => {};
let liveTimer = null;

function loadMachines() {
  try {
    const raw = localStorage.getItem(FLEET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeMachine).filter(Boolean);
  } catch {
    return [];
  }
}

function saveMachines() {
  try {
    localStorage.setItem(FLEET_STORAGE_KEY, JSON.stringify(machines));
  } catch { /* private mode */ }
}

const desktopFleet = () => globalThis.window?.flowDesktop?.fleet || null;
const hasHost = m => Boolean(cleanHost(m.tailscaleHost) || cleanHost(m.localHost));
const inSetupMode = m => draftNewIds.has(m.id) || !hasHost(m);

export function configure(opts = {}) {
  if (opts.onUpdate) onUpdate = opts.onUpdate;
  if (opts.toast) showToast = opts.toast;
  if (opts.openOffice) openOffice = opts.openOffice;
  if (opts.onSelect) selectMachineCb = opts.onSelect;
}

export function count() { return machines.length; }
export function list() { return machines; }
export function getMachine(id) { return machines.find(m => m.id === id) || null; }

function clearInlineDrafts() {
  addingLinkFor = null;
  addingCmdFor = null;
  addingFallbackFor = null;
  draftLink = { label: '', target: '' };
  draftCmd = { label: '', command: '' };
  draftFallback = '';
}

export function addMachine(overrides = {}) {
  const meta = kindMeta(overrides.kind || 'macBook');
  const m = newMachine({
    name: overrides.name ?? meta.title,
    kind: meta.id,
    screenProtocol: meta.defaultScreen,
    screenPort: meta.defaultScreen === 'rdp' ? 3389 : 5900,
    screenUsesSSH: false,
    ...overrides,
  });
  machines.push(m);
  saveMachines();
  if (!hasHost(m)) {
    draftNewIds.add(m.id);
    draftSetup.set(m.id, { name: m.name, host: '', user: '' });
    pendingFocus = 'fl-setup-host';
  }
  clearInlineDrafts();
  selectMachineCb(m.id);
  onUpdate();
  return m;
}

export function addDiscovered(name) {
  const m = draftFromName(name);
  m.screenUsesSSH = false;
  machines.push(m);
  saveMachines();
  draftNewIds.add(m.id);
  draftSetup.set(m.id, { name: m.name, host: '', user: '' });
  pendingFocus = 'fl-setup-host';
  clearInlineDrafts();
  selectMachineCb(m.id);
  onUpdate();
  return m;
}

// Never interrupt typing or open inline add/setup forms during background 8s live-agent polls.
function shouldDeferInspectorRefresh() {
  if (addingLinkFor || addingCmdFor || addingFallbackFor) return true;
  const active = document.activeElement;
  const insp = $('#inspector');
  if (active && insp && insp.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return true;
  return false;
}

export async function refreshLiveAgents() {
  try {
    const r = await fetch('/api/v1/office/agents', { credentials: 'same-origin' });
    if (!r.ok) return;
    const data = await r.json();
    if (Array.isArray(data?.agents)) {
      const prev = JSON.stringify(liveAgents);
      const next = JSON.stringify(data.agents);
      liveAgents = data.agents;
      if (prev !== next && !shouldDeferInspectorRefresh()) {
        const active = document.activeElement;
        const focusQuick = active?.dataset?.flQuick || null;
        const focusCard = !focusQuick ? (active?.dataset?.machine || null) : null;
        onUpdate();
        if (focusQuick || focusCard) {
          requestAnimationFrame(() => {
            const sel = focusQuick
              ? `[data-fl-quick="${CSS.escape(focusQuick)}"]`
              : `[data-machine="${CSS.escape(focusCard)}"]`;
            document.querySelector(sel)?.focus({ preventScroll: true });
          });
        }
      }
    }
  } catch { /* offline or unauthenticated */ }
}

export function startLivePolling() {
  if (liveTimer) return;
  refreshLiveAgents();
  liveTimer = setInterval(refreshLiveAgents, 8000);
}

export function stopLivePolling() {
  if (!liveTimer) return;
  clearInterval(liveTimer);
  liveTimer = null;
}

export async function probeMachine(m) {
  const bridge = desktopFleet();
  if (!bridge?.probe || !hasHost(m)) return null;
  const port = probePortOf(m);
  const prev = probes.get(m.id) || {};
  probes.set(m.id, {
    local: m.localHost ? { ms: prev.local?.ms ?? null, checking: true } : { ms: null, checking: false },
    tailscale: m.tailscaleHost ? { ms: prev.tailscale?.ms ?? null, checking: true } : { ms: null, checking: false },
    checkedAt: prev.checkedAt || null,
  });
  if (!shouldDeferInspectorRefresh()) onUpdate();

  const [locRes, tsRes] = await Promise.all([
    m.localHost ? bridge.probe(m.localHost, port).catch(() => ({ ok: false })) : Promise.resolve({ ok: false }),
    m.tailscaleHost ? bridge.probe(m.tailscaleHost, port).catch(() => ({ ok: false })) : Promise.resolve({ ok: false }),
  ]);

  const result = {
    local: { ms: locRes?.ok ? locRes.ms : null, checking: false },
    tailscale: { ms: tsRes?.ok ? tsRes.ms : null, checking: false },
    checkedAt: Date.now(),
  };
  probes.set(m.id, result);
  if (!shouldDeferInspectorRefresh()) onUpdate();
  return result;
}

export async function probeAll() {
  const bridge = desktopFleet();
  await refreshLiveAgents();
  if (!bridge?.probe) {
    showToast('Runners & live agents refreshed. Open Flow Desktop for live TCP pings.');
    return;
  }
  await Promise.all(machines.filter(hasHost).map(m => probeMachine(m)));
  showToast('Checked Local and Tailscale routes.');
}

function signalBarsHtml(ms) {
  const active = ms == null ? 0 : ms < 25 ? 3 : ms < 90 ? 2 : 1;
  const cls = ms != null && ms >= 90 ? 'warn' : 'on';
  return `<span class="fl-bars" aria-hidden="true">${[0, 1, 2].map(i => `<i class="${i < active ? cls : ''}"></i>`).join('')}</span>`;
}

function protoSummary(m) {
  const parts = [];
  if (m.screenProtocol === 'vnc') parts.push('VNC');
  else if (m.screenProtocol === 'rdp') parts.push('RDP');
  if (m.sshEnabled) parts.push('SSH');
  if (parseMAC(m.macAddress) && parts.length < 2) parts.push('WoL');
  if (allQuickLinks(m).length && parts.length < 2) parts.push('WEB');
  return parts.join(' · ');
}

function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)}m ago`;
  if (s < 129600) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

function isOnlineViaFlow(m, runners) {
  if (matchLiveAgents(m, liveAgents).length > 0) return true;
  const r = matchRunner(m, runners);
  if (r?.reported && Date.now() - Date.parse(r.reported) < 15 * 60 * 1000) return true;
  return false;
}

// Updates a card's title/subtitle in place without re-rendering #inspector while typing.
function syncCardDOM(m) {
  const card = document.querySelector(`.fl-card[data-machine="${CSS.escape(m.id)}"]`);
  if (!card) return;
  const meta = kindMeta(m.kind);
  const nameEl = card.querySelector('.fl-name');
  if (nameEl) nameEl.textContent = m.name || meta.title;
  const subEl = card.querySelector('.fl-sub');
  if (subEl) subEl.textContent = m.subtitle || (hasHost(m) ? (resolveEndpoint(m, probes.get(m.id))?.host || '') : 'Enter address to connect');
  const img = card.querySelector('.fl-hw img');
  if (img && img.getAttribute('src') !== meta.image) img.setAttribute('src', meta.image);
}

// Called right after agentflow.js paints #inspector so autofocus lands reliably.
export function afterInspectorRender(pane) {
  if (!pendingFocus) return;
  const id = pendingFocus;
  pendingFocus = null;
  const apply = () => {
    const target = pane.querySelector(`#${CSS.escape(id)}`);
    if (!target) return;
    target.focus({ preventScroll: true });
    if (typeof target.setSelectionRange === 'function' && target.value) {
      try { target.setSelectionRange(target.value.length, target.value.length); } catch {}
    }
  };
  apply();
  // Ensure focus sticks even if a modal dialog was finishing teardown on the same frame.
  requestAnimationFrame(apply);
}

export function renderView({ query = '', runners = [], selectedId = null } = {}) {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? machines.filter(m =>
        `${m.name} ${m.subtitle} ${m.localHost} ${m.tailscaleHost} ${m.runnerMatch}`.toLowerCase().includes(q)
      )
    : machines;
  const discovered = discoverMachines(machines, runners, liveAgents);
  const hasDesktop = Boolean(desktopFleet());

  let onlineCount = 0;
  const rtts = [];
  for (const m of machines) {
    const ep = resolveEndpoint(m, probes.get(m.id));
    if (ep?.ms != null) {
      onlineCount += 1;
      rtts.push(ep.ms);
    } else if (isOnlineViaFlow(m, runners)) {
      onlineCount += 1;
    }
  }
  const avgMs = rtts.length ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null;

  if (!machines.length && !discovered.length) {
    return `<div class="fl-scroll" data-view="fleet"><div class="fl-empty">
      <div class="fl-empty-hw">
        <img src="/fleet/FleetMacStudio.png" alt="">
        <img src="/fleet/FleetMacBook.png" alt="" style="height:68px">
        <img src="/fleet/FleetWindowsPC.png" alt="">
      </div>
      <strong>Connect your fleet</strong>
      <p>Pick a machine below and enter its Tailscale or local address—connect in one click via Screen Sharing, Remote Desktop, or SSH.</p>
      <div class="fl-presets">
        <button type="button" class="txt primary" data-fl-preset="macBook">${icon('plus', 12)}Mac</button>
        <button type="button" class="txt" data-fl-preset="windowsPC">${icon('plus', 12)}Windows PC</button>
        <button type="button" class="txt" data-fl-preset="nas">${icon('plus', 12)}NAS</button>
        <button type="button" class="txt" data-fl-preset="linuxServer">${icon('plus', 12)}Linux Server</button>
      </div>
      <div class="fl-presets">
        <button type="button" class="txt" data-fl="transfer">${icon('copy', 12)}Import from iOS / JSON</button>
      </div>
      <div class="fl-note">Saved only in this browser—never uploaded to Flow.</div>
    </div></div>`;
  }

  const cardsHtml = filtered.map(m => {
    const meta = kindMeta(m.kind);
    const p = probes.get(m.id);
    const ep = resolveEndpoint(m, p);
    const attached = matchLiveAgents(m, liveAgents);
    const waiting = attached.some(a => a.status === 'waiting');
    const runner = matchRunner(m, runners);
    const flowOnline = isOnlineViaFlow(m, runners);
    const configured = hasHost(m);
    const hasBoth = Boolean(cleanHost(m.tailscaleHost) && cleanHost(m.localHost));

    let rttHtml = '';
    if (!configured) {
      rttHtml = `<span class="fl-tag setup">Finish setup</span>`;
    } else if (ep?.ms != null) {
      rttHtml = `<span class="fl-rtt">${signalBarsHtml(ep.ms)}${ep.ms}ms</span>`;
    } else if (p?.local?.checking || p?.tailscale?.checking) {
      rttHtml = `<span class="fl-rtt muted">Checking…</span>`;
    } else if (flowOnline) {
      rttHtml = `<span class="fl-rtt"><i class="fl-dot"></i>Online</span>`;
    } else {
      rttHtml = `<span class="fl-rtt muted">${ep?.route === 'tailscale' ? 'Tailscale' : 'Local'}</span>`;
    }

    const badge = attached.length
      ? `<span class="fl-tag${waiting ? ' wait' : ''}">${waiting ? 'Needs you' : `${attached.length} active`}</span>`
      : runner
        ? `<span class="fl-tag">${runner.models?.length || 0} models</span>`
        : '';

    const quickConnectLabel = m.screenProtocol === 'rdp' ? 'RDP ↗' : m.screenProtocol === 'vnc' ? 'Screen ↗' : m.sshEnabled ? 'SSH ↗' : '';
    const quickBtn = configured && quickConnectLabel
      ? `<button type="button" class="fl-qconn" data-fl-quick="${esc(m.id)}" title="Connect to ${esc(m.name)}">${quickConnectLabel}</button>`
      : (protoSummary(m) ? `<span class="fl-proto">${esc(protoSummary(m))}</span>` : '');

    // Avoid repeating "Tailscale"/"Local" at top & bottom, or duplicating protocol/name.
    const footLeft = !configured
      ? 'Not set up'
      : hasBoth
        ? routeMeta(m.routePolicy).badge
        : (protoSummary(m) || meta.title);

    return `<div class="fl-card${m.id === selectedId ? ' sel' : ''}" role="button" tabindex="0" data-machine="${esc(m.id)}" aria-pressed="${m.id === selectedId}">
      <div class="fl-card-t">${rttHtml}${badge}</div>
      <div class="fl-hw"><img src="${esc(meta.image)}" alt="${esc(meta.title)}"></div>
      <div class="fl-card-meta">
        <div class="fl-name">${esc(m.name || meta.title)}</div>
        <div class="fl-sub">${esc(m.subtitle || (configured ? ep.host : 'Enter address to connect'))}</div>
      </div>
      <div class="fl-foot">
        <span>${esc(footLeft)}</span>
        <span class="fl-foot-r">${quickBtn}</span>
      </div>
    </div>`;
  }).join('');

  const discoveredHtml = discovered.length ? `<div class="fl-disc">
    <div class="fl-disc-h"><span>Discovered from Flow</span><span>${discovered.length}</span></div>
    ${discovered.map(d => {
      const m = draftFromName(d.name);
      const meta = kindMeta(m.kind);
      const bits = [];
      if (d.agents) bits.push(`${d.agents} live ${d.agents === 1 ? 'agent' : 'agents'}`);
      if (d.isRunner) bits.push(`Runner · ${d.models} models${d.jobs ? ` · ${d.jobs} jobs` : ''}`);
      return `<div class="fl-disc-row">
        <div class="fl-disc-img"><img src="${esc(meta.image)}" alt=""></div>
        <div class="fl-disc-m"><b>${esc(d.name)}</b><span>${esc(bits.join(' · ') || 'Seen in Flow')}</span></div>
        <button type="button" class="txt" data-fl-add-discovered="${esc(d.name)}">${icon('plus', 12)}Add</button>
      </div>`;
    }).join('')}
  </div>` : '';

  const statSummary = hasDesktop || onlineCount > 0
    ? `<i class="fl-dot${onlineCount ? '' : ' off'}"></i>${onlineCount}/${machines.length} online${avgMs != null ? ` · avg ${avgMs}ms` : ''}`
    : `${icon('server', 13)}${machines.length} ${machines.length === 1 ? 'machine' : 'machines'}`;

  return `<div class="fl-scroll" data-view="fleet"><div class="fl-wrap">
    <div class="fl-head">
      <span class="fl-stat">${statSummary}</span>
      <div class="fl-head-r">
        <button type="button" class="txt" data-fl="probe">${icon(hasDesktop ? 'zap' : 'server', 12)}${hasDesktop ? 'Check routes' : 'Refresh'}</button>
        <button type="button" class="txt" data-fl="transfer">${icon('copy', 12)}Web ↔ iOS</button>
      </div>
    </div>
    ${filtered.length ? `<div class="fl-grid">${cardsHtml}</div>` : machines.length ? '<p class="af-none">No machines match your search.</p>' : ''}
    ${discoveredHtml}
    <div class="fl-quiet-foot">
      <span>Saved only in this browser · never uploaded to Flow</span>
      <span>${hasDesktop ? 'Flow Desktop: live TCP pings & Wake-on-LAN active' : 'Open in Flow Desktop for live TCP pings & Wake-on-LAN'}</span>
    </div>
  </div></div>`;
}

// Guided 3-field Quick Setup inspector for unconfigured machines (zero clutter!)
function renderQuickSetupHtml(m) {
  const meta = kindMeta(m.kind);
  const draft = draftSetup.get(m.id);
  const curName = draft?.name ?? m.name;
  const existingHost = draft?.host ?? (cleanHost(m.tailscaleHost) || cleanHost(m.localHost));
  const curUser = draft?.user ?? (m.sshUsername || m.screenUsername || '');
  const detected = existingHost ? classifyHost(existingHost) : null;
  const effectiveRoute = setupRouteChoice.get(m.id) || (detected === 'tailscale' ? 'tailscale' : 'local');

  let hintText = 'Paste a Tailscale name (*.ts.net / 100.x) or local IP / .local hostname.';
  let hintCls = '';
  if (existingHost) {
    if (!isValidHost(existingHost)) {
      hintText = 'Address cannot contain spaces or special characters.';
      hintCls = ' err';
    } else if (detected === 'tailscale') {
      hintText = 'Detected: Tailscale';
      hintCls = ' ok';
    } else if (detected === 'local') {
      hintText = 'Detected: Local network';
      hintCls = ' ok';
    } else if (setupRouteChoice.has(m.id)) {
      hintText = setupRouteChoice.get(m.id) === 'tailscale' ? 'Will save as: Tailscale' : 'Will save as: Local network';
      hintCls = ' ok';
    } else {
      hintText = 'Short name — pick route (defaults to Local):';
      hintCls = '';
    }
  }

  const presetKinds = [
    { id: 'macBook', label: 'Mac' },
    { id: 'windowsPC', label: 'Windows' },
    { id: 'nas', label: 'NAS' },
    { id: 'linuxServer', label: 'Linux' },
  ];
  const activePreset = ['macBook', 'macStudio', 'macMini', 'imac'].includes(m.kind) ? 'macBook' : m.kind;
  const isNew = draftNewIds.has(m.id);

  return `<div class="fl-insp-head">
    <div class="fl-ihero">
      <div class="fl-ithumb"><img src="${esc(meta.image)}" alt=""></div>
      <div class="fl-ihero-m">
        <div style="font-size:14px;font-weight:650;color:var(--ink)">Set up ${esc(curName || meta.title)}</div>
        <div class="fl-note">Takes 10 seconds · saved only on this device</div>
      </div>
      <div class="fl-head-acts">
        ${ib('x', 'Close', { attrs: 'data-fl-act="close"' })}
      </div>
    </div>
  </div>
  <div class="fl-ibody fl-setup" id="fl-setup-form" data-machine-id="${esc(m.id)}">
    <div class="fl-sf">
      <label>Machine type</label>
      <div class="seg wide" role="group" aria-label="Machine type">
        ${presetKinds.map(p => `<button type="button" class="${activePreset === p.id ? 'on' : ''}" data-fl-setup-kind="${p.id}">${p.label}</button>`).join('')}
      </div>
    </div>

    <div class="fl-sf">
      <label for="fl-setup-name">Name</label>
      <input id="fl-setup-name" value="${esc(curName)}" placeholder="e.g. Mac Studio, Workstation PC" maxlength="120" autocomplete="off">
    </div>

    <div class="fl-sf">
      <label for="fl-setup-host">Tailscale or local address</label>
      <input id="fl-setup-host" value="${esc(existingHost)}" placeholder="studio.tailnet.ts.net or 192.168.1.42" maxlength="200" autocomplete="off" spellcheck="false">
      <div class="fl-host-row">
        <div id="fl-host-hint" class="fl-host-hint${hintCls}">${esc(hintText)}</div>
        <div class="fl-route-pick" role="group" aria-label="Save address as" id="fl-route-pick">
          <button type="button" class="${effectiveRoute === 'local' ? 'on' : ''}" data-fl-setup-route="local">Local</button>
          <button type="button" class="${effectiveRoute === 'tailscale' ? 'on' : ''}" data-fl-setup-route="tailscale">Tailscale</button>
        </div>
      </div>
    </div>

    <div class="fl-sf">
      <label for="fl-setup-user">Username <span class="fl-opt">optional</span></label>
      <input id="fl-setup-user" value="${esc(curUser)}" placeholder="e.g. joe" maxlength="120" autocomplete="off" spellcheck="false">
    </div>

    <div class="fl-setup-acts">
      <button type="button" class="fl-btn-pri" data-fl-act="finishSetup">Save &amp; Ready to Connect</button>
      <button type="button" class="txt" data-fl-act="cancelSetup">${isNew ? 'Cancel' : 'Close'}</button>
    </div>
  </div>`;
}

export function renderInspectorHtml(id, { runners = [] } = {}) {
  const m = getMachine(id);
  if (!m) return '';
  if (inSetupMode(m)) return renderQuickSetupHtml(m);

  const meta = kindMeta(m.kind);
  const p = probes.get(m.id);
  const ep = resolveEndpoint(m, p);
  const host = ep?.host || '';
  const attached = matchLiveAgents(m, liveAgents);
  const runner = matchRunner(m, runners);
  const flowOnline = isOnlineViaFlow(m, runners);
  const mac = parseMAC(m.macAddress);
  const links = allQuickLinks(m);
  const wakeState = waking.get(m.id);
  const hasDesktop = Boolean(desktopFleet());
  const hasBothHosts = Boolean(cleanHost(m.tailscaleHost) && cleanHost(m.localHost));
  const advOpen = detailsOpen.has(m.id);

  let liveText = ep?.route === 'tailscale' ? `Tailscale · ${host}` : `Local · ${host}`;
  let liveOff = false;
  if (ep?.ms != null) {
    liveText = `Online · ${ep.route === 'tailscale' ? 'Tailscale' : 'Local'} · ${ep.ms}ms`;
  } else if (flowOnline) {
    liveText = runner?.reported ? `Online via Flow · ${ago(runner.reported)}` : 'Online · live agents active';
  } else {
    liveOff = true;
  }

  const screenAction = m.screenProtocol !== 'none'
    ? `<button type="button" id="fl-primary-act" class="fl-btn-pri" data-fl-act="screen">
        <span>${m.screenProtocol === 'rdp' ? 'Remote Desktop' : 'Screen Sharing'}</span>
        <span class="fl-mono">${m.screenProtocol === 'rdp' ? '.rdp' : 'vnc://'} · :${m.screenPort}</span>
      </button>`
    : '';

  const sshAction = m.sshEnabled
    ? `<div class="fl-btn-row">
        <button type="button"${m.screenProtocol === 'none' ? ' id="fl-primary-act"' : ''} class="fl-btn-sec" data-fl-act="ssh">
          <span>SSH Terminal</span>
          <span class="fl-mono">:${m.sshPort}</span>
        </button>
        <button type="button" class="fl-btn-sec" data-fl-act="copySsh" title="Copy ssh command">Copy</button>
      </div>`
    : '';

  const wakeAction = mac
    ? (hasDesktop
        ? `<div class="fl-btn-row">
            <button type="button" class="fl-btn-sec fl-btn-wake" data-fl-act="wakeConnect"${wakeState ? ' disabled' : ''}>
              <span>${wakeState ? 'Waking & waiting…' : 'Wake & Connect'}</span>
              <span class="fl-mono">${esc(mac)}</span>
            </button>
            <button type="button" class="fl-btn-sec fl-btn-wake" data-fl-act="wakeOnly"${wakeState ? ' disabled' : ''} title="Send Wake-on-LAN packet only">Wake</button>
          </div>`
        : `<button type="button" class="fl-btn-sec fl-btn-wake" data-fl-act="wakeOnly" title="Wake-on-LAN requires Flow Desktop; click to copy MAC">
            <span>Copy MAC (WoL)</span>
            <span class="fl-mono">${esc(mac)}</span>
          </button>`)
    : '';

  const wakeBanner = wakeState
    ? `<div class="fl-wake-banner"><span>Magic packet sent · polling (${wakeState.attempt}/15)…</span><button type="button" class="txt" data-fl-act="cancelWake">Cancel</button></div>`
    : '';

  // Route section: dual-path .seg.wide when both hosts exist; single row + inline fallback input otherwise.
  const isAuto = m.routePolicy === 'autoTailscaleFirst' || m.routePolicy === 'autoLocalFirst';
  const tsMs = p?.tailscale?.ms;
  const locMs = p?.local?.ms;
  const routeStatus = (ms, checking, set) => {
    if (ms != null) return `${ms}ms`;
    if (checking) return 'Checking…';
    if (!set) return '—';
    return hasDesktop ? 'Offline' : '';
  };

  const missingRoute = ep?.route === 'tailscale' ? 'local' : 'tailscale';
  const missingRouteLabel = missingRoute === 'tailscale' ? 'Tailscale' : 'Local';
  const fallbackAddHtml = addingFallbackFor === m.id ? `<div class="fl-inline-add" data-fl-inline="fallback">
    <input id="fl-nf-host" value="${esc(draftFallback)}" placeholder="${missingRoute === 'tailscale' ? 'host.tailnet.ts.net or 100.x' : '192.168.1.42 or host.local'}" maxlength="200" autocomplete="off" spellcheck="false">
    <div class="fl-inline-acts">
      <button type="button" class="txt" data-fl-act="closeFallback">Cancel</button>
      <button type="button" class="txt primary" data-fl-act="saveFallback">Save ${missingRouteLabel}</button>
    </div>
  </div>` : `<button type="button" class="txt fl-fallback-btn" data-fl-act="openFallback">${icon('plus', 11)}Add ${missingRouteLabel} fallback route</button>`;

  const routeSectionHtml = hasBothHosts ? `<div>
    <div class="fl-sec-h">
      <span>Route</span>
      <div class="fl-sec-h-r">
        ${isAuto ? `<button type="button" class="txt" data-fl-act="flipAuto">${m.routePolicy === 'autoLocalFirst' ? 'Local first ⇄' : 'Tailscale first ⇄'}</button>` : ''}
        ${hasDesktop ? '<button type="button" class="txt" data-fl-act="probeOne">Ping</button>' : ''}
      </div>
    </div>
    <div class="seg wide" role="group" aria-label="Route mode" style="margin-bottom:6px">
      <button type="button" class="${isAuto ? 'on' : ''}" data-fl-route="auto">Auto</button>
      <button type="button" class="${m.routePolicy === 'tailscale' ? 'on' : ''}" data-fl-route="tailscale">Tailscale</button>
      <button type="button" class="${m.routePolicy === 'local' ? 'on' : ''}" data-fl-route="local">Local</button>
    </div>
    <div class="fl-ep-list">
      <button type="button" class="fl-ep${ep?.route === 'tailscale' ? ' on' : ''}" data-fl-route="tailscale">
        <div><b>Tailscale</b><small>${esc(m.tailscaleHost)}</small></div>
        <span class="fl-ep-ms${tsMs == null ? ' off' : ''}">${esc(routeStatus(tsMs, p?.tailscale?.checking, true))}</span>
      </button>
      <button type="button" class="fl-ep${ep?.route === 'local' ? ' on' : ''}" data-fl-route="local">
        <div><b>Local</b><small>${esc(m.localHost)}</small></div>
        <span class="fl-ep-ms${locMs == null ? ' off' : ''}">${esc(routeStatus(locMs, p?.local?.checking, true))}</span>
      </button>
    </div>
  </div>` : `<div>
    <div class="fl-sec-h">
      <span>Address</span>
      ${hasDesktop ? '<button type="button" class="txt" data-fl-act="probeOne">Ping</button>' : ''}
    </div>
    <div class="fl-ep-list">
      <div class="fl-ep on" style="cursor:default">
        <div><b>${ep?.route === 'tailscale' ? 'Tailscale' : 'Local'}</b><small>${esc(host)}</small></div>
        <span class="fl-ep-ms${ep?.ms == null ? ' off' : ''}">${esc(ep?.ms != null ? `${ep.ms}ms` : '')}</span>
      </div>
    </div>
    ${fallbackAddHtml}
  </div>`;

  // Quiet progressive disclosure for Quick links
  const linksListHtml = links.length ? `<div class="fl-list">
    ${links.map(l => {
      const resolved = resolveQuickLink(l.target, host);
      return `<div class="fl-item">
        <button type="button" class="fl-item-main" data-fl-link="${esc(resolved || '')}"${resolved ? '' : ' disabled'} title="Open ${esc(resolved || l.target)}">
          <div class="fl-item-txt"><b>${esc(l.label)}</b><small>${esc(resolved || l.target)}</small></div>
          <span class="fl-item-ico" aria-hidden="true">↗</span>
        </button>
        ${l.legacy ? '' : ib('x', 'Remove link', { attrs: `data-fl-del-link="${esc(l.id)}"` })}
      </div>`;
    }).join('')}
  </div>` : '';

  const linkAddFormHtml = addingLinkFor === m.id ? `<div class="fl-inline-add" data-fl-inline="link">
    <input id="fl-nl-label" value="${esc(draftLink.label)}" placeholder="Label (e.g. NAS Dashboard)" maxlength="60">
    <input id="fl-nl-target" value="${esc(draftLink.target)}" placeholder=":5000, /status, or https://…" maxlength="300">
    <div class="fl-inline-acts">
      <button type="button" class="txt" data-fl-act="closeAddLink">Cancel</button>
      <button type="button" class="txt primary" data-fl-act="saveLink">Add link</button>
    </div>
  </div>` : '';

  // Quiet progressive disclosure for Saved SSH commands
  const cmdsListHtml = m.quickCommands.length ? `<div class="fl-list">
    ${m.quickCommands.map(c => `<div class="fl-item">
      <button type="button" class="fl-item-main" data-fl-cmd="${esc(c.id)}" title="Click to copy full SSH command">
        <div class="fl-item-txt"><b>${esc(c.label)}</b><small>${esc(c.command)}</small></div>
        <span class="fl-item-ico" aria-hidden="true">${icon('copy', 12)}</span>
      </button>
      ${ib('x', 'Remove command', { attrs: `data-fl-del-cmd="${esc(c.id)}"` })}
    </div>`).join('')}
  </div>` : '';

  const cmdAddFormHtml = addingCmdFor === m.id ? `<div class="fl-inline-add" data-fl-inline="cmd">
    <input id="fl-nc-label" value="${esc(draftCmd.label)}" placeholder="Label (e.g. Tail logs)" maxlength="60">
    <input id="fl-nc-cmd" value="${esc(draftCmd.command)}" placeholder="tail -f ~/app.log" maxlength="500">
    <div class="fl-inline-acts">
      <button type="button" class="txt" data-fl-act="closeAddCmd">Cancel</button>
      <button type="button" class="txt primary" data-fl-act="saveCmd">Save command</button>
    </div>
  </div>` : '';

  const agentsHtml = attached.length ? `<div>
    <div class="fl-sec-h"><span>Live agents</span><span>${attached.length}</span></div>
    ${attached.map(a => `<div class="fl-agent">
      <div class="fl-agent-m"><b>${esc(a.title || a.vendor || 'Agent')}</b><small>${esc(a.activity || a.model || a.status || 'Running')}</small></div>
      <button type="button" class="txt" data-fl-act="office">Office ↗</button>
    </div>`).join('')}
  </div>` : '';

  const runnerHtml = runner ? `<div>
    <div class="fl-sec-h"><span>Runner · ${esc(runner.name)}</span><span>${esc(ago(runner.reported))}</span></div>
    <div class="fl-runner-box">
      ${runner.models?.length ? `<div><div class="fl-note" style="margin-bottom:4px">Models (${runner.models.length})</div><div class="fl-chips">${runner.models.slice(0, 12).map(x => `<span class="fl-chip">${esc(x.label || x.id)}</span>`).join('')}${runner.models.length > 12 ? `<span class="fl-chip">+${runner.models.length - 12} more</span>` : ''}</div></div>` : ''}
      ${runner.jobs?.length ? `<div><div class="fl-note" style="margin-bottom:4px">Scheduled jobs (${runner.jobs.length})</div>${runner.jobs.slice(0, 8).map(j => `<div class="fl-job"><span class="fl-job-l"><i class="fl-dot${j.lastStatus === 'failed' ? ' warn' : j.enabled === false ? ' off' : ''}"></i><span>${esc(j.name || j.id)}</span></span><span class="fl-job-s">${esc(j.schedule || j.lastStatus || '')}</span></div>`).join('')}</div>` : '<span class="fl-note">No scheduled jobs reported.</span>'}
    </div>
  </div>` : '';

  const kindOptions = MACHINE_KINDS.map(k => `<option value="${k.id}"${m.kind === k.id ? ' selected' : ''}>${esc(k.title)}</option>`).join('');

  const advFormHtml = advOpen ? `<div class="fl-form">
    <div class="fl-f"><label for="fl-kind">Hardware</label><select id="fl-kind">${kindOptions}</select></div>
    <div class="fl-f"><label for="fl-runner">Flow runner</label><input id="fl-runner" value="${esc(m.runnerMatch)}" placeholder="Match runner/agent name"></div>
    <div class="fl-f"><label for="fl-ts">Tailscale</label><input id="fl-ts" value="${esc(m.tailscaleHost)}" placeholder="host.tailnet.ts.net"></div>
    <div class="fl-f"><label for="fl-local">Local host</label><input id="fl-local" value="${esc(m.localHost)}" placeholder="host.local or 192.168.1.x"></div>
    <div class="fl-f"><label for="fl-sproto">Screen</label><select id="fl-sproto">
      <option value="none"${m.screenProtocol === 'none' ? ' selected' : ''}>Off</option>
      <option value="vnc"${m.screenProtocol === 'vnc' ? ' selected' : ''}>Screen Sharing (VNC)</option>
      <option value="rdp"${m.screenProtocol === 'rdp' ? ' selected' : ''}>Remote Desktop (RDP)</option>
    </select></div>
    ${m.screenProtocol !== 'none' ? `
      <div class="fl-f"><label for="fl-sclient">Client</label><select id="fl-sclient">
        <option value="automatic"${m.screenClient === 'automatic' ? ' selected' : ''}>Default (.rdp / vnc://)</option>
        <option value="jumpDesktop"${m.screenClient === 'jumpDesktop' ? ' selected' : ''}>Jump Desktop</option>
        <option value="screens"${m.screenClient === 'screens' ? ' selected' : ''}>Screens</option>
      </select></div>
      <div class="fl-f"><label for="fl-sport">Screen port</label><input id="fl-sport" type="number" min="1" max="65535" value="${m.screenPort}"></div>
      <div class="fl-f"><label for="fl-suser">Screen user</label><input id="fl-suser" value="${esc(m.screenUsername)}" placeholder="Optional"></div>
    ` : ''}
    <div class="fl-f"><label for="fl-sshen">SSH enabled</label><label class="fl-tog"><input id="fl-sshen" type="checkbox"${m.sshEnabled ? ' checked' : ''}><span class="fl-sw" aria-hidden="true"></span></label></div>
    ${m.sshEnabled ? `
      <div class="fl-f"><label for="fl-sshport">SSH port</label><input id="fl-sshport" type="number" min="1" max="65535" value="${m.sshPort}"></div>
      <div class="fl-f"><label for="fl-sshuser">SSH user</label><input id="fl-sshuser" value="${esc(m.sshUsername)}" placeholder="Optional"></div>
    ` : ''}
    <div class="fl-f"><label for="fl-mac">MAC (WoL)</label><input id="fl-mac" value="${esc(m.macAddress)}" placeholder="AA:BB:CC:DD:EE:FF"></div>
  </div>` : '';

  return `<div class="fl-insp-head">
    <div class="fl-ihero">
      <div class="fl-ithumb"><img src="${esc(meta.image)}" alt=""></div>
      <div class="fl-ihero-m">
        <input class="fl-in-name" id="fl-name" value="${esc(m.name)}" placeholder="Machine name" maxlength="120" aria-label="Machine name">
        <input class="fl-in-sub" id="fl-subtitle" value="${esc(m.subtitle)}" placeholder="Add a short note…" maxlength="160" aria-label="Note">
      </div>
      <div class="fl-head-acts">
        ${ib('trash', 'Remove machine', { cls: 'danger', attrs: 'data-fl-act="delete"' })}
        ${ib('x', 'Close', { attrs: 'data-fl-act="close"' })}
      </div>
    </div>
    <div class="fl-ilive${liveOff ? ' off' : ''}"><i class="fl-dot${liveOff ? ' off' : ''}"></i><span>${esc(liveText)}</span></div>
  </div>

  <div class="fl-ibody" id="fl-edit" data-machine-id="${esc(m.id)}">
    ${wakeBanner}
    <div>
      <div class="fl-sec-h"><span>Connect</span></div>
      <div class="fl-acts">
        ${screenAction}
        ${sshAction}
        ${wakeAction}
        ${!screenAction && !sshAction && !wakeAction ? '<span class="fl-note">Enable Screen or SSH in Connection details below.</span>' : ''}
      </div>
    </div>

    ${routeSectionHtml}

    <div>
      <div class="fl-sec-h">
        <span>Quick links${links.length ? ` (${links.length})` : ''}</span>
        ${addingLinkFor === m.id ? '' : `<button type="button" class="txt" data-fl-act="openAddLink">${icon('plus', 11)}Add</button>`}
      </div>
      ${linksListHtml}
      ${linkAddFormHtml}
    </div>

    <div>
      <div class="fl-sec-h">
        <span>SSH commands${m.quickCommands.length ? ` (${m.quickCommands.length})` : ''}</span>
        ${addingCmdFor === m.id ? '' : `<button type="button" class="txt" data-fl-act="openAddCmd">${icon('plus', 11)}Add</button>`}
      </div>
      ${cmdsListHtml}
      ${cmdAddFormHtml}
    </div>

    ${agentsHtml}
    ${runnerHtml}

    <div>
      <button type="button" class="fl-adv-btn" data-fl-act="toggleAdv" aria-expanded="${advOpen}">
        <span>Connection details</span>
        <span>${advOpen ? 'Hide' : 'Edit'}</span>
      </button>
      ${advFormHtml}
    </div>
  </div>`;
}

function downloadRdp(m, host) {
  const rdp = buildRdpFile(m, host);
  if (!rdp) return;
  const blob = new Blob([rdp], { type: 'application/x-rdp' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(m.name || 'remote').replace(/[^a-z0-9._-]+/gi, '_')}.rdp`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast(`Downloaded ${a.download} — open it in Windows App or Remote Desktop.`);
}

function launchScreen(m) {
  const ep = resolveEndpoint(m, probes.get(m.id));
  if (!ep?.host) { showToast('Add a Local or Tailscale address first.', true); return; }
  if (m.screenProtocol === 'rdp' && m.screenClient === 'automatic') {
    downloadRdp(m, ep.host);
    return;
  }
  const url = screenShareURL(m, ep.host);
  if (!url) return;
  if (desktopFleet()?.openExternal) {
    desktopFleet().openExternal(url);
  } else {
    window.location.href = url;
  }
  showToast(`Launching ${url}`);
}

function launchSSH(m) {
  const ep = resolveEndpoint(m, probes.get(m.id));
  if (!ep?.host) { showToast('Add a Local or Tailscale address first.', true); return; }
  const url = sshURL(m, ep.host);
  if (!url) return;
  if (desktopFleet()?.openExternal) {
    desktopFleet().openExternal(url);
  } else {
    window.location.href = url;
  }
  showToast(`Opening ${url}`);
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label || `Copied: ${text}`);
  } catch {
    showToast(text);
  }
}

function cancelWake(id) {
  const st = waking.get(id);
  if (st?.timer) clearTimeout(st.timer);
  waking.delete(id);
  onUpdate();
}

async function triggerWake(m, connectAfter) {
  const mac = parseMAC(m.macAddress);
  if (!mac) { showToast('Enter a valid MAC address first (AA:BB:CC:DD:EE:FF).', true); return; }
  const bridge = desktopFleet();
  if (!bridge?.wake) {
    await copyText(mac, `Copied MAC ${mac}. Open Flow Desktop on your LAN to send UDP Wake-on-LAN.`);
    return;
  }
  const res = await bridge.wake(mac, m.localHost || '').catch(err => ({ ok: false, error: err?.message }));
  if (!res?.ok) {
    showToast(res?.error || 'Could not send Wake-on-LAN packet.', true);
    return;
  }
  showToast(`Wake-on-LAN packet sent to ${m.name}.`);
  if (!connectAfter) return;

  cancelWake(m.id);
  const state = { connectAfter: true, attempt: 0, timer: null };
  waking.set(m.id, state);
  onUpdate();

  const poll = async () => {
    const cur = waking.get(m.id);
    if (!cur) return;
    cur.attempt += 1;
    onUpdate();
    const fresh = getMachine(m.id);
    if (!fresh) { cancelWake(m.id); return; }
    const p = await probeMachine(fresh);
    const ep = resolveEndpoint(fresh, p);
    if (ep?.ms != null) {
      cancelWake(m.id);
      showToast(`${fresh.name} is awake (${ep.ms}ms) — connecting…`);
      if (fresh.screenProtocol !== 'none') launchScreen(fresh);
      else if (fresh.sshEnabled) launchSSH(fresh);
      return;
    }
    if (cur.attempt >= 15) {
      cancelWake(m.id);
      showToast(`${fresh.name} did not answer within 30s.`, true);
      return;
    }
    cur.timer = setTimeout(poll, 2000);
  };
  state.timer = setTimeout(poll, 2500);
}

// Preset picker modal when clicking the toolbar '+' button.
// Runs the chosen action AFTER m.close() finishes so the top-layer <dialog> no longer blocks autofocus!
export function openAddMachineModal(fromEl, runners = []) {
  const discovered = discoverMachines(machines, runners, liveAgents);
  let afterClose = null;

  const m = detailModal({
    from: fromEl,
    label: 'Add Machine',
    onClose() {
      const fn = afterClose;
      afterClose = null;
      if (fn) fn();
    },
    events: {
      click(e) {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.flAdd === 'close') { m.close(); return; }
        if (b.dataset.flAdd === 'transfer') {
          afterClose = () => openTransferModal(fromEl, 'import');
          m.close();
          return;
        }
        if (b.dataset.flPickKind) {
          const kind = b.dataset.flPickKind;
          afterClose = () => addMachine({ kind });
          m.el.close();
          return;
        }
        if (b.dataset.flPickDisc) {
          const name = b.dataset.flPickDisc;
          afterClose = () => addDiscovered(name);
          m.el.close();
        }
      },
    },
  });

  const presets = [
    { id: 'macBook', title: 'Mac', sub: 'Screen Sharing + SSH', img: '/fleet/FleetMacBook.png' },
    { id: 'windowsPC', title: 'Windows PC', sub: 'Remote Desktop + SSH', img: '/fleet/FleetWindowsPC.png' },
    { id: 'nas', title: 'NAS', sub: 'SSH + Web Console', img: '/fleet/FleetNAS.png' },
    { id: 'linuxServer', title: 'Linux Server', sub: 'SSH + Web links', img: '/fleet/FleetLinuxServer.png' },
  ];

  const discHtml = discovered.length ? `<div>
    <div class="fl-sec-h" style="margin-bottom:6px"><span>From your Flow workspace</span></div>
    <div class="fl-list">${discovered.map(d => `<div class="fl-item">
      <button type="button" class="fl-item-main" data-fl-pick-disc="${esc(d.name)}">
        <div class="fl-item-txt"><b>${esc(d.name)}</b><small>${d.isRunner ? `Flow runner · ${d.models} models` : `${d.agents} live agents`}</small></div>
        <span class="fl-tag">+ Add</span>
      </button>
    </div>`).join('')}</div>
  </div>` : '';

  const head = `<div class="ihead cd-h"><span class="k">${icon('server', 15)}</span><strong>Add machine</strong><span class="sp"></span>${ib('x', 'Close', { attrs: 'data-fl-add="close"' })}</div>`;
  paintDetail(m, head + `<div class="fl-add-modal" tabindex="-1">
    <div class="fl-preset-grid">
      ${presets.map(p => `<button type="button" class="fl-preset-card" data-fl-pick-kind="${p.id}">
        <img src="${p.img}" alt="">
        <div><b>${p.title}</b><span>${p.sub}</span></div>
      </button>`).join('')}
    </div>
    ${discHtml}
    <div style="display:flex;justify-content:space-between;align-items:center;padding-top:2px">
      <span class="fl-note">Saved only in this browser</span>
      <button type="button" class="txt" data-fl-add="transfer">${icon('copy', 12)}Import from iOS / JSON</button>
    </div>
  </div>`, '.fl-add-modal');
}

// Clean Export / Import tabbed Transfer modal preserving pasted text across error states!
export function openTransferModal(fromEl, initialTab = 'export') {
  let tab = machines.length ? initialTab : 'import';
  let statusMsg = null; // { text, err }
  let importDraft = '';

  const m = detailModal({
    from: fromEl,
    label: 'Web ↔ iOS Transfer',
    events: {
      input(e) {
        if (e.target.id === 'fl-xfer-in') importDraft = e.target.value;
      },
      click(e) {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.flXfer === 'close') { m.close(); return; }
        if (b.dataset.flXtab) {
          tab = b.dataset.flXtab;
          statusMsg = null;
          paint();
          return;
        }
        if (b.dataset.flXfer === 'copy') {
          copyText(exportFleetBundle(machines), 'Copied Fleet JSON — paste into Flow iOS or another browser.');
          statusMsg = { text: `Copied ${machines.length} machines to clipboard.`, err: false };
          paint();
          return;
        }
        if (b.dataset.flXfer === 'download') {
          const blob = new Blob([exportFleetBundle(machines)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'flow-fleet.json';
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          statusMsg = { text: 'Downloaded flow-fleet.json.', err: false };
          paint();
          return;
        }
        if (b.dataset.flXfer === 'upload') {
          m.body.querySelector('#fl-xfer-file')?.click();
          return;
        }
        if (b.dataset.flXfer === 'import') {
          const raw = m.body.querySelector('#fl-xfer-in')?.value ?? importDraft;
          importDraft = raw;
          try {
            const res = importFleetBundle(raw, machines);
            if (!res.added && !res.updated) {
              statusMsg = { text: 'No valid machines found in that JSON.', err: true };
              paint();
              return;
            }
            machines = res.machines;
            saveMachines();
            onUpdate();
            showToast(`Imported Fleet: ${res.added} added, ${res.updated} updated.`);
            m.close();
          } catch (err) {
            statusMsg = { text: err.message || 'Could not parse Fleet JSON.', err: true };
            paint();
          }
        }
      },
      change(e) {
        if (e.target.id !== 'fl-xfer-file') return;
        const file = e.target.files?.[0];
        if (!file) return;
        file.text().then(text => {
          importDraft = text;
          statusMsg = { text: `Loaded ${file.name}. Click Import & Merge to apply.`, err: false };
          paint();
        }).catch(() => {
          statusMsg = { text: 'Could not read that file.', err: true };
          paint();
        });
      },
    },
  });

  function paint() {
    const head = `<div class="ihead cd-h"><span class="k">${icon('copy', 15)}</span><strong>Web ↔ iOS Transfer</strong><span class="sp"></span>${ib('x', 'Close', { attrs: 'data-fl-xfer="close"' })}</div>`;
    const msgHtml = statusMsg ? `<div class="fl-xfer-msg ${statusMsg.err ? 'err' : 'ok'}" role="alert">${esc(statusMsg.text)}</div>` : '';
    const tabsHtml = `<div class="seg wide" role="tablist">
      <button type="button" class="${tab === 'export' ? 'on' : ''}" data-fl-xtab="export">Export (${machines.length})</button>
      <button type="button" class="${tab === 'import' ? 'on' : ''}" data-fl-xtab="import">Import</button>
    </div>`;

    const body = tab === 'export'
      ? `<p>Copy or download your device-local Fleet JSON to paste into Flow iOS (Agents › Fleet › + › Web ↔ iOS Transfer) or another browser.</p>
         <textarea readonly aria-label="Exported Fleet JSON">${esc(exportFleetBundle(machines))}</textarea>
         <div class="fl-xfer-acts">
           <button type="button" class="txt primary" data-fl-xfer="copy">${icon('copy', 12)}Copy JSON</button>
           <button type="button" class="txt" data-fl-xfer="download">Download .json</button>
         </div>`
      : `<p>Paste Fleet JSON exported from Flow iOS or another browser, or choose a <code>.json</code> file. Existing machines with the same name update cleanly.</p>
         <textarea id="fl-xfer-in" aria-label="Import Fleet JSON" placeholder='{"format":"flow-fleet-v1","machines":[…]}'>${esc(importDraft)}</textarea>
         <input id="fl-xfer-file" type="file" accept=".json,application/json" hidden>
         <div class="fl-xfer-acts">
           <button type="button" class="txt primary" data-fl-xfer="import">Import &amp; Merge</button>
           <button type="button" class="txt" data-fl-xfer="upload">Choose .json file…</button>
         </div>`;

    paintDetail(m, head + `<div class="fl-xfer" tabindex="-1">${tabsHtml}${msgHtml}${body}</div>`, tab === 'import' ? '#fl-xfer-in' : '.fl-xfer');
  }

  paint();
}

export function handleViewClick(e, runners = []) {
  const quickId = e.target.closest('[data-fl-quick]')?.dataset.flQuick;
  if (quickId) {
    e.stopPropagation();
    const m = getMachine(quickId);
    if (m) {
      if (m.screenProtocol !== 'none') launchScreen(m);
      else if (m.sshEnabled) launchSSH(m);
    }
    return true;
  }
  const preset = e.target.closest('[data-fl-preset]')?.dataset.flPreset;
  if (preset) {
    addMachine({ kind: preset });
    return true;
  }
  const disc = e.target.closest('[data-fl-add-discovered]')?.dataset.flAddDiscovered;
  if (disc) { addDiscovered(disc); return true; }
  const act = e.target.closest('[data-fl]')?.dataset.fl;
  if (act === 'add') { openAddMachineModal(e.target.closest('button'), runners); return true; }
  if (act === 'probe') { probeAll(); return true; }
  if (act === 'transfer') { openTransferModal(e.target.closest('button')); return true; }
  const card = e.target.closest('[data-machine]')?.dataset.machine;
  if (card) {
    clearInlineDrafts();
    selectMachineCb(card);
    return true;
  }
  return false;
}

export function handleViewKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return false;
  const quickBtn = e.target.closest('[data-fl-quick]');
  if (quickBtn) {
    e.preventDefault();
    const m = getMachine(quickBtn.dataset.flQuick);
    if (m) {
      if (m.screenProtocol !== 'none') launchScreen(m);
      else if (m.sshEnabled) launchSSH(m);
    }
    return true;
  }
  const card = e.target.closest('[data-machine]');
  if (card && e.target === card) {
    e.preventDefault();
    clearInlineDrafts();
    const m = getMachine(card.dataset.machine);
    if (m) pendingFocus = inSetupMode(m) ? 'fl-setup-host' : 'fl-primary-act';
    selectMachineCb(card.dataset.machine);
    return true;
  }
  return false;
}

function commitQuickSetup(m) {
  const nameVal = $('#fl-setup-name')?.value.trim() || kindMeta(m.kind).title;
  const rawHost = $('#fl-setup-host')?.value || '';
  const cleaned = cleanHost(rawHost);
  const hostInput = $('#fl-setup-host');
  const hintEl = $('#fl-host-hint');

  if (!cleaned || !isValidHost(rawHost)) {
    if (hostInput) { hostInput.classList.add('err'); hostInput.focus(); }
    if (hintEl) {
      hintEl.className = 'fl-host-hint err';
      hintEl.textContent = cleaned ? 'Address cannot contain spaces or special characters.' : 'Enter a Tailscale or local address to continue.';
    }
    return false;
  }

  const detected = classifyHost(cleaned);
  const chosenRoute = setupRouteChoice.get(m.id) || (detected === 'tailscale' ? 'tailscale' : 'local');
  m.name = nameVal;
  if (chosenRoute === 'tailscale') {
    m.tailscaleHost = cleaned;
    if (!m.localHost) m.routePolicy = 'autoTailscaleFirst';
  } else {
    m.localHost = cleaned;
    if (!m.tailscaleHost) m.routePolicy = 'autoLocalFirst';
  }

  const user = $('#fl-setup-user')?.value.trim() || '';
  if (user) {
    m.sshUsername = user;
    if (m.screenProtocol !== 'none') m.screenUsername = user;
  }

  draftNewIds.delete(m.id);
  draftSetup.delete(m.id);
  setupRouteChoice.delete(m.id);
  saveMachines();
  pendingFocus = 'fl-primary-act';
  probeMachine(m);
  onUpdate();
  showToast(`${m.name} is ready to connect.`);
  return true;
}

function saveFallbackRoute(m) {
  const raw = $('#fl-nf-host')?.value ?? draftFallback;
  const cleaned = cleanHost(raw);
  if (!cleaned || !isValidHost(raw)) {
    showToast('Enter a valid host address without spaces.', true);
    $('#fl-nf-host')?.focus();
    return;
  }
  const missing = cleanHost(m.tailscaleHost) ? 'localHost' : 'tailscaleHost';
  m[missing] = cleaned;
  addingFallbackFor = null;
  draftFallback = '';
  saveMachines();
  probeMachine(m);
  onUpdate();
  showToast(`Added ${missing === 'tailscaleHost' ? 'Tailscale' : 'Local'} fallback route.`);
}

function saveInlineLink(m) {
  const label = $('#fl-nl-label')?.value.trim() ?? draftLink.label.trim();
  const target = $('#fl-nl-target')?.value.trim() ?? draftLink.target.trim();
  if (!target) { showToast('Enter a port (e.g. :5000) or URL.', true); $('#fl-nl-target')?.focus(); return; }
  m.quickLinks.push({ id: uid(), label: label || target, target });
  addingLinkFor = null;
  draftLink = { label: '', target: '' };
  saveMachines();
  onUpdate();
}

function saveInlineCmd(m) {
  const label = $('#fl-nc-label')?.value.trim() ?? draftCmd.label.trim();
  const command = $('#fl-nc-cmd')?.value.trim() ?? draftCmd.command.trim();
  if (!command) { showToast('Enter a command to save.', true); $('#fl-nc-cmd')?.focus(); return; }
  m.quickCommands.push({ id: uid(), label: label || command.slice(0, 28), command });
  addingCmdFor = null;
  draftCmd = { label: '', command: '' };
  saveMachines();
  onUpdate();
}

function closeSetupSafely(m) {
  let removed = false;
  if (draftNewIds.has(m.id) && !hasHost(m)) {
    machines = machines.filter(x => x.id !== m.id);
    draftNewIds.delete(m.id);
    draftSetup.delete(m.id);
    setupRouteChoice.delete(m.id);
    saveMachines();
    removed = true;
  } else {
    draftSetup.delete(m.id);
    setupRouteChoice.delete(m.id);
  }
  clearInlineDrafts();
  selectMachineCb(null);
  onUpdate();
  if (!removed) {
    const cardId = m.id;
    requestAnimationFrame(() => {
      document.querySelector(`[data-machine="${CSS.escape(cardId)}"]`)?.focus({ preventScroll: true });
    });
  }
}

export function closeSelected(id) {
  const m = getMachine(id);
  if (m) closeSetupSafely(m);
  else { selectMachineCb(null); onUpdate(); }
}

export async function confirmDelete(id) {
  const m = getMachine(id);
  if (!m) return false;
  const ok = await ask(
    `Remove ${m.name || 'this machine'}?\nIt will only be removed from this browser.`,
    { ok: 'Remove', danger: true }
  );
  if (!ok) return false;
  cancelWake(m.id);
  detailsOpen.delete(m.id);
  draftNewIds.delete(m.id);
  draftSetup.delete(m.id);
  setupRouteChoice.delete(m.id);
  machines = machines.filter(x => x.id !== m.id);
  probes.delete(m.id);
  saveMachines();
  clearInlineDrafts();
  selectMachineCb(null);
  onUpdate();
  return true;
}

export async function handleInspectorClick(e, id) {
  const m = getMachine(id);
  if (!m) return false;

  const setupKind = e.target.closest('[data-fl-setup-kind]')?.dataset.flSetupKind;
  if (setupKind) {
    const prevMeta = kindMeta(m.kind);
    const nextMeta = kindMeta(setupKind);
    const curName = $('#fl-setup-name')?.value.trim() || m.name;
    const curHost = $('#fl-setup-host')?.value || '';
    const curUser = $('#fl-setup-user')?.value || '';
    const nextName = (!curName || curName === prevMeta.title) ? nextMeta.title : curName;
    m.name = nextName;
    m.kind = setupKind;
    m.screenProtocol = nextMeta.defaultScreen;
    m.screenPort = nextMeta.defaultScreen === 'rdp' ? 3389 : 5900;
    draftSetup.set(m.id, { name: nextName, host: curHost, user: curUser });
    saveMachines();
    pendingFocus = 'fl-setup-host';
    onUpdate();
    return true;
  }

  const setupRoute = e.target.closest('[data-fl-setup-route]')?.dataset.flSetupRoute;
  if (setupRoute) {
    setupRouteChoice.set(m.id, setupRoute);
    const pick = $('#fl-route-pick');
    if (pick) {
      for (const btn of pick.querySelectorAll('button')) {
        btn.classList.toggle('on', btn.dataset.flSetupRoute === setupRoute);
      }
    }
    const hint = $('#fl-host-hint');
    if (hint && !hint.classList.contains('err')) {
      hint.className = 'fl-host-hint ok';
      hint.textContent = setupRoute === 'tailscale' ? 'Will save as: Tailscale' : 'Will save as: Local network';
    }
    return true;
  }

  const routeBtn = e.target.closest('[data-fl-route]');
  if (routeBtn) {
    const r = routeBtn.dataset.flRoute;
    if (r === 'auto') {
      if (m.routePolicy !== 'autoTailscaleFirst' && m.routePolicy !== 'autoLocalFirst') m.routePolicy = 'autoTailscaleFirst';
    } else if (r === 'tailscale' && m.tailscaleHost) {
      m.routePolicy = 'tailscale';
    } else if (r === 'local' && m.localHost) {
      m.routePolicy = 'local';
    }
    saveMachines();
    onUpdate();
    return true;
  }

  const linkBtn = e.target.closest('[data-fl-link]');
  if (linkBtn) {
    const href = linkBtn.dataset.flLink;
    if (href) window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  }

  const delLink = e.target.closest('[data-fl-del-link]')?.dataset.flDelLink;
  if (delLink) {
    m.quickLinks = m.quickLinks.filter(l => l.id !== delLink);
    saveMachines();
    onUpdate();
    return true;
  }

  const cmdId = e.target.closest('[data-fl-cmd]')?.dataset.flCmd;
  if (cmdId) {
    const item = m.quickCommands.find(c => c.id === cmdId);
    const ep = resolveEndpoint(m, probes.get(m.id));
    if (item) {
      const fullCmd = ep?.host ? sshCommand(m, ep.host, item.command) : item.command;
      await copyText(fullCmd, `Copied: ${item.label}`);
    }
    return true;
  }

  const delCmd = e.target.closest('[data-fl-del-cmd]')?.dataset.flDelCmd;
  if (delCmd) {
    m.quickCommands = m.quickCommands.filter(c => c.id !== delCmd);
    saveMachines();
    onUpdate();
    return true;
  }

  const act = e.target.closest('[data-fl-act]')?.dataset.flAct;
  if (!act) return false;

  if (act === 'close' || act === 'cancelSetup') {
    closeSetupSafely(m);
    return true;
  }
  if (act === 'finishSetup') {
    e.preventDefault();
    commitQuickSetup(m);
    return true;
  }
  if (act === 'screen') { launchScreen(m); return true; }
  if (act === 'ssh') { launchSSH(m); return true; }
  if (act === 'copySsh') {
    const ep = resolveEndpoint(m, probes.get(m.id));
    if (ep?.host) await copyText(sshCommand(m, ep.host));
    return true;
  }
  if (act === 'wakeConnect') { await triggerWake(m, true); return true; }
  if (act === 'wakeOnly') { await triggerWake(m, false); return true; }
  if (act === 'cancelWake') { cancelWake(m.id); return true; }
  if (act === 'probeOne') { await probeMachine(m); return true; }
  if (act === 'office') { openOffice(); return true; }
  if (act === 'flipAuto') {
    m.routePolicy = m.routePolicy === 'autoTailscaleFirst' ? 'autoLocalFirst' : 'autoTailscaleFirst';
    saveMachines();
    onUpdate();
    return true;
  }
  if (act === 'openFallback') {
    addingFallbackFor = m.id;
    addingLinkFor = null;
    addingCmdFor = null;
    draftFallback = '';
    pendingFocus = 'fl-nf-host';
    onUpdate();
    return true;
  }
  if (act === 'closeFallback') { addingFallbackFor = null; draftFallback = ''; onUpdate(); return true; }
  if (act === 'saveFallback') { saveFallbackRoute(m); return true; }
  if (act === 'openAddLink') {
    addingLinkFor = m.id;
    addingCmdFor = null;
    addingFallbackFor = null;
    draftLink = { label: '', target: '' };
    pendingFocus = 'fl-nl-label';
    onUpdate();
    return true;
  }
  if (act === 'closeAddLink') { addingLinkFor = null; draftLink = { label: '', target: '' }; onUpdate(); return true; }
  if (act === 'saveLink') { saveInlineLink(m); return true; }
  if (act === 'openAddCmd') {
    addingCmdFor = m.id;
    addingLinkFor = null;
    addingFallbackFor = null;
    draftCmd = { label: '', command: '' };
    pendingFocus = 'fl-nc-label';
    onUpdate();
    return true;
  }
  if (act === 'closeAddCmd') { addingCmdFor = null; draftCmd = { label: '', command: '' }; onUpdate(); return true; }
  if (act === 'saveCmd') { saveInlineCmd(m); return true; }
  if (act === 'toggleAdv') {
    if (detailsOpen.has(m.id)) detailsOpen.delete(m.id);
    else detailsOpen.add(m.id);
    onUpdate();
    return true;
  }
  if (act === 'delete') {
    await confirmDelete(m.id);
    return true;
  }
  return false;
}

const INPUT_MAP = {
  'fl-name': 'name',
  'fl-subtitle': 'subtitle',
  'fl-runner': 'runnerMatch',
  'fl-ts': 'tailscaleHost',
  'fl-local': 'localHost',
  'fl-suser': 'screenUsername',
  'fl-sshuser': 'sshUsername',
};

// Never re-render #inspector on keystrokes! Mutate model/drafts + update only lightweight hints/card.
export function handleInspectorInput(e, id) {
  const m = getMachine(id);
  if (!m) return false;
  const t = e.target;

  if (t.id === 'fl-nl-label') { draftLink.label = t.value; return true; }
  if (t.id === 'fl-nl-target') { draftLink.target = t.value; return true; }
  if (t.id === 'fl-nc-label') { draftCmd.label = t.value; return true; }
  if (t.id === 'fl-nc-cmd') { draftCmd.command = t.value; return true; }
  if (t.id === 'fl-nf-host') { draftFallback = t.value; return true; }

  if (t.id === 'fl-setup-host') {
    t.classList.remove('err');
    const raw = t.value;
    const prev = draftSetup.get(m.id) || { name: m.name, host: '', user: '' };
    draftSetup.set(m.id, { ...prev, host: raw });

    const cleaned = cleanHost(raw);
    const hint = $('#fl-host-hint');
    const pick = $('#fl-route-pick');
    if (!cleaned) {
      if (hint) {
        hint.className = 'fl-host-hint';
        hint.textContent = 'Paste a Tailscale name (*.ts.net / 100.x) or local IP / .local hostname.';
      }
    } else if (!isValidHost(raw)) {
      if (hint) {
        hint.className = 'fl-host-hint err';
        hint.textContent = 'Address cannot contain spaces or special characters.';
      }
    } else {
      const cls = classifyHost(cleaned);
      if (cls === 'tailscale' || cls === 'local') {
        setupRouteChoice.set(m.id, cls);
        if (pick) {
          for (const btn of pick.querySelectorAll('button')) {
            btn.classList.toggle('on', btn.dataset.flSetupRoute === cls);
          }
        }
        if (hint) {
          hint.className = 'fl-host-hint ok';
          hint.textContent = cls === 'tailscale' ? 'Detected: Tailscale' : 'Detected: Local network';
        }
      } else if (setupRouteChoice.has(m.id)) {
        const picked = setupRouteChoice.get(m.id);
        if (hint) {
          hint.className = 'fl-host-hint ok';
          hint.textContent = picked === 'tailscale' ? 'Will save as: Tailscale' : 'Will save as: Local network';
        }
      } else {
        if (hint) {
          hint.className = 'fl-host-hint';
          hint.textContent = 'Short name — pick route (defaults to Local):';
        }
      }
    }
    return true;
  }

  if (t.id === 'fl-setup-name') {
    m.name = t.value;
    const prev = draftSetup.get(m.id) || { name: '', host: '', user: '' };
    draftSetup.set(m.id, { ...prev, name: t.value });
    saveMachines();
    syncCardDOM(m);
    return true;
  }

  if (t.id === 'fl-setup-user') {
    const prev = draftSetup.get(m.id) || { name: m.name, host: '', user: '' };
    draftSetup.set(m.id, { ...prev, user: t.value });
    return true;
  }

  const field = INPUT_MAP[t.id];
  if (!field) return false;
  if (field === 'tailscaleHost' || field === 'localHost') {
    const cleaned = cleanHost(t.value);
    if (cleaned && !isValidHost(t.value)) return true;
    m[field] = cleaned;
    saveMachines();
    syncCardDOM(m);
    return true;
  }
  m[field] = t.value;
  saveMachines();
  syncCardDOM(m);
  return true;
}

function commitDetailHostOrMac(m, t) {
  if (t.id === 'fl-mac') {
    const raw = t.value.trim();
    if (!raw) {
      m.macAddress = '';
    } else {
      const formatted = parseMAC(raw);
      if (!formatted) {
        showToast('Enter a valid MAC address (AA:BB:CC:DD:EE:FF).', true);
        t.focus();
        return;
      }
      m.macAddress = formatted;
      t.value = formatted;
    }
    saveMachines();
    onUpdate();
    return;
  }
  const field = INPUT_MAP[t.id];
  if (field === 'tailscaleHost' || field === 'localHost') {
    const cleaned = cleanHost(t.value);
    if (cleaned && !isValidHost(t.value)) {
      showToast('Host address cannot contain spaces or special characters.', true);
      t.focus();
      return;
    }
    m[field] = cleaned;
    t.value = cleaned;
  }
  saveMachines();
  onUpdate();
}

export function handleInspectorChange(e, id) {
  const m = getMachine(id);
  if (!m) return false;
  const t = e.target;

  if (t.id === 'fl-kind') {
    const next = kindMeta(t.value);
    m.kind = next.id;
    m.screenProtocol = next.defaultScreen;
    m.screenPort = next.defaultScreen === 'rdp' ? 3389 : 5900;
    saveMachines();
    onUpdate();
    return true;
  }
  if (t.id === 'fl-sproto') {
    m.screenProtocol = t.value;
    if (t.value === 'rdp' && m.screenPort === 5900) m.screenPort = 3389;
    if (t.value === 'vnc' && m.screenPort === 3389) m.screenPort = 5900;
    saveMachines();
    onUpdate();
    return true;
  }
  if (t.id === 'fl-sclient') { m.screenClient = t.value; saveMachines(); onUpdate(); return true; }
  if (t.id === 'fl-sport') { const n = Number(t.value); if (n >= 1 && n <= 65535) m.screenPort = n; saveMachines(); onUpdate(); return true; }
  if (t.id === 'fl-sshen') { m.sshEnabled = t.checked; saveMachines(); onUpdate(); return true; }
  if (t.id === 'fl-sshport') { const n = Number(t.value); if (n >= 1 && n <= 65535) m.sshPort = n; saveMachines(); onUpdate(); return true; }
  if (t.id === 'fl-ts' || t.id === 'fl-local' || t.id === 'fl-mac') {
    commitDetailHostOrMac(m, t);
    return true;
  }
  return false;
}

export function handleInspectorKey(e, id) {
  const m = getMachine(id);
  if (!m) return false;
  const t = e.target;

  if (e.key === 'Escape') {
    if (addingFallbackFor === m.id) { addingFallbackFor = null; draftFallback = ''; onUpdate(); e.preventDefault(); e.stopPropagation(); return true; }
    if (addingLinkFor === m.id) { addingLinkFor = null; draftLink = { label: '', target: '' }; onUpdate(); e.preventDefault(); e.stopPropagation(); return true; }
    if (addingCmdFor === m.id) { addingCmdFor = null; draftCmd = { label: '', command: '' }; onUpdate(); e.preventDefault(); e.stopPropagation(); return true; }
    closeSetupSafely(m);
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  if (e.key !== 'Enter') return false;

  if (t.closest('#fl-setup-form')) {
    e.preventDefault();
    commitQuickSetup(m);
    return true;
  }
  if (t.id === 'fl-nf-host') {
    e.preventDefault();
    saveFallbackRoute(m);
    return true;
  }
  if (t.id === 'fl-nl-label' || t.id === 'fl-nl-target') {
    e.preventDefault();
    saveInlineLink(m);
    return true;
  }
  if (t.id === 'fl-nc-label' || t.id === 'fl-nc-cmd') {
    e.preventDefault();
    saveInlineCmd(m);
    return true;
  }
  if (t.id === 'fl-ts' || t.id === 'fl-local' || t.id === 'fl-mac') {
    e.preventDefault();
    commitDetailHostOrMac(m, t);
    return true;
  }
  return false;
}
