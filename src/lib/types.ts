export type Asset = 'USDT' | 'USD';

export interface Wallet {
  usdt_balance: number;
  usd_balance: number;
}

export interface TxRow {
  id: string;
  kind: 'swap' | 'deposit' | 'withdraw';
  asset: string;
  to_asset: string | null;
  amount: number;
  fee: number;
  net_amount: number;
  destination: string | null;
  status: string;
  admin_note?: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  phone: string;
  referral_code: string;
}
