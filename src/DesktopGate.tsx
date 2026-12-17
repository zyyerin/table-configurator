import { lazy, Suspense, useEffect, useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import desktopPreview from './desktop-preview.svg';

const App = lazy(() => import('./App'));
const desktopSize = window.matchMedia('(min-width: 900px) and (min-height: 540px)');

function DesktopNotice() {
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'manual'>('ready');
  const url = window.location.href;

  useEffect(() => {
    if (copyState !== 'copied') return;
    const timer = window.setTimeout(() => setCopyState('ready'), 2200);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  }

  return (
    <main lang="zh-CN" className="fixed inset-0 flex flex-col overflow-y-auto bg-[#f5f5f5] px-5 py-6 text-center text-gray-900">
      <div className="m-auto w-full max-w-sm">
        <img src={desktopPreview} alt="" width="156" height="120"
          className="mx-auto mb-6 max-w-full [@media(max-height:420px)]:hidden" />
        <h1 className="text-2xl font-bold tracking-tight">Demo 需要在电脑上运行</h1>
        <p className="mt-3 text-sm leading-6 text-gray-600">
          如果已在电脑上，请放大浏览器窗口
        </p>
        {copyState === 'manual' ? (
          <label className="mt-6 block text-sm font-medium" role="status">
            请手动复制下方链接
            <input readOnly value={url} autoFocus onFocus={e => e.currentTarget.select()}
              className="mt-2 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-base focus:outline-blue-600" />
          </label>
        ) : (
          <button type="button" onClick={copyLink} aria-live="polite"
            className="mt-6 inline-flex min-h-11 min-w-36 items-center justify-center gap-2 rounded-xl bg-gray-900 px-6 text-sm font-medium text-white shadow-sm transition-colors hover:bg-gray-800 focus-visible:outline-offset-4 focus-visible:outline-blue-600">
            {copyState === 'copied'
              ? <><Check size={17} aria-hidden />链接已复制</>
              : <><Link2 size={17} aria-hidden />复制链接</>}
          </button>
        )}
      </div>
    </main>
  );
}

export function DesktopGate() {
  const [fits, setFits] = useState(desktopSize.matches);
  // 首次小屏访问不加载 Three.js。已打开的设计器保持挂载，保留视角、对话和草稿。
  const [opened, setOpened] = useState(fits);

  useEffect(() => {
    const update = () => {
      setFits(desktopSize.matches);
      if (desktopSize.matches) setOpened(true);
    };
    desktopSize.addEventListener('change', update);
    update();
    return () => desktopSize.removeEventListener('change', update);
  }, []);

  return (
    <>
      {opened && (
        <div hidden={!fits}>
          <Suspense fallback={<div role="status" className="grid h-screen place-items-center bg-[#f5f5f5] text-sm text-gray-600">正在加载定制器…</div>}>
            <App visible={fits} />
          </Suspense>
        </div>
      )}
      {!fits && <DesktopNotice />}
    </>
  );
}
