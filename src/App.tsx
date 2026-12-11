import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Profile, TxRow, Wallet } from '@/lib/types';
import AuthPage from '@/components/AuthPage';
import SwapPage from '@/components/SwapPage';
import WalletPage from '@/components/WalletPage';
import DepositPage from '@/components/DepositPage';
import WithdrawPage from '@/components/WithdrawPage';
import InvestPage from '@/components/InvestPage';
import AccountPage from '@/components/AccountPage';
import SupportPage from '@/components/SupportPage';
import HistoryPage from '@/components/HistoryPage';
import AdminPanel from '@/components/AdminPanel';
import BottomNav from '@/components/BottomNav';
import { LogOut, Megaphone } from 'lucide-react';

export type TabKey = 'swap' | 'wallet' | 'deposit' | 'withdraw' | 'invest' | 'support' | 'history' | 'admin' | 'account';

export interface AppData {
  wallet: Wallet;
  profile: Profile | null;
  transactions: TxRow[];
  status: {
    out_suspended: boolean;
    out_notice: string;
    out_maintenance: boolean;
    out_inv_paused: boolean;
    out_kyc_status: string;
    out_kyc_note: string | null;
    out_admin_note: string | null;
    out_usdt_address: string;
    out_sham_id: string;
    out_swap_fee: number;
    out_withdraw_fee: number;
    out_invest_rate: number;
    out_referral_text: string | null;
    out_referral_gift_rate: number;
  } | null;
}

const BASE_TABS: { key: TabKey; label: string }[] = [
  { key: 'swap', label: 'الرئيسية' },
  { key: 'wallet', label: 'المحفظة' },
  { key: 'deposit', label: 'إيداع' },
  { key: 'withdraw', label: 'سحب' },
  { key: 'invest', label: 'استثمار' },
  { key: 'account', label: 'حسابي' },
  { key: 'support', label: 'دعم' },
  { key: 'history', label: 'سجل' },
];

const ADMIN_TAB: { key: TabKey; label: string } = { key: 'admin', label: 'الإدارة' };

