import type { AppData } from '@/App';
import type { Profile } from '@/lib/types';
import { Send, MessageCircle, Copy, Gift } from 'lucide-react';

export default function SupportPage({
  profile,
  data,
  onLogout,
}: {
  profile: Profile | null;
  data: AppData;
  onLogout: () => void;
}) {
  const copyRef = async () => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.referral_code);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="card">
      <b>الدعم والتواصل</b>
      <p className="text-xs text-gray-400 mt-2 leading-relaxed">
        فريق الدعم متاح على مدار الساعة للرد على استفساراتك حول التبديل والإيداع والسحب.
      </p>

      <div className="mt-4 space-y-3">
        <a
          href="https://wa.me/905368506542"
          target="_blank"
          rel="noreferrer"
          className="block"
        >
          <button
            className="btn"
            style={{ background: '#25D366', color: '#fff' }}
          >
            <span className="inline-flex items-center gap-2 justify-center">
              <MessageCircle size={18} />
              تواصل واتساب
            </span>
          </button>
        </a>
        <a
          href="https://t.me/WealthManagementok"
          target="_blank"
          rel="noreferrer"
          className="block"
        >
          <button
            className="btn"
            style={{ background: '#0088cc', color: '#fff' }}
          >
            <span className="inline-flex items-center gap-2 justify-center">
              <Send size={18} />
              تواصل تيليجرام
            </span>
          </button>
        </a>
      </div>

      {profile && (
        <div className="mt-4 rounded-xl p-3" style={{ background: '#1a1500', border: '1px solid var(--gold)' }}>
          <div className="flex items-center gap-2 text-gold font-bold text-sm">
            <Gift size={16} />
            {data.status?.out_referral_text || 'تحصل على هدية لكل دعوة ناجحة'}
          </div>
          <div className="text-[11px] text-gray-300 mt-1">
            نسبة الهدية: <b className="text-gold">{Math.round((data.status?.out_referral_gift_rate ?? 0) * 100)}%</b> من أول إيداع لكل صديق تدعوه
          </div>
        </div>
      )}

      {profile && (
        <div className="mt-4">
          <div className="text-[11px] text-gray-400 mb-1">رمز الإحالة الخاص بك (للمشاركة)</div>
          <div className="flex gap-2 items-center" dir="ltr">
            <div className="addr copyable">{profile.referral_code}</div>
            <button
              data-allow-copy
              onClick={copyRef}
              className="rounded-lg p-2.5"
              style={{ background: 'var(--green)' }}
              aria-label="نسخ الرمز"
            >
              <Copy size={16} color="#fff" />
            </button>
          </div>
        </div>
      )}

      <button
        onClick={onLogout}
        className="w-full mt-8 py-3 rounded-xl font-extrabold text-sm transition-colors hover:bg-red-500/20"
        style={{
          border: '1px solid #ef4444',
          background: '#1a0000',
          color: '#ef4444',
        }}
      >
        تسجيل خروج
      </button>
    </div>
  );
}
