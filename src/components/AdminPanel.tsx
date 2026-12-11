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

  const load = async () => {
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
      setInvestRate(String(Math.round((s.data.invest_rate ?? 0.05) * 100
