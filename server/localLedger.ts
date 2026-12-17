import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { LedgerStore } from './trial.ts';

// 同一工作目录的开发和预览服务共用 SQLite，重启后仍保留试用记录。
export function localLedger(path = '.netlify/meshrare-trial.sqlite'): LedgerStore {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 1500');
  db.exec('CREATE TABLE IF NOT EXISTS trial (id INTEGER PRIMARY KEY, version INTEGER, data TEXT)');
  const read = db.prepare('SELECT version, data FROM trial WHERE id = 1');
  const insert = db.prepare('INSERT OR IGNORE INTO trial VALUES (1, 1, ?)');
  const replace = db.prepare('UPDATE trial SET version = version + 1, data = ? WHERE id = 1 AND version = ?');
  return {
    async read() {
      const row = read.get();
      return row ? { text: String(row.data), version: String(row.version) } : null;
    },
    async write(text, version) {
      const result = version ? replace.run(text, version) : insert.run(text);
      return result.changes === 1;
    },
  };
}
