import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { FiArrowLeft, FiMail, FiRefreshCw } from "react-icons/fi";
import toast from "react-hot-toast";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import { appLogo } from "../../../data/logos";
import AbstractWaveBg from "../../../shared/components/Auth/AbstractWaveBg";

const OTP_LENGTH = 6;

const VendorForgotPassword = () => {
  const navigate = useNavigate();
  const { forgotPassword, resetPassword, isLoading } = useVendorAuthStore();
  const [email, setEmail] = useState("");
  const [step, setStep] = useState("request");
  const [codes, setCodes] = useState(Array(OTP_LENGTH).fill(""));
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const inputRefs = useRef([]);

  useEffect(() => {
    if (step === "verify" && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
  }, [step]);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error("Please enter your email");
      return;
    }

    try {
      await forgotPassword(email.trim().toLowerCase());
      toast.success("If the account exists, a code was sent by SMS");
      setCodes(Array(OTP_LENGTH).fill(""));
      setStep("verify");
    } catch {
      // Global api interceptor shows toast
    }
  };

  const handleCodeChange = (index, value) => {
    if (value.length > 1 || (value && !/^\d$/.test(value))) return;
    const next = [...codes];
    next[index] = value;
    setCodes(next);
    if (value && index < OTP_LENGTH - 1) inputRefs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !codes[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").trim();
    if (!/^\d{6}$/.test(pasted)) return;
    setCodes(pasted.split(""));
    inputRefs.current[OTP_LENGTH - 1]?.focus();
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    const otp = codes.join("");
    if (otp.length !== OTP_LENGTH) {
      toast.error("Please enter the full 6-digit OTP");
      return;
    }

    if (password.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    try {
      await resetPassword(email.trim().toLowerCase(), otp, password, confirmPassword);
      toast.success("Password reset. Please log in.");
      navigate("/vendor/login", { replace: true });
    } catch {
      // Global api interceptor shows toast
    }
  };

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#FAFAF8] flex flex-col justify-center items-center p-4 sm:p-6 font-sans text-slate-800">
      <AbstractWaveBg variant="vendor" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-md"
      >
        {/* Brand Header */}
        <div className="text-center mb-6">
          <Link to="/home" className="inline-flex items-center gap-2 mb-3">
            {appLogo?.src ? (
              <img src={appLogo.src} alt="BigMol" className="h-9 w-auto object-contain mx-auto" />
            ) : (
              <span className="text-2xl font-black tracking-tight text-slate-900">
                Big<span className="text-emerald-600">Mol</span>
              </span>
            )}
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              Seller
            </span>
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {step === "request" ? "Forgot Password" : "Set a New Password"}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {step === "request"
              ? "Enter your email and we'll send a code by SMS to your registered mobile number"
              : `Enter the code sent by SMS to the mobile number registered for ${email}`}
          </p>
        </div>

        {/* Card */}
        <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-emerald-100/90 shadow-[0_14px_40px_-16px_rgba(16,87,62,0.16)] p-6 sm:p-8">
          {step === "request" ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Store Email Address
                </label>
                <div className="relative">
                  <FiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seller@example.com"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 transition-all"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm shadow-sm transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed mt-2"
              >
                {isLoading ? "Sending OTP..." : "Send Verification Code"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-5">
              <div className="flex justify-center gap-2">
                {codes.map((code, index) => (
                  <input
                    key={index}
                    ref={(el) => (inputRefs.current[index] = el)}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={code}
                    onChange={(e) => handleCodeChange(index, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(index, e)}
                    onPaste={index === 0 ? handlePaste : undefined}
                    className="w-11 h-12 text-center text-lg font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 text-slate-900 transition-all"
                  />
                ))}
              </div>

              {[
                ["New password", password, setPassword],
                ["Confirm new password", confirmPassword, setConfirmPassword],
              ].map(([label, value, setValue]) => (
                <input
                  key={label}
                  type="password"
                  autoComplete="new-password"
                  aria-label={label}
                  placeholder={label}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 transition-all"
                  required
                />
              ))}

              <div className="flex items-center justify-between text-xs text-slate-500">
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={isLoading}
                  className="text-emerald-600 hover:text-emerald-700 font-semibold inline-flex items-center gap-1"
                >
                  <FiRefreshCw className={isLoading ? "animate-spin" : ""} />
                  Resend Code
                </button>
                <button
                  type="button"
                  onClick={() => setStep("request")}
                  className="hover:text-slate-800"
                >
                  Change Email
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading || codes.some((c) => !c)}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm shadow-sm transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isLoading ? "Saving..." : "Save Password"}
              </button>
            </form>
          )}

          <div className="mt-5 pt-4 border-t border-slate-100 text-center">
            <Link
              to="/vendor/login"
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors"
            >
              <FiArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default VendorForgotPassword;
