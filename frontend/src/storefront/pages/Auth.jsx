import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { useAuthStore } from '../../shared/store/authStore';
import { useCartStore } from '../../shared/store/useStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { clearPostLoginRedirect, consumePostLoginAction, getPostLoginRedirect } from '../../shared/utils/postLoginAction';
import { isValidEmail } from '../../shared/utils/helpers';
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

const FootLink = ({ children, to, label, state }) => (
  <p className="mt-8 text-center text-sm text-gray-500">
    {children}{' '}
    <Link to={to} state={state} className="font-medium text-primary-700 hover:text-primary-800">{label}</Link>
  </p>
);

const isMobileNumber = (value) => /^[6-9]\d{9}$/.test(value);

const PhoneInput = ({ onChange, ...rest }) => (
  <Input
    label="Mobile number"
    type="tel"
    inputMode="numeric"
    autoComplete="tel-national"
    // Autofill and paste may include +91 or a leading 0
    onChange={(e) => {
      const digits = e.target.value.replace(/\D/g, '');
      onChange(digits.replace(/^(91(?=\d{10}$)|0+)/, '').slice(0, 10));
    }}
    {...rest}
  />
);

/** Finishes what the customer was doing before login, then sends them back there. */
const useFinishLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  return (message) => {
    const from = location.state?.from?.pathname || getPostLoginRedirect() || '/home';
    const action = consumePostLoginAction();
    if (action?.type === 'cart:add' && action.payload) useCartStore.getState().addItem(action.payload);
    if (action?.type === 'wishlist:add' && action.payload) useWishlistStore.getState().addItem(action.payload);
    toast.success(message);
    clearPostLoginRedirect();
    navigate(from === '/login' || from === '/register' ? '/home' : from, { replace: true });
  };
};

const useResendTimer = () => {
  const [timer, setTimer] = useState(30);
  useEffect(() => {
    if (timer <= 0) return undefined;
    const t = setTimeout(() => setTimer((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [timer]);
  return [timer, setTimer];
};

const ResendCode = ({ timer, onResend }) => (
  <p className="mt-6 text-center text-sm text-gray-500 tabular-nums">
    {timer > 0 ? (
      `Resend code in 0:${String(timer).padStart(2, '0')}`
    ) : (
      <button type="button" onClick={onResend} className="font-medium text-primary-700 hover:text-primary-800">Resend code</button>
    )}
  </p>
);

/** Second step of login and sign-up: the SMS code. API errors are shown by the api interceptor. */
const PhoneCodeStep = ({ details, onBack, onDone }) => {
  const { sendPhoneCode, verifyPhoneCode, isLoading } = useAuthStore();
  const [code, setCode] = useState(Array(6).fill(''));
  const [timer, setTimer] = useResendTimer();

  const submit = async (e) => {
    e.preventDefault();
    const otp = code.join('');
    if (otp.length !== 6) return toast.error('Enter all 6 digits');
    try {
      await verifyPhoneCode(details, otp);
    } catch {
      return undefined;
    }
    return onDone();
  };

  const resend = async () => {
    try {
      await sendPhoneCode(details);
      setCode(Array(6).fill(''));
      setTimer(30);
      toast.success('New code sent');
    } catch {
      // shown by the interceptor
    }
  };

  return (
    <>
      <AuthHeading title="Enter the code" body={<>We sent a 6-digit code by SMS to <span className="text-gray-900 font-medium">+91 {details.phone}</span>.</>} />
      <form onSubmit={submit} className="space-y-6">
        <OtpInput value={code} onChange={setCode} />
        <Button type="submit" size="lg" block loading={isLoading}>Verify</Button>
      </form>
      <ResendCode timer={timer} onResend={resend} />
      <p className="mt-3 text-center text-sm">
        <button type="button" onClick={onBack} className="font-medium text-primary-700 hover:text-primary-800">Change mobile number</button>
      </p>
    </>
  );
};

/* ---------------- Login ---------------- */

export const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { sendPhoneCode, isLoading } = useAuthStore();
  const finishLogin = useFinishLogin();
  const [method, setMethod] = useState(location.state?.method === 'email' ? 'email' : 'phone');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [codeSent, setCodeSent] = useState(false);

  useEffect(() => {
    useAuthStore.setState({ isLoading: false });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!isMobileNumber(phone)) return setError('Enter a valid 10-digit mobile number');
    setError('');
    try {
      await sendPhoneCode({ mode: 'login', phone });
      setCodeSent(true);
    } catch (err) {
      // New number: carry it over to sign-up
      if (err?.response?.status === 404) navigate('/register', { state: { ...location.state, phone } });
    }
    return undefined;
  };

  if (method === 'email') return <EmailLogin onUsePhone={() => setMethod('phone')} />;
  if (codeSent) {
    return <PhoneCodeStep details={{ mode: 'login', phone }} onBack={() => setCodeSent(false)} onDone={() => finishLogin('Logged in')} />;
  }

  return (
    <>
      <AuthHeading title="Log in" body="Enter your mobile number and we’ll text you a code." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <PhoneInput value={phone} onChange={setPhone} error={error} autoFocus />
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Send code</Button>
      </form>
      <p className="mt-5 text-center text-sm">
        <button type="button" onClick={() => setMethod('email')} className="font-medium text-primary-700 hover:text-primary-800">Use email and password instead</button>
      </p>
      <FootLink to="/register" label="Create an account" state={location.state}>New to BigMol?</FootLink>
    </>
  );
};

/** For accounts made before mobile login. */
const EmailLogin = ({ onUsePhone }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoading } = useAuthStore();
  const finishLogin = useFinishLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!isValidEmail(email)) errs.email = 'Enter a valid email';
    if (!password) errs.password = 'Enter your password';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    try {
      await login(email.trim(), password);
    } catch (err) {
      const msg = errorMessage(err, 'Login failed');
      if (/email not verified|verify your email/i.test(msg)) {
        toast('Verify your email to continue');
        navigate('/verification', { state: { email: email.trim().toLowerCase() }, replace: true });
        return;
      }
      toast.error(msg);
      return;
    }
    finishLogin('Logged in');
  };

  return (
    <>
      <AuthHeading title="Log in with email" body="For accounts that already have a password." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <div className="text-right">
          <Link to="/forgot-password" className="text-sm font-medium text-primary-700 hover:text-primary-800">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Log in</Button>
      </form>
      <p className="mt-5 text-center text-sm">
        <button type="button" onClick={onUsePhone} className="font-medium text-primary-700 hover:text-primary-800">Use mobile number instead</button>
      </p>
      <FootLink to="/register" label="Create an account" state={location.state}>New to BigMol?</FootLink>
    </>
  );
};

