import { useEffect, useRef } from 'react';
import { LockKeyhole } from 'lucide-react';

interface Props {
  error: string | null;
  onCancel: () => void;
  onConfirm: (password: string) => void;
}

export function TrialPasswordDialog({ error, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="trial-title" onCancel={onCancel}
      className="m-auto w-[370px] rounded-2xl p-6 text-gray-900 shadow-xl backdrop:bg-gray-900/30">
      <h2 id="trial-title" className="flex items-center gap-2 text-lg font-semibold">
        <LockKeyhole size={19} className="text-blue-600" />10 次 AI 试用已用完
      </h2>
      <p className="mt-2 text-sm leading-6 text-gray-600">
        输入试用密码即可继续发送，本月在此浏览器免重复验证。灵感预设和手动调整仍可使用。
      </p>
      <form className="mt-4" onSubmit={event => {
        event.preventDefault();
        const password = new FormData(event.currentTarget).get('password');
        if (typeof password === 'string' && password) onConfirm(password);
      }}>
        <input type="password" name="password" autoComplete="off" autoFocus required maxLength={128}
          aria-label="试用密码" placeholder="请输入试用密码"
          className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-blue-500" />
        {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2 text-sm">
          <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-gray-600 hover:bg-gray-100">取消</button>
          <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">解锁并发送</button>
        </div>
      </form>
    </dialog>
  );
}
