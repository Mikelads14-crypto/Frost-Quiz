import React, { useState } from 'react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider, FIREBASE_PROJECT_ID } from '../firebase';
import { ArrowRight, Mail, Lock, User, CheckCircle2, AlertCircle, KeyRound, Sun, Moon, WifiOff, ExternalLink, Zap } from 'lucide-react';
import { FrostLogo } from './FrostLogo';
import { ThemeStylePicker } from './ThemeStylePicker';
import { TOTAL_CONFIG_COUNT } from '../data/quizConfigs';
import { getAppStyleOption } from '../data/appStyles';
import { AppStyle, QuizDocument } from '../types';
import { getAllCachedOfflineQuizzes } from '../utils/offlineQuizSync';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

type AuthMode = 'login' | 'signup' | 'recovery';

interface AuthViewProps {
  onSuccess?: () => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  appStyle?: AppStyle;
  onChangeAppStyle?: (style: AppStyle) => void;
  onOpenOfflineQuiz?: (quiz: QuizDocument) => void;
  onOpenOfflineAi?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  onSuccess,
  darkMode = false,
  onToggleDarkMode,
  appStyle = 'frost',
  onChangeAppStyle,
  onOpenOfflineQuiz,
  onOpenOfflineAi,
}) => {
  const styleLabel = getAppStyleOption(appStyle).label;
  const isOnline = useOnlineStatus();
  const cachedOfflineQuizzes = !isOnline ? getAllCachedOfflineQuizzes() : [];
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [needsEmailProviderSetup, setNeedsEmailProviderSetup] = useState(false);

  const mapAuthError = (err: any) => {
    const code = err?.code || '';
    if (code === 'auth/operation-not-allowed') {
      setNeedsEmailProviderSetup(true);
      return 'Email & Password sign-in is not yet enabled in your Firebase project. You can sign in immediately with Google below, or enable Email/Password in Firebase Console.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Invalid email or password. Double-check your credentials or use Password Recovery.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Try signing in instead.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters long.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Domain "${host}" is not authorized for Google Sign-In yet. Open Firebase Console -> Authentication -> Settings -> Authorized domains (project ${FIREBASE_PROJECT_ID}) and add "${host}".`;
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in popup was closed before completing.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    }
    return err?.message || 'Authentication failed. Please try again.';
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMessage(null);
    setNeedsEmailProviderSetup(false);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onSuccess?.();
    } catch (err: any) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setNeedsEmailProviderSetup(false);

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'recovery') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfoMessage(
          `Password recovery instructions have been sent to ${email.trim()}. Check your inbox and spam folder.`
        );
        return;
      }

      if (mode === 'signup') {
        if (!name.trim()) {
          setError('Please enter your full name.');
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: name.trim() });
        onSuccess?.();
        return;
      }

      await signInWithEmailAndPassword(auth, email.trim(), password);
      onSuccess?.();
    } catch (err: any) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-10 min-h-screen grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Architectural Visual Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-slate-900">
        <img
          src="/src/assets/images/frost_auth_studio_1796893542143.jpg"
          alt="Minimalist sunlit architectural study studio"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-90"
        />
        <div
          className={`absolute inset-0 bg-gradient-to-t ${
            appStyle === 'flames'
              ? 'from-stone-950/92 via-orange-950/50 to-amber-900/25'
              : appStyle === 'christmas'
              ? 'from-emerald-950/92 via-slate-950/48 to-red-950/35'
              : 'from-slate-950/90 via-slate-950/45 to-sky-950/25'
          }`}
        />
        <div className="absolute inset-0 p-12 flex flex-col justify-between text-white">
          <div className="flex items-center">
            <FrostLogo size="lg" badge="Studio" />
          </div>

          <div className="max-w-lg space-y-6">
            <h1 className="text-4xl font-semibold leading-tight tracking-tight text-white">
              Precision assessments, live proctoring, and Frost AI in one studio.
            </h1>
            <p className="text-slate-200/90 text-base leading-relaxed">
              Author exams across 40 interactive question types, fine-tune {TOTAL_CONFIG_COUNT} proctoring and grading controls, monitor examinees live, and analyze results the moment they submit.
            </p>
            <div className="grid grid-cols-3 gap-4 pt-5 border-t border-white/15">
              <div className="p-3.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/15">
                <div className="text-2xl font-semibold font-mono tabular-nums">40</div>
                <div className="text-xs text-slate-200/85 mt-0.5">Question Types</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/15">
                <div className="text-2xl font-semibold font-mono tabular-nums">{TOTAL_CONFIG_COUNT}</div>
                <div className="text-xs text-slate-200/85 mt-0.5">Quiz Configs</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/15">
                <div className="text-2xl font-semibold font-mono tabular-nums">4</div>
                <div className="text-xs text-slate-200/85 mt-0.5">Frost AI Models</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:col-span-6 flex items-center justify-center pt-20 pb-8 px-4 sm:p-12 relative">
        {(onToggleDarkMode || onChangeAppStyle) && (
          <div className="absolute top-3.5 right-3.5 left-3.5 sm:left-auto sm:top-6 sm:right-6 flex items-center justify-end gap-2">
            {onChangeAppStyle && (
              <ThemeStylePicker
                value={appStyle}
                onChange={onChangeAppStyle}
                compact
                className="flex-1 sm:flex-none max-w-[240px]"
              />
            )}
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                title={`Switch to ${darkMode ? 'Light' : 'Dark'} ${styleLabel}`}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] sm:min-h-[42px] text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost rounded-xl hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-sky-600" />}
                <span className="hidden sm:inline">{darkMode ? `Light ${styleLabel}` : `Dark ${styleLabel}`}</span>
              </button>
            )}
          </div>
        )}

        <div className="w-full max-w-md fq-frost rounded-2xl p-5 sm:p-9 space-y-6 sm:space-y-7">
          <div className="flex items-center justify-between lg:hidden">
            <FrostLogo size="sm" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {mode === 'login' && 'Sign in to FrostQuiz'}
              {mode === 'signup' && 'Create your FrostQuiz account'}
              {mode === 'recovery' && 'Reset your password'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {mode === 'login' && 'Any Google or email account can sign in to build quizzes and monitor exams.'}
              {mode === 'signup' && 'Get instant access to the quiz studio, live proctoring, and Frost AI.'}
              {mode === 'recovery' && 'Enter the email address associated with your account to receive a reset link.'}
            </p>
          </div>

          {/* Mode Tabs */}
          {mode !== 'recovery' && (
            <div className="grid grid-cols-2 p-1 fq-frost-soft rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {/* Google Sign-In Button */}
          {mode !== 'recovery' && (
            <div className="space-y-4">
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 px-4 py-2.5 min-h-[44px] bg-white/80 dark:bg-slate-900/75 hover:bg-white dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium border border-slate-200/80 dark:border-slate-700/80 rounded-xl transition-colors disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="px-3 text-xs text-slate-400">or continue with email</span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>
            </div>
          )}

          {/* Feedback Banners */}
          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
              {needsEmailProviderSetup && (
                <div className="pl-6 text-xs text-red-600 dark:text-red-300 space-y-1">
                  <p>
                    To enable Email/Password sign-in, open Firebase Console &rarr; Authentication &rarr; Sign-in method &rarr; enable <strong>Email/Password</strong> for project <span className="font-mono">{FIREBASE_PROJECT_ID}</span>.
                  </p>
                </div>
              )}
            </div>
          )}

          {infoMessage && (
            <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-sm text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* Email Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </div>

            {mode !== 'recovery' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('recovery');
                        setError(null);
                        setInfoMessage(null);
                      }}
                      className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-confirm" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Confirm Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-confirm"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow-sm shadow-sky-600/20 transition-colors disabled:opacity-50"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Recovery Email'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {mode === 'recovery' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfoMessage(null);
              }}
              className="w-full text-center text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Back to Log In
            </button>
          )}

          {!isOnline && (onOpenOfflineAi || (cachedOfflineQuizzes.length > 0 && onOpenOfflineQuiz)) && (
            <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>Offline Mode</span>
              </div>

              {onOpenOfflineAi && (
                <button
                  type="button"
                  onClick={onOpenOfflineAi}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[48px] text-left bg-emerald-50/90 dark:bg-emerald-950/40 hover:bg-emerald-100/90 dark:hover:bg-emerald-950/65 border border-emerald-200/80 dark:border-emerald-800/70 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-emerald-600/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Zap className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        Open Sub Zero 0.5 (First Offline AI)
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        Chat, math, and quiz creator without internet
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                </button>
              )}

              {cachedOfflineQuizzes.length > 0 && onOpenOfflineQuiz && (
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Saved Quizzes
                  </div>
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {cachedOfflineQuizzes.map((qz) => (
                      <button
                        key={qz.id}
                        type="button"
                        onClick={() => onOpenOfflineQuiz(qz)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left fq-frost-soft rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {qz.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {qz.questions.length} questions
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
