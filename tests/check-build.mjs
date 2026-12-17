import { readdirSync, readFileSync } from 'node:fs';
import { loadEnv } from 'vite';

// Even dependencies can reference the full import.meta.env object.
const env = loadEnv('production', process.cwd(), ['ZHIPU_', 'VITE_ZHIPU_']);
const forbidden = ['ZHIPU_API_KEY', env.ZHIPU_API_KEY, env.VITE_ZHIPU_API_KEY, 'ZHIPU_TRIAL_PASSWORD', env.ZHIPU_TRIAL_PASSWORD].filter(Boolean);
for (const file of readdirSync('dist', { recursive: true })) {
  if (!/\.(js|map|html|css)$/.test(file)) continue;
  const text = readFileSync('dist/' + file, 'utf8');
  if (forbidden.some(value => text.includes(value))) {
    throw new Error('Build blocked: remove Zhipu credentials from the client bundle.');
  }
}
console.log('No Zhipu credentials found in the frontend build.');
