import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { useAuthStore } from '../../shared/store/authStore';
import { useCartStore } from '../../shared/store/useStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { clearPostLoginRedirect, consumePostLoginAction, getPostLoginRedirect } from '../../shared/utils/postLoginAction';
import { isValidEmail, isValidPhone } from '../../shared/utils/helpers';
import { AuthHeading } from '../layout/AuthLayout';
import { Button, IconButton, Input, OtpInput } from '../ui';

const errorMessage = (err, fallback) =>
  String(err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback);

const PasswordInput = ({ label = 'Password', ...rest }) => {
  const [show, setShow] = useState(false);
  return (
    <Input
      label={label}
      type={show ? 'text' : 'password'}
      trailing={<IconButton icon={show ? FiEyeOff : FiEye} label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((v) => !v)} />}
      {...rest}
    />
  );
};

const FootLink = ({ children, to, label }) => (
  <p className="mt-8 text-center text-sm text-gray-500">
    {children}{' '}
    <Link to={to} className="font-medium text-primary-700 hover:text-primary-800">{label}</Link>
  </p>
);

/* ---------------- Login ---------------- */

export const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoading } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    useAuthStore.setState({ isLoading: false });
  }, []);

  const from = location.state?.from?.pathname || getPostLoginRedirect() || '/home';

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!isValidEmail(email)) errs.email = 'Enter a valid email';
    if (!password) errs.password = 'Enter your password';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    try {
      await login(email.trim(), password, remember);
      const action = consumePostLoginAction();
      if (action?.type === 'cart:add' && action.payload) useCartStore.getState().addItem(action.payload);
      if (action?.type === 'wishlist:add' && action.payload) useWishlistStore.getState().addItem(action.payload);
      toast.success('Logged in');
      clearPostLoginRedirect();
      navigate(from === '/login' ? '/home' : from, { replace: true });
    } catch (err) {
      const msg = errorMessage(err, 'Login failed');
      if (/email not verified|verify your email/i.test(msg)) {
        toast('Verify your email to continue');
        navigate('/verification', { state: { email: email.trim().toLowerCase() }, replace: true });
        return;
      }
      toast.error(msg);
    }
  };

  return (
    <>
      <AuthHeading title="Log in" body="Use the email you shop with on BigMol." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="w-4 h-4 rounded" />
            Keep me logged in
          </label>
          <Link to="/forgot-password" className="text-sm font-medium text-primary-700 hover:text-primary-800">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Log in</Button>
      </form>
      <FootLink to="/register" label="Create an account">New to BigMol?</FootLink>
    </>
  );
};

/* ---------------- Register ---------------- */

export const RegisterPage = () => {
  const navigate = useNavigate();
  const { register: registerUser, isLoading } = useAuthStore();
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    useAuthStore.setState({ isLoading: false });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!f.firstName.trim()) errs.firstName = 'Required';
    if (!f.lastName.trim()) errs.lastName = 'Required';
    if (!isValidEmail(f.email)) errs.email = 'Enter a valid email';
    if (!isValidPhone(f.phone)) errs.phone = 'Enter a 10-digit mobile number';
    if (f.password.length < 6) errs.password = 'Use at least 6 characters';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    try {
      const email = f.email.trim().toLowerCase();
      await registerUser(`${f.firstName.trim()} ${f.lastName.trim()}`, email, f.password, f.phone.trim());
      toast.success('Account created. Check your email for a code.');
      navigate('/verification', { state: { email } });
    } catch (err) {
      toast.error(errorMessage(err, 'Could not create the account'));
    }
  };

  return (
    <>
      <AuthHeading title="Create an account" body="Takes a minute. We’ll email you a code to confirm it’s you." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 xs:grid-cols-2 gap-3">
          <Input label="First name" autoComplete="given-name" value={f.firstName} onChange={set('firstName')} error={errors.firstName} />
          <Input label="Last name" autoComplete="family-name" value={f.lastName} onChange={set('lastName')} error={errors.lastName} />
        </div>
        <Input label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={errors.email} />
        <Input
          label="Mobile number"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={10}
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })}
          error={errors.phone}
          hint="Riders call this number on delivery"
        />
        <PasswordInput autoComplete="new-password" value={f.password} onChange={set('password')} error={errors.password} hint="At least 6 characters" />
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Create account</Button>
      </form>
      <FootLink to="/login" label="Log in">Already have an account?</FootLink>
    </>
  );
};

/* ---------------- Verification ---------------- */

