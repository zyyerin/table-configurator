import { getStore } from '@netlify/blobs';
import type { LedgerStore } from './trial.ts';

const store = () => getStore({ name: 'meshrare-trial', consistency: 'strong' });

// Netlify Functions 的多个实例使用同一份持久记录，按 ETag 有条件地更新。
export const netlifyLedger: LedgerStore = {
  async read() {
    const entry = await store().getWithMetadata('ledger', { type: 'text' });
    if (!entry) return null;
    if (!entry.etag) throw new Error('Missing ledger version');
    return { text: entry.data, version: entry.etag };
  },
  async write(text, version) {
    const condition = version ? { onlyIfMatch: version } : { onlyIfNew: true };
    return (await store().set('ledger', text, condition)).modified;
  },
};
