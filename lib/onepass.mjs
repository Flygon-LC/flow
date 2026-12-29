// OnePass membership for Flygon Flow (OneProfileID docs/onepass.md).
//
// OneProfileID owns the Stripe customer, subscription, and checkout. Flow reads a member's active
// OnePass tier via OneProfileID's internal gateway (POST /onepass/lookup) and can start OnePass
// checkout or open the billing portal (POST /onepass/billing) when ONEPASS_ENABLED=true.
//
// Every tier keeps Flow comfortably profitable: agents run on the user's own computer, so hosted
// marginal costs are Postgres storage/revisions, API traffic, Resend invites, and Cloudflare TURN
// voice relays (paid tiers only; Free uses free peer-to-peer STUN).
const MB = 1024 * 1024;
const GB = 1024 * MB;

export const ONEPASS_TIERS = Object.freeze({
  free: Object.freeze({
    id: 'free',
    name: 'Free',
    tagline: 'Personal workspace to get started',
    monthlyPrice: 0,
    annualPrice: null,
    limits: Object.freeze({
      maxEnvironments: 2,
      maxWorkspaceBytes: 1 * MB,
      maxUserBytes: 5 * MB,
      historyKeep: 10,
      maxSaves: 5,
      maxApiKeys: 2,
      maxItems: 2500,
      apiPerMinute: 60,
      invitesPerWeek: 3,
      publicAfterDays: 7,
      turnVoice: false,
    }),
  }),
  personal: Object.freeze({
    id: 'personal',
    name: 'OnePass Personal',
    tagline: 'Everyday projects, API automation & voice rooms',
    monthlyPrice: 10,
    annualPrice: 100,
    limits: Object.freeze({
      maxEnvironments: 10,
      maxWorkspaceBytes: 5 * MB,
      maxUserBytes: 50 * MB,
      historyKeep: 50,
      maxSaves: 50,
      maxApiKeys: 10,
      maxItems: 25000,
      apiPerMinute: 180,
      invitesPerWeek: 10,
      publicAfterDays: 0,
      turnVoice: true,
    }),
  }),
  plus: Object.freeze({
    id: 'plus',
    name: 'OnePass Plus',
    tagline: 'Growing teams, deeper history & busy boards',
    monthlyPrice: 50,
    annualPrice: 500,
    limits: Object.freeze({
      maxEnvironments: 30,
      maxWorkspaceBytes: 10 * MB,
      maxUserBytes: 250 * MB,
      historyKeep: 150,
      maxSaves: 150,
      maxApiKeys: 25,
      maxItems: 75000,
      apiPerMinute: 360,
      invitesPerWeek: 25,
      publicAfterDays: 0,
      turnVoice: true,
    }),
  }),
  pro: Object.freeze({
    id: 'pro',
    name: 'OnePass Pro',
    tagline: 'Multi-team workspaces & heavy agent runners',
    monthlyPrice: 100,
    annualPrice: 1000,
    limits: Object.freeze({
      maxEnvironments: 75,
      maxWorkspaceBytes: 20 * MB,
      maxUserBytes: 1 * GB,
      historyKeep: 300,
      maxSaves: 300,
      maxApiKeys: 50,
      maxItems: 150000,
      apiPerMinute: 600,
      invitesPerWeek: 50,
      publicAfterDays: 0,
      turnVoice: true,
    }),
  }),
  max: Object.freeze({
    id: 'max',
    name: 'OnePass Max',
    tagline: 'Organization-scale workspaces & highest quotas',
    monthlyPrice: 500,
    annualPrice: 5000,
    limits: Object.freeze({
      maxEnvironments: 250,
      maxWorkspaceBytes: 50 * MB,
      maxUserBytes: 5 * GB,
      historyKeep: 500,
      maxSaves: 500,
      maxApiKeys: 100,
      maxItems: 300000,
      apiPerMinute: 1200,
      invitesPerWeek: 150,
      publicAfterDays: 0,
      turnVoice: true,
    }),
  }),
});

export const TIER_IDS = Object.freeze(['free', 'personal', 'plus', 'pro', 'max']);
export const PAID_TIER_IDS = Object.freeze(['personal', 'plus', 'pro', 'max']);
export const ONEPASS_MINIMUM_AGE = 18;

export const ONEPASS_OFFERS = Object.freeze(
  PAID_TIER_IDS.flatMap(tier => {
    const plan = ONEPASS_TIERS[tier];
    return [
      Object.freeze({ selection: `${tier}:monthly`, tier, billing: 'monthly', interval: 'month', amountCents: plan.monthlyPrice * 100 }),
      Object.freeze({ selection: `${tier}:annual`, tier, billing: 'annual', interval: 'year', amountCents: plan.annualPrice * 100 }),
    ];
  }),
);
const OFFER_BY_SELECTION = new Map(ONEPASS_OFFERS.map(o => [o.selection, o]));

