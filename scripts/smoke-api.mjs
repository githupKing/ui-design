const base = process.env.DESIGN_API_BASE || 'http://127.0.0.1:8888/api/v1';
const cases = [
  ['GET', '/health', undefined, 200, 'ok'],
  ['GET', '/files', undefined, 401, 'AUTH_REQUIRED'],
  ['POST', '/auth/login', {}, 400, 'VALIDATION_FAILED'],
  ['POST', '/auth/login', { email: 'architecture@example.test', password: 'test-only-no-account' }, 401, 'INVALID_CREDENTIALS'],
  ['GET', '/shares/example/manifest', undefined, 404, 'SHARE_UNAVAILABLE'],
  ['GET', '/media/example/example/content', undefined, 401, 'AUTH_REQUIRED'],
  ['GET', '/unknown', undefined, 404, 'NOT_FOUND'],
];
for (const [method, path, body, status, code] of cases) {
  const response = await fetch(base + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000) });
  const data = await response.json();
  if (response.status !== status || (data.code || data.status) !== code) throw new Error(path + ': ' + JSON.stringify(data));
  if (status !== 200 && !data.requestId) throw new Error('Missing requestId: ' + path);
  console.log('PASS ' + method + ' ' + path + ' -> ' + response.status);
}
const ready = await fetch(base + '/ready', { signal: AbortSignal.timeout(5000) });
const result = await ready.json();
if (![200,503].includes(ready.status)) throw new Error('Unexpected readiness status');
console.log('Readiness: ' + ready.status + ' ' + JSON.stringify(result.dependencies || result.details));
