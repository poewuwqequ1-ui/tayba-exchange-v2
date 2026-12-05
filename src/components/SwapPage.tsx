import { useState } from 'react';
import type { AppData } from '@/App';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { ArrowLeft, Repeat } from 'lucide-react';

export default function SwapPage({ data, onDone }: { data: AppData; onDone: () => void }) {
  const [from, setFrom] = useState<'USDT' | 'USD'>('USDT');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const to = from === 'USDT' ? 'USD' : 'USDT';
  const amt = parseFloat(amount) || 0;
  const FEE_RATE = data.status?.out_swap_fee ?? 0.02;
  const fee = amt * FEE_RATE;
  const net = amt - fee;

  const balance = from === 'USDT' ? data.wallet.usdt_balance : data.wallet.usd_balance;

  const flip = () => setFrom(to);

  const doSwap = async () => {
    if (amt <= 0) {
      toast('أدخل المبلغ', 'error');
      return;
    }
    if (amt > balance) {
      toast('الرصيد غير كافي', 'error');
      return;
    }
    setBusy(true);
    const { data: rows, error } = await supabase.rpc('do_swap', {
      from_asset: from.toLowerCase(),
      p_amount: amt,
    });
    setBusy(false);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('تم التبديل بنجاح');
    setAmount('');
    onDone();
    void rows;
  };

  return (
    <>
      <div className="card">
        <div
          className="rounded-2xl p-5"
          style={{ border: '2px solid var(--green)', background: '#0e1a0e' }}
        >
          <div className="flex items-center justify-between mb-4">
            <b className="flex items-center gap-2">
              <Repeat size={16} className="text-[#00c853]" />
              تبديل فوري
            </b>
            <span className="badge">خصم {Math.round(FEE_RATE * 100)}% مباشر</span>
          </div>

          <div
            className="flex items-center justify-between rounded-xl px-4 py-4"
            style={{ background: '#000', border: '1px solid var(--border)' }}
          >
            <div className="text-center w-16">
              <div
                className="w-12 h-12 rounded-full mx-auto flex items-center justify-center font-black text-[11px]"
                style={{
                  background: from === 'USDT' ? '#26A17B' : '#0052FF',
                }}
              >
                {from}
              </div>
              <b className="text-xs mt-1 block">{from}</b>
            </div>
            <div className="flex-1 text-center">
              <ArrowLeft size={30} className="text-gold mx-auto" />
              <div className="text-[10px] text-gold font-black mt-1" dir="ltr">
                {from} → {to}
              </div>
            </div>
            <div className="text-center w-16">
              <div
                className="w-12 h-12 rounded-full mx-auto flex items-center justify-center font-black text-[11px]"
                style={{
                  background: to === 'USDT' ? '#26A17B' : '#0052FF',
                }}
              >
                {to}
              </div>
              <b className="text-xs mt-1 block">{to}</b>
            </div>
          </div>

          <div className="text-center mt-4">
            <button
              onClick={flip}
              className="w-12 h-12 rounded-full flex items-center justify-center mx-auto transition-transform hover:rotate-180"
              style={{ background: 'var(--gold)', color: '#000' }}
              aria-label="عكس الاتجاه"
            >
              <Repeat size={20} />
            </button>
            <div className="text-[11px] text-gold font-bold mt-2">
              بإدارة عماد أبوعزام — شركة طيبة
            </div>
          </div>

          <label className="label">المبلغ (الرصيد المتاح: {balance.toFixed(2)} {from})</label>
          <input
            className="inp"
            type="number"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />

          <div
            className="rounded-xl p-3 mt-3 text-sm"
            style={{ background: '#001a00', border: '1px solid var(--green)' }}
          >
            <div className="flex justify-between py-0.5">
              <span className="text-gray-300">المبلغ:</span>
              <b>{amt.toFixed(2)} {from}</b>
            </div>
            <div className="flex justify-between py-0.5 text-red-400">
              <span>خصم {Math.round(FEE_RATE * 100)}%:</span>
              <b>{fee.toFixed(2)}</b>
            </div>
            <div
              className="flex justify-between pt-2 mt-2 text-gold"
              style={{ borderTop: '1px solid #333' }}
            >
              <span className="font-black">تستلم:</span>
              <b>{net.toFixed(2)} {to}</b>
            </div>
          </div>

          <button onClick={doSwap} disabled={busy} className="btn btn-green mt-4">
            {busy ? 'جارٍ التبديل...' : 'تبديل الآن'}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="grid2">
          <div className="box" style={{ borderColor: '#26A17B' }}>
            <div className="text-[11px] text-gray-400 mb-1">رصيد USDT</div>
            <b style={{ color: '#26A17B' }}>{data.wallet.usdt_balance.toFixed(2)}</b>
          </div>
          <div className="box" style={{ borderColor: '#0052FF' }}>
            <div className="text-[11px] text-gray-400 mb-1">رصيد USD</div>
            <b style={{ color: '#60a5fa' }}>{data.wallet.usd_balance.toFixed(2)}</b>
          </div>
        </div>
      </div>
    </>
  );
}