export const onePassTier = id => (typeof id === 'string' && Object.hasOwn(ONEPASS_TIERS, id) ? ONEPASS_TIERS[id] : null);
export const offerFor = selection => (typeof selection === 'string' ? OFFER_BY_SELECTION.get(selection) || null : null);

export function limitsForTier(id, { publicAfterDays } = {}) {
  const tier = onePassTier(id);
  if (!tier) return null;
  const L = tier.limits;
  return {
    owner: false,
    tier: tier.id,
    maxItems: L.maxItems,
    maxEnvironments: L.maxEnvironments,
    maxWorkspaceBytes: L.maxWorkspaceBytes,
    historyKeep: L.historyKeep,
    maxApiKeys: L.maxApiKeys,
    maxUserBytes: L.maxUserBytes,
    maxSaves: L.maxSaves,
    invitesPerWeek: L.invitesPerWeek,
    apiPerMinute: L.apiPerMinute,
    publicAfterDays: tier.id === 'free' && Number.isFinite(publicAfterDays) ? publicAfterDays : L.publicAfterDays,
    turnVoice: L.turnVoice,
  };
}

export function onePassEnabled(env = process.env) {
  const flag = env.ONEPASS_ENABLED === 'true' || env.FLOW_ONEPASS_ENABLED === 'true';
  const opid = Boolean(env.OPID_BASE_URL && env.OPID_APP_ID && env.OPID_APP_SECRET && env.OPID_APP_ORIGIN);
  return flag && opid;
}

export function onePassSalesAllowed(env = process.env) {
  if (!onePassEnabled(env)) return false;
  const v = String(env.ONEPASS_SALES_OPEN ?? '').trim().toLowerCase();
  return v !== 'false' && v !== 'off' && v !== '0';
}

// Only Stripe's own payment/portal pages over HTTPS with no embedded credentials.
export function paymentUrl(value) {
  if (typeof value !== 'string' || !value) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || !['checkout.stripe.com', 'billing.stripe.com'].includes(url.host) || url.username || url.password) return null;
  return url.href;
}

function translateError({ status, payload }, manage) {
  const given = payload && typeof payload === 'object' ? payload.error : '';
  const said = typeof given === 'string' && given.length <= 200 ? given : '';
  if (status === 401) return { status: 401, body: { error: 'Sign in again to continue.', code: 'login' } };
  if (status === 403 && /\bverify\b/i.test(said)) return { status: 403, body: { error: said } };
  if (status === 403) return { status: 403, body: { error: 'OnePass billing is not available for this account. Nothing was charged.' } };
  if (status === 404 && manage) return { status: 404, body: { error: 'There is no OnePass billing for this account yet.' } };
  if (status === 409 && said) return { status: 409, body: { error: said } };
  return {
    status: 503,
    body: { error: manage ? 'OnePass billing cannot be opened right now. Try again shortly.' : 'OnePass checkout is not available right now. Nothing was charged. Try again shortly.' },
  };
}

export function publicTiers() {
  return TIER_IDS.map(id => {
    const t = ONEPASS_TIERS[id];
    return {
      id: t.id,
      name: t.name,
      tagline: t.tagline,
      monthlyPrice: t.monthlyPrice,
      annualPrice: t.annualPrice,
      limits: { ...t.limits },
    };
  });
}

