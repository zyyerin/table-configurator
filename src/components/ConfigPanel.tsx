import { useState, useRef, useEffect } from 'react';
import { ArrowLeft, ArrowRight, Sparkles, Bot, Settings, X, Share2, ChevronDown, ChevronUp } from 'lucide-react';
import { useTableStore } from '../store/tableStore';
import { generateTableDesign, PasswordRequired } from '../services/zhipuApi';
import {
  dimensions, materials, promptLimit, trialEndedMessage, type Dimension, type TableParameters,
} from '../types';
import { ParameterSlider } from './ParameterSlider';
import { PriceSummary } from './PriceBreakdown';
import { estimate, materialPrice, signedYuan } from '../pricing';
import { TrialPasswordDialog } from './TrialPasswordDialog';
import { SaveDesignDialog } from './SaveDesignDialog';
import { SavedDesignsDrawer } from './SavedDesignsDrawer';
import { SharePosterDialog } from './SharePosterDialog';
import { DesignStatus, InspirationGallery } from './InspirationGallery';
import type { TablePreset } from '../presets';
import {
  appendMessages, changesDesign, clearConversation, restoreDesign, startSession, switchPreset, type ChatMessage,
} from '../designSession';

const dimensionGroups = [
  { name: '桌面', fields: ['tableLength', 'tableWidth', 'tableThickness', 'roundedCorners'] },
  { name: '桌腿', fields: ['legWidth', 'legMinWidth', 'legTiltAngle'] },
] as const;

function describeUpdates(updates: Partial<TableParameters>) {
  const rows = [];
  if (updates.material) rows.push('材料 ' + materials[updates.material]);
  if (updates.plasticColor) rows.push('塑料颜色 ' + updates.plasticColor);
  for (const key of Object.keys(dimensions) as Dimension[]) {
    const [name, , , , unit] = dimensions[key];
    if (updates[key] !== undefined) rows.push(name + ' ' + updates[key] + unit);
  }
  return rows.join('\n');
}

function ChatMessageBubble({ message, timestamp }: { message: ChatMessage; timestamp: string }) {
  const [showParams, setShowParams] = useState(false);
  const changes = message.updates && describeUpdates(message.updates);

  return (
    <div className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
      {message.role === 'assistant' && (
        <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center mr-2 flex-shrink-0 mt-1">
          <Bot size={16} className="text-[color:var(--primary-color)]" />
        </div>
      )}

      <div className={`relative max-w-[85%] group`}>
        <div
          className={`p-3.5 rounded-2xl ${message.role === 'user'
              ? 'bg-[color:var(--primary-color)] text-white rounded-tr-sm shadow-sm'
              : 'bg-gray-100 text-gray-800 rounded-tl-sm'
            }`}
        >
          <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{message.content}</div>
          {changes && (
            <div className="mt-2 border-t border-gray-200 pt-2">
              <button
                onClick={() => setShowParams(!showParams)}
                aria-expanded={showParams}
                className="flex items-center gap-1 text-xs font-medium text-[color:var(--primary-color)] hover:opacity-80"
              >
                <Settings size={14} />
                <span>系统参数更新</span>
                {showParams ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showParams && (
                <div className="mt-2 text-xs font-mono p-2 rounded whitespace-pre-wrap bg-white/60">
                  {changes}
                </div>
              )}
            </div>
          )}
        </div>
        <div
          className={`text-xs text-gray-400 mt-1 opacity-100 transition-opacity ${message.role === 'user' ? 'text-right mr-1' : 'ml-1'
            }`}
        >
          {timestamp}
        </div>
      </div>
    </div>
  );
}

