import { useEffect, useRef, useState } from 'react';
import { ChevronUp, X } from 'lucide-react';
import { type estimate, signedYuan, yuan } from '../pricing';
import { dimensions, materials } from '../types';

type Quote = ReturnType<typeof estimate>;

function PriceBreakdown({ quote, close }: { quote: Quote; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="estimate-title" onCancel={close}
      onClick={event => { if (event.target === event.currentTarget) close(); }}
      className="m-auto w-[418px] max-h-[92vh] rounded-2xl p-0 text-slate-800 shadow-2xl backdrop:bg-slate-900/25">
      <div className="text-sm tabular-nums px-5 pb-5">
        <div className="sticky top-0 flex items-center justify-between bg-white pt-5 pb-4">
          <h2 id="estimate-title" className="text-lg font-semibold">估价明细</h2>
          <button type="button" className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
            aria-label="关闭估价明细" onClick={close}><X size={18} /></button>
        </div>
        <div className="flex justify-between font-semibold">
          基础定制费用<span>{yuan(quote.basePrice)}</span>
        </div>
        <table className="my-3 w-full text-left text-xs">
          <thead className="border-y border-slate-100 bg-slate-50 text-slate-500">
            <tr>
              <th className="py-2 font-medium">项目</th>
              <th className="font-medium">计算方式</th>
              <th className="text-right font-medium">调整金额</th>
            </tr>
          </thead>
          <tbody>
            {quote.lines.map(({ key, baseline, value, rate, amount }) => {
              const [name, , , , unit] = dimensions[key];
              return (
                <tr key={key} className={amount === 0 ? 'text-slate-500' : ''}>
                  <th scope="row" className="py-1.5 font-normal">{name}</th>
                  <td>{baseline ? `(${value} − ${baseline})` : value}{unit} × {rate} 元</td>
                  <td className="text-right">{signedYuan(amount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="space-y-2 border-t border-slate-200 pt-3 text-[13px]">
          {quote.subtotal <= 0 ? (
            <>
              <div className="flex justify-between">参数调整合计<span>{yuan(quote.subtotal - quote.basePrice)}</span></div>
              <p>减价已抵消基础价和加工费，按最低估价 {yuan(quote.minimumPrice)} 计算。</p>
            </>
          ) : (
            <>
              <div className="flex justify-between font-semibold">材质调整前小计<span>{yuan(quote.subtotal)}</span></div>
              <div className="flex justify-between">
                <span>
                  {materials[quote.material]} · {quote.multiplier >= 1 ? '加价' : '减价'}
                  {Math.round(Math.abs(quote.multiplier - 1) * 100)}%（×{quote.multiplier}）
                </span>
                <span>{signedYuan(quote.adjustment)}</span>
              </div>
              {quote.minimumAdjustment > 0 && (
                <div className="flex justify-between">
                  <span>补足最低估价</span><span>{signedYuan(quote.minimumAdjustment)}</span>
                </div>
              )}
            </>
          )}
        </div>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-blue-50 px-3 py-2.5 text-blue-800">
          <strong>人民币合计</strong><strong className="text-xl">{yuan(quote.total)}</strong>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          尺寸按与基准值的差额计价，圆角和外倾按实际数值计费。应用材质系数后四舍五入至元，最低估价为 {yuan(quote.minimumPrice)}。
        </p>
      </div>
    </dialog>
  );
}

export function PriceSummary({ quote, sliding }: { quote: Quote; sliding: boolean }) {
  const [open, setOpen] = useState(false);
  const [difference, setDifference] = useState(0);
  const previous = useRef(quote.total);

  // 拖动期间只刷新总价。松开后用整次手势的起止价计算一次差额。
  useEffect(() => {
    if (sliding) {
      setDifference(0);
      return;
    }
    const change = quote.total - previous.current;
    previous.current = quote.total;
    setDifference(change);
    if (!change) return;
    const timer = window.setTimeout(() => setDifference(0), 1500);
    return () => window.clearTimeout(timer);
  }, [sliding, quote.total]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="group rounded-md text-left focus-visible:outline-blue-600">
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          人民币估价
          <span className="inline-flex items-center text-blue-600 group-hover:underline">
            明细<ChevronUp size={13} aria-hidden />
          </span>
        </span>
        <span className="flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
          <span className="text-xl font-bold tracking-tight text-gray-900">{yuan(quote.total)}</span>
          {!sliding && difference !== 0 && (
            <span key={quote.total} className="price-change text-[11px] font-medium text-slate-500">
              {signedYuan(difference)}
            </span>
          )}
        </span>
      </button>
      {open && <PriceBreakdown quote={quote} close={() => setOpen(false)} />}
    </>
  );
}