// OnePass service backed by OneProfileID's internal native gateway.
//   request(path, { body, cookie, ip, userAgent }) -> { ok, status, payload, cookies } | null
//   billingLimit(userId) -> Promise<boolean> (optional; defaults to allow)
export function createOnePassService({
  enabled = false,
  salesAllowed = false,
  request = async () => null,
  now = Date.now,
  ttlMs = 15_000,
  billingLimit = async () => true,
} = {}) {
  const lookups = new Map();
  let statusCache = null;

  async function status({ fresh = false } = {}) {
    if (!enabled) return { enabled: false, salesOpen: false, checked: true, selections: [] };
    if (!fresh && statusCache && statusCache.until > now()) return statusCache.value;
    try {
      const r = await request('/onepass/status', {});
      if (!r?.ok || !r.payload || typeof r.payload !== 'object') {
        return { enabled: true, salesOpen: false, checked: false, selections: [] };
      }
      const raw = Array.isArray(r.payload.selections) ? r.payload.selections : [];
      const selections = raw.filter(s => OFFER_BY_SELECTION.has(s));
      const value = {
        enabled: true,
        salesOpen: Boolean(salesAllowed && r.payload.salesOpen === true && selections.length > 0),
        checked: true,
        selections,
      };
      statusCache = { until: now() + ttlMs, value };
      return value;
    } catch {
      return { enabled: true, salesOpen: false, checked: false, selections: [] };
    }
  }

  async function lookup(localId, { fresh = false } = {}) {
    if (!enabled || typeof localId !== 'string' || !localId) {
      return { ok: !enabled, tier: 'free', endsAt: null, hasBilling: false };
    }
    const cached = !fresh ? lookups.get(localId) : null;
    if (cached && cached.until > now()) return cached.value;
    try {
      const r = await request('/onepass/lookup', { body: { localId } });
      if (!r?.ok || !r.payload || typeof r.payload !== 'object') {
        return { ok: false, tier: 'free', endsAt: null, hasBilling: false };
      }
      const m = r.payload.membership;
      const validTier = m && PAID_TIER_IDS.includes(m.tier) && typeof m.endsAt === 'string' && Date.parse(m.endsAt) > now();
      const value = {
        ok: true,
        tier: validTier ? m.tier : 'free',
        endsAt: validTier ? m.endsAt : null,
        hasBilling: r.payload.hasBilling === true,
      };
      if (lookups.size >= 2000) lookups.delete(lookups.keys().next().value);
      lookups.set(localId, { until: now() + ttlMs, value });
      return value;
    } catch {
      return { ok: false, tier: 'free', endsAt: null, hasBilling: false };
    }
  }

  async function billing({ req, user, localId, input }) {
    if (!enabled) return { status: 503, body: { error: 'OnePass billing is not enabled here.' }, cookies: [] };
    const b = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const manage = b.action === 'manage';
    const offer = manage ? null : (b.action === 'checkout' ? offerFor(b.selection) : null);
    if (!manage && !offer) return { status: 400, body: { error: 'Choose an available OnePass plan and billing period.' }, cookies: [] };
    if (b.account !== undefined && b.account !== user.id) {
      return {
        status: 409,
        body: { error: `This page was opened for a different account. Nothing was ${manage ? 'opened' : 'charged'}. Reload and try again.`, code: 'other_account' },
        cookies: [],
      };
    }
    if (offer) {
      const shown = b.shown;
      if (shown !== undefined && (shown?.amountCents !== offer.amountCents || shown?.interval !== offer.interval)) {
        return {
          status: 409,
          body: {
            error: 'The price changed since you opened this page. Nothing was charged. Review the current price and confirm again.',
            code: 'price_changed',
            price: { amountCents: offer.amountCents, interval: offer.interval },
          },
          cookies: [],
        };
      }
      if (b.adult !== true) {
        return { status: 400, body: { error: `OnePass is for people ${ONEPASS_MINIMUM_AGE} or older. Confirm that to continue.` }, cookies: [] };
      }
    }
    if (!localId) return { status: 403, body: { error: 'Your OneProfileID membership could not be found. Sign out and sign in again.' }, cookies: [] };
    if (!await billingLimit(user.id)) {
      return { status: 429, body: { error: 'Too many billing attempts. Wait a little while and try again.', code: 'rate_limited' }, cookies: [] };
    }
    if (offer) {
      if (!salesAllowed) return { status: 409, body: { error: 'OnePass checkout is paused right now. Nothing was charged.', code: 'sales_closed' }, cookies: [] };
      const st = await status({ fresh: true });
      if (!st.checked) return { status: 503, body: { error: 'OnePass checkout is unavailable right now. Nothing was charged.' }, cookies: [] };
      if (!st.salesOpen || !st.selections.includes(offer.selection)) {
        return { status: 409, body: { error: 'That OnePass plan is not on sale right now. Nothing was charged.' }, cookies: [] };
      }
      // Never start checkout if Flow cannot read membership back from OneProfileID.
      const check = await lookup(localId, { fresh: true });
      if (!check.ok) return { status: 503, body: { error: 'OnePass membership check is unavailable right now. Nothing was charged.' }, cookies: [] };
    }
    const r = await request('/onepass/billing', {
      body: offer
        ? { localId, selection: offer.selection, adult: true, expectedAmountCents: offer.amountCents }
        : { localId, manage: true },
      cookie: req?.headers?.cookie || '',
      ip: req?.socket?.remoteAddress || '',
      userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
    });
    const cookies = Array.isArray(r?.cookies) ? r.cookies : [];
    if (!r) return { status: 503, body: { error: 'OnePass billing is unavailable right now.' }, cookies };
    if (!r.ok) return { ...translateError(r, manage), cookies };
    const url = paymentUrl(r.payload?.url);
    if (!url) return { status: 502, body: { error: 'OnePass billing returned an invalid link. Nothing was charged.' }, cookies };
    lookups.delete(localId);
    return { status: 200, body: { url }, cookies };
  }

  return {
    enabled,
    salesAllowed,
    status,
    lookup,
    billing,
    invalidate(localId) {
      if (localId) lookups.delete(localId);
      else lookups.clear();
    },
    async catalog() {
      const st = await status();
      return { ...st, tiers: publicTiers(), offers: ONEPASS_OFFERS };
    },
  };
}