export function ConfigPanel() {
  const [passwordDialog, setPasswordDialog] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const { parameters, updateParameter: setParameter, applyDesign } = useTableStore();
  const [sliding, setSliding] = useState(false);
  const quote = estimate(parameters);
  const [session, setSession] = useState(() => startSession(parameters));
  const [browsing, setBrowsing] = useState(false);
  const isLoading = !!pending;
  const hasMessages = session.transcript.length > 0;
  const showGallery = !isLoading && (!hasMessages || browsing);
  const custom = session.current.initialParameters !== parameters;
  const active = custom ? undefined : session.current.preset;

  // 控制参数面板展开/折叠 - 默认折叠
  const [isParametersPanelOpen, setIsParametersPanelOpen] = useState(false);
  // 控制活动的参数 Tab
  const [activeTab, setActiveTab] = useState<'dimensions' | 'materials'>('dimensions');

  // 保存设计相关状态
  const [isSaveDialogOpen, setIsSaveDialogOpen] = useState(false);
  const [isDesignsDrawerOpen, setIsDesignsDrawerOpen] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  // 分享弹窗状态
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);

  // 聊天历史区域引用，用于自动滚动
  const chatHistoryRef = useRef<HTMLDivElement>(null);

  const updateParameter = <K extends keyof TableParameters>(key: K, value: TableParameters[K]) => {
    if (parameters[key] !== value) setParameter(key, value);
  };

  const handlePreset = (preset: TablePreset) => {
    if (isLoading) return;
    setBrowsing(false);
    if (active?.id === preset.id) return;
    applyDesign(preset.parameters);
    setSession(switchPreset(session, parameters, preset, useTableStore.getState().parameters));
    setError(null);
  };

  const handleRestore = () => {
    if (isLoading || !session.previous || !active) return;
    // 还原同一份不可变参数，保留原设计对应的预设选中态和分享文案。
    useTableStore.setState({ parameters: session.previous.parameters });
    setSession(restoreDesign(session, parameters));
    setBrowsing(false);
    setError(null);
  };

  const status = {
    active, custom, disabled: isLoading,
    onRestore: active && session.previous ? handleRestore : undefined,
  };

  const sendPrompt = async (password?: string) => {
    const content = prompt.trim();
    if (!content || isLoading) return;

    setPasswordError(null);
    setPasswordDialog(false);
    const request: ChatMessage = { role: 'user', content, timestamp: new Date() };
    setError(null);
    setBrowsing(false);
    setPending(request);
    try {
      const { reply, updates } = await generateTableDesign(content, session.current.messages, parameters, password);
      if (useTableStore.getState().parameters !== parameters) {
        throw new Error('桌子参数已手动调整，请按当前设计重新发送。');
      }
      const changed = changesDesign(parameters, updates);
      if (changed) applyDesign(updates);
      setSession(appendMessages(session, request, {
        role: 'assistant', content: reply, timestamp: new Date(),
        updates: changed ? updates : undefined,
        appliedTo: changed ? useTableStore.getState().parameters : undefined,
      }));
      setPrompt('');
    } catch (error) {
      if (password && error instanceof PasswordRequired) {
        setPasswordError(error.message);
        setPasswordDialog(true);
      }
      setError(error instanceof Error ? error : new Error('生成设计建议时出错，请重试。'));
    } finally {
      setPending(null);
    }
  };

  // 保存成功提示自动消失
  useEffect(() => {
    if (saveSuccess) {
      const timer = setTimeout(() => {
        setSaveSuccess(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [saveSuccess]);

  // 当聊天历史更新时，滚动到底部
  useEffect(() => {
    if (chatHistoryRef.current) {
      chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
    }
  }, [session.transcript, pending, showGallery, isParametersPanelOpen]);

  // 格式化时间
  const formatTime = (date: Date) => {
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  // 快速提示按钮处理
  const handleQuickPrompt = (text: string) => {
    if (isLoading) return;
    setPrompt(prev => (prev ? prev + ' ' + text : text).slice(0, promptLimit));
  };

  // 清空聊天记录
  const clearChatHistory = () => {
    setSession(clearConversation(session));
    setBrowsing(false);
    setError(null);
  };

  // 处理保存成功
  const handleDesignSaved = () => {
    setSaveSuccess('设计已成功保存！');

    // 3秒后清除成功提示
    setTimeout(() => {
      setSaveSuccess(null);
    }, 3000);
  };

  // 手动修改或加载设计会替换参数对象，海报只引用与当前模型对应的对话。
  const { messages } = session.current;
  const lastMessage = messages[messages.length - 1];
  const matchesDesign = lastMessage?.appliedTo === parameters;

  const renderSlider = (field: Dimension) => (
    <ParameterSlider key={field} field={field} value={parameters[field]}
      onChange={updateParameter} onSliding={setSliding} />
  );

  // 处理分享按钮点击
  const handleOpenShareDialog = () => {
    setIsShareDialogOpen(true);
  };

  return (
    <div className="relative flex h-full flex-col p-6 overflow-hidden bg-white">
      {/* 头部 */}
      <div className="flex justify-between items-center mb-4 flex-shrink-0">
        <h2 className="text-xl font-bold text-gray-800">
          {isParametersPanelOpen ? '参数设置' : '桌子设计小助手'}
        </h2>
        <div className="flex items-center gap-2">
          {isParametersPanelOpen ? (
            <button
              aria-label="关闭参数设置"
              onClick={() => setIsParametersPanelOpen(false)}
              className="p-1.5 rounded-full hover:bg-gray-100 transition-colors"
            >
              <X size={20} className="text-gray-600" />
            </button>
          ) : browsing ? (
            <button type="button" onClick={() => setBrowsing(false)}
              className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
              <ArrowLeft size={14} />返回对话
            </button>
          ) : (
            hasMessages && (
              <button
                onClick={clearChatHistory}
                disabled={isLoading}
                className="text-xs text-gray-500 hover:text-red-500 transition-colors"
              >
                清空对话
              </button>
            )
          )}
        </div>
      </div>

      {/* 成功提示 */}
      {saveSuccess && (
        <div className="bg-green-50 border-l-4 border-green-500 text-green-700 p-3 mb-4 rounded shadow-sm text-sm">
          {saveSuccess}
        </div>
      )}

      {/* Scrollable Main Area */}
      <div className="flex-1 overflow-y-auto min-h-0 scrollbar-thin hide-scrollbar relative">
        {isParametersPanelOpen ? (
          /* ================================
                   PARAMETERS PANEL
             ================================ */
          <div className="flex flex-col h-full">
            {/* Tabs Header */}
            <div className="flex p-1 bg-gray-100/80 rounded-lg mb-3 flex-shrink-0">
              <button
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${activeTab === 'dimensions'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50/50'
                  }`}
                aria-pressed={activeTab === 'dimensions'}
                onClick={() => setActiveTab('dimensions')}
              >
                尺寸
              </button>
              <button
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${activeTab === 'materials'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50/50'
                  }`}
                aria-pressed={activeTab === 'materials'}
                onClick={() => setActiveTab('materials')}
              >
                材料
              </button>
            </div>

            {/* Tab Content */}
            {activeTab === 'dimensions' && (
              <div className="parameter-list min-h-0 overflow-y-auto scrollbar-thin">
                {renderSlider('legHeight')}
                {dimensionGroups.map(group => (
                  <section key={group.name}>
                    <h3 className="flex items-center gap-3 text-xs font-semibold text-slate-500">
                      {group.name}<span className="h-px flex-1 bg-slate-100" />
                    </h3>
                    {group.fields.map(renderSlider)}
                  </section>
                ))}
              </div>
            )}

            {activeTab === 'materials' && (
              <div className="min-h-0 overflow-y-auto scrollbar-thin space-y-3 pr-2">
                {([
                  { id: 'titanium', name: '钛金属 (Titanium)', desc: '轻量、高强度、现代感' },
                  { id: 'bronze', name: '青铜 (Bronze)', desc: '古典、高档、温暖' },
                  { id: 'plastic', name: '塑料 (Plastic)', desc: '轻便、实惠、多色选择' },
                  { id: 'stainless_steel', name: '不锈钢 (Stainless Steel)', desc: '耐用、现代、易清洁' }
                ] as const).map(mat => {
                  const selected = parameters.material === mat.id;
                  const delta = materialPrice(quote.subtotal, mat.id).total - quote.total;
                  return (
                    <button type="button" key={mat.id} aria-pressed={selected}
                      className={`w-full p-3 rounded-xl text-left border transition-colors ${selected
                        ? 'bg-blue-50/50 border-blue-500 ring-1 ring-inset ring-blue-500'
                        : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'
                      }`}
                      onClick={() => updateParameter('material', mat.id)}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-gray-800">{mat.name}</span>
                        <span className={`text-xs font-medium tabular-nums ${selected ? 'text-blue-600' : 'text-slate-600'}`}>
                          {selected ? '当前选择' : delta === 0 ? '同价' : signedYuan(delta)}
                        </span>
                      </span>
                      <span className="block text-xs text-gray-500 mt-1">{mat.desc}</span>
                    </button>
                  );
                })}

                {/* 塑料颜色选择器，仅在选择塑料材质时显示 */}
                {parameters.material === 'plastic' && (
                  <div className="p-4 border border-gray-100 bg-gray-50/50 rounded-xl mt-4 animate-fade-in text-sm">
                    <div className="font-medium text-gray-700 mb-3">选择塑料颜色</div>
                    <div className="flex flex-wrap gap-2">
                      {['#C97B84', '#C06C48', '#D4B896', '#F0EDE8', '#7DAA92', '#5B9EA6', '#5B7FA6', '#2C2C2C'].map((color) => (
                        <div
                          key={color}
                          className={`w-8 h-8 rounded-full cursor-pointer transition-transform hover:scale-110 shadow-sm ${parameters.plasticColor === color ? 'ring-2 ring-offset-2 ring-[color:var(--primary-color)]' : ''}`}
                          style={{ backgroundColor: color }}
                          onClick={() => updateParameter('plasticColor', color)}
                          title={color}
                        />
                      ))}
                    </div>
                    <div className="mt-4 pt-3 border-t border-gray-200">
                      <label className="text-sm text-gray-600 block mb-2">自定义颜色</label>
                      <div className="flex items-center gap-3">
                        <input
                          type="color"
                          value={parameters.plasticColor}
                          onChange={(e) => updateParameter('plasticColor', e.target.value.toUpperCase())}
                          className="h-10 w-16 p-1 bg-white border border-gray-200 cursor-pointer rounded"
                        />
                        <span className="font-mono text-gray-600 uppercase bg-white border border-gray-200 px-3 py-1.5 rounded shadow-sm">{parameters.plasticColor}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : showGallery ? (
          <InspirationGallery {...status} onSelect={handlePreset} />
        ) : (
          <div ref={chatHistoryRef} className="h-full overflow-y-auto space-y-4 pr-2 pb-2 scrollbar-thin">
            {session.transcript.map((entry, index) => entry.role === 'divider' ? (
              <div key={index} className="flex gap-2 items-center text-xs text-gray-500" role="separator" aria-label={entry.content}>
                <span className="flex-1 border-t border-gray-200" />
                {entry.content}
                <span className="flex-1 border-t border-gray-200" />
              </div>
            ) : (
              <ChatMessageBubble key={index} message={entry} timestamp={formatTime(entry.timestamp)} />
            ))}
            {pending && <ChatMessageBubble message={pending} timestamp={formatTime(pending.timestamp)} />}
          </div>
        )}
      </div>

      {/* 底部固定区域 (只有在聊天模式下才显示输入框和快捷按钮) */}
      <div className="flex-shrink-0 pt-3 flex flex-col gap-3 mt-1 bg-white z-10 w-full relative">
        {!isParametersPanelOpen && (
          <>
            {!showGallery && (active || custom) && <DesignStatus {...status} />}
            <div className="flex overflow-x-auto gap-2 hide-scrollbar">
              {!showGallery && (
                <button
                  type="button"
                  className="flex-shrink-0 px-3 py-1.5 bg-blue-50 text-blue-600 border border-blue-100 rounded-full text-xs flex items-center gap-1.5 hover:bg-blue-100 transition-colors font-medium disabled:opacity-50"
                  onClick={() => setBrowsing(true)}
                  disabled={isLoading}
                >
                  <Sparkles size={14} />获取灵感
                </button>
              )}
              {[
                ['圆角 +', '圆角更大一些'], ['细桌腿', '细桌腿'], ['钛金属', '钛金属材质'],
                ['蓝色塑料', '蓝色塑料'], ['使用人数', '适合几人使用？'],
              ].map(([label, text]) => (
                <button type="button" key={label} disabled={isLoading} onClick={() => handleQuickPrompt(text)}
                  className="flex-shrink-0 text-xs px-3 py-1.5 border border-gray-200 text-gray-600 rounded-full hover:bg-gray-50 transition-colors whitespace-nowrap disabled:opacity-50">
                  {label}
                </button>
              ))}
            </div>

            {error instanceof PasswordRequired ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs leading-5">
                <span role="alert" className="text-gray-700">{trialEndedMessage}</span>
                <button type="button" className="shrink-0 font-medium text-blue-600 hover:underline disabled:opacity-50"
                  disabled={!prompt.trim()} onClick={() => {
                    setPasswordError(null);
                    setPasswordDialog(true);
                  }}>
                  输入试用密码
                </button>
              </div>
            ) : error && (
              <div role="alert" className="text-red-600 text-xs font-medium">{error.message}</div>
            )}
            {/* Input Form */}
            <form onSubmit={event => { event.preventDefault(); void sendPrompt(); }} className="relative">
              <textarea
                value={prompt}
                maxLength={promptLimit}
                onChange={(e) => setPrompt(e.target.value)}
                aria-label="设计需求"
                placeholder={active ? '继续微调，例如「再加长 10 厘米」' : '描述你想要的桌子…'}
                className="block w-full h-24 [@media(max-height:790px)]:h-16 p-3 pr-12 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[color:var(--primary-color)] focus:bg-white resize-none transition-all text-[15px]"
                disabled={isLoading}
              />
              <button
                type="submit"
                aria-label={isLoading ? "正在生成" : "发送设计需求"}
                className={`absolute bottom-3 right-3 p-2 rounded-lg transition-all ${!prompt.trim() || isLoading
                    ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                    : 'bg-[color:var(--primary-color)] text-white shadow-sm hover:shadow-md hover:scale-105'
                  }`}
                disabled={isLoading || !prompt.trim()}
              >
                <ArrowRight size={18} className={isLoading ? 'animate-spin' : ''} />
              </button>
            </form>
          </>
        )}

        {/* 价格与操作栏 */}
        <div className="flex items-center justify-between pt-2 mt-1">
          <PriceSummary quote={quote} sliding={sliding} />

          <div className="flex gap-2 ml-auto w-full sm:w-auto">
            {!isParametersPanelOpen && (
              <button
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 bg-white hover:bg-gray-50 font-medium transition-colors text-sm"
                onClick={() => setIsParametersPanelOpen(true)}
              >
                <Settings size={16} />
                <span>参数设置</span>
              </button>
            )}

            <button
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gray-900 text-white hover:bg-gray-800 shadow-sm font-medium transition-colors text-sm"
              onClick={handleOpenShareDialog}
            >
              <Share2 size={16} />
              <span>分享设计</span>
            </button>
          </div>
        </div>
      </div>


      {passwordDialog && (
        <TrialPasswordDialog error={passwordError} onCancel={() => setPasswordDialog(false)} onConfirm={sendPrompt} />
      )}

      {/* 保存设计对话框 */}
      <SaveDesignDialog
        isOpen={isSaveDialogOpen}
        onClose={() => setIsSaveDialogOpen(false)}
        onSaved={handleDesignSaved}
      />

      {/* 已保存设计抽屉 */}
      <SavedDesignsDrawer
        isOpen={isDesignsDrawerOpen}
        onClose={() => setIsDesignsDrawerOpen(false)}
      />

      {/* 分享海报弹窗 */}
      <SharePosterDialog
        isOpen={isShareDialogOpen}
        onClose={() => setIsShareDialogOpen(false)}
        latestDescription={matchesDesign ? lastMessage.content : undefined}
        designTitle={active?.name ?? (matchesDesign ? messages[messages.length - 2]?.content : undefined)}
      />
    </div>
  );
}
