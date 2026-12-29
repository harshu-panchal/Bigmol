import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../shared/store/authStore';
import { useCartStore } from '../../shared/store/useStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { clearPostLoginRedirect, consumePostLoginAction, getPostLoginRedirect } from '../../shared/utils/postLoginAction';
import { AuthHeading } from '../layout/AuthLayout';
import { Button, Input, OtpInput } from '../ui';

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
    const stateFrom = location.state?.from;
    const rawFrom = stateFrom?.pathname
      ? `${stateFrom.pathname}${stateFrom.search || ''}${stateFrom.hash || ''}`
      : getPostLoginRedirect();
    const from = /^\/(?!\/)/.test(String(rawFrom || '')) ? rawFrom : '/';
    const action = consumePostLoginAction();
    if (action?.type === 'cart:add' && action.payload) useCartStore.getState().addItem(action.payload);
    if (action?.type === 'wishlist:add' && action.payload) useWishlistStore.getState().addItem(action.payload);
    toast.success(message);
    clearPostLoginRedirect();
    const fromPath = from.split(/[?#]/)[0];
    navigate(fromPath === '/login' || fromPath === '/register' ? '/' : from, { replace: true });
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
      <FootLink to="/register" label="Create an account" state={location.state}>New to BigMol?</FootLink>
    </>
  );
};

/* ---------------- Register ---------------- */

export const RegisterPage = () => {
  const location = useLocation();
  const { sendPhoneCode, isLoading } = useAuthStore();
  const finishLogin = useFinishLogin();
  const [f, setF] = useState({ name: '', phone: location.state?.phone || '' });
  const [errors, setErrors] = useState({});
  const [codeSent, setCodeSent] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const details = { mode: 'register', phone: f.phone, name: f.name.trim() };

  useEffect(() => {
    useAuthStore.setState({ isLoading: false });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (details.name.length < 2) errs.name = 'Enter your name';
    if (!isMobileNumber(f.phone)) errs.phone = 'Enter a valid 10-digit mobile number';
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
        <Button type="submit" size="lg" block loading={isLoading} className="!mt-6">Send code</Button>
      </form>
      <FootLink to="/login" label="Log in" state={location.state}>Already have an account?</FootLink>
    </>
  );
};