export const VerificationPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { verifyOTP, resendOTP, pendingEmail, isLoading } = useAuthStore();
  const [code, setCode] = useState(Array(6).fill(''));
  const [timer, setTimer] = useState(30);
  const email = String(location.state?.email || pendingEmail || params.get('email') || '').trim().toLowerCase();

  useEffect(() => {
    if (!email) navigate('/register', { replace: true });
  }, [email, navigate]);

  useEffect(() => {
    if (timer <= 0) return undefined;
    const t = setTimeout(() => setTimer((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [timer]);

  const submit = async (e) => {
    e.preventDefault();
    const otp = code.join('');
    if (otp.length !== 6) return toast.error('Enter all 6 digits');
    try {
      await verifyOTP(email, otp);
      toast.success('Email verified');
      navigate('/home');
    } catch {
      toast.error('That code didn’t work. Check it and try again.');
    }
  };

  const resend = async () => {
    try {
      await resendOTP(email);
      toast.success('New code sent');
      setTimer(30);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not resend the code'));
    }
  };

  return (
    <>
      <AuthHeading title="Check your email" body={<>We sent a 6-digit code to <span className="text-gray-900 font-medium">{email}</span>.</>} />
      <form onSubmit={submit} className="space-y-6">
        <OtpInput value={code} onChange={setCode} />
        <Button type="submit" size="lg" block loading={isLoading}>Verify</Button>
      </form>
      <p className="mt-6 text-center text-sm text-gray-500 tabular-nums">
        {timer > 0 ? (
          `Resend code in 0:${String(timer).padStart(2, '0')}`
        ) : (
          <button type="button" onClick={resend} className="font-medium text-primary-700 hover:text-primary-800">Resend code</button>
        )}
      </p>
    </>
  );
};

/* ---------------- Forgot password ---------------- */

export const ForgotPasswordPage = () => {
  const navigate = useNavigate();
  const { forgotPassword, verifyResetOtp, isLoading } = useAuthStore();
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('request');
  const [code, setCode] = useState(Array(6).fill(''));
  const normalized = email.trim().toLowerCase();

  const request = async (e) => {
    e?.preventDefault();
    if (!isValidEmail(email)) return toast.error('Enter a valid email');
    try {
      await forgotPassword(normalized);
      toast.success('If that email has an account, a code is on its way');
      setStep('verify');
    } catch (err) {
      if (/verify your email|verification otp has been sent/i.test(errorMessage(err, ''))) {
        navigate('/verification', { state: { email: normalized }, replace: true });
      }
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    const otp = code.join('');
    if (otp.length !== 6) return toast.error('Enter all 6 digits');
    try {
      await verifyResetOtp(normalized, otp);
      navigate(`/reset-password?email=${encodeURIComponent(normalized)}`);
    } catch {
      // API interceptor shows the error
    }
  };

  if (step === 'verify') {
    return (
      <>
        <AuthHeading title="Enter the code" body={<>Sent to <span className="text-gray-900 font-medium">{normalized}</span>.</>} />
        <form onSubmit={verify} className="space-y-6">
          <OtpInput value={code} onChange={setCode} />
          <Button type="submit" size="lg" block loading={isLoading}>Continue</Button>
        </form>
        <p className="mt-6 text-center text-sm text-gray-500">
          <button type="button" className="font-medium text-primary-700" onClick={() => setStep('request')}>Use a different email</button>
        </p>
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Reset your password" body="Enter your account email and we’ll send a 6-digit code." />
      <form onSubmit={request} className="space-y-4" noValidate>
        <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Send code</Button>
      </form>
      <FootLink to="/login" label="Log in">Remembered it?</FootLink>
    </>
  );
};

/* ---------------- Reset password ---------------- */

export const ResetPasswordPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { resetPassword, isLoading } = useAuthStore();
  const email = location.state?.email || params.get('email') || '';
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!email) {
      toast.error('Your reset session expired. Start again.');
      navigate('/forgot-password', { replace: true });
      return;
    }
    if (pw.length < 6) return toast.error('Use at least 6 characters');
    if (pw !== confirm) return toast.error('Passwords don’t match');
    try {
      await resetPassword(email, pw, confirm);
      toast.success('Password updated. Log in with the new one.');
      navigate('/login', { replace: true });
    } catch {
      // API interceptor shows the error
    }
  };

  return (
    <>
      <AuthHeading title="Choose a new password" body={email ? `For ${email}` : null} />
      <form onSubmit={submit} className="space-y-4">
        <PasswordInput label="New password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="At least 6 characters" />
        <PasswordInput label="Confirm password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Save password</Button>
      </form>
    </>
  );
};
