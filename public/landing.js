// Simple client logic for the signed-out Flow marketing page (public/landing.html).
import { logoMark } from './logo-mark.js';
import { brandHtml } from './one-brand.js';

const MB = 1024 * 1024;
const GB = 1024 * MB;

const fmtBytes = n => n >= GB ? `${Math.round((n / GB) * 10) / 10} GB` : `${Math.round((n / MB) * 10) / 10} MB`;
const fmtNum = n => Number(n).toLocaleString('en-US');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const logoSlot = document.querySelector('[data-flow-logo]');
if (logoSlot) logoSlot.innerHTML = logoMark(24);

let catalog = null;
let interval = 'monthly';

function loginHref(planSelection = '') {
  if (catalog?.sso) {
    return planSelection ? `/api/auth/sso/start?plan=${encodeURIComponent(planSelection)}` : '/api/auth/sso/start';
  }
  return planSelection ? `/login?plan=${encodeURIComponent(planSelection)}` : '/login';
}

function wireAuthLinks() {
  const href = loginHref();
  for (const el of document.querySelectorAll('[data-login-btn], [data-start-btn]')) {
    el.setAttribute('href', href);
  }
}

function priceHtml(tier) {
  if (tier.id === 'free') return '<strong>$0</strong><span>/mo</span>';
  if (interval === 'annual' && tier.annualPrice) {
    return `<strong>$${fmtNum(tier.annualPrice)}</strong><span>/yr</span>`;
  }
  return `<strong>$${fmtNum(tier.monthlyPrice)}</strong><span>/mo</span>`;
}

function renderPlans() {
  const grid = document.getElementById('planGrid');
  if (!grid || !catalog?.tiers?.length) return;
  const available = new Set(Array.isArray(catalog.selections) ? catalog.selections : []);
  grid.innerHTML = catalog.tiers.map(tier => {
    const L = tier.limits;
    const isFree = tier.id === 'free';
    const featured = tier.id === 'personal';
    const sel = isFree ? '' : `${tier.id}:${interval}`;
    const selectable = isFree || !catalog.salesOpen || available.has(sel);
    const ctaHref = isFree ? loginHref() : loginHref(selectable ? sel : `${tier.id}:monthly`);
    const ctaLabel = isFree ? 'Start free' : `Get ${tier.name.replace(/^OnePass\s+/, '')}`;
    return `<article class="fl-plan${featured ? ' fl-plan-featured' : ''}">
      <div class="fl-plan-top">
        <h3>${brandHtml(tier.name)}</h3>
        <p class="fl-price">${priceHtml(tier)}</p>
      </div>
      <p class="fl-plan-tag">${esc(tier.tagline)}</p>
      <ul class="fl-plan-list">
        <li>${fmtNum(L.maxEnvironments)} environments · ${fmtBytes(L.maxUserBytes)} total storage</li>
        <li>${fmtBytes(L.maxWorkspaceBytes)} &amp; ${fmtNum(L.maxItems)} items per workspace</li>
        <li>${fmtNum(L.historyKeep)} revisions · ${fmtNum(L.maxSaves)} cloud saves</li>
        <li>${fmtNum(L.maxApiKeys)} API keys · ${fmtNum(L.apiPerMinute)} API req/min</li>
        <li>${L.turnVoice ? 'Relayed TURN office voice · Instant public sharing' : 'Direct P2P (STUN) office voice'}</li>
      </ul>
      <a class="fl-btn ${featured ? 'fl-btn-primary' : 'fl-btn-secondary'} fl-plan-cta" href="${esc(ctaHref)}">${esc(ctaLabel)}</a>
    </article>`;
  }).join('');
}

for (const btn of document.querySelectorAll('[data-interval]')) {
  btn.addEventListener('click', () => {
    interval = btn.dataset.interval === 'annual' ? 'annual' : 'monthly';
    for (const b of document.querySelectorAll('[data-interval]')) {
      b.setAttribute('aria-pressed', String(b.dataset.interval === interval));
    }
    renderPlans();
  });
}

(async () => {
  try {
    const [inst, cat] = await Promise.all([
      fetch('/api/instance', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('/api/onepass/catalog', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
    ]);
    if (inst?.name) {
      for (const el of document.querySelectorAll('[data-instance-name]')) el.textContent = inst.name;
      if (inst.name !== 'Flow') document.title = `${inst.name} — Mind maps, timelines, DevOps boards & AI agents`;
    }
    if (inst?.accent) document.documentElement.style.setProperty('--accent-bright', inst.accent);
    if (cat) {
      catalog = cat;
      wireAuthLinks();
      renderPlans();
    }
  } catch {}
  if (new URLSearchParams(location.search).get('onepass') === 'plans') {
    document.getElementById('plans')?.scrollIntoView({ behavior: 'auto' });
  }
})();
