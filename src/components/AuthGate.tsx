import React, { useState } from 'react';
import { Sun, Moon, MailCheck, ShieldCheck, Globe, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { NexoraLang, t } from '../lib/i18n';

interface AuthGateProps {
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function AuthGate({ darkMode, onToggleTheme }: AuthGateProps) {
  const {
    firebaseUser,
    language,
    setLanguage,
    signInGoogle,
    signInEmail,
    registerEmail,
    sendRecoveryEmail,
    resendVerification,
    reloadProfile,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      await signInGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha na autenticação Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInEmail(email, password);
      } else if (mode === 'register') {
        if (displayName.trim().length < 2) {
          throw new Error('Indique um nome completo válido.');
        }
        if (password.length < 6) {
          throw new Error('A palavra-passe deve ter pelo menos 6 caracteres.');
        }
        await registerEmail(email, password, displayName, phone);
        setInfoMsg('Conta criada. Enviámos um link de verificação para o seu email.');
      } else {
        await sendRecoveryEmail(email);
        setInfoMsg('Email de recuperação enviado. Verifique a sua caixa de entrada.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de autenticação.';
      if (msg.includes('operation-not-allowed')) {
        setErrorMsg('Login por Email/Password requer ativação no Firebase Console. Utilize "Entrar com Google" para acesso imediato.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#06080D] p-6">
        <div className="max-w-md w-full nexora-surface rounded-2xl p-8">
          <div className="w-12 h-12 rounded-xl bg-[#0066FF]/10 text-[#0066FF] flex items-center justify-center mb-5">
            <MailCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
            Verificação de Email Obrigatória
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">
            Para proteger a sua conta NEXORA (<span className="font-medium">{firebaseUser.email}</span>), confirme o link de verificação enviado para o seu email antes de continuar.
          </p>
          {infoMsg && (
            <div className="mb-4 p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-200">
              {infoMsg}
            </div>
          )}
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={async () => {
                setBusy(true);
                await reloadProfile();
                setBusy(false);
              }}
              disabled={busy}
              className="nexora-btn-primary w-full py-2.5 px-4 text-sm"
            >
              Já verifiquei o meu email
            </button>
            <button
              type="button"
              onClick={async () => {
                await resendVerification();
                setInfoMsg('Novo email de verificação enviado.');
              }}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-[#0066FF] transition-colors cursor-pointer"
            >
              Reenviar email de verificação
            </button>
            <button
              type="button"
              onClick={logout}
              className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              {t(language, 'signOut')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#06080D] text-slate-950 dark:text-slate-50 flex flex-col">
      <header className="h-16 px-6 lg:px-10 border-b nexora-glass sticky top-0 z-30 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/assets/aistudio/image_bf148767.png"
            alt="Logo NEXORA"
            className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-[0_4px_14px_rgba(0,102,255,0.3)]"
          />
          <span className="text-xl font-extrabold tracking-tight font-display text-slate-950 dark:text-white whitespace-nowrap">
            NEXORA
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 px-2.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            <Globe className="w-4 h-4 text-[#0066FF]" />
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as NexoraLang)}
              className="bg-transparent font-medium focus:outline-none cursor-pointer"
            >
              <option value="pt" className="bg-white dark:bg-[#0D111A]">Português</option>
              <option value="en" className="bg-white dark:bg-[#0D111A]">English</option>
              <option value="es" className="bg-white dark:bg-[#0D111A]">Español</option>
              <option value="fr" className="bg-white dark:bg-[#0D111A]">Français</option>
            </select>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-[#0066FF] transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 grid lg:grid-cols-12 items-stretch">
        <section className="lg:col-span-7 relative overflow-hidden bg-[#06080D] text-white flex flex-col justify-end p-8 lg:p-14 min-h-[340px]">
          <img
            src="/src/assets/images/nexora_hero_banner_1796464865633.jpg"
            alt="NEXORA Global Technology Atrium"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06080D] via-[#06080D]/60 to-transparent" />
          <div className="relative z-10 max-w-2xl">
            <p className="text-xs font-mono tracking-widest text-[#3B82F6] mb-3">
              ONE WORLD. ONE PLATFORM.
            </p>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight mb-4 [text-wrap:balance]">
              Comunicação, vídeo, comércio e inteligência numa única infraestrutura.
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Mensagens em tempo real, chamadas WebRTC, publicações, transmissões ao vivo, marketplace internacional e assistente Gemini integrados.
            </p>
          </div>
        </section>

        <section className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white dark:bg-[#06080D]">
          <div className="w-full max-w-md space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                {mode === 'login' ? 'Aceder à sua conta' : mode === 'register' ? 'Criar conta NEXORA' : 'Recuperar acesso'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Autenticação verificada com proteção de sessão em tempo real.
              </p>
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={busy}
              className="nexora-btn-primary w-full py-3 px-4 text-sm flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t(language, 'signInGoogle')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="shrink mx-3 text-xs text-slate-400">ou email e palavra-passe</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-200">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Nome completo
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex: Sofia Mendes"
                      className="nexora-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Telefone (opcional)
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+351 910 000 000"
                      className="nexora-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@empresa.com"
                  className="nexora-input px-3.5 py-2.5 text-sm"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Palavra-passe
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="nexora-input px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {busy
                  ? t(language, 'loading')
                  : mode === 'login'
                  ? t(language, 'signInEmail')
                  : mode === 'register'
                  ? t(language, 'registerEmail')
                  : t(language, 'recoverPassword')}
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-2">
              {mode === 'login' ? (
                <>
                  <button type="button" onClick={() => setMode('register')} className="hover:text-[#0066FF] cursor-pointer">
                    Criar nova conta
                  </button>
                  <button type="button" onClick={() => setMode('reset')} className="hover:text-[#0066FF] cursor-pointer">
                    Esqueceu a palavra-passe?
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setMode('login')} className="hover:text-[#0066FF] cursor-pointer">
                  Voltar ao login
                </button>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
