import { Moon, Sun } from 'lucide-react';
import React, { useState } from 'react';
import { isValidPhoneNumber } from '../../packages/shared/src/phone.ts';
import type { UserProfile } from '../../packages/shared/src/types.ts';
import { useWebApp } from '../context/WebAppContext.tsx';
import { webApi } from '../lib/api.ts';

const ICON_PATH = '/src/assets/images/app_icon_emblem_1796557316007.jpg';
const BANNER_PATH = '/src/assets/images/welcome_community_banner_1796557317552.jpg';

export function AuthFlow() {
  const { authView, setAuthView, t, language, setLanguage, isDark, setIsDark, completeAuth } =
    useWebApp();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (authView === 'splash') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0B6E4F] text-white px-6">
        <div className="w-24 h-24 rounded-3xl overflow-hidden shadow-lg bg-emerald-900 flex items-center justify-center mb-6">
          <img
            src={ICON_PATH}
            alt="Isku Xidhka Bulshada"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-center">{t.appName}</h1>
        <p className="text-emerald-100 text-sm mt-2 text-center max-w-sm">{t.tagline}</p>
        <div className="mt-8 w-8 h-8 border-2 border-emerald-200 border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!isValidPhoneNumber(phoneNumber)) {
      setError(t.invalidPhone);
      return;
    }
    setSubmitting(true);
    try {
      const res = await webApi<{
        accessToken: string;
        user: UserProfile;
        verificationRequired?: boolean;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          username: username.trim(),
          fullName: fullName.trim(),
          phoneNumber,
          language,
        }),
      });
      if (res.verificationRequired || !res.accessToken) {
        setNotice(t.verifyEmailNotice);
        return;
      }
      await completeAuth(res.accessToken, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await webApi<{ accessToken: string; user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      await completeAuth(res.accessToken, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const res = await webApi<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setAuthView('welcome')}
          className="flex items-center gap-3 text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          <img
            src={ICON_PATH}
            alt="Isku Xidhka Bulshada"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover"
          />
          <span>{t.appName}</span>
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          {(['so', 'en', 'ar'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => void setLanguage(lang)}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                language === lang
                  ? 'text-[#0B6E4F] dark:text-emerald-400 font-semibold underline underline-offset-4'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'so' ? 'Af-Soomaali' : lang === 'en' ? 'English' : 'العربية'}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsDark(!isDark)}
            aria-label={isDark ? t.lightMode : t.darkMode}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setAuthView(authView === 'login' ? 'register' : 'login');
            }}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0B6E4F] hover:bg-[#074F38] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {authView === 'login' ? t.register : t.login}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-6 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
          <div className="relative h-64 lg:h-full min-h-[280px] bg-emerald-950">
            <img
              src={BANNER_PATH}
              alt="Community courtyard"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex flex-col justify-end p-6 sm:p-8">
              <p className="text-xs font-medium text-emerald-200">
                {t.appName} · Android · iOS · Web
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white mt-2 text-balance">
                {t.welcomeTitle}
              </h2>
              <p className="text-sm text-slate-200 mt-2 max-w-md leading-relaxed">
                {t.welcomeSubtitle}
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex md:hidden items-center gap-3 mb-6">
            {(['so', 'en', 'ar'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => void setLanguage(lang)}
                className={`px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
                  language === lang
                    ? 'bg-[#0B6E4F] text-white border-[#0B6E4F]'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {lang === 'so' ? 'Somali' : lang === 'en' ? 'English' : 'العربية'}
              </button>
            ))}
          </div>

          {authView === 'welcome' ? (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white text-balance">
                  {t.welcomeTitle}
                </h1>
                <p className="text-slate-600 dark:text-slate-300 mt-2 text-sm sm:text-base leading-relaxed">
                  {t.tagline}
                </p>
              </div>

              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-5">
                <p>01. {t.chats} · {t.online} · {t.readReceipts}</p>
                <p>02. {t.newGroup} · {t.voiceMessage} · {t.attachMedia}</p>
                <p>03. {t.voiceCall} · {t.videoCall} · {t.status}</p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAuthView('register')}
                  className="flex-1 min-h-[46px] px-5 py-3 bg-[#0B6E4F] hover:bg-[#074F38] text-white font-semibold rounded-xl transition-colors whitespace-nowrap"
                >
                  {t.getStarted}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthView('login')}
                  className="flex-1 min-h-[46px] px-5 py-3 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold rounded-xl transition-colors whitespace-nowrap"
                >
                  {t.login}
                </button>
              </div>
            </div>
          ) : authView === 'register' ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.register}</h1>
              {error ? (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              ) : null}
              {notice ? (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
                  {notice}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">{t.fullName}</span>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Amina Xasan"
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">{t.username}</span>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="amina_hassan"
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                  />
                </label>
              </div>

              <label className="block text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-medium">{t.phoneNumber} *</span>
                <input
                  required
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+252615000001"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                />
              </label>

              <label className="block text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-medium">{t.email}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="amina@example.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                />
              </label>

              <label className="block text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-medium">{t.password}</span>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] bg-[#0B6E4F] hover:bg-[#074F38] disabled:opacity-60 text-white font-semibold rounded-xl transition-colors"
              >
                {submitting ? t.loading : t.register}
              </button>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.testPhoneAuthNote}
              </p>

              <p className="text-sm text-center text-slate-600 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setAuthView('login');
                  }}
                  className="text-[#0B6E4F] dark:text-emerald-400 font-semibold hover:underline"
                >
                  {t.login}
                </button>
              </p>
            </form>
          ) : authView === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.login}</h1>
              {error ? (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              ) : null}

              <label className="block text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-medium">{t.phoneOrEmail}</span>
                <input
                  required
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="+252615000001"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                />
              </label>

              <label className="block text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-medium">{t.password}</span>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                />
              </label>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setAuthView('forgot');
                  }}
                  className="text-xs font-medium text-[#0B6E4F] dark:text-emerald-400 hover:underline"
                >
                  {t.forgotPassword}
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] bg-[#0B6E4F] hover:bg-[#074F38] disabled:opacity-60 text-white font-semibold rounded-xl transition-colors"
              >
                {submitting ? t.loading : t.login}
              </button>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.testPhoneAuthNote}
              </p>

              <p className="text-sm text-center text-slate-600 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setAuthView('register');
                  }}
                  className="text-[#0B6E4F] dark:text-emerald-400 font-semibold hover:underline"
                >
                  {t.register}
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleForgot} className="space-y-4">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.forgotPassword}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">{t.resetPasswordHint}</p>
              {error ? (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              ) : null}
              {notice ? (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
                  {notice}
                </div>
              ) : null}

              <label className="block text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-medium">{t.email}</span>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] bg-[#0B6E4F] hover:bg-[#074F38] disabled:opacity-60 text-white font-semibold rounded-xl transition-colors"
              >
                {submitting ? t.loading : t.sendResetLink}
              </button>

              <button
                type="button"
                onClick={() => setAuthView('login')}
                className="w-full text-sm font-semibold text-[#0B6E4F] dark:text-emerald-400 hover:underline"
              >
                {t.login}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
