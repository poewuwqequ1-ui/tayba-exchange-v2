import type { TabKey } from '@/App';
import { Home, Wallet, PiggyBank, Send, TrendingUp, Users, ScrollText, ShieldCheck, UserRound } from 'lucide-react';

const ICONS: Record<TabKey, typeof Home> = {
  swap: Home,
  wallet: Wallet,
  deposit: PiggyBank,
  withdraw: Send,
  invest: TrendingUp,
  account: UserRound,
  support: Users,
  history: ScrollText,
  admin: ShieldCheck,
};

export default function BottomNav({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: TabKey; label: string }[];
  active: TabKey;
  onChange: (t: TabKey) => void;
}) {
  return (
    <nav
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full z-30 flex"
      style={{
        maxWidth: 430,
        background: '#0c150c',
        borderTop: '1px solid var(--border)',
        padding: 4,
      }}
    >
      {tabs.map(({ key, label }) => {
        const Icon = ICONS[key];
        const isActive = active === key;
        return (
          <button
            key={key}
            onClick={() => onChange(key)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2 rounded-lg font-bold text-[10px] transition-all ${
              isActive ? 'bg-[#00c853] text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Icon size={17} />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
