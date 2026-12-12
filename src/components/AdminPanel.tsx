import { useEffect, useState, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { ShieldCheck, Check, X, Users, ClipboardList, Settings, TrendingUp, StickyNote, Ban, PlayCircle, Percent, Trash2, History } from 'lucide-react';

interface PendingTx {
  out_tx_id: string;
  out_user_id: string;
  out_phone: string;
  out_kind: string;
  out_asset: string;
  out_amount: number;
  out_net: number;
  out_destination: string | null;
  out_bank_name: string | null;
  out_account_holder: string | null;
  out_account_number: string | null;
  out_admin_note: string | null;
  out_created_at: string;
}

interface UserRow {
  out_user_id: string;
  out_phone: string;
  out_name: string | null;
  out_email: string | null;
  out_referral: string;
  out_usdt: number | null;
  out_usd: number | null;
  out_invested: number | null;
  out_suspended: boolean | null;
  out_created_at: string;
}

interface KycRow {
  out_id: string;
  out_user_id: string;
  out_phone: string;
  out_front: string;
  out_back: string;
  out_selfie: string;
  out_status: string;
  out_created_at: string;
}

interface InvRow {
  out_id: string;
  out_user_id: string;
  out_phone: string;
  out_amount: number;
  out_profit_rate: number;
  out_status: string;
  out_admin_note: string | null;
  out_last_claimed_at: string | null;
  out_created_at: string;
}

interface NoteRow {
  out_id: string;
  out_user_id: string;
  out_phone: string;
  out_note: string;
  out_created_at: string;
}

interface LogRow { id: string; type: string; phone: string; text: string; date: string; }

const KIND_LABEL: Record<string, string> = { deposit: 'إيداع', withdraw: 'سحب' };

export default function AdminPanel() {
  const [section, setSection] = useState<'requests' | 'settings' | 'kyc' | 'investments' | 'users' | 'logs'>('requests');
  const [pending, setPending] = useState<PendingTx[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [kycs, setKycs] = useState<KycRow[]>([]);
  const [invs, setInvs] = useState<InvRow[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedLogs, setSelectedLogs] = useState<Set<string>>(new Set());
  const [deletedLogs, setDeletedLogs] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('deleted_logs') || '[]'); } catch { return []; } });
  const [hideAllLogs, setHideAllLogs] = useState(() => localStorage.getItem('hide_all_logs') === '1');

  const [notice, setNotice] = useState('');
  const [maintenance, setMaintenance] = useState(false);
  const [invPaused, setInvPaused] = useState(false);
  const [usdtAddr, setUsdtAddr] = useState('');
  const [shamId, setShamId] = useState('');
  const [swapFee, setSwapFee] = useState('2');
  const [depositFee, setDepositFee] = useState('0');
  const [withdrawFee, setWithdrawFee] = useState('2');
  const [investRate, setInvestRate] = useState('5');
  const [refGiftRate, setRefGiftRate] = useState('0');
  const [refText, setRefText] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [invEdits, setInvEdits] = useState<Record<string, { amount: string; note: string }>>({});
  const [txNotes, setTxNotes] = useState<Record<string, string>>({});
  const [kycNotes, setKycNotes] = useState<Record<string, string>>({});
  const [userNoteDrafts, setUserNoteDrafts] = useState<Record<string, string>>({});
  const [balEdits, setBalEdits] = useState<Record<string, { usdt: string; usd: string }>>({});
  const [userEdits, setUserEdits] = useState<Record<string, { name: string; phone: string; email: string; password: string }>>({});

  const toast = useToast();

  useEffect(() => { load(); }, []);

  const allLogs: LogRow[] = useMemo(() => {
    if (hideAllLogs) return [];
    const arr: LogRow[] = [];
    pending.forEach(t => arr.push({ id: 'tx-' + t.out_tx_id, type: KIND_LABEL[t.out_kind] ?? t.out_kind, phone: t.out_phone, text: `${KIND_LABEL[t.out_kind] ?? t.out_kind} ${Number(t.out_amount).toFixed(2)} ${t.out_asset} - ${t.out_admin_note || 'قيد المراجعة'}`, date: t.out_created_at }));
    invs.forEach(i => arr.push({ id: 'inv-' + i.out_id, type: 'استثمار', phone: i.out_phone, text: `استثمار $${Number(i.out_amount).toFixed(2)} - ${i.out_status} ${i.out_admin_note || ''}`, date: i.out_created_at }));
    kycs.forEach(k => arr.push({ id: 'kyc-' + k.out_id, type: 'توثيق', phone: k.out_phone, text: `طلب توثيق - ${k.out_status}`, date: k.out_created_at }));
    notes.forEach(n => arr.push({ id: 'note-' + n.out_id, type: 'ملاحظة', phone: n.out_phone, text: n.out_note, date: n.out_created_at }));
    return arr.filter(l => !deletedLogs.includes(l.id)).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [pending, invs, kycs, notes, deletedLogs, hideAllLogs]);

  const toggleLog = (id: string) => {
    setSelectedLogs(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };

  const deleteSelectedLogs = () => {
    if (selectedLogs.size === 0) { toast('حدد عملية واحدة على الأقل', 'error'); return; }
    if (!window.confirm(`حذف ${selectedLogs.size} عملية من السجل؟`)) return;
    const next = [...deletedLogs, ...Array.from(selectedLogs)];
    setDeletedLogs(next);
    localStorage.setItem('deleted_logs', JSON.stringify(next));
    setSelectedLogs(new Set());
    toast('تم حذف المحدد من السجل');
  };

  const deleteAllLogs = () => {
    if (!window.confirm('حذف كل السجل؟ لا يمكن التراجع')) return;
    setHideAllLogs(true);
    localStorage.setItem('hide_all_logs', '1');
    setSelectedLogs(new Set());
    toast('تم حذف كل السجل');
  };

  const restoreLogs = () => {
    setDeletedLogs([]); setHideAllLogs(false);
    localStorage.removeItem('deleted_logs'); localStorage.removeItem('hide_all_logs');
    toast('تم استعادة السجل');
  };

  const load = async (sec: typeof section = section) => {
    const [p, u, s] = await Promise.all([
      supabase.rpc('admin_list_pending'),
      supabase.rpc('admin_list_users'),
      supabase.from('app_settings').select('*').single(),
    ]);
    if (p.data) setPending(p.data);
    if (u.data) setUsers(u.data);
    if (s.data) {
      setNotice(s.data.notice ?? '');
      setMaintenance(s.data.maintenance_mode);
      setInvPaused(s.data.investments_paused);
      setUsdtAddr(s.data.usdt_address ?? '');
      setShamId(s.data.sham_id ?? '');
      setSwapFee(String(Math.round((s.data.swap_fee ?? 0.02) * 100)));
      setDepositFee(String(Math.round((s.data.deposit_fee ?? 0) * 100)));
      setWithdrawFee(String(Math.round((s.data.withdraw_fee ?? 0.02) * 100)));
      setInvestRate(String(Math.round((s.data.invest_rate ?? 0.05) * 100)));
      setRefGiftRate(String(Math.round((s.data.referral_gift_rate ?? 0) * 100)));
      setRefText(s.data.referral_text ?? '');
    }
    if (sec === 'kyc' || sec === 'logs') {
      const k = await supabase.rpc('admin_list_kyc');
      if (k.data) setKycs(k.data);
    }
    if (sec === 'investments' || sec === 'logs') {
      const [i, n] = await Promise.all([
        supabase.rpc('admin_list_investments'),
        supabase.rpc('admin_list_all_notes'),
      ]);
      if (i.data) setInvs(i.data);
      if (n.data) setNotes(n.data);
    }
  };

  const decide = async (txId: string, approve: boolean) => {
    const note = txNotes[txId]?.trim() ?? '';
    if (!approve && !note) {
      toast('اكتب سبب الرفض أولاً', 'error');
      return;
    }
    setBusyId(txId);
    const { error } = await supabase.rpc('admin_approve_tx', {
      p_tx_id: txId,
      p_approve: approve,
      p_note: note || null,
    });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast(approve ? 'تمت الموافقة' : 'تم الرفض وإرجاع المبلغ');
    setPending((prev) => prev.filter((t) => t.out_tx_id !== txId));
  };

  const saveSettings = async () => {
    setSavingSettings(true);
    const { error } = await supabase.rpc('save_settings', {
      p_notice: notice,
      p_maintenance: maintenance,
      p_inv_paused: invPaused,
      p_usdt: usdtAddr,
      p_sham: shamId,
      p_swap_fee: parseFloat(swapFee) / 100,
      p_deposit_fee: parseFloat(depositFee) / 100,
      p_withdraw_fee: parseFloat(withdrawFee) / 100,
      p_invest_rate: parseFloat(investRate) / 100,
      p_ref_gift_rate: parseFloat(refGiftRate) / 100,
      p_ref_text: refText,
    });
    setSavingSettings(false);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('تم حفظ الإعدادات');
  };

  const decideKyc = async (id: string, approve: boolean) => {
    setBusyId(id);
    const { error } = await supabase.rpc('admin_kyc_decide', {
      p_kyc_id: id,
      p_approve: approve,
      p_note: kycNotes[id] ?? '',
    });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast(approve ? 'تم توثيق الحساب' : 'تم رفض الطلب');
    setKycs((prev) => prev.filter((k) => k.out_id !== id));
  };

  const privateUrl = (path: string) =>
    `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/authenticated/kyc/${path}`;

  const fileUrl = async (path: string) => {
    if (!path) return null;
    const { data } = await supabase.storage.from('kyc').createSignedUrl(path, 600);
    return data?.signedUrl ?? null;
  };

  const saveInv = async (inv: InvRow, stop: boolean) => {
    const edit = invEdits[inv.out_id];
    setBusyId(inv.out_id);
    const { error } = await supabase.rpc('admin_update_investment', {
      p_inv_id: inv.out_id,
      p_new_amount: edit?.amount ? parseFloat(edit.amount) : null,
      p_stop: stop,
      p_note: edit?.note ?? null,
    });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast(stop ? 'أُوقف الاستثمار وأُرجع المبلغ' : 'تم حفظ التعديلات');
    const i = await supabase.rpc('admin_list_investments');
    if (i.data) setInvs(i.data);
  };

  const toggleSuspend = async (u: UserRow) => {
    const target = !u.out_suspended;
    if (!window.confirm(target ? `إيقاف حساب ${u.out_phone}؟` : `تشغيل حساب ${u.out_phone}؟`)) return;
    setBusyId(u.out_user_id);
    const { error } = await supabase.rpc('admin_suspend_user', {
      p_user_id: u.out_user_id,
      p_suspend: target,
    });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast(target ? `تم إيقاف ${u.out_phone}` : `تم تشغيل ${u.out_phone}`);
    const uu = await supabase.rpc('admin_list_users');
    if (uu.data) setUsers(uu.data);
  };

  const setBalance = async (u: UserRow) => {
    const edit = balEdits[u.out_user_id];
    if (!edit || (edit.usdt === '' && edit.usd === '')) {
      toast('أدخل رصيداً واحداً على الأقل', 'error');
      return;
    }
    if (!window.confirm(`تعديل أرصدة ${u.out_phone}؟`)) return;
    setBusyId(u.out_user_id);
    const { error } = await supabase.rpc('admin_set_balance', {
      p_user_id: u.out_user_id,
      p_usdt: edit.usdt === '' ? null : parseFloat(edit.usdt),
      p_usd: edit.usd === '' ? null : parseFloat(edit.usd),
      p_note: '',
    });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('تم تعديل الرصيد');
    setBalEdits((prev) => ({ ...prev, [u.out_user_id]: { usdt: '', usd: '' } }));
    const uu = await supabase.rpc('admin_list_users');
    if (uu.data) setUsers(uu.data);
  };

  const saveUser = async (u: UserRow) => {
    const edit = userEdits[u.out_user_id];
    if (!edit) return;
    if (edit.name.trim() === '' && edit.phone.trim() === '' && edit.email.trim() === '' && edit.password.trim() === '') {
      toast('لا يوجد تغيير للحفظ', 'error');
      return;
    }
    if (!window.confirm(`تعديل بيانات ${u.out_phone}؟`)) return;
    setBusyId(u.out_user_id);
    const { error } = await supabase.rpc('admin_update_user', {
      p_user_id: u.out_user_id,
      p_name: edit.name.trim() || null,
      p_phone: edit.phone.trim() || null,
      p_email: edit.email.trim() || null,
      p_password: edit.password.trim() || null,
    });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('تم تعديل بيانات العميل');
    setUserEdits((prev) => ({ ...prev, [u.out_user_id]: { name: '', phone: '', email: '', password: '' } }));
    const uu = await supabase.rpc('admin_list_users');
    if (uu.data) setUsers(uu.data);
  };

  const addNote = async (userId: string) => {
    const note = userNoteDrafts[userId]?.trim();
    if (!note) {
      toast('اكتب الملاحظة أولاً', 'error');
      return;
    }
    setBusyId(userId);
    const { error } = await supabase.rpc('admin_add_user_note', { p_user_id: userId, p_note: note });
    setBusyId(null);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('أُرسلت الملاحظة للعميل');
    setUserNoteDrafts((prev) => ({ ...prev, [userId]: '' }));
  };

  const SECTIONS: [typeof section, string][] = [
    ['requests', 'الطلبات'],
    ['settings', 'الإعدادات'],
    ['kyc', 'التوثيق'],
    ['investments', 'الاستثمارات'],
    ['users', 'العملاء'],
    ['logs', 'السجل'],
  ];

  return (
    <>
      <div className="card" style={{ borderColor: 'var(--gold)' }}>
        <b className="flex items-center gap-2 text-gold">
          <ShieldCheck size={16} />
          لوحة تحكم المدير
        </b>

        <div className="flex gap-1 mt-3 overflow-x-auto" style={{ background: '#0e1a0e', borderRadius: 12, padding: 4 }}>
          {SECTIONS.map(([s, label]) => (
            <button
              key={s}
              onClick={() => {
                setSection(s);
                if (s === 'kyc' || s === 'investments' || s === 'users' || s === 'logs') load(s);
              }}
              className={`flex-1 py-2 rounded-lg font-extrabold text-[11px] whitespace-nowrap transition-all ${
                section === s ? 'bg-[#ffd700] text-black' : 'text-gray-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {section === 'requests' && (
          <div className="mt-4">
            {pending.length === 0 ? (
              <p className="text-center text-gray-500 text-xs py-4">لا توجد طلبات معلقة</p>
            ) : (
              pending.map((t) => (
                <div key={t.out_tx_id} className="tx-row">
                  <div className="flex justify-between items-center">
                    <b>
                      {KIND_LABEL[t.out_kind] ?? t.out_kind} — {Number(t.out_amount).toFixed(2)} {t.out_asset}
                    </b>
                    <span className="text-[10px] text-gold">{t.out_phone}</span>
                  </div>
                  {t.out_destination && (
                    <div className="text-[10px] text-gray-500 mt-1 truncate" dir="ltr">{t.out_destination}</div>
                  )}
                  {t.out_bank_name && (
                    <div className="text-[11px] text-gray-300 mt-1 rounded-lg p-2" style={{ background: '#0a120a' }}>
                      <div>البنك: {t.out_bank_name}</div>
                      <div>الاسم: {t.out_account_holder}</div>
                      <div dir="ltr">{t.out_account_number}</div>
                    </div>
                  )}
                  <input
                    className="inp mt-2 text-xs"
                    placeholder="ملاحظة للعميل (إجبارية عند الرفض، تظهر له في السجل)"
                    value={txNotes[t.out_tx_id] ?? ''}
                    onChange={(e) => setTxNotes((prev) => ({ ...prev, [t.out_tx_id]: e.target.value }))}
                  />
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => decide(t.out_tx_id, true)}
                      disabled={busyId === t.out_tx_id}
                      className="flex-1 py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1"
                      style={{ background: 'var(--green)', color: '#fff' }}
                    >
                      <Check size={14} /> موافقة
                    </button>
                    <button
                      onClick={() => decide(t.out_tx_id, false)}
                      disabled={busyId === t.out_tx_id}
                      className="flex-1 py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1"
                      style={{ background: '#1a0000', border: '1px solid #ef4444', color: '#ef4444' }}
                    >
                      <X size={14} /> رفض
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {section === 'settings' && (
          <div className="mt-4">
            <label className="label">ملاحظة عامة للعملاء (تظهر في الرئيسية)</label>
            <textarea
              className="inp"
              rows={2}
              placeholder="مثال: أهلاً بكم في شركة طيبة..."
              value={notice}
              onChange={(e) => setNotice(e.target.value)}
            />

            <label className="label mt-3 flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={maintenance} onChange={(e) => setMaintenance(e.target.checked)} />
              إيقاف التطبيق للصيانة (يُغلق عن العملاء)
            </label>

            <label className="label mt-1 flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={invPaused} onChange={(e) => setInvPaused(e.target.checked)} />
              إيقاف عمليات الاستثمار الجديدة
            </label>

            <label className="label">عنوان محفظة USDT (يُحدَّث رمز QR تلقائياً)</label>
            <input className="inp" dir="ltr" value={usdtAddr} onChange={(e) => setUsdtAddr(e.target.value)} />

            <label className="label">رقم حساب شام كاش</label>
            <input className="inp" dir="ltr" value={shamId} onChange={(e) => setShamId(e.target.value)} />

            <label className="label mt-3 flex items-center gap-2">
              <Percent size={13} className="text-gold" />
              النسب والعمولات (بالمئة %)
            </label>
            <div className="grid2">
              <div>
                <label className="text-[10px] text-gray-400">عمولة التبديل</label>
                <input className="inp text-xs" type="number" inputMode="decimal" value={swapFee} onChange={(e) => setSwapFee(e.target.value)} />
              </div>
              <div>
                <label className="text-[10px] text-gray-400">عمولة الإيداع</label>
                <input className="inp text-xs" type="number" inputMode="decimal" value={depositFee} onChange={(e) => setDepositFee(e.target.value)} />
              </div>
              <div>
                <label className="text-[10px] text-gray-400">عمولة السحب</label>
                <input className="inp text-xs" type="number" inputMode="decimal" value={withdrawFee} onChange={(e) => setWithdrawFee(e.target.value)} />
              </div>
              <div>
                <label className="text-[10px] text-gray-400">ربح الاستثمار (كل 24 ساعة)</label>
                <input className="inp text-xs" type="number" inputMode="decimal" value={investRate} onChange={(e) => setInvestRate(e.target.value)} />
              </div>
            </div>

            <label className="text-[10px] text-gray-400 mt-2 block">هدية الدعوة الناجحة (%)</label>
            <input className="inp text-xs" type="number" inputMode="decimal" value={refGiftRate} onChange={(e) => setRefGiftRate(e.target.value)} />

            <label className="text-[10px] text-gray-400 mt-2 block">جملة قسم الدعم (هدية الدعوة)</label>
            <textarea
              className="inp text-xs"
              rows={2}
              placeholder="مثال: تحصل على هدية لكل دعوة ناجحة"
              value={refText}
              onChange={(e) => setRefText(e.target.value)}
            />

            <button onClick={saveSettings} disabled={savingSettings} className="btn btn-gold mt-4">
              {savingSettings ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
            </button>
          </div>
        )}

        {section === 'kyc' && (
          <div className="mt-4">
            {kycs.length === 0 ? (
              <p className="text-center text-gray-500 text-xs py-4">لا توجد طلبات توثيق معلقة</p>
            ) : (
              kycs.map((k) => (
                <div key={k.out_id} className="tx-row">
                  <div className="flex justify-between">
                    <b>طلب توثيق</b>
                    <span className="text-[10px] text-gold">{k.out_phone}</span>
                  </div>
                  <div className="grid2 mt-2">
                    {(['out_front', 'out_back', 'out_selfie'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={async () => {
                          const url = await fileUrl(k[f]);
                          if (url) window.open(url, '_blank');
                        }}
                        className="text-[10px] py-2 rounded-lg font-bold"
                        style={{ background: '#0e1a0e', border: '1px solid var(--border)' }}
                      >
                        عرض {f === 'out_front' ? 'الأمامي' : f === 'out_back' ? 'الخلفي' : 'صورة الوجه مع البطاقة'}
                      </button>
                    ))}
                  </div>
                  <input
                    className="inp mt-2 text-xs"
                    placeholder="سبب الرفض (إجباري عند الرفض، يظهر للعميل)"
                    value={kycNotes[k.out_id] ?? ''}
                    onChange={(e) => setKycNotes((prev) => ({ ...prev, [k.out_id]: e.target.value }))}
                  />
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => decideKyc(k.out_id, true)}
                      disabled={busyId === k.out_id}
                      className="flex-1 py-2 rounded-lg text-xs font-extrabold"
                      style={{ background: 'var(--green)', color: '#fff' }}
                    >
                      قبول وتوثيق
                    </button>
                    <button
                      onClick={() => decideKyc(k.out_id, false)}
                      disabled={busyId === k.out_id}
                      className="flex-1 py-2 rounded-lg text-xs font-extrabold"
                      style={{ background: '#1a0000', border: '1px solid #ef4444', color: '#ef4444' }}
                    >
                      رفض
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {section === 'investments' && (
          <div className="mt-4">
            {invs.length === 0 ? (
              <p className="text-center text-gray-500 text-xs py-4">لا توجد استثمارات</p>
            ) : (
              invs.map((inv) => {
                const edit = invEdits[inv.out_id] ?? { amount: String(inv.out_amount), note: inv.out_admin_note ?? '' };
                return (
                  <div key={inv.out_id} className="tx-row">
                    <div className="flex justify-between items-center">
                      <b>${Number(inv.out_amount).toFixed(2)}</b>
                      <span className="text-[10px] text-gold">{inv.out_phone}</span>
                      {inv.out_status === 'active' ? (
                        <span className="badge">نشط</span>
                      ) : (
                        <span className="text-[10px] text-gray-500">مغلق</span>
                      )}
                    </div>
                    {inv.out_admin_note && (
                      <div className="text-[11px] text-gold mt-1">ملاحظة سابقة: {inv.out_admin_note}</div>
                    )}
                    <div className="grid2 mt-2">
                      <input
                        className="inp text-xs"
                        type="number"
                        placeholder="المبلغ الجديد"
                        value={edit.amount}
                        onChange={(e) => setInvEdits((p) => ({ ...p, [inv.out_id]: { ...edit, amount: e.target.value } }))}
                      />
                      <input
                        className="inp text-xs"
                        placeholder="ملاحظة للعميل"
                        value={edit.note}
                        onChange={(e) => setInvEdits((p) => ({ ...p, [inv.out_id]: { ...edit, note: e.target.value } }))}
                      />
                    </div>
                    <div className="flex gap-2 mt-2">
                      <button
                        onClick={() => saveInv(inv, false)}
                        disabled={busyId === inv.out_id}
                        className="flex-1 py-2 rounded-lg text-xs font-extrabold"
                        style={{ background: '#0e1a0e', border: '1px solid var(--green)', color: '#4caf50' }}
                      >
                        حفظ التعديلات
                      </button>
                      {inv.out_status === 'active' && (
                        <button
                          onClick={() => saveInv(inv, true)}
                          disabled={busyId === inv.out_id}
                          className="flex-1 py-2 rounded-lg text-xs font-extrabold"
                          style={{ background: '#1a0000', border: '1px solid #ef4444', color: '#ef4444' }}
                        >
                          إيقاف وإرجاع المبلغ
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {section === 'users' && (
          <div className="mt-4">
            {users.map((u) => (
              <div key={u.out_user_id} className="tx-row">
                <div className="flex justify-between items-center">
                  <div>
                    <b dir="ltr">{u.out_phone}</b>
                    {u.out_name && <div className="text-[11px] text-gray-400">{u.out_name}</div>}
                    {u.out_email && <div className="text-[10px] text-gray-500" dir="ltr">{u.out_email}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    {u.out_suspended && <span className="text-[10px] font-bold" style={{ color: '#ef4444' }}>موقوف</span>}
                    <span className="text-[10px] text-gray-500" dir="ltr">{u.out_referral}</span>
                  </div>
                </div>
                <div className="flex justify-between mt-1 text-[11px] text-gray-400">
                  <span>USDT: <b style={{ color: '#26A17B' }}>{Number(u.out_usdt ?? 0).toFixed(2)}</b></span>
                  <span>USD: <b style={{ color: '#60a5fa' }}>{Number(u.out_usd ?? 0).toFixed(2)}</b></span>
                  <span>مستثمر: <b className="text-gold">${Number(u.out_invested ?? 0).toFixed(2)}</b></span>
                </div>

                <div className="grid2 mt-2">
                  <input
                    className="inp text-xs"
                    type="number"
                    inputMode="decimal"
                    placeholder="رصيد USDT الجديد"
                    value={balEdits[u.out_user_id]?.usdt ?? ''}
                    onChange={(e) =>
                      setBalEdits((p) => ({
                        ...p,
                        [u.out_user_id]: { ...(p[u.out_user_id] ?? { usdt: '', usd: '' }), usdt: e.target.value },
                      }))
                    }
                  />
                  <input
                    className="inp text-xs"
                    type="number"
                    inputMode="decimal"
                    placeholder="رصيد USD الجديد"
                    value={balEdits[u.out_user_id]?.usd ?? ''}
                    onChange={(e) =>
                      setBalEdits((p) => ({
                        ...p,
                        [u.out_user_id]: { ...(p[u.out_user_id] ?? { usdt: '', usd: '' }), usd: e.target.value },
                      }))
                    }
                  />
                </div>
                <button
                  onClick={() => saveUser(u)}
                  disabled={busyId === u.out_user_id}
                  className="w-full mt-2 py-2 rounded-lg text-[11px] font-extrabold"
                  style={{ background: '#0e1a0e', border: '1px solid var(--gold)', color: 'var(--gold)' }}
                >
                  حفظ تعديل البيانات
                </button>
                <div className="grid2 mt-2">
                  <input
                    className="inp text-xs"
                    placeholder="الاسم الجديد"
                    value={userEdits[u.out_user_id]?.name ?? ''}
                    onChange={(e) =>
                      setUserEdits((p) => ({
                        ...p,
                        [u.out_user_id]: { ...(p[u.out_user_id] ?? { name: '', phone: '', email: '', password: '' }), name: e.target.value },
                      }))
                    }
                  />
                  <input
                    className="inp text-xs"
                    dir="ltr"
                    placeholder="09xxxxxxxx"
                    value={userEdits[u.out_user_id]?.phone ?? ''}
                    onChange={(e) =>
                      setUserEdits((p) => ({
                        ...p,
                        [u.out_user_id]: { ...(p[u.out_user_id] ?? { name: '', phone: '', email: '', password: '' }), phone: e.target.value },
                      }))
                    }
                  />
                  <input
                    className="inp text-xs"
                    dir="ltr"
                    type="email"
                    placeholder="البريد الجديد"
                    value={userEdits[u.out_user_id]?.email ?? ''}
                    onChange={(e) =>
                      setUserEdits((p) => ({
                        ...p,
                        [u.out_user_id]: { ...(p[u.out_user_id] ?? { name: '', phone: '', email: '', password: '' }), email: e.target.value },
                      }))
                    }
                  />
                  <input
                    className="inp text-xs"
                    dir="ltr"
                    type="password"
                    placeholder="كلمة مرور جديدة"
                    value={userEdits[u.out_user_id]?.password ?? ''}
                    onChange={(e) =>
                      setUserEdits((p) => ({
                        ...p,
                        [u.out_user_id]: { ...(p[u.out_user_id] ?? { name: '', phone: '', email: '', password: '' }), password: e.target.value },
                      }))
                    }
                  />
                </div>
                <button
                  onClick={() => setBalance(u)}
                  disabled={busyId === u.out_user_id}
                  className="w-full mt-2 py-2 rounded-lg text-[11px] font-extrabold"
                  style={{ background: '#0e1a0e', border: '1px solid var(--green)', color: '#4caf50' }}
                >
                  حفظ الرصيد الجديد
                </button>
                <div className="flex gap-2 mt-2">
                  <input
                    className="inp text-xs flex-1"
                    placeholder="ملاحظة للعميل"
                    value={userNoteDrafts[u.out_user_id] ?? ''}
                    onChange={(e) => setUserNoteDrafts((p) => ({ ...p, [u.out_user_id]: e.target.value }))}
                  />
                  <button
                    onClick={() => addNote(u.out_user_id)}
                    disabled={busyId === u.out_user_id}
                    className="rounded-lg px-3"
                    style={{ background: 'var(--gold)' }}
                    aria-label="إرسال ملاحظة"
                  >
                    <StickyNote size={15} />
                  </button>
                  <button
                    onClick={() => toggleSuspend(u)}
                    disabled={busyId === u.out_user_id}
                    className="rounded-lg px-3"
                    style={
                      u.out_suspended
                        ? { background: 'var(--green)', color: '#fff' }
                        : { background: '#1a0000', border: '1px solid #ef4444', color: '#ef4444' }
                    }
                    aria-label={u.out_suspended ? 'تشغيل الحساب' : 'إيقاف العميل'}
                  >
                    {u.out_suspended ? <PlayCircle size={15} /> : <Ban size={15} />}
                  </button>
                </div>
              </div>
            ))}

            {notes.length > 0 && (
              <div className="mt-4">
                <b className="text-xs text-gray-400">أحدث الملاحظات المُرسلة</b>
                {notes.slice(0, 10).map((n) => (
                  <div key={n.out_id} className="text-[11px] text-gray-400 mt-1">
                    <span className="text-gold">{n.out_phone}:</span> {n.out_note}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {section === 'logs' && (
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <b className="flex items-center gap-2 text-sm">
                <History size={15} className="text-gold" />
                سجل العمليات ({allLogs.length})
              </b>
              <div className="flex gap-1">
                <button
                  onClick={deleteSelectedLogs}
                  disabled={selectedLogs.size === 0}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1"
                  style={{ background: '#2a1212', color: '#ef4444', opacity: selectedLogs.size === 0 ? 0.5 : 1 }}
                >
                  <Trash2 size={12} />
                  حذف المحدد ({selectedLogs.size})
                </button>
                <button
                  onClick={deleteAllLogs}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1"
                  style={{ background: '#2a1212', color: '#ef4444' }}
                >
                  <Trash2 size={12} />
                  حذف الكل
                </button>
                {(hideAllLogs || deletedLogs.length > 0) && (
                  <button
                    onClick={restoreLogs}
                    className="px-2 py-1 rounded-lg text-[11px] font-bold"
                    style={{ background: '#0e1a0e', color: 'var(--gold)' }}
                  >
                    استعادة
                  </button>
                )}
              </div>
            </div>
            {allLogs.length === 0 ? (
              <p className="text-center text-gray-500 text-sm py-6">لا توجد عمليات في السجل</p>
            ) : (
              allLogs.map((l) => (
                <label key={l.id} className="tx-row flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedLogs.has(l.id)}
                    onChange={() => toggleLog(l.id)}
                    className="mt-1"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-center">
                      <b className="text-[12px] text-gold">{l.type}</b>
                      <span className="text-[10px] text-gray-500" dir="ltr">
                        {new Date(l.date).toLocaleString('ar')}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-400" dir="ltr">{l.phone}</div>
                    <div className="text-[12px] mt-1 break-words">{l.text}</div>
                  </div>
                </label>
              ))
            )}
          </div>
        )}
      </div>

      <div className="card">
        <b className="flex items-center gap-2">
          <Users size={15} className="text-gold" />
          ملخص سريع
        </b>
        <div className="grid2 mt-3">
          <div className="box">
            <div className="text-[11px] text-gray-400 mb-1">عملاء</div>
            <b>{users.length}</b>
          </div>
          <div className="box">
            <div className="text-[11px] text-gray-400 mb-1">طلبات معلقة</div>
            <b className="text-gold">{pending.length}</b>
          </div>
        </div>
      </div>
    </>
  );
}
