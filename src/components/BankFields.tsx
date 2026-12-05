import { Building2 } from 'lucide-react';

const BANKS = ['بركة بنك', 'بنك سورية الدولية', 'بنك الشام', 'بنك بيمو', 'بنك العربي'];

export interface BankData {
  bank_name: string;
  account_holder: string;
  account_number: string;
}

export function emptyBank(): BankData {
  return { bank_name: BANKS[0], account_holder: '', account_number: '' };
}

export default function BankFields({
  value,
  onChange,
}: {
  value: BankData;
  onChange: (v: BankData) => void;
}) {
  return (
    <div className="mt-3 rounded-xl p-3" style={{ background: '#0a120a', border: '1px solid var(--border)' }}>
      <div className="flex items-center gap-2 text-xs text-gray-300 font-bold mb-2">
        <Building2 size={14} className="text-gold" />
        بيانات التحويل البنكي
      </div>

      <label className="label">اسم البنك *</label>
      <select
        className="inp"
        value={value.bank_name}
        onChange={(e) => onChange({ ...value, bank_name: e.target.value })}
      >
        {BANKS.map((b) => (
          <option key={b} value={b} style={{ background: '#0e1a0e' }}>
            {b}
          </option>
        ))}
      </select>

      <label className="label">اسم صاحب الحساب *</label>
      <input
        className="inp"
        placeholder="الاسم الكامل كما في الحساب"
        value={value.account_holder}
        onChange={(e) => onChange({ ...value, account_holder: e.target.value })}
      />

      <label className="label">رقم الحساب / الآيبان *</label>
      <input
        className="inp"
        dir="ltr"
        placeholder="IBAN أو رقم الحساب"
        value={value.account_number}
        onChange={(e) => onChange({ ...value, account_number: e.target.value })}
      />
    </div>
  );
}
