// Settings › Plan & OnePass panel (public/account.js).
import {esc} from './ui.js';
import {brandHtml} from './one-brand.js';

const MB = 1024 * 1024;
const GB = 1024 * MB;
const fmtBytes = n => n == null ? 'Unlimited' : n >= GB ? `${Math.round((n / GB) * 10) / 10} GB` : n >= MB ? `${Math.round((n / MB) * 10) / 10} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const fmtNum = n => n == null ? 'Unlimited' : Number(n).toLocaleString('en-US');
const fmtDate = iso => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
};

const PAID_IDS = ['personal', 'plus', 'pro', 'max'];

let state = {
  data: null,
  interval: 'monthly',
  selectedTier: 'personal',
  adult: false,
  busy: false,
  error: '',
  notice: '',
};

export function preselectOnePass(selection) {
  if (typeof selection !== 'string') return;
  const [tier, period] = selection.split(':');
  if (PAID_IDS.includes(tier)) state.selectedTier = tier;
  if (period === 'annual' || period === 'monthly') state.interval = period;
}

export function setPlanNotice(msg) {
  state.notice = msg || '';
}

function usageBar(label, used, max, fmt = fmtNum) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return `<div class="op-meter">
    <div class="op-meter-row"><span>${esc(label)}</span><strong>${esc(fmt(used))}${max != null ? ` / ${esc(fmt(max))}` : ''}</strong></div>
    ${max != null ? `<div class="op-bar"><i style="width:${pct}%"${pct >= 90 ? ' class="warn"' : ''}></i></div>` : ''}
  </div>`;
}

function currentSummary(d) {
  const L = d.limits || {};
  const U = d.usage || {};
  const badge = d.owner ? 'Owner' : (d.tierName || 'Free');
  const paid = d.endsAt ? `Active through ${fmtDate(d.endsAt)}` : (d.owner ? 'Instance owner limits' : (d.enabled ? 'Free tier on hosted Flow' : 'Standard workspace limits'));
  return `<div class="op-current">
    <div class="op-current-head">
      <div>
        <span class="op-eyebrow">Current plan</span>
        <strong class="op-plan-name">${brandHtml(badge)}</strong>
        <span class="op-plan-meta">${esc(paid)}</span>
      </div>
      ${d.hasBilling ? `<button type="button" class="txt" data-op-manage${state.busy ? ' disabled' : ''}>${brandHtml('Manage OnePass billing')}</button>` : ''}
    </div>
    ${d.enabled && !d.owner && !d.lookupOk ? `<p class="acct-err" role="alert">${brandHtml('Could not verify your OnePass membership right now. Refresh to check again.')}</p>` : ''}
    ${state.notice ? `<p class="op-notice" role="status">${brandHtml(state.notice)}</p>` : ''}
    <div class="op-meters">
      ${usageBar('Environments', U.environments || 0, L.maxEnvironments)}
      ${usageBar('Total storage', U.userBytes || 0, L.maxUserBytes, fmtBytes)}
      ${usageBar('API keys', U.apiKeys || 0, L.maxApiKeys)}
    </div>
    <p class="acct-muted op-extras">Per workspace: up to ${esc(fmtBytes(L.maxWorkspaceBytes))}, ${esc(fmtNum(L.maxItems))} items, ${esc(fmtNum(L.historyKeep))} revisions · ${esc(fmtNum(L.apiPerMinute))} API req/min · Office voice: ${L.turnVoice ? 'STUN + relayed TURN' : 'Direct P2P (STUN)'}</p>
  </div>`;
}

function upgradeSection(d) {
  if (!d.enabled) {
    return `<p class="acct-muted">${d.mode === 'local'
      ? 'Running in local self-hosted mode. OnePass billing applies only on hosted instances.'
      : 'OnePass billing is not turned on for this Flow instance yet.'}</p>`;
  }
  if (d.owner) {
    return `<p class="acct-muted">You are signed in as the instance owner and already have owner limits across this Flow instance.</p>`;
  }
  const cat = d.catalog || {};
  const available = new Set(Array.isArray(cat.selections) ? cat.selections : []);
  const tiers = (cat.tiers || []).filter(t => PAID_IDS.includes(t.id));
  const hasActivePaid = PAID_IDS.includes(d.tier);
  const sel = `${state.selectedTier}:${state.interval}`;
  const offer = (cat.offers || []).find(o => o.selection === sel);
  const canBuySelected = Boolean(cat.salesOpen && available.has(sel) && offer);

  return `<div class="op-shop">
    <div class="op-shop-head">
      <div>
        <h3 class="acct-sub">${brandHtml('OnePass membership')}</h3>
        <p class="acct-muted">One subscription unlocks higher Flow limits plus benefits across GeneaRoute and Brickstone Learning.</p>
      </div>
      <div class="seg txt op-seg" role="group" aria-label="Billing interval">
        <button type="button" class="${state.interval === 'monthly' ? 'on' : ''}" data-op-interval="monthly">Monthly</button>
        <button type="button" class="${state.interval === 'annual' ? 'on' : ''}" data-op-interval="annual">Annual (-17%)</button>
      </div>
    </div>
    <div class="op-tiers">
      ${tiers.map(t => {
        const L = t.limits;
        const tSel = `${t.id}:${state.interval}`;
        const price = state.interval === 'annual' ? `$${fmtNum(t.annualPrice)}/yr` : `$${fmtNum(t.monthlyPrice)}/mo`;
        const isCurrent = d.tier === t.id;
        const isSelected = state.selectedTier === t.id;
        const onSale = !cat.salesOpen || available.has(tSel);
        return `<button type="button" class="op-tier${isSelected ? ' on' : ''}${isCurrent ? ' cur' : ''}" data-op-pick="${esc(t.id)}"${!onSale ? ' disabled' : ''}>
          <div class="op-tier-top"><strong>${brandHtml(t.name)}</strong><span>${esc(price)}</span></div>
          <div class="op-tier-spec">${fmtNum(L.maxEnvironments)} envs · ${fmtBytes(L.maxUserBytes)} · ${fmtNum(L.apiPerMinute)}/min</div>
          <div class="op-tier-spec">${fmtBytes(L.maxWorkspaceBytes)}/env · ${fmtNum(L.maxApiKeys)} keys · TURN voice</div>
          ${isCurrent ? '<span class="op-badge">Current</span>' : ''}
        </button>`;
      }).join('')}
    </div>
    ${hasActivePaid
      ? `<p class="acct-muted">${brandHtml('You already have an active OnePass membership. Use')} <strong>${brandHtml('Manage OnePass billing')}</strong> above to switch tiers, change billing period, or cancel.</p>`
      : cat.salesOpen
        ? `<div class="op-checkout">
            <label class="acct-check"><input type="checkbox" data-op-adult${state.adult ? ' checked' : ''}> <span>${brandHtml('I confirm I am 18 or older and understand OnePass renews automatically until canceled online.')}</span></label>
            <div class="op-checkout-row">
              <button type="button" class="txt primary" data-op-buy${!canBuySelected || !state.adult || state.busy ? ' disabled' : ''}>${state.busy ? 'Opening Stripe…' : brandHtml(`Continue with OnePass ${state.selectedTier[0].toUpperCase() + state.selectedTier.slice(1)} (${state.interval === 'annual' ? `$${fmtNum(offer?.amountCents / 100)}/yr` : `$${fmtNum(offer?.amountCents / 100)}/mo`})`)}</button>
            </div>
            <p class="acct-muted">${brandHtml('Checkout runs securely on Stripe via OneProfileID. Cancel anytime in OneProfileID Account → OnePass.', { tm: true })} <a href="/terms" target="_blank" rel="noopener">Terms</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>
          </div>`
        : `<p class="acct-muted">${brandHtml(cat.checked === false ? 'Could not check OnePass checkout availability right now. Try again shortly.' : 'OnePass checkout is not open right now.')}${d.accountUrl ? ` ${brandHtml('Manage your OneProfileID account at', { tm: true })} <a href="${esc(d.accountUrl)}" target="_blank" rel="noopener">${esc(new URL(d.accountUrl).host)}</a>.` : ''}</p>`}
    <p class="acct-err" data-op-err${state.error ? '' : ' hidden'}>${esc(state.error)}</p>
  </div>`;
}

function paint(panel) {
  if (!panel?.isConnected || panel.getAttribute('aria-labelledby') !== 'acctTab-plan') return;
  if (!state.data) {
    panel.innerHTML = `<p class="acct-muted">${state.error ? '' : 'Loading your plan…'}</p>${state.error ? `<p class="acct-err">${esc(state.error)}</p>` : ''}`;
    return;
  }
  panel.innerHTML = `${currentSummary(state.data)}${upgradeSection(state.data)}`;
}

async function fetchPlan({ fresh = false } = {}) {
  state.error = '';
  try {
    const r = await fetch(`/api/billing/onepass${fresh ? '?fresh=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || 'Could not load your plan.');
    state.data = d;
  } catch (e) {
    state.error = e.message || 'Could not load your plan.';
  }
}

