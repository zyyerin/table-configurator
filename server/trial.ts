import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isObject, trialEndedMessage, trialLimit, type TrialStatus } from '../src/types.ts';

export interface LedgerStore {
  read(): Promise<{ text: string; version: string } | null>;
  write(text: string, version?: string): Promise<boolean>;
}

export interface Trial {
  store: LedgerStore;
  password?: string;
  now?: () => number;
}

interface Visitor {
  used: number;
  access?: string;
  failures?: number;
  retryAt?: number;
}

interface Ledger {
  visitors: Record<string, Visitor>;
  costs: Record<string, number>;
}

// 用整数微元计价。最多 7 条 600 字消息加系统提示，按 32K 输入预留，含思考的输出不超过 1024。
export const flashOutputLimit = 1024;
export const monthlyBudget = 20_000_000;
const reservation = Math.ceil((32768 * 8 + flashOutputLimit * 28) / 10);

function flashCost(usage: unknown) {
  if (!isObject(usage)) return reservation;
  const { prompt_tokens: input, completion_tokens: output } = usage;
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input <= 0 ||
      typeof output !== 'number' || !Number.isSafeInteger(output) || output < 0) return reservation;
  // 缓存命中也按普通输入计，资源包抵扣不增加项目预算。
  return Math.ceil((input * 8 + output * 28) / 10);
}

// 主动提交前先占位。并发写入时重新读取，避免多人同时通过最后一个名额。
async function update<T>(store: LedgerStore, edit: (ledger: Ledger) => T): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const snapshot = await store.read();
    const ledger: Ledger = snapshot ? JSON.parse(snapshot.text) : { visitors: {}, costs: {} };
    const result = edit(ledger);
    const text = JSON.stringify(ledger);
    if (text === snapshot?.text || await store.write(text, snapshot?.version)) return result;
  }
  throw new Error('Trial storage busy');
}

const hash = (text: string) => createHash('sha256').update(text).digest();

function visitorId(value: unknown) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? hash(value.toLowerCase()).toString('hex') : null;
}

function visit(trial: Trial, id: string, ledger: Ledger) {
  const now = trial.now?.() ?? Date.now();
  const month = new Date(now + 8 * 3600_000).toISOString().slice(0, 7);
  const visitor = ledger.visitors[id] ?? { used: 0 };
  const grant = trial.password
    ? createHmac('sha256', trial.password).update(month + id).digest('hex') : undefined;
  const status = (): TrialStatus => ({
    remaining: Math.max(0, trialLimit - visitor.used),
    unlocked: !!grant && grant === visitor.access,
  });
  return { visitor, month, grant, now, status };
}

const badId = () => Response.json({ error: '无法识别当前浏览器，请允许本站存储数据。' }, { status: 400 });
const unavailable = () => Response.json({ error: '暂时无法核对试用额度，请稍后重试。' }, { status: 503 });

export async function trialStatus(trial: Trial, visitor: unknown) {
  const id = visitorId(visitor);
  if (!id) return badId();
  try {
    const data = await trial.store.read();
    const ledger = data ? JSON.parse(data.text) : { visitors: {}, costs: {} };
    return Response.json({ trial: visit(trial, id, ledger).status() });
  } catch {
    return unavailable();
  }
}

function reserve(trial: Trial, id: string, password: unknown, paid: boolean) {
  return update(trial.store, ledger => {
    const { visitor, month, grant, now, status } = visit(trial, id, ledger);
    if (!status().unlocked && visitor.used >= trialLimit) {
      const locked = (error: string, code = 403) =>
        Response.json({ trial: status(), passwordRequired: true, error }, { status: code });
      if (!grant || !trial.password) {
        return Response.json({ trial: status(), error: trialEndedMessage }, { status: 403 });
      }
      if (!password) return locked(trialEndedMessage);
      if ((visitor.retryAt ?? 0) > now) return locked('尝试次数过多，请在 10 分钟后重试。', 429);
      if (typeof password !== 'string' || password.length > 128 ||
          !timingSafeEqual(hash(password), hash(trial.password))) {
        visitor.failures = (visitor.failures ?? 0) + 1;
        if (visitor.failures >= 5) {
          visitor.retryAt = now + 600_000;
          visitor.failures = 0;
        }
        return locked('密码不正确，请重新输入。');
      }
      visitor.access = grant;
      delete visitor.failures;
      delete visitor.retryAt;
    }
    const counted = !status().unlocked;
    if (counted) visitor.used++;
    ledger.visitors[id] = visitor;
    const spent = ledger.costs[month] ?? 0;
    const charge = paid && spent + reservation <= monthlyBudget;
    if (charge) ledger.costs[month] = spent + reservation;
    return { month, charge, counted, status: status() };
  });
}

type RequestModel = (paid: boolean, report: (usage: unknown) => void) => Promise<Response>;

export async function withTrial(
  trial: Trial, data: Record<string, unknown>, paid: boolean, request: RequestModel,
) {
  const id = visitorId(data.visitorId);
  if (!id) return badId();
  try {
    const ticket = await reserve(trial, id, data.password, paid);
    if (ticket instanceof Response) return ticket;
    let cost = reservation;
    const response = await request(ticket.charge, usage => { cost = usage === false ? 0 : flashCost(usage); });
    const refund = ticket.counted && !response.ok;
    let status = ticket.status;
    if (refund || ticket.charge) {
      try {
        status = await update(trial.store, ledger => {
          if (ticket.charge) ledger.costs[ticket.month] += cost - reservation;
          if (refund) ledger.visitors[id].used--;
          return visit(trial, id, ledger).status();
        });
      } catch {
        // 结算失败时保留预占额度，禁止重复调用供应商。
        console.warn('Trial settlement failed. Reservation retained.');
      }
    }
    const result = await response.json();
    if (!isObject(result)) return unavailable();
    return Response.json({ ...result, trial: status }, { status: response.status });
  } catch {
    return unavailable();
  }
}