/* ---------------- Register ---------------- */

export const RegisterPage = () => {
  const location = useLocation();
  const { sendPhoneCode, isLoading } = useAuthStore();
  const finishLogin = useFinishLogin();
  const [f, setF] = useState({ name: '', email: '', phone: location.state?.phone || '' });
  const [errors, setErrors] = useState({});
  const [codeSent, setCodeSent] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const details = { mode: 'register', phone: f.phone, name: f.name.trim(), email: f.email.trim().toLowerCase() };

  useEffect(() => {
    useAuthStore.setState({ isLoading: false });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (details.name.length < 2) errs.name = 'Enter your name';
    if (!isMobileNumber(f.phone)) errs.phone = 'Enter a valid 10-digit mobile number';
    if (!isValidEmail(details.email)) errs.email = 'Enter a valid email';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    try {
      await sendPhoneCode(details);
      setCodeSent(true);
    } catch {
      // shown by the interceptor
    }
  };

  if (codeSent) {
    return <PhoneCodeStep details={details} onBack={() => setCodeSent(false)} onDone={() => finishLogin('Account created')} />;
  }

  return (
    <>
      <AuthHeading title="Create an account" body="We’ll text you a code to confirm your mobile number." />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Input label="Full name" autoComplete="name" maxLength={50} value={f.name} onChange={set('name')} error={errors.name} />
        <PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} error={errors.phone} hint="Riders call this number on delivery" />
        <Input label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={errors.email} hint="For order confirmations" />
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Send code</Button>
      </form>
      <FootLink to="/login" label="Log in" state={location.state}>Already have an account?</FootLink>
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
  const [timer, setTimer] = useResendTimer();
  const email = String(location.state?.email || pendingEmail || params.get('email') || '').trim().toLowerCase();

  useEffect(() => {
    if (!email) navigate('/login', { replace: true });
  }, [email, navigate]);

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
      <ResendCode timer={timer} onResend={resend} />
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
      <FootLink to="/login" label="Log in" state={{ method: 'email' }}>Remembered it?</FootLink>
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
      navigate('/login', { replace: true, state: { method: 'email' } });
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
