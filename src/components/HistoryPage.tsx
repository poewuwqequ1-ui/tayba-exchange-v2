import type { AppData } from '@/App';

const KIND_LABEL: Record<string, string> = {
  swap: 'تبديل',
  deposit: 'إيداع',
  withdraw: 'سحب',
  invest: 'استثمار',
  profit: 'ربح استثمار',
  adjust: 'تعديل إداري',
  referral_gift: 'هدية دعوة',
};

const STATUS_BADGE: Record<string, { label: string; bg: string; color: string; border: string }> = {
  completed: { label: 'مكتملة', bg: '#002a00', color: '#4caf50', border: 'var(--green)' },
  rejected: { label: 'مرفوضة', bg: '#1a0000', color: '#ef4444', border: '#ef4444' },
  pending: { label: 'قيد المراجعة', bg: '#2a2500', color: 'var(--gold)', border: 'var(--gold)' },
};

function dateLabel(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('ar', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HistoryPage({ data }: { data: AppData }) {
  const txs = data.transactions;

  return (
    <div className="card">
      <b>سجل العمليات</b>

      {txs.length === 0 ? (
        <p className="text-center text-gray-500 text-sm py-8">لا توجد عمليات بعد</p>
      ) : (
        <div className="mt-3">
          {txs.map((tx) => (
            <div key={tx.id} className="tx-row">
              <div className="flex justify-between items-center">
                <b>
                  {KIND_LABEL[tx.kind] ?? tx.kind}
                  {tx.to_asset ? ` ${tx.asset} → ${tx.to_asset}` : ` ${tx.asset}`}
                </b>
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full"
                  style={{
                    background: (STATUS_BADGE[tx.status] ?? STATUS_BADGE.pending).bg,
                    color: (STATUS_BADGE[tx.status] ?? STATUS_BADGE.pending).color,
                    border: `1px solid ${(STATUS_BADGE[tx.status] ?? STATUS_BADGE.pending).border}`,
                  }}
                >
                  {(STATUS_BADGE[tx.status] ?? STATUS_BADGE.pending).label}
                </span>
              </div>
              <div className="flex justify-between mt-1 text-gray-400">
                <span>
                  المبلغ: <b className="text-white">{Number(tx.amount).toFixed(2)} {tx.asset}</b>
                </span>
                <span>
                  الصافي: <b className="text-gold">{Number(tx.net_amount).toFixed(2)}</b>
                </span>
              </div>
              {tx.destination && (
                <div className="text-gray-500 text-[10px] mt-1 truncate" dir="ltr">
                  {tx.destination}
                </div>
              )}
              {tx.status === 'rejected' && tx.admin_note && (
                <div
                  className="mt-2 rounded-lg p-2 text-[11px]"
                  style={{ background: '#1a0000', border: '1px solid #ef4444', color: '#fca5a5' }}
                >
                  سبب الرفض: {tx.admin_note}
                </div>
              )}
              <div className="text-gray-500 text-[10px] mt-1">{dateLabel(tx.created_at)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
