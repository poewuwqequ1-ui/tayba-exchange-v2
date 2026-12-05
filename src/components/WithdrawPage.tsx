import { useState } from 'react';
import type { AppData } from '@/App';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import BankFields, { emptyBank, type BankData } from '@/components/BankFields.tsx';
import { Building2 } from 'lucide-react';

type Method = 'usdt' | 'sham' | 'bank';

export default function WithdrawPage({ data, onDone }: { data: AppData; onDone: () => void }) {
  const [method, setMethod] = useState<Method>('usdt');
  const [amount, setAmount] = useState('');
  const [dest, setDest] = useState('');
  const [bank, setBank] = useState<BankData>(emptyBank());
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const amt = parseFloat(amount) || 0;
  const FEE_RATE = data.status?.out_withdraw_fee ?? 0.02;
  const fee = method === 'usdt' ? amt * FEE_RATE : 0;
  const net = amt - fee;
  const balance = method === 'usdt' ? data.wallet.usdt_balance : data.wallet.usd_balance;

  const doWithdraw = async () => {
    if (amt <= 0) {
      toast('أدخل المبلغ', 'error');
      return;
    }
    if (amt > balance) {
      toast('الرصيد غير كافي', 'error');
      return;
    }

    if (method === 'bank') {
      if (!bank.account_holder.trim() || !bank.account_number.trim()) {
        toast('أكمل بيانات الحساب البنكي', 'error');
        return;
      }
      setBusy(true);
      const { error } = await supabase.from('transactions').insert({
        kind: 'withdraw',
        asset: 'USD',
        amount: amt,
        fee: 0,
        net_amount: amt,
        status: 'pending',
        ...bank,
      });
      setBusy(false);
      if (error) {
        toast('تعذر إرسال الطلب', 'error');
        return;
      }
      toast('تم إرسال طلب السحب البنكي، قيد المعالجة');
      setAmount('');
      onDone();
      return;
    }

    if (!dest.trim()) {
      toast('أدخل عنوان الاستلام', 'error');
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('request_withdraw', {
      p_asset: method === 'usdt' ? 'usdt' : 'usd',
      p_amount: amt,
      p_destination: dest.trim(),
    });
    setBusy(false);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('تم إرسال طلب السحب، قيد المعالجة');
    setAmount('');
    setDest('');
    onDone();
  };

  const TABS: [Method, string][] = [
    ['usdt', `USDT (خصم ${Math.round(FEE_RATE * 100)}%)`],
    ['sham', 'شام كاش (0%)'],
    ['bank', 'حوالة بنكية'],
  ];

  return (
    <div className="card">
      <b>سحب الرصيد</b>

      <div className="tabs flex gap-1 p-1 rounded-xl mt-3" style={{ background: '#0e1a0e' }}>
        {TABS.map(([m, label]) => (
          <button
            key={m}
            onClick={() => setMethod(m)}
            className={`flex-1 py-2.5 rounded-lg font-extrabold text-[10px] transition-all ${
              method === m ? 'bg-[#00c853] text-white' : 'text-gray-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="label">
        المبلغ (المتاح: {balance.toFixed(2)} {method === 'usdt' ? 'USDT' : 'USD'})
      </label>
      <input
        className="inp"
        type="number"
        inputMode="decimal"
        placeholder="0.00"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />

      {method === 'usdt' && (
        <>
          <label className="label">عنوان محفظة TRC20</label>
          <input
            className="inp"
            dir="ltr"
            placeholder="Txxxxxxxxxxxxxxxxxxx"
            value={dest}
            onChange={(e) => setDest(e.target.value)}
          />
        </>
      )}

      {method === 'sham' && (
        <>
          <label className="label">رقم حساب شام كاش</label>
          <input
            className="inp"
            dir="ltr"
            placeholder="رقم الحساب"
            value={dest}
            onChange={(e) => setDest(e.target.value)}
          />
        </>
      )}

      {method === 'bank' && (
        <>
          <div
            className="mt-3 rounded-xl p-3 text-[11px] text-gray-400 leading-relaxed"
            style={{ background: '#0a120a', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center gap-2 text-gray-300 font-bold mb-1">
              <Building2 size={14} style={{ color: '#0052FF' }} />
              سحب عبر حوالة بنكية
            </div>
            يُخصم المبلغ من رصيدك فوراً ويُحوّل إلى حسابك البنكي بعد موافقة الإدارة
            (بدون خصم عمولة). إذا رُفض الطلب يُعاد المبلغ إلى محفظتك.
          </div>
          <BankFields value={bank} onChange={setBank} />
        </>
      )}

      {method !== 'bank' && (
        <div
          className="rounded-xl p-3 mt-3 text-sm"
          style={{
            background: method === 'usdt' ? '#1a0000' : '#001a00',
            border: `1px solid ${method === 'usdt' ? '#7f1d1d' : 'var(--green)'}`,
          }}
        >
          <div className="flex justify-between py-0.5">
            <span className="text-gray-300">المبلغ:</span>
            <b>{amt.toFixed(2)}</b>
          </div>
          {method === 'usdt' && (
            <div className="flex justify-between py-0.5 text-red-400">
              <span>خصم {Math.round(FEE_RATE * 100)}%:</span>
              <b>{fee.toFixed(2)}</b>
            </div>
          )}
          <div className="flex justify-between py-0.5 text-gold">
            <span className="font-black">الصافي المستلم:</span>
            <b>{net.toFixed(2)}</b>
          </div>
        </div>
      )}

      <button onClick={doWithdraw} disabled={busy} className="btn btn-green mt-4">
        {busy ? 'جارٍ الإرسال...' : 'تأكيد طلب السحب'}
      </button>
    </div>
  );
}
