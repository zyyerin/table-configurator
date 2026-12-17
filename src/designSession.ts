import type { TablePreset } from './presets';
import type { DesignMessage, TableParameters } from './types';

export interface ChatMessage extends DesignMessage {
  timestamp: Date;
  updates?: Partial<TableParameters>;
  appliedTo?: TableParameters;
}

interface Conversation {
  preset?: TablePreset;
  initialParameters: TableParameters;
  messages: ChatMessage[];
}

type Divider = { role: 'divider'; content: string };

export interface DesignSession {
  // 仅 transcript 显示分隔线和旧对话。发给 AI 的始终是 current.messages。
  transcript: (ChatMessage | Divider)[];
  current: Conversation;
  previous?: { parameters: TableParameters; conversation: Conversation };
}

export function startSession(parameters: TableParameters): DesignSession {
  return { transcript: [], current: { initialParameters: parameters, messages: [] } };
}

export function changesDesign(parameters: TableParameters, updates: Partial<TableParameters>) {
  return (Object.keys(updates) as (keyof TableParameters)[]).some(key =>
    key === 'plasticColor'
      ? updates[key]?.toLowerCase() !== parameters[key].toLowerCase()
      : updates[key] !== parameters[key]
  );
}

export function appendMessages(session: DesignSession, ...messages: ChatMessage[]): DesignSession {
  return {
    ...session,
    transcript: [...session.transcript, ...messages],
    current: { ...session.current, messages: [...session.current.messages, ...messages] },
  };
}

export function switchPreset(
  session: DesignSession, parameters: TableParameters, preset: TablePreset, appliedTo: TableParameters,
): DesignSession {
  return {
    transcript: session.transcript.length
      ? [...session.transcript, { role: 'divider', content: `已切换至「${preset.name}」` }]
      : [],
    current: { preset, initialParameters: appliedTo, messages: [] },
    previous: { parameters, conversation: session.current },
  };
}

export function restoreDesign(session: DesignSession, parameters: TableParameters): DesignSession {
  const { current, previous, transcript } = session;
  if (!previous || current.initialParameters !== parameters) return session;
  // 换款后只提过问题时也保留问答，但恢复后的 AI 不引用这些问答。
  return {
    current: previous.conversation,
    transcript: current.messages.length
      ? [...transcript, { role: 'divider', content: '已恢复上个设计' }]
      : transcript.slice(0, -1),
  };
}

export function clearConversation({ current, previous }: DesignSession): DesignSession {
  return {
    transcript: [],
    current: { ...current, messages: [] },
    previous: previous && {
      parameters: previous.parameters,
      conversation: { ...previous.conversation, messages: [] },
    },
  };
}
