import { useState } from 'react';
import type { AppData } from '@/App';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import BankFields, { emptyBank, type BankData } from '@/components/BankFields.tsx';
import { Building2 } from 'lucide-react';

type Method = 'usdt' | 'sham' | 'bank';

function qrUrl(data: string) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(data)}`;
}

export default function DepositPage({ data, onDone }: { data: AppData; onDone: () => void }) {
  const [method, setMethod] = useState<Method>('usdt');
  const [usdtAmt, setUsdtAmt] = useState('');
  const [shamAmt, setShamAmt] = useState('');
  const [bankAmt, setBankAmt] = useState('');
  const [bank, setBank] = useState<BankData>(emptyBank());
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const USDT_ADDR = data.status?.out_usdt_address || 'TCBHGSopMtRLzGWBehKB88oJEGWygZtjnt';
  const SHAM_ID = data.status?.out_sham_id || '2f6d8e984920816dab1d31141e18733b';

  const copyDepositLink = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`تم نسخ ${label}`);
    } catch {
      toast('تعذر النسخ', 'error');
    }
  };

  const request = async (asset: 'USDT' | 'USD', amt: number, destination: string | null) => {
    const { error } = await supabase.from('transactions').insert({
      kind: 'deposit',
      asset,
      amount: amt,
      fee: 0,
      net_amount: amt,
      status: 'pending',
      destination,
      ...(asset === 'USD' && destination === null ? { ...bank } : {}),
    });
    if (error) {
      toast('تعذر إرسال الطلب', 'error');
      return false;
    }
    toast('تم إرسال طلب الإيداع، سيُضاف بعد التحقق');
    onDone();
    return true;
  };

  const submitUsdt = async () => {
    const amt = parseFloat(usdtAmt) || 0;
    if (amt <= 0) {
      toast('أدخل المبلغ', 'error');
      return;
    }
    setBusy(true);
    const ok = await request('USDT', amt, USDT_ADDR);
    setBusy(false);
    if (ok) setUsdtAmt('');
  };

  const submitSham = async () => {
    const amt = parseFloat(shamAmt) || 0;
    if (amt <= 0) {
      toast('أدخل المبلغ', 'error');
      return;
    }
    setBusy(true);
    const ok = await request('USD', amt, SHAM_ID);
    setBusy(false);
    if (ok) setShamAmt('');
  };

  const submitBank = async () => {
    const amt = parseFloat(bankAmt) || 0;
    if (amt <= 0) {
      toast('أدخل المبلغ', 'error');
      return;
    }
    if (!bank.account_holder.trim() || !bank.account_number.trim()) {
      toast('أكمل بيانات الحساب البنكي', 'error');
      return;
    }
    setBusy(true);
    const ok = await request('USD', amt, null);
    setBusy(false);
    if (ok) setBankAmt('');
  };

  const TABS: [Method, string][] = [
    ['usdt', 'USDT'],
    ['sham', 'شام كاش'],
    ['bank', 'حوالة بنكية'],
  ];

  return (
    <div className="card">
      <b>إيداع الرصيد</b>

      <div className="tabs flex gap-1 p-1 rounded-xl mt-3" style={{ background: '#0e1a0e' }}>
        {TABS.map(([m, label]) => (
          <button
            key={m}
            onClick={() => setMethod(m)}
            className={`flex-1 py-2.5 rounded-lg font-extrabold text-xs transition-all ${
              method === m ? 'bg-[#00c853] text-white' : 'text-gray-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {method === 'usdt' && (
        <div className="deposit-card" style={{ borderColor: '#26A17B' }}>
          <b>USDT TRC20</b>
          <div className="qr-box my-3">
            <img src={qrUrl(USDT_ADDR)} width={160} height={160} alt="QR عنوان USDT" style={{ borderRadius: 8 }} />
          </div>
          <div className="flex gap-2 items-center" dir="ltr">
            <div className="addr copyable">{USDT_ADDR}</div>
            <button
              onClick={() => copyDepositLink(USDT_ADDR, 'رابط الإيداع')}
              className="rounded-lg px-3 py-2 text-sm font-bold"
              style={{ background: 'var(--green)', color: '#fff' }}
            >
              نسخ
            </button>
          </div>
          <label className="label">مبلغ USDT المُرسل</label>
          <input className="inp" type="number" inputMode="decimal" placeholder="مثال: 100" value={usdtAmt} onChange={(e) => setUsdtAmt(e.target.value)} />
          <button onClick={submitUsdt} disabled={busy} className="btn btn-green mt-3">
            أرسلت، طلب إضافة الرصيد
          </button>
        </div>
      )}

      {method === 'sham' && (
        <div className="deposit-card" style={{ borderColor: 'var(--gold)' }}>
          <b className="text-gold">شام كاش</b>
          <div className="qr-box my-3" style={{ border: '2px solid var(--gold)' }}>
            <img src={qrUrl(SHAM_ID)} width={160} height={160} alt="QR شام كاش" style={{ borderRadius: 8 }} />
          </div>
          <div className="flex gap-2 items-center" dir="ltr">
            <div className="addr copyable" style={{ color: 'var(--gold)', borderColor: 'var(--gold)' }}>{SHAM_ID}</div>
            <button
              onClick={() => copyDepositLink(SHAM_ID, 'رابط الإيداع')}
              className="rounded-lg px-3 py-2 text-sm font-bold"
              style={{ background: 'var(--gold)', color: '#000' }}
            >
              نسخ
            </button>
          </div>
          <label className="label">مبلغ USD المُرسل</label>
          <input className="inp" type="number" inputMode="decimal" placeholder="مثال: 50" value={shamAmt} onChange={(e) => setShamAmt(e.target.value)} />
          <button onClick={submitSham} disabled={busy} className="btn btn-gold mt-3">
            أرسلت، طلب إضافة الرصيد
          </button>
        </div>
      )}

      {method === 'bank' && (
        <div className="deposit-card" style={{ borderColor: '#0052FF' }}>
          <b className="flex items-center justify-center gap-2">
            <Building2 size={16} style={{ color: '#0052FF' }} />
            حوالة بنكية
          </b>
          <p className="text-[11px] text-gray-400 mt-2 leading-relaxed">
            حوّل المبلغ إلى حساب الشركة البنكي وأدخل بيانات حوالتك، وسيُضاف الرصيد
            بعد التحقق من التحويل.
          </p>
          <label className="label">مبلغ USD المُحوّل</label>
          <input className="inp" type="number" inputMode="decimal" placeholder="مثال: 200" value={bankAmt} onChange={(e) => setBankAmt(e.target.value)} />
          <BankFields value={bank} onChange={setBank} />
          <button onClick={submitBank} disabled={busy} className="btn mt-3" style={{ background: '#0052FF', color: '#fff' }}>
            أرسلت، طلب إضافة الرصيد
          </button>
        </div>
      )}
    </div>
  );
}
