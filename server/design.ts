import {
  dimensions, materials, historyLimit, promptLimit, isDesign, isObject, isTable,
  type DesignMessage, type TableParameters,
} from '../src/types.ts';

const endpoint = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
export const maxBodyBytes = 24 * 1024;

const rules = Object.entries(dimensions).map(([key, [name, min, max, step, unit]]) =>
  `${key} ${name} ${min}–${max} ${unit}，步长 ${step}`).join('\n');

function systemPrompt(parameters: TableParameters) {
  const current = { ...parameters, plasticColor: parameters.material === 'plastic' ? parameters.plasticColor : undefined };
  return `你是 MeshRare 的桌子设计助手。只回答桌子定制相关问题。基于当前参数理解相对修改，以当前参数为准。
只返回一个 JSON 对象，例如 {"reply":"已把桌面加长到 150 厘米。","updates":{"tableLength":150}}。
reply 用一两句简短中文说明实际变化。updates 只含要改的字段，数值用调整后的绝对值，不带单位。
纯咨询、无须更改、无法支持或需澄清时，说明原因并返回空 updates 对象。不要虚构材质和功能。
${rules}
material 可选值与含义为 ${JSON.stringify(materials)}。
plasticColor 仅适用于 plastic，格式为 #RRGGBB。用户指定颜色且未要求金属时，必须同时返回 material 和对应的新 plasticColor。
例如“蓝色塑料”返回 {"reply":"已换成蓝色塑料。","updates":{"material":"plastic","plasticColor":"#0055FF"}}。红色用 #FF0000，绿色用 #008844，其他颜色按描述选择。
当前参数为 ${JSON.stringify(current)}`;
}

function validHistory(history: unknown): history is DesignMessage[] {
  return Array.isArray(history) && history.length <= historyLimit && history.length % 2 === 0
    && history.every((message, i) => isObject(message)
      && message.role === (i % 2 === 0 ? 'user' : 'assistant')
      && typeof message.content === 'string' && message.content.length <= promptLimit);
}

function error(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

export async function design(body: string, apiKey?: string) {
  if (Buffer.byteLength(body) > maxBodyBytes) return error(413, '输入太长，请精简描述。');
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return error(400, '请求格式有误，请刷新页面。');
  }
  if (!isObject(data) || typeof data.prompt !== 'string' || !data.prompt.trim()
      || data.prompt.length > promptLimit || !validHistory(data.history) || !isTable(data.parameters)) {
    return error(400, '请检查需求描述和桌子参数。');
  }
  if (!apiKey?.trim()) return error(503, '设计助手尚未配置，请先手动调整参数。');

  const signal = AbortSignal.timeout(20_000);
  const { parameters, history, prompt } = data;
  const request = (model: 'glm-4.7-flash' | 'glm-4-flash-250414') =>
    fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey.trim()}`, 'Content-Type': 'application/json' },
      redirect: 'error',
      signal,
      body: JSON.stringify({
        model,
        thinking: model === 'glm-4.7-flash' ? { type: 'disabled' } : undefined,
        response_format: { type: 'json_object' },
        stream: false,
        temperature: 0.2,
        max_tokens: 450,
        messages: [
          { role: 'system', content: systemPrompt(parameters) },
          ...history.map(({ role, content }) => ({ role, content })),
          { role: 'user', content: prompt.trim() },
        ],
      }),
    });

  let response: Response;
  try {
    response = await request('glm-4.7-flash');
    // Only model overload warrants one retry. Respect account and concurrency limits.
    if (response.status === 429) {
      const payload = await response.json().catch(() => null);
      if (isObject(payload) && isObject(payload.error) && String(payload.error.code) === '1305') {
        response = await request('glm-4-flash-250414');
      }
    }
  } catch (cause) {
    return cause instanceof Error && cause.name === 'TimeoutError'
      ? error(504, '智谱响应超时，请重试。')
      : error(502, '暂时无法连接智谱，请稍后重试。');
  }

  if (response.status === 429) return error(429, '智谱请求繁忙，请稍后重试。');
  if (response.status === 401 || response.status === 403) {
    return error(503, '智谱鉴权失败，请联系站点维护者。');
  }
  if (!response.ok) return error(502, '智谱服务暂时不可用，请稍后重试。');

  try {
    const payload = await response.json();
    if (!isObject(payload) || !Array.isArray(payload.choices)) throw new Error();
    const choice: unknown = payload.choices[0];
    if (!isObject(choice) || choice.finish_reason !== 'stop'
        || !isObject(choice.message) || typeof choice.message.content !== 'string') throw new Error();
    const result: unknown = JSON.parse(choice.message.content);
    if (!isDesign(result)) throw new Error();
    const { reply, updates } = result;
    if (updates.plasticColor && (updates.material ?? data.parameters.material) !== 'plastic') {
      throw new Error();
    }
    return Response.json({ reply: reply.trim(), updates });
  } catch {
    return error(502, '未能解析设计建议，请换个说法重试。');
  }
}
