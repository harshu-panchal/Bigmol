import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiUser, FiLock, FiShield, FiEye, FiEyeOff, FiLogOut } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useVendorAuthStore } from '../../store/vendorAuthStore';
import {
  getVendorProfile,
  changeVendorPassword,
  requestVendorEmailChange,
  confirmVendorEmailChange,
} from '../../services/vendorService';

// Keep this device signed in with the fresh session the server returns.
const adoptSession = (data, vendorPatch = {}) => {
  if (!data?.accessToken || !data?.refreshToken) return;
  localStorage.setItem('vendor-token', data.accessToken);
  localStorage.setItem('vendor-refresh-token', data.refreshToken);
  useVendorAuthStore.setState((s) => ({
    token: data.accessToken,
    refreshToken: data.refreshToken,
    vendor: s.vendor ? { ...s.vendor, ...vendorPatch } : s.vendor,
  }));
};

const EmailChange = ({ currentEmail, onChanged }) => {
  const [step, setStep] = useState('idle'); // idle | form | code
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => { setStep('idle'); setNewEmail(''); setPassword(''); setOtp(''); };

  const sendCode = async (e) => {
    e?.preventDefault();
    const email = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast.error('Enter a valid email address');
    if (email === currentEmail) return toast.error('That is already your login email');
    if (!password) return toast.error('Enter your password');
    setBusy(true);
    try {
      await requestVendorEmailChange(email, password);
      setStep('code');
      setOtp('');
      toast.success(`Code sent to ${email}`);
    } catch {
      // api.js shows the error
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp)) return toast.error('Enter the 6-digit code');
    setBusy(true);
    try {
      const res = await confirmVendorEmailChange(otp);
      const data = res?.data ?? res;
      adoptSession(data, { email: data.email });
      onChanged(data.email);
      reset();
      toast.success('Login email changed. Other devices were signed out.');
    } catch {
      setOtp('');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'idle') {
    return (
      <div className="flex gap-2">
        <input value={currentEmail} readOnly className={`${inputCls} bg-gray-50 text-gray-600`} />
        <button type="button" onClick={() => setStep('form')} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm hover:bg-gray-50 shrink-0">Change</button>
      </div>
    );
  }

  return (
    <div className="border border-purple-200 bg-purple-50/40 rounded-lg p-4 space-y-3">
      {step === 'form' ? (
        <form onSubmit={sendCode} className="space-y-3">
          <p className="text-sm text-gray-600">We&apos;ll send a 6-digit code to the new address. Your email only changes after you enter it.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="New email address" autoComplete="email" className={inputCls} />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={reset} disabled={busy} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm hover:bg-white">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-purple-600 text-white font-semibold text-sm hover:bg-purple-700 disabled:opacity-60">{busy ? 'Sending…' : 'Send code'}</button>
          </div>
        </form>
      ) : (
        <form onSubmit={confirm} className="space-y-3">
          <p className="text-sm text-gray-600">Enter the code we sent to <strong>{newEmail.trim().toLowerCase()}</strong>. It expires in 10 minutes.</p>
          <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" className={`${inputCls} max-w-[12rem] tracking-[0.3em] text-center`} autoFocus />
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={() => sendCode()} disabled={busy} className="text-sm font-semibold text-purple-700 hover:underline disabled:opacity-50">Send a new code</button>
            <div className="flex gap-2">
              <button type="button" onClick={reset} disabled={busy} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm hover:bg-white">Cancel</button>
              <button type="submit" disabled={busy || otp.length !== 6} className="px-4 py-2 rounded-lg bg-purple-600 text-white font-semibold text-sm hover:bg-purple-700 disabled:opacity-60">{busy ? 'Checking…' : 'Confirm'}</button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};

const inputCls = 'w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500';
const PHONE_RE = /^(\+91)?[6-9]\d{9}$/;
const EMPTY_PW = { currentPassword: '', newPassword: '', confirmPassword: '' };

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const STATUS = {
  approved: ['Active', 'bg-green-100 text-green-800'],
  pending: ['Waiting for approval', 'bg-amber-100 text-amber-800'],
  suspended: ['Suspended', 'bg-red-100 text-red-800'],
  rejected: ['Rejected', 'bg-red-100 text-red-800'],
};

// 0–4 from length and character variety; only a hint, the server enforces the minimum.
const strength = (pw) => {
  if (!pw) return 0;
  let s = pw.length >= 8 ? 1 : 0;
  if (pw.length >= 12) s += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
  if (/\d/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) s += 1;
  return s;
};
const STRENGTH = [['Too short', 'bg-red-500'], ['Weak', 'bg-red-500'], ['Fair', 'bg-amber-500'], ['Good', 'bg-green-500'], ['Strong', 'bg-green-600']];

const Section = ({ icon: Icon, title, children }) => (
  <section className="border border-gray-200 rounded-xl p-4 sm:p-6 space-y-4">
    <h2 className="flex items-center gap-2 text-lg font-bold text-gray-800"><Icon className="text-purple-600" /> {title}</h2>
    {children}
  </section>
);

const PasswordInput = ({ label, value, onChange, autoComplete, show }) => (
  <div>
    <label className="block text-sm font-semibold text-gray-700 mb-2">{label}</label>
    <input type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} className={inputCls} />
  </div>
);

const ProfileSettings = () => {
  const navigate = useNavigate();
  const { vendor: authVendor, updateProfile, logout } = useVendorAuthStore();
  // The login record only has name/email/store; load the full profile.
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '' });
  const [pw, setPw] = useState(EMPTY_PW);
  const [showPw, setShowPw] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    if (!authVendor) return;
    getVendorProfile()
      .then((res) => {
        const v = res?.data ?? res;
        setProfile(v);
        setForm({ name: v.name || '', phone: v.phone || '' });
      })
      .catch(() => toast.error('Could not load your profile'));
  }, [authVendor]);

  const saveProfile = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    const phone = form.phone.replace(/[\s-]/g, '');
    if (name.length < 2) return toast.error('Enter your full name');
    const patch = {};
    if (name !== (profile.name || '')) patch.name = name;
    if (phone !== (profile.phone || '')) {
      if (!PHONE_RE.test(phone)) return toast.error('Enter a valid 10-digit mobile number');
      patch.phone = phone;
    }
    if (!Object.keys(patch).length) return toast('Nothing to save');

    setSavingProfile(true);
    try {
      const result = await updateProfile(patch);
      if (result?.vendor) setProfile(result.vendor);
      toast.success('Profile saved');
    } catch {
      // api.js shows the error
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (!pw.currentPassword) return toast.error('Enter your current password');
    if (pw.newPassword.length < 8) return toast.error('New password must be at least 8 characters');
    if (pw.newPassword === pw.currentPassword) return toast.error('New password must be different from the current one');
    if (pw.newPassword !== pw.confirmPassword) return toast.error('The new passwords do not match');

    setSavingPw(true);
    try {
      const res = await changeVendorPassword(pw.currentPassword, pw.newPassword);
      const data = res?.data ?? res;
      adoptSession(data); // other devices are signed out
      setProfile((p) => ({ ...p, passwordChangedAt: data?.passwordChangedAt || new Date().toISOString() }));
      setPw(EMPTY_PW);
      toast.success('Password changed. Other devices were signed out.');
    } catch {
      // api.js shows the error
    } finally {
      setSavingPw(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/vendor/login');
  };

  if (!profile) {
    return <div className="text-center py-12 text-gray-600">Loading profile…</div>;
  }

  const [statusLabel, statusCls] = STATUS[profile.status] || [profile.status, 'bg-gray-100 text-gray-800'];
  const score = strength(pw.newPassword);

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="lg:hidden">
        <h1 className="text-2xl font-bold text-gray-800 mb-1">Profile</h1>
        <p className="text-sm text-gray-600">Your account details and security.</p>
      </div>

      <Section icon={FiUser} title="Your details">
        <p className="text-sm text-gray-500">Private: only you and the marketplace team see these. Customers see your store details instead.</p>
        <form onSubmit={saveProfile} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Full name</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} autoComplete="name" className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Mobile number</label>
              <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^\d+\s-]/g, '') })} maxLength={15} autoComplete="tel" placeholder="98765 43210" className={inputCls} />
              <p className="text-xs text-gray-500 mt-1">Used by the marketplace and couriers to reach you.</p>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={savingProfile} className="px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-semibold text-sm disabled:opacity-60 w-full sm:w-auto">
              {savingProfile ? 'Saving…' : 'Save details'}
            </button>
          </div>
        </form>
        <div className="pt-4 border-t border-gray-100">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Login email</label>
          <EmailChange currentEmail={profile.email || ''} onChanged={(email) => setProfile((p) => ({ ...p, email }))} />
          <p className="text-xs text-gray-500 mt-1">Used to log in and for order and payout emails.</p>
        </div>
      </Section>

      <Section icon={FiLock} title="Password">
        <p className="text-sm text-gray-500">Last changed: {profile.passwordChangedAt ? fmtDate(profile.passwordChangedAt) : 'not since you joined'}. Changing it signs you out on all other devices.</p>
        <form onSubmit={savePassword} className="space-y-4">
          <input type="text" name="username" autoComplete="username" value={profile.email || ''} readOnly hidden />
          <PasswordInput label="Current password" value={pw.currentPassword} onChange={(v) => setPw({ ...pw, currentPassword: v })} autoComplete="current-password" show={showPw} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <PasswordInput label="New password" value={pw.newPassword} onChange={(v) => setPw({ ...pw, newPassword: v })} autoComplete="new-password" show={showPw} />
              {pw.newPassword && (
                <div className="mt-2">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded ${i <= score ? STRENGTH[score][1] : 'bg-gray-200'}`} />)}
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{STRENGTH[score][0]}. Use 8+ characters; longer with numbers and symbols is better.</p>
                </div>
              )}
            </div>
            <PasswordInput label="Confirm new password" value={pw.confirmPassword} onChange={(v) => setPw({ ...pw, confirmPassword: v })} autoComplete="new-password" show={showPw} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => setShowPw((s) => !s)} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900">
              {showPw ? <FiEyeOff /> : <FiEye />} {showPw ? 'Hide passwords' : 'Show passwords'}
            </button>
            <button type="submit" disabled={savingPw} className="px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-semibold text-sm disabled:opacity-60 w-full sm:w-auto">
              {savingPw ? 'Changing…' : 'Change password'}
            </button>
          </div>
        </form>
      </Section>

      <Section icon={FiShield} title="Account">
        <dl className="grid grid-cols-2 gap-y-2 text-sm max-w-md">
          <dt className="text-gray-500">Status</dt>
          <dd><span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusCls}`}>{statusLabel}</span></dd>
          <dt className="text-gray-500">Email verified</dt>
          <dd className="font-medium text-gray-800">{profile.isVerified ? 'Yes' : 'No'}</dd>
          <dt className="text-gray-500">Seller since</dt>
          <dd className="font-medium text-gray-800">{fmtDate(profile.joinDate || profile.createdAt)}</dd>
        </dl>
        {profile.status === 'suspended' && profile.suspensionReason && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">Reason: {profile.suspensionReason}</p>
        )}
        <div className="pt-4 border-t border-gray-200">
          <button type="button" onClick={handleLogout} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-300 text-red-700 font-semibold text-sm hover:bg-red-50">
            <FiLogOut /> Log out
          </button>
        </div>
      </Section>
    </div>
  );
};

export default ProfileSettings;