export default function App() {
  const [session, setSession] = useState<{ userId: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>('swap');
  const [data, setData] = useState<AppData | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const load = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      setSession(sessionData.session ? { userId: sessionData.session.user.id } : null);
      setLoading(false);
    };
    load();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s ? { userId: s.user.id } : null);
      if (!s) { setData(null); setIsAdmin(false); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    const loadAll = async () => {
      const [walletRes, profileRes, txRes, adminRes, statusRes] = await Promise.all([
        supabase.from('wallets').select('usdt_balance, usd_balance').maybeSingle(),
        supabase.from('profiles').select('id, phone, referral_code').maybeSingle(),
        supabase.from('transactions').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.rpc('is_current_user_admin'),
        supabase.rpc('get_my_status'),
      ]);
      setData({
        wallet: walletRes.data ?? { usdt_balance: 0, usd_balance: 0 },
        profile: profileRes.data,
        transactions: txRes.data ?? [],
        status: statusRes.data?.[0] ?? null,
      });
      setIsAdmin(adminRes.data === true);
    };
    loadAll();
  }, [session]);

  const refresh = async () => {
    const [walletRes, txRes, statusRes] = await Promise.all([
      supabase.from('wallets').select('usdt_balance, usd_balance').maybeSingle(),
      supabase.from('transactions').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.rpc('get_my_status'),
    ]);
    setData((prev) => prev ? { ...prev, wallet: walletRes.data ?? prev.wallet, transactions: txRes.data ?? prev.transactions, status: statusRes.data?.[0] ?? prev.status } : prev);
  };

  useEffect(() => {
    document.body.classList.toggle('admin-body', isAdmin);
  }, [isAdmin]);

  // منع النسخ بكل التطبيق - مسموح بس للـ 3 أزرار اللي عليهن data-allow-copy
  useEffect(() => {
    const isAllowed = (target: HTMLElement | null) => {
      if (!target) return false;
      // زر النسخ المسموح - بس اللي عليه data-allow-copy
      if (target.closest('[data-allow-copy]')) return true;
      // الكتابة بالحقول مسموحة
      if (target.closest('input, textarea')) return true;
      return false;
    };
    const block = (e: Event) => {
      if (document.body.classList.contains('admin-body')) return;
      const target = e.target as HTMLElement | null;
      if (isAllowed(target)) return;
      e.preventDefault();
    };
    const blockCtx = (e: MouseEvent) => {
      if (document.body.classList.contains('admin-body')) return;
      const target = e.target as HTMLElement | null;
      if (isAllowed(target)) return;
      e.preventDefault();
    };
    const blockKey = (e: KeyboardEvent) => {
      if (document.body.classList.contains('admin-body')) return;
      const target = e.target as HTMLElement | null;
      if (isAllowed(target)) return;
      const isCopyKey = (e.ctrlKey || e.metaKey) && ['c', 'x', 'v', 'a'].includes(e.key.toLowerCase());
      if (isCopyKey) e.preventDefault();
    };
    const blockSelect = (e: Event) => {
      if (document.body.classList.contains('admin-body')) return;
      const target = e.target as HTMLElement | null;
      if (isAllowed(target)) return;
      e.preventDefault();
    };
    document.addEventListener('copy', block);
    document.addEventListener('cut', block);
    document.addEventListener('paste', block);
    document.addEventListener('contextmenu', blockCtx);
    document.addEventListener('keydown', blockKey);
    document.addEventListener('selectstart', blockSelect);
    document.addEventListener('dragstart', blockSelect);
    return () => {
      document.removeEventListener('copy', block);
      document.removeEventListener('cut', block);
      document.removeEventListener('paste', block);
      document.removeEventListener('contextmenu', blockCtx);
      document.removeEventListener('keydown', blockKey);
      document.removeEventListener('selectstart', blockSelect);
      document.removeEventListener('dragstart', blockSelect);
    };
  }, []);

  const handleLogout = async () => {
    if (!window.confirm('هل أنت متأكد من تسجيل الخروج؟')) return;
    await supabase.auth.signOut();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#050705]">
        <div className="w-10 h-10 border-4 border-[#00c853] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session || !data) {
    return <AuthPage />;
  }

  const tabs = isAdmin ? [...BASE_TABS, ADMIN_TAB] : BASE_TABS;

  const renderTab = () => {
    switch (tab) {
      case 'swap': return <SwapPage data={data} onDone={refresh} />;
      case 'wallet': return <WalletPage data={data} />;
      case 'deposit': return <DepositPage data={data} onDone={refresh} />;
      case 'withdraw': return <WithdrawPage data={data} onDone={refresh} />;
      case 'invest': return <InvestPage data={data} onDone={refresh} />;
      case 'account': return <AccountPage data={data} onDone={refresh} />;
      case 'support': return <SupportPage profile={data.profile} data={data} onLogout={handleLogout} />;
      case 'history': return <HistoryPage data={data} />;
      case 'admin': return isAdmin ? <AdminPanel /> : null;
    }
  };

  if (data.status?.out_suspended && !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#050705] px-6">
        <div className="card text-center max-w-sm w-full">
          <b className="text-red-400 text-lg">الحساب موقوف</b>
          <p className="text-gray-400 text-sm mt-3 leading-relaxed">تم إيقاف حسابك من قبل الإدارة. تواصل مع الدعم للاستفسار.</p>
          {data.status.out_admin_note && (<p className="text-gold text-xs mt-3">{data.status.out_admin_note}</p>)}
          <button onClick={handleLogout} className="btn btn-green mt-6">تسجيل خروج</button>
        </div>
      </div>
    );
  }

  if (data.status?.out_maintenance && !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#050705] px-6">
        <div className="card text-center max-w-sm w-full">
          <b className="text-gold text-lg">التطبيق تحت الصيانة</b>
          <p className="text-gray-400 text-sm mt-3 leading-relaxed">نجري بعض التحديثات ويعود التطبيق للعمل قريباً. شكراً لصبرك.</p>
          {data.status.out_notice && (<p className="text-gray-300 text-xs mt-3">{data.status.out_notice}</p>)}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="flex items-center gap-2">
          <div className="logo-mark">T</div>
          <div>
            <div className="text-gold font-bold text-sm">شركة طيبة</div>
            <div className="text-[10px] text-gray-400">USDT ⇄ USD فوري وآمن</div>
          </div>
        </div>
        <button onClick={handleLogout} className="p-2 rounded-lg border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-colors" aria-label="تسجيل خروج">
          <LogOut size={16} />
        </button>
      </header>
      <main className="pb-28 pt-2">
        {data.status?.out_notice && !data.status.out_maintenance && (
          <div className="mx-3 mt-3 rounded-xl px-4 py-3 text-xs font-bold text-gold flex items-center gap-2" style={{ background: '#1a1500', border: '1px solid var(--gold)' }}>
            <Megaphone size={14} className="shrink-0" />
            {data.status.out_notice}
          </div>
        )}
        {renderTab()}
      </main>
      <BottomNav tabs={tabs} active={tab} onChange={setTab} />
    </div>
  );
}
