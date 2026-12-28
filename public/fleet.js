// AgentFlow › Fleet: device-local machine connections for Flow Web & Flow Desktop.
// Uses Flow's exact native design language, dot-grid canvas, and shared #inspector side panel.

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
let probes = new Map(); // id -> { local: { ms, checking }, tailscale: { ms, checking }, checkedAt }
let waking = new Map(); // id -> { connectAfter, attempt, timer }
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

export function configure(opts = {}) {
  if (opts.onUpdate) onUpdate = opts.onUpdate;
  if (opts.toast) showToast = opts.toast;
  if (opts.openOffice) openOffice = opts.openOffice;
  if (opts.onSelect) selectMachineCb = opts.onSelect;
}

export function count() { return machines.length; }
export function list() { return machines; }
export function getMachine(id) { return machines.find(m => m.id === id) || null; }

export function addMachine(overrides = {}) {
  const m = newMachine({ name: 'New Machine', ...overrides });
  machines.push(m);
  saveMachines();
  probeMachine(m);
  selectMachineCb(m.id);
  onUpdate();
  return m;
}

export function addDiscovered(name) {
  const m = draftFromName(name);
  machines.push(m);
  saveMachines();
  probeMachine(m);
  selectMachineCb(m.id);
  onUpdate();
  return m;
}

