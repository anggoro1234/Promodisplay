import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { STORE_LOGO_PATH } from '../types/promo';
import {
  AdminAuthStatus,
  loginAdminPasscode,
  setupAdminPasscode,
} from '../utils/cloudSync';

interface AdminAuthGateProps {
  storeTitle: string;
  authStatus: AdminAuthStatus;
  onAuthenticated: () => void;
  onNavigateStore: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  storeTitle,
  authStatus,
  onAuthenticated,
  onNavigateStore,
}) => {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSetup = authStatus.needsSetup;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isSetup) {
      if (passcode.trim().length < 4) {
        setErrorMsg('PIN / Password Admin minimal 4 karakter.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setErrorMsg('Konfirmasi PIN / Password tidak cocok.');
        return;
      }
    } else if (!passcode.trim()) {
      setErrorMsg('Masukkan PIN / Password Admin.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        await setupAdminPasscode(passcode);
      } else {
        await loginAdminPasscode(passcode);
      }
      setPasscode('');
      setConfirmPasscode('');
      onAuthenticated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke Panel Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 relative z-10">
      <div className="w-full max-w-md bg-white/95 backdrop-blur-md border border-[#D4E2D6] rounded-2xl shadow-lg overflow-hidden">
        <div className="px-6 pt-7 pb-5 border-b border-[#E5EEE6] text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#EEF5EF] text-[#0B4A1E] mb-3">
            {isSetup ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <div className="flex items-center justify-center mb-2">
            <img
              src={STORE_LOGO_PATH}
              alt={storeTitle || 'Amanmart'}
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain mix-blend-multiply"
            />
          </div>
          <h1 className="font-display text-xl font-bold text-[#0E2414]">
            {isSetup ? 'Setup PIN Panel Admin' : 'Login Panel Admin'}
          </h1>
          <p className="text-xs text-[#4A6852] mt-1.5 leading-relaxed">
            {isSetup
              ? 'Buat PIN atau Password Admin untuk melindungi pengelolaan database promo, upload video, dan pengaturan toko.'
              : 'Masukkan PIN / Password Admin untuk mengelola database promo, media, dan pengaturan display toko.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!authStatus.storageConfigured && (
            <div className="px-3.5 py-3 rounded-lg bg-[#FFFBEB] border border-[#FCD34D] text-xs text-[#92400E] space-y-1.5">
              <p className="font-semibold text-[#78350F]">
                Storage Vercel belum terhubung ke project ini
              </p>
              <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                <li>
                  Buka <strong>Vercel Dashboard</strong> &rarr; pilih project ini &rarr; tab{' '}
                  <strong>Storage</strong>.
                </li>
                <li>
                  Buat atau hubungkan <strong>Blob</strong> (Public) &amp;{' '}
                  <strong>Upstash Redis</strong> ke project ini (centang Production).
                </li>
                <li>
                  Masuk tab <strong>Deployments</strong> &rarr; klik{' '}
                  <strong>Redeploy</strong>, lalu refresh halaman ini.
                </li>
              </ol>
            </div>
          )}

          <div>
            <label
              htmlFor="admin-passcode"
              className="block text-xs font-semibold text-[#2A4732] mb-1.5"
            >
              {isSetup ? 'Buat PIN / Password Admin Baru' : 'PIN / Password Admin'}
            </label>
            <div className="relative">
              <input
                id="admin-passcode"
                type={showPasscode ? 'text' : 'password'}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                autoFocus
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={isSetup ? 'Minimal 4 karakter (contoh: 123456)' : 'Masukkan PIN Admin'}
                className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-[#C7D8C9] rounded-lg focus:outline-none focus:border-[#0B4A1E]"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                aria-label={showPasscode ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4A6852] hover:text-[#0B4A1E] cursor-pointer"
              >
                {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isSetup && (
            <div>
              <label
                htmlFor="admin-passcode-confirm"
                className="block text-xs font-semibold text-[#2A4732] mb-1.5"
              >
                Konfirmasi PIN / Password
              </label>
              <input
                id="admin-passcode-confirm"
                type={showPasscode ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Ketik ulang PIN / Password"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#C7D8C9] rounded-lg focus:outline-none focus:border-[#0B4A1E]"
              />
            </div>
          )}

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#991B1B]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 min-h-[42px] text-sm font-semibold text-white bg-[#0B4A1E] hover:bg-[#083816] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            {submitting
              ? 'Memverifikasi...'
              : isSetup
              ? 'Simpan PIN & Masuk Dashboard'
              : 'Masuk ke Panel Admin'}
          </button>

          <button
            type="button"
            onClick={onNavigateStore}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-[#35533E] hover:text-[#0B4A1E] hover:bg-[#F3F8F3] rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Layar Toko</span>
          </button>
        </form>
      </div>
    </div>
  );
};
