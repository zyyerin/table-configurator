import { design, maxBodyBytes } from '../../server/design.ts';
import { netlifyLedger } from '../../server/netlifyLedger.ts';

export const config = {
  path: '/api/table-design',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const origin = 'https://zyyerin.github.io';

export default async (request: Request) => {
  if (request.headers.get('origin') !== origin) return new Response(null, { status: 403 });
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (request.method === 'OPTIONS') return new Response(null, { headers, status: 204 });
  if (request.method !== 'POST') return new Response(null, { headers, status: 405 });
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return new Response(null, { headers, status: 415 });
  }
  if (Number(request.headers.get('content-length')) > maxBodyBytes) {
    return new Response(null, { headers, status: 413 });
  }

  const response = await design(await request.text(), process.env.ZHIPU_API_KEY, process.env.ZHIPU_MODEL, {
    store: netlifyLedger, password: process.env.ZHIPU_TRIAL_PASSWORD,
  });
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
};
