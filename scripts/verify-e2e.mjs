// Automated E2E smoke & security verification script for Talos Office Backend API
const API_BASE = process.env.API_BASE_URL || 'https://office-api.downloadtainguyen.com/api/v1';

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}: ${err.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function getJson(path) {
  const res = await fetch(`${API_BASE}${path}`);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function main() {
  console.log(`Running Talos Office E2E checks against ${API_BASE}\n`);

  await check('GET /health returns 200 and MongoDB up', async () => {
    const { status, body } = await getJson('/health');
    assert(status === 200, `expected 200 got ${status}`);
    assert(body?.data?.db === 'up', `expected db=up got ${body?.data?.db}`);
  });

  await check('GET /health/ready returns 200', async () => {
    const { status, body } = await getJson('/health/ready');
    assert(status === 200, `expected 200 got ${status}`);
    assert(body?.data?.status === 'ok', `expected ok got ${body?.data?.status}`);
  });

  await check('GET /mobile/version returns valid semver', async () => {
    const { status, body } = await getJson('/mobile/version');
    assert(status === 200, `expected 200 got ${status}`);
    assert(/^\d+\.\d+\.\d+/.test(body?.data?.version || ''), `bad version ${body?.data?.version}`);
  });

  await check('GET /ota/manifest returns version & sha256', async () => {
    const { status, body } = await getJson('/ota/manifest');
    assert(status === 200, `expected 200 got ${status}`);
    assert(body?.data?.version && /^[a-f0-9]{64}$/.test(body?.data?.sha256 || ''), 'invalid manifest');
  });

  await check('GET /ota/bundle serves application/zip', async () => {
    const res = await fetch(`${API_BASE}/ota/bundle`);
    assert(res.status === 200, `expected 200 got ${res.status}`);
    assert((res.headers.get('content-type') || '').includes('zip'), 'expected zip content-type');
    await res.arrayBuffer();
  });

  await check('GET /releases/latest/win returns metadata', async () => {
    const { status, body } = await getJson('/releases/latest/win');
    assert(status === 200, `expected 200 got ${status}`);
    assert(body?.data?.platform === 'win', 'expected win platform');
  });

  await check('GET /documents blocks unauthenticated requests (401)', async () => {
    const { status } = await getJson('/documents');
    assert(status === 401, `expected 401 got ${status}`);
  });

  await check('GET /admin/users blocks unauthenticated requests (401)', async () => {
    const { status } = await getJson('/admin/users');
    assert(status === 401, `expected 401 got ${status}`);
  });

  await check('POST /payments/webhook fails closed without secret (401/503)', async () => {
    const res = await fetch(`${API_BASE}/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'TL12345678', transferAmount: 99000 }),
    });
    assert(res.status === 401 || res.status === 503, `expected 401/503 got ${res.status}`);
  });

  await check('POST /ai/chat blocks unauthenticated requests (401)', async () => {
    const res = await fetch(`${API_BASE}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    });
    assert(res.status === 401, `expected 401 got ${res.status}`);
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
