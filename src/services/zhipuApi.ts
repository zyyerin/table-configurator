import { historyLimit, isDesign, type DesignMessage, type TableParameters } from '../types';

const endpoint = import.meta.env.DEV || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  ? '/api/table-design'
  : 'https://meshrare-table-zyyerin.netlify.app/api/table-design';

export async function generateTableDesign(prompt: string, history: DesignMessage[], parameters: TableParameters) {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        prompt, parameters,
        history: history.slice(-historyLimit).map(({ role, content }) => ({ role, content })),
      }),
    });
  } catch {
    throw new Error('暂时无法连接设计助手，请稍后重试。');
  }
  const data = await response.json().catch(() => null);
  if (response.status === 429) throw new Error('请求频繁，请稍后重试。');
  if (!response.ok || !isDesign(data)) {
    throw new Error(typeof data?.error === 'string' ? data.error : '设计助手暂时不可用，请重试。');
  }
  return data;
}
