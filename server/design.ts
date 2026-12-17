import { flashOutputLimit, trialStatus, withTrial, type Trial } from './trial.ts';
import {
  dimensions, DINING_HEIGHT, materials, historyLimit, promptLimit, isDesign, isObject, isTable,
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
legHeight 是整桌高度，包含桌面厚度 tableThickness。只改变厚度时保持整桌高度不变。
整桌高度低于 ${DINING_HEIGHT} cm 时预览显示沙发和书，否则显示餐椅和马克杯。参照物仅用于比对尺寸，不计价，不作为参数返回。
用户要求将普通桌改为茶几且没有指定高度时，建议使用 45 cm；指定了高度则以用户要求和可调范围为准。
桌下净高等于 legHeight 减去 tableThickness。比如桌高 80 厘米、桌面厚 5 厘米时，legHeight 为 80，桌下净高为 75。
legWidth 和 legMinWidth 分别是桌腿顶部、底部的直径。legTiltAngle 是相对竖直方向的外倾角，0° 为竖直，不支持内倾。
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

type Model = 'glm-5.3-flash' | 'glm-4.7-flash' | 'glm-4-flash-250414';

function modelOptions(model: Model) {
  if (model === 'glm-5.3-flash') {
    // GLM-5.3 强制思考，思考和最终 JSON 共享输出预算。
    return { thinking: { type: 'enabled' }, reasoning_effort: 'low', max_tokens: flashOutputLimit };
  }
  if (model === 'glm-4.7-flash') return { thinking: { type: 'disabled' }, max_tokens: 450 };
  return { max_tokens: 450 };
}

export async function design(body: string, apiKey?: string, configuredModel?: string, trial?: Trial) {
  if (Buffer.byteLength(body) > maxBodyBytes) return error(413, '输入太长，请精简描述。');
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return error(400, '请求格式有误，请刷新页面。');
  }
  if (trial && isObject(data) && data.action === 'status') return trialStatus(trial, data.visitorId);
  if (!isObject(data) || typeof data.prompt !== 'string' || !data.prompt.trim()
      || data.prompt.length > promptLimit || !validHistory(data.history) || !isTable(data.parameters)) {
    return error(400, '请检查需求描述和桌子参数。');
  }
  if (!apiKey?.trim()) return error(503, '设计助手尚未配置，请先手动调整参数。');

  const { parameters, history, prompt } = data;
  const paid = configuredModel === 'glm-5.3-flash';
  const request = (allowPaid: boolean, report?: (usage: unknown) => void) =>
    generate(parameters, history, prompt, apiKey, allowPaid, report);
  return trial ? withTrial(trial, data, paid, request) : request(paid);
}

async function generate(
  parameters: TableParameters, history: DesignMessage[], prompt: string, apiKey: string,
  paid: boolean, report?: (usage: unknown) => void,
) {
  const signal = AbortSignal.timeout(20_000);
  const primary = paid ? 'glm-5.3-flash' : 'glm-4.7-flash';
  const fallback = primary === 'glm-5.3-flash' ? 'glm-4.7-flash' : 'glm-4-flash-250414';
  const request = (model: Model) =>
    fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey.trim()}`, 'Content-Type': 'application/json' },
      redirect: 'error',
      signal,
      body: JSON.stringify({
        model,
        ...modelOptions(model),
        response_format: { type: 'json_object' },
        stream: false,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt(parameters) },
          ...history.map(({ role, content }) => ({ role, content })),
          { role: 'user', content: prompt.trim() },
        ],
      }),
    });

  let response: Response;
  let usedPaid = paid;
  try {
    response = await request(primary);
    // Only model overload warrants one retry. Respect account and concurrency limits.
    if (response.status === 429) {
      if (paid) report?.(false);
      usedPaid = false;
      const payload = await response.json().catch(() => null);
      if (isObject(payload) && isObject(payload.error) && String(payload.error.code) === '1305') {
        response = await request(fallback);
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
    if (usedPaid && isObject(payload)) report?.(payload.usage);
    if (!isObject(payload) || !Array.isArray(payload.choices)) throw new Error();
    const choice: unknown = payload.choices[0];
    if (!isObject(choice) || choice.finish_reason !== 'stop'
        || !isObject(choice.message) || typeof choice.message.content !== 'string') throw new Error();
    const result: unknown = JSON.parse(choice.message.content);
    if (!isDesign(result)) throw new Error();
    const { reply, updates } = result;
    if (updates.plasticColor && (updates.material ?? parameters.material) !== 'plastic') {
      throw new Error();
    }
    return Response.json({ reply: reply.trim(), updates });
  } catch {
    return error(502, '未能解析设计建议，请换个说法重试。');
  }
}
