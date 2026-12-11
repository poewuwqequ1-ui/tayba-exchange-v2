import { useEffect, useMemo, useState } from 'react';
import type { AppData } from '@/App';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { TrendingUp, Timer, HandCoins } from 'lucide-react';

export interface InvestmentRow {
  id: string;
  amount: number;
  profit_rate: number;
  last_claimed_at: string | null;
  status: string;
  created_at?: string;
  admin_note?: string | null;
}

const CYCLE_MS = 12 * 60 * 60 * 1000;

function remaining(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function todayKey(id: string) {
  const d = new Date();
  return `claim_${id}_${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function getClaimsToday(id: string) {
  try { return parseInt(localStorage.getItem(todayKey(id)) || '0', 10) || 0; } catch { return 0; }
}

export default function InvestPage({ data, onDone }: { data: AppData; onDone: () => void }) {
  const [investments, setInvestments] = useState<InvestmentRow[]>([]);
  const [amount, setAmount] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [claimsMap, setClaimsMap] = useState<Record<string, number>>({});
  const toast = useToast();

  useEffect(() => {
    const load = async () => {
      const { data: rows, error } = await supabase
        .from('investments')
        .select('id, amount, profit_rate, last_claimed_at, status, admin_note')
        .order('created_at', { ascending: false });
      if (!error && rows) {
        setInvestments(rows);
        const m: Record<string, number> = {};
        rows.forEach((r: any) => { m[r.id] = getClaimsToday(r.id); });
        setClaimsMap(m);
      }
    };
    load();
  }, [data]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const active = useMemo(() => investments.filter((i) => i.status === 'active'), [investments]);
  const totalInvested = active.reduce((s, i) => s + Number(i.amount), 0);

  const invest = async () => {
    const amt = parseFloat(amount) || 0;
    if (amt < 10) {
      toast('الحد الأدنى للاستثمار 10$', 'error');
      return;
    }
    if (amt > data.wallet.usd_balance) {
      toast('الرصيد غير كافي', 'error');
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('invest_usd', { p_amount: amt });
    setBusy(false);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('تم بدء الاستثمار');
    setAmount('');
    onDone();
    const { data: rows } = await supabase
      .from('investments')
      .select('id, amount, profit_rate, last_claimed_at, status, admin_note')
      .order('created_at', { ascending: false });
    if (rows) setInvestments(rows);
  };

  const claim = async (id: string) => {
    const used = claimsMap[id] ?? getClaimsToday(id);
    if (used >= 2) {
      toast('وصلت للحد الأقصى اليوم - مرتين كل 24 ساعة', 'error');
      return;
    }
    setBusyId(id);
    const { error } = await supabase.rpc('claim_profit', { p_investment_id: id });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    const next = used + 1;
    try { localStorage.setItem(todayKey(id), String(next)); } catch {}
    setClaimsMap(prev => ({ ...prev, [id]: next }));
    toast(next >= 2 ? 'تم استلام الربح - خلصت مرتين اليوم، ارجع بكرا' : 'تم استلام الربح وإضافته إلى رصيد الدولار');
    onDone();
    setInvestments((prev) =>
      prev.map((i) =>
        i.id === id ? { ...i, last_claimed_at: new Date().toISOString() } : i
      )
    );
  };

  const invPaused = data.status?.out_inv_paused ?? false;
  const ratePct = Math.round((data.status?.out_invest_rate ?? 0.05) * 100);

  return (
    <>
      <div className="card">
        <b className="flex items-center gap-2">
          <TrendingUp size={16} className="text-gold" />
          استثمار
        </b>
        <div
          className="mt-3 rounded-xl p-3 text-xs text-gray-300 leading-relaxed"
          style={{ background: '#001a00', border: '1px solid var(--green)' }}
        >
          ابدأ الاستثمار من محفظة الدولار واربح <b className="text-gold">{ratePct}%</b> مرتين كل 24 ساعة.
          اضغط زر الربح بعد انتهاء العداد لاستلام أرباحك مباشرة إلى رصيدك.
        </div>

        <div className="grid2 mt-3">
          <div className="box">
            <div className="text-[11px] text-gray-400 mb-1">إجمالي المستثمر</div>
            <b className="text-gold">${totalInvested.toFixed(2)}</b>
          </div>
          <div className="box">
            <div className="text-[11px] text-gray-400 mb-1">استثمارات نشطة</div>
            <b>{active.length}</b>
          </div>
        </div>

        {invPaused ? (
          <div
            className="mt-3 rounded-xl py-3 px-3 text-xs font-bold text-gold text-center"
            style={{ background: '#1a1500', border: '1px solid var(--gold)' }}
          >
            الاستثمارات متوقفة مؤقتاً من قبل الإدارة
          </div>
        ) : active.length > 0 ? (
          <div
            className="mt-3 rounded-xl py-3 px-3 text-xs font-bold text-gold text-center"
            style={{ background: '#1a1500', border: '1px solid var(--gold)' }}
          >
            لديك استثمار نشط بالفعل — لا يمكن إضافة مبلغ آخر حتى يُغلق استثمارك
          </div>
        ) : (
          <>
            <label className="label">مبلغ الاستثمار (الرصيد: {data.wallet.usd_balance.toFixed(2)} USD)</label>
            <input
              className="inp"
              type="number"
              inputMode="decimal"
              placeholder="الحد الأدنى 10$"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <button onClick={invest} disabled={busy} className="btn btn-gold mt-3">
              {busy ? 'جارٍ الاستثمار...' : 'ابدأ الاستثمار'}
            </button>
          </>
        )}
      </div>

      <div className="card">
        <b>استثماراتي</b>
        {investments.length === 0 ? (
          <p className="text-center text-gray-500 text-sm py-6">لا توجد استثمارات بعد</p>
        ) : (
          <div className="mt-3">
            {investments.map((inv) => {
              const base = inv.last_claimed_at ? new Date(inv.last_claimed_at).getTime() : new Date(inv.created_at ?? Date.now()).getTime();
              const remainingMs = base + CYCLE_MS - now;
              const ready = remainingMs <= 0;
              const profit = Number(inv.amount) * Number(inv.profit_rate);
              const used = claimsMap[inv.id] ?? getClaimsToday(inv.id);
              const left = Math.max(0, 2 - used);
              const blockedToday = used >= 2;
              return (
                <div key={inv.id} className="tx-row">
                  <div className="flex justify-between items-center">
                    <b>${Number(inv.amount).toFixed(2)}</b>
                    {inv.status === 'active' ? (
                      <span className="badge">نشط</span>
                    ) : (
                      <span className="text-[10px] text-gray-500">مغلق</span>
                    )}
                  </div>

                  {inv.admin_note && (
                    <div
                      className="mt-2 rounded-lg p-2 text-[11px] text-gold"
                      style={{ background: '#1a1500', border: '1px solid var(--gold)' }}
                    >
                      ملاحظة الإدارة: {inv.admin_note}
                    </div>
                  )}

                  {inv.status === 'active' && (
                    <>
                      <div className="flex justify-between mt-1 text-gray-400 text-[11px]">
                        <span>ربح كل 12 ساعة:</span>
                        <b className="text-gold">+${profit.toFixed(2)}</b>
                      </div>
                      <div className="flex justify-between mt-1 text-gray-400 text-[11px]">
                        <span>ضغطات اليوم:</span>
                        <b className="text-gold">{used} / 2 - بقي {left}</b>
                      </div>

                      {blockedToday ? (
                        <div className="mt-2 rounded-xl py-2.5 text-center font-bold text-[12px] text-gold" style={{ background: '#1a1500', border: '1px solid var(--gold)' }}>
                          خلصت مرتين اليوم ✓ ارجع بكرا
                        </div>
                      ) : ready ? (
                        <button
                          onClick={() => claim(inv.id)}
                          disabled={busyId === inv.id}
                          className="btn btn-green mt-2"
                        >
                          <span className="inline-flex items-center gap-2 justify-center">
                            <HandCoins size={16} />
                            {busyId === inv.id ? 'جارٍ الاستلام...' : `استلام الربح (${used + 1} / 2)`}
                          </span>
                        </button>
                      ) : (
                        <div
                          className="mt-2 rounded-xl py-2.5 text-center font-black flex items-center justify-center gap-2"
                          style={{ background: '#0e1a0e', border: '1px solid var(--border)', color: '#9ca3af' }}
                          dir="ltr"
                        >
                          <Timer size={15} />
                          {remaining(remainingMs)}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
                          }
