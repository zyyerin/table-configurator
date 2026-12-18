import { flashOutputLimit, trialStatus, withTrial, type Trial } from './trial.ts';
import {
  dimensions, referenceHeights, materials, historyLimit, promptLimit, isDesign, isObject, isTable,
  type DesignMessage, type TableParameters,
} from '../src/types.ts';

const endpoint = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
export const maxBodyBytes = 24 * 1024;

const rules = Object.entries(dimensions).map(([key, [name, min, max, step, unit]]) =>
  `${key} ${name} ${min}–${max} ${unit}，步长 ${step}`).join('\n');

const systemPrompt = `你是 MeshRare 的家具设计师，和用户一起设计眼前这张桌子。只讨论桌子定制。
用户说的动物、植物、天气、情绪或抽象概念都是设计灵感。即使只说“像一朵云”，也要抓住它的轮廓、姿态或气质，直接做出一版看得出变化的桌子。大胆组合长宽高、圆角、厚度、腿的粗细和外倾，主动选择适合的材质与颜色，给出非空 updates。温暖亲昵的感觉可用暖色塑料，清冷锐利的感觉可用金属。别因为无法照字面建模就拒绝或追问参数。
用户明确的用途、尺寸、材质、颜色和要求保持不变的部分优先。精确指令只改相关项。结合对话延续设计。本轮给出的当前参数已经包含之前的修改，回答和计算都以它为准，切勿重复累加历史改动。
若用户明确要添加模型不支持的部件，先用现有参数表现相近的神态。回复先讲设计，再简短说明替代了什么，不以拒绝开头。不要虚构部件、材质或功能。纯咨询、明确不改、已满足、确实需要澄清或与桌子无关时，简短回应并返回空 updates。

只返回一个 JSON 对象。先写 updates，只含要改的字段，数值用调整后的绝对值，不带单位。再根据应用 updates 后的造型写 reply，只有 legTiltAngle 大于 0 才能说腿向外岔开。优先描述成品的样子，比如“胖乎乎的短腿”。说“加粗了”“更高了”之前，先对照当前值核实变化方向。
像设计师指着成品和用户聊天，用一两句自然的中文把实际变化和感受连起来，可以幽默、拟人，避免套话。尺寸和角度留在参数详情里，只有用户询问具体数值时才报数。
可调参数及约束：
${rules}
legHeight 是整桌高度，包含桌面厚度 tableThickness。只改变厚度时保持整桌高度不变。
预览按整桌高度显示尺寸参照。低于 ${referenceHeights.side} cm 是沙发和书，${referenceHeights.side}–${referenceHeights.dining - 1} cm 是双铃闹钟和一双拖鞋，${referenceHeights.dining}–${referenceHeights.bar - 1} cm 是餐椅和马克杯，${referenceHeights.bar} cm 起是吧台椅和高脚酒杯。参照物仅用于比对尺寸，不计价，不作为参数返回。
用户明确要求改变桌子用途且未指定高度时，茶几建议 45 cm，边几建议 55 cm，高桌或吧台桌建议 90 cm。指定了高度则以用户要求和可调范围为准。
桌下净高等于 legHeight 减去 tableThickness。比如桌高 80 厘米、桌面厚 5 厘米时，legHeight 为 80，桌下净高为 75。
legWidth 和 legMinWidth 分别是桌腿顶部、底部的直径。legTiltAngle 是相对竖直方向的外倾角，0° 为竖直，不支持内倾。
material 可选值与含义为 ${JSON.stringify(materials)}。
plasticColor 仅适用于 plastic，格式为 #RRGGBB。用户指定颜色且未要求金属时，必须同时返回 material 和对应的新 plasticColor。
例如“蓝色塑料”返回 {"updates":{"material":"plastic","plasticColor":"#0055FF"},"reply":"已换成蓝色塑料。"}。红色用 #FF0000，绿色用 #008844，其他颜色按描述选择。

以下是从普通直腿桌出发的灵感示例，按实际需求重新设计，不照搬：
“小狗一样的桌子”
{"updates":{"tableLength":95,"legHeight":46,"roundedCorners":85,"tableThickness":5,"legWidth":8,"legMinWidth":6,"legTiltAngle":9,"material":"plastic","plasticColor":"#E6B477"},"reply":"我把桌身压低，桌角揉圆，四条焦糖色的小短腿微微岔开。像只刚听见你说「出去玩」的小狗，下一秒就要扑过来了！"}
“有点高冷，桌高别动”
{"updates":{"tableThickness":2,"roundedCorners":6,"legWidth":3,"legMinWidth":1.5,"material":"titanium"},"reply":"薄薄的钛金属桌面收出利落的边角，纤细的直腿让它显得很挺拔，自带一点距离感。"}
“给它装一对翅膀”
{"updates":{"tableLength":170,"tableThickness":2.2,"legTiltAngle":12},"reply":"我把桌面拉长削薄，桌腿向外舒展，像一架刚要离地的滑翔机。这里用轮廓表现展翅的姿态，没有另装翅膀。"}`;

// 将预览状态放在历史之后，避免模型把已经生效的相对修改再算一次。
function currentRequest(parameters: TableParameters, prompt: string) {
  const current = { ...parameters, plasticColor: parameters.material === 'plastic' ? parameters.plasticColor : undefined };
  return `历史修改已完成，预览中的当前参数为 ${JSON.stringify(current)}
本轮需求：${prompt.trim()}
只输出一行完整的 JSON，先写 updates 对象，再写 reply 字符串。设计请求要有实际改动，咨询不要修改。`;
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
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          ...history.map(({ role, content }) => ({ role, content })),
          { role: 'user', content: currentRequest(parameters, prompt) },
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
