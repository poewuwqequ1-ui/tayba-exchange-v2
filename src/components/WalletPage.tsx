import type { AppData } from '@/App';
import { Wallet } from 'lucide-react';

export default function WalletPage({ data }: { data: AppData }) {
  const total = data.wallet.usdt_balance + data.wallet.usd_balance;

  return (
    <div className="card">
      <b className="flex items-center gap-2 mb-4">
        <Wallet size={16} className="text-gold" />
        المحفظة
      </b>

      <div className="grid2">
        <div className="box" style={{ borderColor: '#26A17B' }}>
          <div
            className="w-10 h-10 rounded-xl mx-auto mb-2 flex items-center justify-center font-black text-[10px]"
            style={{ background: '#26A17B' }}
          >
            USDT
          </div>
          <b style={{ color: '#26A17B' }}>{data.wallet.usdt_balance.toFixed(2)}</b>
        </div>
        <div className="box" style={{ borderColor: '#0052FF' }}>
          <div
            className="w-10 h-10 rounded-xl mx-auto mb-2 flex items-center justify-center font-black text-[10px]"
            style={{ background: '#0052FF' }}
          >
            USD
          </div>
          <b style={{ color: '#60a5fa' }}>{data.wallet.usd_balance.toFixed(2)}</b>
        </div>
      </div>

      <div
        className="text-center mt-4 rounded-xl py-3"
        style={{ background: '#001a00', border: '1px solid var(--green)' }}
      >
        <div className="text-xs text-gray-400">الإجمالي</div>
        <b className="text-gold text-xl">${total.toFixed(2)}</b>
      </div>

      {data.profile && (
        <div className="mt-4 text-center">
          <div className="text-[11px] text-gray-400 mb-1">رقمك</div>
          <div className="text-sm font-bold" dir="ltr">
            {data.profile.phone}
          </div>
        </div>
      )}
    </div>
  );
}
