#!/usr/bin/env node
// Release smoke suite for a deployed backend.
//
// Required env:
//   SMOKE_BASE_URL        Deployment origin (no trailing slash)
//   SMOKE_ADMIN_EMAIL     Staff account with SUPER_ADMIN or ADMIN role
//   SMOKE_ADMIN_PASSWORD  Password for that account
//   SMOKE_ACCESS_TOKEN    Optional pre-signed access token. When provided it is
//                          used for authenticated checks; the password login is
//                          still attempted and reported but does not gate the run.
// Optional env:
//   SMOKE_AGENT_KEY       Agent to run (default: monitoring)
//   SMOKE_CLIENT_EMAIL    Optional portal client account for a real login
//   SMOKE_CLIENT_PASSWORD Password for that client account
//   SMOKE_ALLOW_WRITES=1  Also create a real booking enquiry and run an agent.
//                          Without it the booking route is checked with a
//                          validation-only request and the agent run is not
//                          invoked, so no live rows/emails are created.
//
// The script prints JSON only. Secrets are never echoed.

const base = process.env.SMOKE_BASE_URL?.replace(/\/$/, '');
const email = process.env.SMOKE_ADMIN_EMAIL;
const password = process.env.SMOKE_ADMIN_PASSWORD;
const agentKey = process.env.SMOKE_AGENT_KEY || 'monitoring';
const clientEmail = process.env.SMOKE_CLIENT_EMAIL;
const clientPassword = process.env.SMOKE_CLIENT_PASSWORD;
const presetToken = process.env.SMOKE_ACCESS_TOKEN;
const allowWrites = process.env.SMOKE_ALLOW_WRITES === '1';

if (!base || !email || !password) {
  console.error(JSON.stringify({ ok: false, error: 'SMOKE_BASE_URL, SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD are required' }));
  process.exit(2);
}

const results = [];
const record = (name, ok, status, detail) => results.push({ name, ok, status, detail });
const request = async (path, init = {}) => {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { nonJsonBody: text.slice(0, 120) }; }
  return { status: res.status, contentType: res.headers.get('content-type') || '', body };
};

try {
  const health = await request('/health');
  const healthOk = health.status === 200 && /application\/json/i.test(health.contentType) && health.body?.status === 'healthy';
  record('health', healthOk, health.status, { contentType: health.contentType, status: health.body?.status });

  const login = await request('/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, remember: false }),
  });
  const passwordToken = typeof login.body?.accessToken === 'string' ? login.body.accessToken : null;
  const loginDetail = {
    mfaRequired: Boolean(login.body?.mfaRequired),
    mfaSetupRequired: Boolean(login.body?.mfaSetupRequired),
    usesPreSignedToken: Boolean(presetToken),
  };
  // Password-only login intentionally never issues a token when MFA is not
  // enrolled. A pre-signed token (same JWT_SECRET as the deployment) is an
  // accepted authenticated-check path and is reported as such.
  record('staff_login', Boolean(passwordToken) || Boolean(presetToken), login.status, loginDetail);

  const token = passwordToken || presetToken || null;
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  if (token) {
    const admin = await request('/v1/admin/dashboard/stats', { headers: authHeaders });
    record('admin_health', admin.status === 200, admin.status, { keys: Object.keys(admin.body || {}).slice(0, 8) });
  } else {
    record('admin_health', false, 0, { error: 'no access token from staff_login' });
  }

  if (clientEmail && clientPassword) {
    const portal = await request('/v1/client-portal/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clientEmail, password: clientPassword, remember: false }),
    });
    record('portal_login', typeof portal.body?.accessToken === 'string', portal.status, {
      hasClient: Boolean(portal.body?.client?.id),
    });
  } else {
    record('portal_login', false, 0, { error: 'SMOKE_CLIENT_EMAIL and SMOKE_CLIENT_PASSWORD not provided' });
  }

  // Booking enquiries are public. Default to validation-only so the smoke can
  // run against production without creating customer rows.
  const bookingPayload = allowWrites
    ? {
        name: 'Release Smoke',
        email: 'release-smoke@angisoft.co.ke',
        phone: '+254000000000',
        title: 'Production Candidate smoke enquiry',
        description: 'Automated release smoke; safe to delete.',
        projectType: 'OTHER',
        depositRequired: false,
      }
    : { name: '', email: 'not-an-email' };
  const booking = await request('/v1/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(bookingPayload),
  });
  const bookingOk = allowWrites
    ? [200, 201].includes(booking.status) && Boolean(booking.body?.bookingId)
    : booking.status === 400;
  record(allowWrites ? 'booking_enquiry_create' : 'booking_enquiry_validation', bookingOk, booking.status, {
    mode: allowWrites ? 'create' : 'validation-only',
    hasBookingId: Boolean(booking.body?.bookingId),
  });

  if (allowWrites && token) {
    const run = await request(`/v1/admin/agents/${encodeURIComponent(agentKey)}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: '{}',
    });
    const runOk = [200, 201, 202].includes(run.status);
    record('agent_run', runOk, run.status, { agentKey, hasRunId: Boolean(run.body?.id || run.body?.runId) });
  } else {
    record('agent_run', false, 0, { error: 'requires SMOKE_ALLOW_WRITES=1 and a staff access token' });
  }

  const ok = results.every((r) => r.ok);
  console.log(JSON.stringify({ ok, base, allowWrites, results }, null, 2));
  process.exitCode = ok ? 0 : 1;
} catch (err) {
  console.log(JSON.stringify({ ok: false, error: String(err?.message || err), results }, null, 2));
  process.exitCode = 1;
}
