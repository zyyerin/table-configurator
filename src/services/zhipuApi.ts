import { historyLimit, isDesign, type DesignMessage, type TableParameters } from '../types';

const endpoint = import.meta.env.DEV || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  ? '/api/table-design'
  : 'https://meshrare-table-zyyerin.netlify.app/api/table-design';

export class PasswordRequired extends Error {}

function visitorId() {
  const key = 'meshrare-trial-visitor';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    throw new Error('请允许浏览器存储试用标识，再使用 AI 设计。');
  }
}

async function post(body: object) {
  const id = visitorId();
  try {
    return await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({ ...body, visitorId: id }),
    });
  } catch {
    throw new Error('暂时无法连接设计助手，请稍后重试。');
  }
}

export async function generateTableDesign(
  prompt: string, history: DesignMessage[], parameters: TableParameters, password?: string,
) {
  const response = await post({
    prompt, parameters, password,
    history: history.slice(-historyLimit).map(({ role, content }) => ({ role, content })),
  });
  const data = await response.json().catch(() => null);
  if (data?.passwordRequired) throw new PasswordRequired(data.error);
  if (response.status === 429) throw new Error('请求频繁，请稍后重试。');
  if (!response.ok || !isDesign(data)) {
    throw new Error(typeof data?.error === 'string' ? data.error : '设计助手暂时不可用，请重试。');
  }
  return data;
}
