export async function requestAccount(path, method = 'GET', body) {
  const response = await fetch(`/api/${path}`, {
    method,
    ...(body ? {
      headers: { 'Content-Type': 'application/json', 'X-Country-Atlas': '1' },
      body: JSON.stringify(body),
    } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw Object.assign(new Error(data.message ?? 'The account server is unavailable. Try again.'), {
      status: response.status,
    });
  }
  return data;
}
