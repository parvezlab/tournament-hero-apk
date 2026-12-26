import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Mail, 
  Lock, 
  User as UserIcon, 
  LogIn, 
  UserPlus, 
  AlertTriangle, 
  CheckCircle2, 
  ChevronRight, 
  Cloud,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updateProfile, 
  sendPasswordResetEmail,
  signInWithPopup,
  type Auth,
  type GoogleAuthProvider
} from 'firebase/auth';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  auth: Auth;
  googleProvider: GoogleAuthProvider;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, auth, googleProvider }) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const translateError = (code: string): string => {
    switch (code) {
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'ভুল ইমেইল অথবা পাসওয়ার্ড। দয়া করে আবার চেষ্টা করুন।';
      case 'auth/email-already-in-use':
        return 'এই ইমেইল দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা হয়েছে।';
      case 'auth/weak-password':
        return 'পাসওয়ার্ডটি অন্তত ৬ অঙ্কের বা তার বেশি হতে হবে।';
      case 'auth/invalid-email':
        return 'দয়া করে একটি সঠিক ইমেইল এড্রেস প্রদান করুন।';
      case 'auth/popup-closed-by-user':
        return 'লগইন উইন্ডোটি বন্ধ করা হয়েছে।';
      case 'auth/too-many-requests':
        return 'অতিরিক্ত ভুলের জন্য অ্যাকাউন্টটি সাময়িকভাবে লক হয়েছে। একটু পর চেষ্টা করুন।';
      default:
        return 'একটি ত্রুটি ঘটেছে। দয়া করে আপনার নেটওয়ার্ক সংযোগ চেক করে আবার চেষ্টা করুন।';
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email || !email.includes('@')) {
      setErrorMsg('দয়া করে একটি সঠিক ইমেইল এড্রেস লিখুন।');
      return;
    }

    if (mode !== 'forgot' && (!password || password.length < 6)) {
      setErrorMsg('পাসওয়ার্ডটি অন্তত ৬ অক্ষরের হতে হবে।');
      return;
    }

    if (mode === 'signup' && !name.trim()) {
      setErrorMsg('দয়া করে আপনার নামটি লিখুন।');
      return;
    }

    setIsLoading(true);

    try {
      if (mode === 'signin') {
        const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
        setSuccessMsg('সফলভাবে লগইন হয়েছে!');
        setTimeout(() => {
          onClose();
        }, 1000);
      } else if (mode === 'signup') {
        const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (userCredential.user) {
          await updateProfile(userCredential.user, {
            displayName: name.trim()
          });
        }
        setSuccessMsg('অ্যাকাউন্ট তৈরি সফল হয়েছে! এখন এটি সিংক করার জন্য তৈরি।');
        setTimeout(() => {
          onClose();
        }, 1500);
      } else if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, email.trim());
        setSuccessMsg('আপনার ইমেইলে পাসওয়ার্ড রিসেট করার লিংক পাঠানো হয়েছে। ইমেইল ইনবক্স চেক করুন!');
        setEmail('');
        setMode('signin');
      }
    } catch (error: any) {
      console.error('Auth error:', error);
      setErrorMsg(translateError(error.code));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isLoading) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setSuccessMsg('গুগল দিয়ে সফলভাবে লগইন হয়েছে!');
      setTimeout(() => {
        onClose();
      }, 1000);
    } catch (error: any) {
      if (error.code !== 'auth/popup-closed-by-user') {
        setErrorMsg(translateError(error.code));
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#0A0A0A]/90 backdrop-blur-md overflow-y-auto no-scrollbar">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="bg-[#151619] w-full max-w-md rounded-2xl border border-[#2A2B2F] shadow-2xl overflow-hidden flex flex-col my-auto max-h-[96vh]"
      >
        {/* Header Banner */}
        <div className="p-5 border-b border-[#2A2B2F] bg-gradient-to-br from-[#1A1B1E] to-[#151619] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#F27D26]/10 rounded-xl flex items-center justify-center text-[#F27D26]">
              {mode === 'signup' ? <UserPlus size={20} /> : <LogIn size={20} />}
            </div>
            <div>
              <h3 className="text-base font-black uppercase tracking-tight text-white leading-none">
                {mode === 'signin' ? 'Sign In / লগইন' : mode === 'signup' ? 'Sign Up / রেজিস্ট্রেশন' : 'Reset Password'}
              </h3>
              <p className="text-[9px] text-[#8E9299] font-mono uppercase tracking-widest mt-1">
                {mode === 'signin' ? 'Access your synced events' : mode === 'signup' ? 'Create local sync profile' : 'recover account'}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="w-8 h-8 rounded-full hover:bg-[#2A2B2F] flex items-center justify-center text-[#8E9299] hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Info Reassurance Block - Explaining that local data is safe */}
        <div className="px-5 pt-4">
          <div className="bg-[#1C1714] border border-[#F27D26]/10 p-3 rounded-xl flex items-start gap-2.5">
            <Cloud size={16} className="text-[#F27D26] shrink-0 mt-0.5" />
            <div>
              <p className="text-[10px] sm:text-[11px] font-bold text-white leading-tight">আপনার বর্তমান ডাটা নিরাপদ</p>
              <p className="text-[9px] sm:text-[10px] text-[#8E9299] leading-relaxed mt-0.5">
                লগইন করার ফলেও আপনার ফোনের বর্তমান টুর্নামেন্ট ও প্লেয়ার ডাটা অক্ষত থাকবে। লগইনের পর <strong>Upload to Cloud</strong> ক্লিক করে ডাটাসমূহ ক্লাউডে যুক্ত করতে পারবেন।
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <motion.div 
              initial={{ opacity: 0, y: -5 }} 
              animate={{ opacity: 1, y: 0 }}
              className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-2 text-red-400"
            >
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-500" />
              <p className="text-[10px] sm:text-xs font-medium leading-normal">{errorMsg}</p>
            </motion.div>
          )}

          {successMsg && (
            <motion.div 
              initial={{ opacity: 0, y: -5 }} 
              animate={{ opacity: 1, y: 0 }}
              className="p-3 bg-green-500/10 border border-green-500/20 rounded-xl flex items-start gap-2 text-green-400"
            >
              <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-green-500" />
              <p className="text-[10px] sm:text-xs font-medium leading-normal">{successMsg}</p>
            </motion.div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {mode === 'signup' && (
              <div className="space-y-1">
                <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299] flex items-center gap-1.5">
                  <UserIcon size={11} className="text-[#F27D26]" /> Your Name / আপনার নাম
                </label>
                <div className="relative">
                  <input 
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Shakib Al Hasan"
                    className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-xs font-semibold text-white focus:border-[#F27D26] focus:outline-none transition-all"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299] flex items-center gap-1.5">
                <Mail size={11} className="text-[#F27D26]" /> Email Address / ইমেইল এড্রেস
              </label>
              <input 
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="example@sport.com"
                className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-xs font-semibold text-white focus:border-[#F27D26] focus:outline-none transition-all"
              />
            </div>

            {mode !== 'forgot' && (
              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299] flex items-center gap-1.5">
                    <Lock size={11} className="text-[#F27D26]" /> Password / পাসওয়ার্ড
                  </label>
                  {mode === 'signin' && (
                    <button 
                      type="button"
                      onClick={() => setMode('forgot')}
                      className="text-[9px] font-bold uppercase tracking-widest text-[#F27D26] hover:underline"
                    >
                      Forgot?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input 
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter min. 6 digits"
                    className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl pl-3 pr-10 py-2 text-xs font-semibold text-white focus:border-[#F27D26] focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E9299] hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
            )}

            <button 
              type="submit"
              disabled={isLoading}
              className="w-full h-10 mt-2 bg-[#F27D26] hover:bg-[#F27D26]/90 disabled:opacity-50 text-white font-bold text-[10px] uppercase tracking-[0.2em] rounded-xl transition-all shadow-lg flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : mode === 'signin' ? (
                <>লগইন করুন <LogIn size={13} /></>
              ) : mode === 'signup' ? (
                <>অ্যাকাউন্ট তৈরি করুন <UserPlus size={13} /></>
              ) : (
                <>রিসেট লিংক পাঠান <Mail size={13} /></>
              )}
            </button>
          </form>

          {/* Toggle Modes */}
          <div className="text-center pt-1.5">
            {mode === 'signin' ? (
              <p className="text-[10px] text-[#8E9299]">
                নতুন ইউজার?{' '}
                <button 
                  onClick={() => { setMode('signup'); setErrorMsg(null); }}
                  className="text-[#F27D26] font-bold hover:underline"
                >
                  নতুন অ্যাকাউন্ট খুলুন (Sign Up)
                </button>
              </p>
            ) : mode === 'signup' ? (
              <p className="text-[10px] text-[#8E9299]">
                ইতিমধ্যে অ্যাকাউন্ট আছে?{' '}
                <button 
                  onClick={() => { setMode('signin'); setErrorMsg(null); }}
                  className="text-[#F27D26] font-bold hover:underline"
                >
                  লগইন করুন (Sign In)
                </button>
              </p>
            ) : (
              <button 
                onClick={() => { setMode('signin'); setErrorMsg(null); }}
                className="text-[10px] text-[#F27D26] font-bold hover:underline"
              >
                টগল করে লগইন স্ক্রিনে ফিরে যান
              </button>
            )}
          </div>

          {/* Divider */}
          <div className="relative flex py-2 items-center">
            <div className="flex-grow border-t border-[#2A2B2F]"></div>
            <span className="flex-shrink mx-3 text-[8px] font-bold text-[#8E9299] uppercase tracking-widest text-center">or / অথবা</span>
            <div className="flex-grow border-t border-[#2A2B2F]"></div>
          </div>

          {/* Google Login Option (Legacy & Alternative) */}
          <button 
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading}
            className="w-full h-10 bg-[#1A1B1E] hover:bg-[#2A2B2F] border border-[#2A2B2F] rounded-xl flex items-center justify-center gap-2.5 transition-all text-white font-semibold text-xs"
          >
            {/* Google Vector Icon */}
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#EA4335"
                d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.12-5.136 4.12a5.95 5.95 0 0 1-5.95-5.95 5.95 5.95 0 0 1 5.95-5.95c1.173 0 2.235.437 3.056 1.144l3.142-3.142C17.905 2.502 15.212 1.5 12.24 1.5c-5.79 0-10.5 4.71-10.5 10.5s4.71 10.5 10.5 10.5c6.03 0 10.02-4.237 10.02-10.187 0-.682-.061-1.193-.136-1.528H12.24Z"
              />
            </svg>
            <span className="text-[10px] font-black uppercase tracking-widest text-[#8E9299] hover:text-white transition-colors">Continue with Google (গুগল দিয়ে লগইন)</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