export async function refreshLiveAgents() {
  try {
    const r = await fetch('/api/v1/office/agents', { credentials: 'same-origin' });
    if (!r.ok) return;
    const data = await r.json();
    if (Array.isArray(data?.agents)) {
      liveAgents = data.agents;
      onUpdate();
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
  if (!bridge?.probe) return null;
  const port = probePortOf(m);
  const prev = probes.get(m.id) || {};
  probes.set(m.id, {
    local: m.localHost ? { ms: prev.local?.ms ?? null, checking: true } : { ms: null, checking: false },
    tailscale: m.tailscaleHost ? { ms: prev.tailscale?.ms ?? null, checking: true } : { ms: null, checking: false },
    checkedAt: prev.checkedAt || null,
  });
  onUpdate();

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
  onUpdate();
  return result;
}

export async function probeAll() {
  const bridge = desktopFleet();
  await refreshLiveAgents();
  if (!bridge?.probe) {
    showToast('Live agents & runners refreshed. Run Flow Desktop for TCP latency probes.');
    return;
  }
  await Promise.all(machines.map(m => probeMachine(m)));
  showToast('Checked Local and Tailscale routes.');
}

function signalBarsHtml(ms, checking) {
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
      <p>Save your Macs, Windows PCs, servers and NAS in this browser with Local &amp; Tailscale routing, Screen Sharing, .rdp launch, SSH, quick links, and Wake-on-LAN.</p>
      <div class="fl-presets">
        <button type="button" class="txt primary" data-fl-preset="macBook">+ Mac</button>
        <button type="button" class="txt" data-fl-preset="windowsPC">+ Windows PC</button>
        <button type="button" class="txt" data-fl-preset="nas">+ NAS</button>
        <button type="button" class="txt" data-fl-preset="linuxServer">+ Linux Server</button>
      </div>
      <div class="fl-presets">
        <button type="button" class="txt" data-fl="transfer">${icon('copy', 12)}Import from iOS / JSON</button>
      </div>
      <div class="fl-note">Addresses stay private in this browser and are never sent to Flow.</div>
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
    const proto = protoSummary(m);

    let rttHtml = '';
    if (ep?.ms != null) {
      rttHtml = `<span class="fl-rtt">${signalBarsHtml(ep.ms, false)}${ep.ms}ms</span>`;
    } else if (p?.local?.checking || p?.tailscale?.checking) {
      rttHtml = `<span class="fl-rtt muted">Checking…</span>`;
    } else if (flowOnline) {
      rttHtml = `<span class="fl-rtt"><i class="fl-dot"></i>Online</span>`;
    } else {
      rttHtml = `<span class="fl-rtt muted"><i class="fl-dot off"></i>${runner?.reported ? esc(ago(runner.reported)) : 'Saved'}</span>`;
    }

    const badge = attached.length
      ? `<span class="fl-tag${waiting ? ' wait' : ''}">${waiting ? 'Needs you' : `${attached.length} active`}</span>`
      : runner
        ? `<span class="fl-tag">${runner.models?.length || 0} models</span>`
        : '';

    return `<button type="button" class="fl-card${m.id === selectedId ? ' sel' : ''}" data-machine="${esc(m.id)}">
      <div class="fl-card-t">${rttHtml}${badge}</div>
      <div class="fl-hw"><img src="${esc(meta.image)}" alt="${esc(meta.title)}"></div>
      <div class="fl-name">${esc(m.name || meta.title)}</div>
      ${m.subtitle ? `<div class="fl-sub">${esc(m.subtitle)}</div>` : ''}
      <div class="fl-foot">
        <span>${esc(routeMeta(m.routePolicy).badge)}</span>
        ${proto ? `<span class="fl-proto">${esc(proto)}</span>` : ''}
      </div>
    </button>`;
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
        <button type="button" class="txt" data-fl-add-discovered="${esc(d.name)}">+ Add</button>
      </div>`;
    }).join('')}
  </div>` : '';

  return `<div class="fl-scroll" data-view="fleet"><div class="fl-wrap">
    <div class="fl-head">
      <span class="fl-stat"><i class="fl-dot${onlineCount ? '' : ' off'}"></i>${onlineCount}/${machines.length} online${avgMs != null ? ` · avg ${avgMs}ms` : ''}</span>
      <div class="fl-head-r">
        <button type="button" class="txt" data-fl="probe">${icon('zap', 12)}Check routes</button>
        <button type="button" class="txt" data-fl="transfer">${icon('copy', 12)}Web ↔ iOS</button>
        <button type="button" class="txt primary" data-fl="add">${icon('plus', 12)}Machine</button>
      </div>
    </div>
    ${filtered.length ? `<div class="fl-grid">${cardsHtml}</div>` : machines.length ? '<p class="af-none">No machines match your search.</p>' : ''}
    ${discoveredHtml}
    <div class="fl-footbar">
      <span><b>${hasDesktop ? 'Flow Desktop connected:' : 'Browser mode:'}</b> ${hasDesktop ? 'live TCP pings &amp; UDP Wake-on-LAN enabled' : 'native vnc://, .rdp download, ssh:// &amp; runner heartbeats (open in Flow Desktop for live TCP pings &amp; WoL)'}</span>
      <span>Stored locally in this browser</span>
    </div>
  </div></div>`;
}

export function renderInspectorHtml(id, { runners = [] } = {}) {
  const m = getMachine(id);
  if (!m) return '';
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

  let liveText = 'Not probed';
  let liveOff = true;
  if (ep?.ms != null) {
    liveText = `Online · ${ep.route === 'tailscale' ? 'Tailscale' : 'Local'} · ${ep.ms}ms`;
    liveOff = false;
  } else if (flowOnline) {
    liveText = runner?.reported ? `Online via Flow · ${ago(runner.reported)}` : 'Online · live agents active';
    liveOff = false;
  } else if (host) {
    liveText = `${ep.route === 'tailscale' ? 'Tailscale' : 'Local'} · ${host}`;
  }

  const screenAction = m.screenProtocol !== 'none'
    ? `<button type="button" class="fl-btn-pri" data-fl-act="screen"${host ? '' : ' disabled'}>
        <span>${m.screenProtocol === 'rdp' ? 'Remote Desktop' : 'Screen Sharing'}</span>
        <span class="fl-mono">${m.screenProtocol === 'rdp' ? '.rdp' : 'vnc://'} · :${m.screenPort}</span>
      </button>`
    : '';

  const sshAction = m.sshEnabled
    ? `<div class="fl-btn-row">
        <button type="button" class="fl-btn-sec" data-fl-act="ssh"${host ? '' : ' disabled'}>
          <span>SSH Terminal</span>
          <span class="fl-mono">:${m.sshPort}</span>
        </button>
        <button type="button" class="fl-btn-sec" data-fl-act="copySsh"${host ? '' : ' disabled'} title="Copy ssh command">Copy</button>
      </div>`
    : '';

  const wakeAction = mac
    ? `<div class="fl-btn-row">
        <button type="button" class="fl-btn-sec fl-btn-wake" data-fl-act="wakeConnect"${wakeState ? ' disabled' : ''}>
          <span>${wakeState ? 'Waking & waiting…' : 'Wake & Connect'}</span>
          <span class="fl-mono">${esc(mac)}</span>
        </button>
        <button type="button" class="fl-btn-sec fl-btn-wake" data-fl-act="wakeOnly"${wakeState ? ' disabled' : ''} title="Send Wake-on-LAN packet only">Wake</button>
      </div>`
    : '';

  const wakeBanner = wakeState
    ? `<div class="fl-wake-banner"><span>Magic packet sent · polling (${wakeState.attempt}/15)…</span><button type="button" class="txt" data-fl-act="cancelWake">Cancel</button></div>`
    : '';

  const isAuto = m.routePolicy === 'autoTailscaleFirst' || m.routePolicy === 'autoLocalFirst';
  const tsMs = p?.tailscale?.ms;
  const locMs = p?.local?.ms;

  const linksHtml = `<div class="fl-list">
    ${links.length ? links.map(l => {
      const resolved = resolveQuickLink(l.target, host);
      return `<div class="fl-item">
        <button type="button" class="fl-item-main" data-fl-link="${esc(resolved || '')}"${resolved ? '' : ' disabled'}>
          <b>${esc(l.label)}</b>
          <small>${esc(resolved || l.target)}</small>
        </button>
        ${l.legacy ? '' : ib('x', 'Remove link', { attrs: `data-fl-del-link="${esc(l.id)}"` })}
      </div>`;
    }).join('') : '<div class="fl-item"><span class="fl-note">No quick links yet (e.g. :5000, /dashboard)</span></div>'}
  </div>
  <div class="fl-add-row">
    <input id="fl-nl-label" placeholder="Label (NAS)" maxlength="60">
    <input id="fl-nl-target" placeholder=":5000 or https://…" maxlength="300">
    <button type="button" class="txt" data-fl-act="addLink">Add</button>
  </div>`;

  const cmdsHtml = `<div class="fl-list">
    ${m.quickCommands.length ? m.quickCommands.map(c => `<div class="fl-item">
      <button type="button" class="fl-item-main" data-fl-cmd="${esc(c.id)}" title="Click to copy full SSH command">
        <b>${esc(c.label)}</b>
        <small>${esc(c.command)}</small>
      </button>
      ${ib('x', 'Remove command', { attrs: `data-fl-del-cmd="${esc(c.id)}"` })}
    </div>`).join('') : '<div class="fl-item"><span class="fl-note">Save frequent SSH one-liners to copy in one click</span></div>'}
  </div>
  <div class="fl-add-row">
    <input id="fl-nc-label" placeholder="Name (Logs)" maxlength="60">
    <input id="fl-nc-cmd" placeholder="tail -f ~/app.log" maxlength="500">
    <button type="button" class="txt" data-fl-act="addCmd">Add</button>
  </div>`;

  const agentsHtml = attached.length ? `<div>
    <div class="fl-sec-h"><span>Live agents on ${esc(m.name)}</span><span>${attached.length}</span></div>
    ${attached.map(a => `<div class="fl-agent">
      <div class="fl-agent-m"><b>${esc(a.title || a.vendor || 'Agent')}</b><small>${esc(a.activity || a.model || a.status || 'Running')}</small></div>
      <button type="button" class="txt" data-fl-act="office">Office ↗</button>
    </div>`).join('')}
  </div>` : '';

  const runnerHtml = runner ? `<div>
    <div class="fl-sec-h"><span>Runner · ${esc(runner.name)}</span><span>${esc(ago(runner.reported))}</span></div>
    <div class="fl-runner-box">
      ${runner.models?.length ? `<div><div class="fl-note" style="margin-bottom:4px">Models (${runner.models.length})</div><div class="fl-chips">${runner.models.slice(0, 12).map(x => `<span class="fl-chip">${esc(x.label || x.id)}</span>`).join('')}${runner.models.length > 12 ? `<span class="fl-chip">+${runner.models.length - 12} more</span>` : ''}</div></div>` : ''}
      ${runner.jobs?.length ? `<div><div class="fl-note" style="margin-bottom:4px">Scheduled jobs (${runner.jobs.length})</div>${runner.jobs.slice(0, 8).map(j => `<div class="fl-job"><span class="fl-job-l"><i class="fl-dot${j.lastStatus === 'failed' ? ' warn' : j.enabled === false ? ' off' : ''}"></i><span>${esc(j.name || j.id)}</span></span><span class="fl-job-s">${esc(j.schedule || j.lastStatus || '')}</span></div>`).join('')}</div>` : '<span class="fl-note">No scheduled jobs reported by this runner.</span>'}
    </div>
  </div>` : '';

  const kindOptions = MACHINE_KINDS.map(k => `<option value="${k.id}"${m.kind === k.id ? ' selected' : ''}>${esc(k.title)}</option>`).join('');

  return `<div class="fl-insp-head">
    <div class="fl-ihero">
      <div class="fl-ithumb"><img src="${esc(meta.image)}" alt=""></div>
      <div class="fl-ihero-m">
        <input class="fl-in-name" id="fl-name" value="${esc(m.name)}" placeholder="Machine name" maxlength="120" aria-label="Machine name">
        <input class="fl-in-sub" id="fl-subtitle" value="${esc(m.subtitle)}" placeholder="Add note (e.g. GPU & renders)" maxlength="160" aria-label="Note">
      </div>
      ${ib('trash', 'Remove machine', { cls: 'danger', attrs: 'data-fl-act="delete"' })}
    </div>
    <div class="fl-ilive${liveOff ? ' off' : ''}"><i class="fl-dot${liveOff ? ' off' : ''}"></i><span>${esc(liveText)}</span></div>
  </div>

  <div class="fl-ibody" id="fl-edit" data-machine-id="${esc(m.id)}">
    ${wakeBanner}
    <div>
      <div class="fl-sec-h"><span>Connect</span>${m.screenProtocol === 'vnc' && m.screenUsesSSH ? '<span>Screen Sharing uses SSH</span>' : ''}</div>
      <div class="fl-acts">
        ${screenAction}
        ${sshAction}
        ${wakeAction}
        ${!screenAction && !sshAction && !wakeAction ? '<span class="fl-note">Configure Screen, SSH, or MAC address below.</span>' : ''}
      </div>
    </div>

    <div>
      <div class="fl-sec-h">
        <span>Route</span>
        <div style="display:flex;gap:4px">
          ${isAuto ? `<button type="button" class="txt" data-fl-act="flipAuto">${m.routePolicy === 'autoLocalFirst' ? 'Local first ⇄' : 'Tailscale first ⇄'}</button>` : ''}
          ${hasDesktop ? '<button type="button" class="txt" data-fl-act="probeOne">Ping</button>' : ''}
        </div>
      </div>
      <div class="seg fl-route-seg">
        <button type="button" class="${isAuto ? 'on' : ''}" data-fl-route="auto">Auto</button>
        <button type="button" class="${m.routePolicy === 'tailscale' ? 'on' : ''}" data-fl-route="tailscale">Tailscale</button>
        <button type="button" class="${m.routePolicy === 'local' ? 'on' : ''}" data-fl-route="local">Local</button>
      </div>
      <div class="fl-ep-list">
        <button type="button" class="fl-ep${ep?.route === 'tailscale' ? ' on' : ''}" data-fl-route="tailscale">
          <div><b>Tailscale</b><small>${esc(m.tailscaleHost || 'Not set')}</small></div>
          <span class="fl-ep-ms${tsMs == null ? ' off' : ''}">${tsMs != null ? `${tsMs}ms` : p?.tailscale?.checking ? 'Checking…' : m.tailscaleHost ? (hasDesktop ? 'Offline' : 'Ready') : '—'}</span>
        </button>
        <button type="button" class="fl-ep${ep?.route === 'local' ? ' on' : ''}" data-fl-route="local">
          <div><b>Local</b><small>${esc(m.localHost || 'Not set')}</small></div>
          <span class="fl-ep-ms${locMs == null ? ' off' : ''}">${locMs != null ? `${locMs}ms` : p?.local?.checking ? 'Checking…' : m.localHost ? (hasDesktop ? 'Offline' : 'Ready') : '—'}</span>
        </button>
      </div>
    </div>

    <div>
      <div class="fl-sec-h"><span>Quick links</span><span>${links.length}</span></div>
      ${linksHtml}
    </div>

    <div>
      <div class="fl-sec-h"><span>Saved SSH commands</span><span>${m.quickCommands.length}</span></div>
      ${cmdsHtml}
    </div>

    ${agentsHtml}
    ${runnerHtml}

    <details class="fl-details"${!host ? ' open' : ''}>
      <summary>Connection details</summary>
      <div class="fl-form">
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
          ${m.screenProtocol === 'vnc' ? `<div class="fl-f"><label for="fl-sssh">Over SSH</label><input id="fl-sssh" type="checkbox"${m.screenUsesSSH ? ' checked' : ''}></div>` : ''}
        ` : ''}
        <div class="fl-f"><label for="fl-sshen">SSH enabled</label><input id="fl-sshen" type="checkbox"${m.sshEnabled ? ' checked' : ''}></div>
        ${m.sshEnabled ? `
          <div class="fl-f"><label for="fl-sshport">SSH port</label><input id="fl-sshport" type="number" min="1" max="65535" value="${m.sshPort}"></div>
          <div class="fl-f"><label for="fl-sshuser">SSH user</label><input id="fl-sshuser" value="${esc(m.sshUsername)}" placeholder="Optional"></div>
        ` : ''}
        <div class="fl-f"><label for="fl-mac">MAC (WoL)</label><input id="fl-mac" value="${esc(m.macAddress)}" placeholder="AA:BB:CC:DD:EE:FF"></div>
      </div>
    </details>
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
  if (!ep?.host) { showToast('Add a Local or Tailscale host first.', true); return; }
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
  if (!ep?.host) { showToast('Add a Local or Tailscale host first.', true); return; }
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

export function openTransferModal(fromEl) {
  const m = detailModal({
    from: fromEl,
    label: 'Transfer Fleet (Web ↔ iOS)',
    events: {
      click(e) {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.flXfer === 'close') { m.close(); return; }
        if (b.dataset.flXfer === 'copy') {
          copyText(exportFleetBundle(machines), 'Copied Fleet JSON — paste into Flow iOS or another browser.');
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
          return;
        }
        if (b.dataset.flXfer === 'import') {
          const raw = m.body.querySelector('#fl-xfer-in')?.value || '';
          try {
            const res = importFleetBundle(raw, machines);
            machines = res.machines;
            saveMachines();
            onUpdate();
            showToast(`Imported Fleet: ${res.added} added, ${res.updated} updated.`);
            m.close();
          } catch (err) {
            showToast(err.message || 'Invalid Fleet JSON.', true);
          }
        }
      },
    },
  });

  const head = `<div class="ihead cd-h"><span class="k">${icon('copy', 15)}</span><strong>Transfer Fleet (Web ↔ iOS)</strong><span class="sp"></span>${ib('x', 'Close', { attrs: 'data-fl-xfer="close"' })}</div>`;
  const bundle = exportFleetBundle(machines);
  paintDetail(m, head + `<div class="fl-xfer">
    <p>Fleet connections stay strictly on your devices—never uploaded to Flow. Copy or download this JSON to move your machines between Flow Web and Flow iOS.</p>
    <div class="fl-xfer-acts">
      <button type="button" class="txt primary" data-fl-xfer="copy">Copy Fleet JSON (${machines.length})</button>
      <button type="button" class="txt" data-fl-xfer="download">Download .json</button>
    </div>
    <textarea id="fl-xfer-in" aria-label="Fleet JSON" placeholder="Paste Fleet JSON exported from Flow iOS or another browser…">${esc(bundle)}</textarea>
    <div class="fl-xfer-acts">
      <button type="button" class="txt" data-fl-xfer="import">Import / Merge JSON</button>
    </div>
  </div>`, '[data-fl-xfer="close"]');
}

export function handleViewClick(e) {
  const preset = e.target.closest('[data-fl-preset]')?.dataset.flPreset;
  if (preset) {
    const meta = kindMeta(preset);
    addMachine({ name: meta.title, kind: preset, screenProtocol: meta.defaultScreen, screenPort: meta.defaultScreen === 'rdp' ? 3389 : 5900, screenUsesSSH: meta.defaultScreen === 'vnc' });
    return true;
  }
  const disc = e.target.closest('[data-fl-add-discovered]')?.dataset.flAddDiscovered;
  if (disc) { addDiscovered(disc); return true; }
  const act = e.target.closest('[data-fl]')?.dataset.fl;
  if (act === 'add') { addMachine(); return true; }
  if (act === 'probe') { probeAll(); return true; }
  if (act === 'transfer') { openTransferModal(e.target.closest('button')); return true; }
  const card = e.target.closest('[data-machine]')?.dataset.machine;
  if (card) { selectMachineCb(card); return true; }
  return false;
}

export async function handleInspectorClick(e, id) {
  const m = getMachine(id);
  if (!m) return false;
  const routeBtn = e.target.closest('[data-fl-route]');
  if (routeBtn) {
    const r = routeBtn.dataset.flRoute;
    if (r === 'auto') {
      if (m.routePolicy !== 'autoTailscaleFirst' && m.routePolicy !== 'autoLocalFirst') m.routePolicy = 'autoTailscaleFirst';
    } else if (r === 'tailscale') {
      if (!m.tailscaleHost) { showToast('Enter a Tailscale host in Connection details first.', true); return true; }
      m.routePolicy = 'tailscale';
    } else if (r === 'local') {
      if (!m.localHost) { showToast('Enter a Local host in Connection details first.', true); return true; }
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
  if (act === 'addLink') {
    const label = $('#fl-nl-label')?.value.trim() || '';
    const target = $('#fl-nl-target')?.value.trim() || '';
    if (!target) { showToast('Enter a port (e.g. :5000) or URL.', true); return true; }
    m.quickLinks.push({ id: uid(), label: label || target, target });
    saveMachines();
    onUpdate();
    return true;
  }
  if (act === 'addCmd') {
    const label = $('#fl-nc-label')?.value.trim() || '';
    const command = $('#fl-nc-cmd')?.value.trim() || '';
    if (!command) { showToast('Enter a command to save.', true); return true; }
    m.quickCommands.push({ id: uid(), label: label || command.slice(0, 28), command });
    saveMachines();
    onUpdate();
    return true;
  }
  if (act === 'delete') {
    const ok = await ask({ title: `Remove ${m.name || 'this machine'}?`, body: 'Removes it from this browser only.', ok: 'Remove', danger: true });
    if (ok) {
      cancelWake(m.id);
      machines = machines.filter(x => x.id !== m.id);
      probes.delete(m.id);
      saveMachines();
      selectMachineCb(null);
      onUpdate();
    }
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
  'fl-mac': 'macAddress',
};

export function handleInspectorInput(e, id) {
  const m = getMachine(id);
  if (!m) return false;
  const field = INPUT_MAP[e.target.id];
  if (!field) return false;
  m[field] = e.target.value;
  saveMachines();
  onUpdate();
  return true;
}

export function handleInspectorChange(e, id) {
  const m = getMachine(id);
  if (!m) return false;
  const t = e.target;
  if (t.id === 'fl-kind') {
    m.kind = t.value;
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
  if (t.id === 'fl-sssh') { m.screenUsesSSH = t.checked; saveMachines(); onUpdate(); return true; }
  if (t.id === 'fl-sshen') { m.sshEnabled = t.checked; saveMachines(); onUpdate(); return true; }
  if (t.id === 'fl-sshport') { const n = Number(t.value); if (n >= 1 && n <= 65535) m.sshPort = n; saveMachines(); onUpdate(); return true; }
  return false;
}