export async function renderPlanTab(panel, { fresh = false } = {}) {
  state.data = null;
  paint(panel);
  await fetchPlan({ fresh });
  if (fresh && state.data) {
    if (PAID_IDS.includes(state.data.tier)) {
      state.notice = `Your ${state.data.tierName} membership is active and your Flow limits are updated.`;
    } else if (!state.data.lookupOk) {
      state.notice = 'Could not verify your payment yet. Reload in a moment to check again.';
    }
  }
  paint(panel);
}

export async function handlePlanClick(ev, panel) {
  const t = ev.target;
  const iv = t.closest?.('[data-op-interval]');
  if (iv) {
    state.interval = iv.dataset.opInterval === 'annual' ? 'annual' : 'monthly';
    state.error = '';
    paint(panel);
    return true;
  }
  const pick = t.closest?.('[data-op-pick]');
  if (pick) {
    if (PAID_IDS.includes(pick.dataset.opPick)) state.selectedTier = pick.dataset.opPick;
    state.error = '';
    paint(panel);
    return true;
  }
  if (t.closest?.('[data-op-manage]')) {
    await startBilling(panel, { action: 'manage', account: state.data?.account });
    return true;
  }
  if (t.closest?.('[data-op-buy]')) {
    const selection = `${state.selectedTier}:${state.interval}`;
    const offer = (state.data?.catalog?.offers || []).find(o => o.selection === selection);
    await startBilling(panel, {
      action: 'checkout',
      selection,
      adult: state.adult,
      account: state.data?.account,
      shown: offer ? { amountCents: offer.amountCents, interval: offer.interval } : undefined,
    });
    return true;
  }
  return false;
}

export function handlePlanChange(ev, panel) {
  if (ev.target.matches?.('[data-op-adult]')) {
    state.adult = ev.target.checked;
    state.error = '';
    paint(panel);
    return true;
  }
  return false;
}

async function startBilling(panel, body) {
  if (state.busy) return;
  state.busy = true;
  state.error = '';
  paint(panel);
  try {
    const r = await fetch('/api/billing/onepass', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (d.code === 'price_changed') await fetchPlan({ fresh: true });
      throw Error(d.error || 'Could not open OnePass billing.');
    }
    const u = new URL(d.url);
    if (u.protocol !== 'https:' || !['checkout.stripe.com', 'billing.stripe.com'].includes(u.host)) {
      throw Error('OnePass billing returned an invalid link.');
    }
    location.assign(u.href);
  } catch (e) {
    state.busy = false;
    state.error = e.message || 'Could not open OnePass billing.';
    paint(panel);
  }
}
