import { useEffect, useRef, useState } from 'react';
import type { AppData } from '@/App';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { BadgeCheck, Camera, Upload, KeyRound, XCircle, Clock, UserRound, Phone, Mail, Lock } from 'lucide-react';

const UPLOAD_FIELDS = ['front', 'back', 'selfie'] as const;
type UploadField = (typeof UPLOAD_FIELDS)[number];

const FIELD_LABEL: Record<UploadField, string> = {
  front: 'وجه البطاقة الأمامي',
  back: 'وجه البطاقة الخلفي',
  selfie: 'صورة وجهك وأنت تحمل البطاقة',
};

const MAX_MB = 15;

export default function AccountPage({ data, onDone }: { data: AppData; onDone: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previews, setPreviews] = useState<Partial<Record<UploadField, string>>>({});
  const [resetEmail, setResetEmail] = useState('');
  const [showReset, setShowReset] = useState(false);
  const [busyReset, setBusyReset] = useState(false);
  const inputs = useRef<Record<UploadField, HTMLInputElement | null>>({
    front: null,
    back: null,
    selfie: null,
  });
  const toast = useToast();

  useEffect(() => {
    supabase.auth.getUser().then(({ data: u }) => setEmail(u.user?.email ?? ''));
    supabase
      .from('profiles')
      .select('name')
      .maybeSingle()
      .then(({ data: p }) => setName(p?.name ?? ''));
  }, []);

  const userId = data.profile?.id;
  const kyc = data.status?.out_kyc_status ?? 'none';
  const kycNote = data.status?.out_kyc_note;

  const saveName = async () => {
    setSavingName(true);
    const { error } = await supabase.from('profiles').update({ name: name.trim() });
    setSavingName(false);
    if (error) {
      toast('تعذر حفظ الاسم', 'error');
      return;
    }
    toast('تم حفظ الاسم');
    onDone();
  };

  const onPick = (field: UploadField, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => setPreviews(prev => ({ ...prev, [field]: e.target?.result as string }));
    reader.readAsDataURL(file);
    const dt = new DataTransfer();
    dt.items.add(file);
    if (inputs.current[field]) inputs.current[field]!.files = dt.files;
  };

  const upload = async (field: UploadField, file: File) => {
    if (!userId) return false;
    if (file.size > MAX_MB * 1024 * 1024) {
      toast(`الحد الأقصى لحجم الملف ${MAX_MB} ميجابايت`, 'error');
      return false;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = `${userId}/${field}.${ext}`;
    const { error: upErr } = await supabase.storage.from('kyc').upload(path, file, { upsert: true });
    if (upErr) {
      toast(`تعذر رفع ${FIELD_LABEL[field]}، جرّب مرة أخرى`, 'error');
      return false;
    }
    return path;
  };

  const getExistingPaths = async () => {
    const existing = await supabase
      .from('kyc_submissions')
      .select('id, front_path, back_path, selfie_path')
      .maybeSingle();
    return existing;
  };

  const uploadAll = async () => {
    if (!userId) return;
    const picked: Partial<Record<UploadField, File>> = {};
    for (const field of UPLOAD_FIELDS) {
      const file = inputs.current[field]?.files?.[0];
      if (file) picked[field] = file;
    }
    if (Object.keys(picked).length === 0) {
      toast('اختر الملفات الثلاثة أولاً', 'error');
      return;
    }
    if (Object.keys(picked).length < 3) {
      toast('يجب اختيار الملفات الثلاثة كاملة قبل الرفع', 'error');
      return;
    }
    setUploading(true);
    const paths: Partial<Record<UploadField, string>> = {};
    for (const field of UPLOAD_FIELDS) {
      const path = await upload(field, picked[field]!);
      if (!path) {
        setUploading(false);
        return;
      }
      paths[field] = path;
    }
    const existing = await getExistingPaths();
    const payload = {
      front_path: paths.front,
      back_path: paths.back,
      selfie_path: paths.selfie,
      status: 'pending',
      updated_at: new Date().toISOString(),
    };
    const { error: dbErr } = existing.data
      ? await supabase.from('kyc_submissions').update(payload).eq('id', existing.data.id)
      : await supabase.from('kyc_submissions').insert({ ...payload, user_id: userId });
    setUploading(false);
    if (dbErr) {
      toast('تعذر حفظ الطلب، جرّب مرة أخرى', 'error');
      return;
    }
    for (const field of UPLOAD_FIELDS) {
      if (inputs.current[field]) inputs.current[field]!.value = '';
    }
    setPreviews({});
    toast('تم رفع الملفات وإرسالها للمراجعة');
    onDone();
  };

  const sendReset = async () => {
    if (!resetEmail.trim()) {
      toast('أدخل بريدك الإلكتروني', 'error');
      return;
    }
    setBusyReset(true);
    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim());
    setBusyReset(false);
    if (error) {
      toast('تعذر إرسال الرمز', 'error');
      return;
    }
    toast('أُرسل رمز تعيين كلمة المرور إلى بريدك');
    setShowReset(false);
    setResetEmail('');
  };

  const statusView = () => {
    if (kyc === 'approved') {
      return (
        <div className="flex items-center gap-2 text-sm font-bold mt-2" style={{ color: '#4caf50' }}>
          <BadgeCheck size={18} />
          تم توثيق حسابك بنجاح
        </div>
      );
    }
    if (kyc === 'pending') {
      return (
        <div className="flex items-center gap-2 text-sm font-bold mt-2 text-gold">
          <Clock size={18} />
          طلبك قيد المراجعة من قبل الإدارة
        </div>
      );
    }
    if (kyc === 'rejected') {
      return (
        <div className="mt-2">
          <div className="flex items-center gap-2 text-sm font-bold text-red-400">
            <XCircle size={18} />
            تم رفض الطلب — أعد الرفع
          </div>
          {kycNote && <p className="text-xs text-gray-400 mt-1">{kycNote}</p>}
        </div>
      );
    }
    return null;
  };

  return (
    <>
      <div className="card">
        <b className="flex items-center gap-2">
          <UserRound size={16} className="text-gold" />
          بياناتي
        </b>
        <label className="label">الاسم</label>
        <input className="inp" placeholder="اكتب اسمك" value={name} onChange={(e) => setName(e.target.value)} />
        <button onClick={saveName} disabled={savingName} className="btn btn-green mt-2" style={{ padding: '9px' }}>
          {savingName ? 'جارٍ الحفظ...' : 'حفظ الاسم'}
        </button>
        <label className="label flex items-center gap-1.5">
          <Phone size={12} /> رقم الهاتف
        </label>
        <input className="inp" dir="ltr" value={data.profile?.phone ?? ''} disabled />
        <label className="label flex items-center gap-1.5">
          <Mail size={12} /> البريد الإلكتروني
        </label>
        <input className="inp" dir="ltr" value={email} disabled />
      </div>

      <div className="card">
        <b className="flex items-center gap-2">
          <BadgeCheck size={16} className="text-gold" />
          توثيق الحساب
        </b>
        <p className="text-xs text-gray-400 mt-2 leading-relaxed">
          ارفع صورة بطاقتك الشخصية (الوجه الأمامي والخلفي) وصورة لوجهك وأنت تحمل
          البطاقة. تُعامل ملفاتك بسرية تامة ولا يطّلع عليها إلا الإدارة.
        </p>
        {statusView()}
        {kyc !== 'approved' && kyc !== 'pending' && (
          <div className="mt-4 space-y-3">
            {UPLOAD_FIELDS.map((field) => (
              <div key={field} className="rounded-xl p-3" style={{ background: '#0a120a', border: '1px solid var(--border)' }}>
                <div className="flex items-center gap-2 text-xs font-bold text-gray-300">
                  <Camera size={14} className="text-gold" />
                  {FIELD_LABEL[field]} *
                </div>
                {previews[field] && <img src={previews[field]} alt={FIELD_LABEL[field]} className="mt-2 w-full rounded-lg" style={{ maxHeight: 200, objectFit: 'cover' }} />}
                <input
                  ref={(el) => {
                    inputs.current[field] = el;
                  }}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => onPick(field, e.target.files?.[0])}
                />
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => onPick(field, e.target.files?.[0])}
                  id={`cam-${field}`}
                />
                <div className="flex gap-2 mt-2">
                  <button type="button" className="btn btn-gold flex-1" style={{ padding: '9px', fontSize: 12 }} onClick={() => inputs.current[field]?.click()}>رفع من الملفات</button>
                  <button type="button" className="btn btn-green flex-1" style={{ padding: '9px', fontSize: 12 }} onClick={() => document.getElementById(`cam-${field}`)?.click()}>فتح الكاميرا</button>
                </div>
                <p className="text-[10px] text-gray-500 mt-1 text-center">{previews[field] ? 'تم اختيار الصورة ✓' : 'لم يتم اختيار صورة بعد'}</p>
              </div>
            ))}
            <button onClick={uploadAll} disabled={uploading} className="btn btn-gold w-full mt-2">
              <span className="inline-flex items-center gap-2 justify-center">
                <Upload size={15} />
                {uploading ? 'جارٍ رفع الملفات...' : 'رفع كل الملفات وإرسال الطلب'}
              </span>
            </button>
            <p className="text-[10px] text-gray-500 text-center">اختر الملفات الثلاثة ثم اضغط الزر لرفعها دفعة واحدة</p>
          </div>
        )}
      </div>

      <div className="card">
        <b className="flex items-center gap-2">
          <Lock size={16} className="text-gold" />
          كلمة المرور
        </b>
        <p className="text-xs text-gray-400 mt-2 leading-relaxed">
          يُرسل رمز تعيين كلمة المرور إلى بريدك الإلكتروني المسجّل — التغيير لا
          يتم إلا عبره.
        </p>
        {!showReset ? (
          <button onClick={() => setShowReset(true)} className="btn btn-gold mt-3">
            <span className="inline-flex items-center gap-2 justify-center">
              <KeyRound size={15} />
              إرسال رمز إلى بريدي
            </span>
          </button>
        ) : (
          <div className="mt-3">
            <label className="label">البريد الإلكتروني المسجّل</label>
            <input className="inp" type="email" dir="ltr" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} />
            <button onClick={sendReset} disabled={busyReset} className="btn btn-green mt-3">
              {busyReset ? 'جارٍ الإرسال...' : 'إرسال الرمز'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
