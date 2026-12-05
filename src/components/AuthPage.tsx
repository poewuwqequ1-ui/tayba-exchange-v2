import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';

const PHONE_RE = /^09\d{8}$/;

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'reg'>('login');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [refCode, setRefCode] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const doLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!phone || !email || !pass) {
      toast('يرجى ملء جميع الحقول', 'error');
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password: pass });
    setBusy(false);
    if (error) toast('بيانات الدخول غير صحيحة', 'error');
  };

  const doReg = async (e: FormEvent) => {
    e.preventDefault();
    if (!phone || !email || !pass || !pass2) {
      toast('يرجى ملء جميع الحقول', 'error');
      return;
    }
    if (!PHONE_RE.test(phone)) {
      toast('رقم سوري غير صالح (09xxxxxxxx)', 'error');
      return;
    }
    if (pass !== pass2) {
      toast('كلمة المرور وتأكيدها غير متطابقين', 'error');
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signUp({ email, password: pass });
    if (error) {
      setBusy(false);
      toast(
        error.message.includes('already')
          ? 'البريد مستخدم مسبقاً'
          : 'تعذر إنشاء الحساب، جرّب لاحقاً',
        'error'
      );
      return;
    }
    await supabase
      .from('profiles')
      .insert({ phone })
      .select('id, phone, referral_code')
      .maybeSingle();
    const code = refCode.trim();
    if (code) {
      await supabase.rpc('link_referral', { p_code: code });
    }
    await supabase.auth.signInWithPassword({ email, password: pass });
    setBusy(false);
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-4" style={{ background: 'var(--bg)' }}>
      <div className="text-center mb-6">
        <div className="logo-mark mx-auto" style={{ width: 64, height: 64, fontSize: 30 }}>
          T
        </div>
        <h1 className="text-gold text-2xl font-black mt-4">USDT ⇄ USD</h1>
        <p className="text-gray-400 text-xs mt-1">بإدارة عماد أبوعزام — شركة طيبة</p>
      </div>

      <div className="card">
        <div className="tabs flex gap-1 p-1 rounded-xl" style={{ background: '#0e1a0e' }}>
          {(['login', 'reg'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`flex-1 py-2.5 rounded-lg font-extrabold text-sm transition-all ${
                mode === m ? 'bg-[#00c853] text-white' : 'text-gray-500'
              }`}
            >
              {m === 'login' ? 'دخول' : 'تسجيل'}
            </button>
          ))}
        </div>

        <form onSubmit={mode === 'login' ? doLogin : doReg}>
          <label className="label">رقم سوري *</label>
          <input
            className="inp"
            placeholder="09xxxxxxxx"
            inputMode="numeric"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />

          <label className="label">البريد الإلكتروني *</label>
          <input
            className="inp"
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label className="label">كلمة المرور *</label>
          <input
            className="inp"
            type="password"
            dir="ltr"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />

          {mode === 'reg' && (
            <>
              <label className="label">تأكيد كلمة المرور *</label>
              <input
                className="inp"
                type="password"
                dir="ltr"
                value={pass2}
                onChange={(e) => setPass2(e.target.value)}
              />
              <label className="label">رمز الإحالة (اختياري)</label>
              <input
                className="inp"
                dir="ltr"
                placeholder="رمز صديقك"
                value={refCode}
                onChange={(e) => setRefCode(e.target.value)}
              />
            </>
          )}

          <button
            type="submit"
            disabled={busy}
            className={`btn mt-5 ${mode === 'login' ? 'btn-green' : 'btn-gold'}`}
          >
            {busy ? 'جارٍ...' : mode === 'login' ? 'دخول' : 'إنشاء حساب'}
          </button>
        </form>
      </div>
    </div>
  );
}
