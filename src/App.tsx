import React, { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
  doc,
  updateDoc,
} from 'firebase/firestore';
import {
  Home,
  MessageCircle,
  PlaySquare,
  Radio,
  ShoppingBag,
  Wallet,
  TrendingUp,
  Compass,
  Sparkles,
  User,
  Shield,
  Search,
  Bell,
  Sun,
  Moon,
  LogOut,
  Globe,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { RealtimeProvider } from './contexts/RealtimeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { CallOverlay } from './components/CallOverlay';
import { FeedModule } from './components/FeedModule';
import { MessagesModule } from './components/MessagesModule';
import { VideoModule } from './components/VideoModule';
import { LiveModule } from './components/LiveModule';
import { MarketModule } from './components/MarketModule';
import { WalletModule } from './components/WalletModule';
import { HubModule } from './components/HubModule';
import { AiModule } from './components/AiModule';
import { ProfileModule } from './components/ProfileModule';
import { AdminModule } from './components/AdminModule';
import { db } from './lib/firebase';
import { NexoraLang, t } from './lib/i18n';
import { NexoraModule, NotificationRecord } from './types/nexora';

function NexoraWorkspace() {
  const { firebaseUser, profile, authReady, isAdmin, language, setLanguage, logout } = useAuth();
  const [activeModule, setActiveModule] = useState<NexoraModule>('feed');
  const [darkMode, setDarkMode] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [directChatTarget, setDirectChatTarget] = useState<{ uid: string; name: string } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    const q = query(collection(db, 'notifications'), where('recipientId', '==', firebaseUser.uid), limit(25));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setNotifications(list);
      },
      () => {}
    );
  }, [firebaseUser]);

  const handleStartDirectChat = (uid: string, name: string) => {
    setDirectChatTarget({ uid, name });
    setActiveModule('messages');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-[#06080D] text-slate-900 dark:text-white text-sm font-medium">
        <img
          src="/assets/aistudio/image_bf148767.png"
          alt="Logo NEXORA"
          className="w-12 h-12 rounded-xl object-cover shadow-[0_6px_20px_rgba(0,102,255,0.35)]"
        />
        <span>A inicializar NEXORA...</span>
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified || !profile) {
    return <AuthGate darkMode={darkMode} onToggleTheme={() => setDarkMode((d) => !d)} />;
  }

  if (profile.isSuspended) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#06080D] p-6">
        <div className="max-w-md w-full nexora-surface border-red-200 dark:border-red-900 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Conta Suspensa</h1>
          <p className="text-xs text-slate-500">
            Esta conta foi suspensa pela moderação da NEXORA por violação dos termos da plataforma.
          </p>
          <button
            type="button"
            onClick={logout}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
          >
            Terminar Sessão
          </button>
        </div>
      </div>
    );
  }

  const navItems: { id: NexoraModule; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'feed', label: t(language, 'navFeed'), icon: Home },
    { id: 'messages', label: t(language, 'navMessages'), icon: MessageCircle },
    { id: 'video', label: t(language, 'navVideo'), icon: PlaySquare },
    { id: 'live', label: t(language, 'navLive'), icon: Radio },
    { id: 'market', label: t(language, 'navMarket'), icon: ShoppingBag },
    { id: 'wallet', label: t(language, 'navWallet'), icon: Wallet },
    { id: 'creator', label: t(language, 'navCreator'), icon: TrendingUp },
    { id: 'hub', label: t(language, 'navHub'), icon: Compass },
    { id: 'ai', label: t(language, 'navAi'), icon: Sparkles },
    { id: 'profile', label: t(language, 'navProfile'), icon: User },
  ];

  if (isAdmin) {
    navItems.push({ id: 'admin', label: t(language, 'navAdmin'), icon: Shield });
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markNotifRead = async (notifId: string) => {
    await updateDoc(doc(db, 'notifications', notifId), { isRead: true }).catch(() => {});
  };

  const markAllRead = async () => {
    await Promise.all(
      notifications
        .filter((n) => !n.isRead)
        .map((n) => updateDoc(doc(db, 'notifications', n.id), { isRead: true }).catch(() => {}))
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#06080D] text-slate-950 dark:text-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0B0F17] sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/image_bf148767.png"
              alt="Logo NEXORA"
              className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-[0_4px_14px_rgba(0,102,255,0.3)]"
            />
            <span className="text-lg font-extrabold tracking-tight font-display text-slate-950 dark:text-white whitespace-nowrap">
              NEXORA
            </span>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-3 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0066FF] text-white shadow-[0_6px_18px_-4px_rgba(0,102,255,0.48)]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/80">
          <button
            type="button"
            onClick={logout}
            className="w-full px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(language, 'signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        <header className="h-16 px-4 sm:px-6 border-b nexora-glass sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 lg:hidden shrink-0">
            <img
              src="/assets/aistudio/image_bf148767.png"
              alt="Logo NEXORA"
              className="w-7 h-7 rounded-lg object-cover shrink-0"
            />
            <span className="text-base font-extrabold tracking-tight font-display">NEXORA</span>
          </div>

          <div className="flex-1 max-w-lg flex items-center gap-2">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(language, 'searchPlaceholder')}
                className="nexora-input pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setActiveModule('ai')}
              className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#0066FF] hover:text-[#0066FF] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              title="Pesquisa Inteligente com NEXORA AI"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0066FF]" />
              <span>IA</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <div className="hidden sm:flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 px-2 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80">
              <Globe className="w-3.5 h-3.5 text-[#0066FF]" />
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as NexoraLang)}
                className="bg-transparent cursor-pointer focus:outline-none font-medium"
              >
                <option value="pt" className="bg-white dark:bg-[#0D111A]">PT</option>
                <option value="en" className="bg-white dark:bg-[#0D111A]">EN</option>
                <option value="es" className="bg-white dark:bg-[#0D111A]">ES</option>
                <option value="fr" className="bg-white dark:bg-[#0D111A]">FR</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowNotifications((s) => !s)}
              aria-label="Notifications"
              className="p-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-[#0066FF] relative cursor-pointer transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 rounded-full bg-[#0066FF] text-white text-[10px] font-bold tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle theme"
              className="p-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-[#0066FF] cursor-pointer transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('profile')}
              className="hidden sm:flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 text-xs font-semibold hover:border-[#0066FF] cursor-pointer transition-colors"
            >
              <span className="w-6 h-6 rounded-full bg-[#0066FF] text-white flex items-center justify-center text-[11px] font-bold overflow-hidden">
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
                ) : (
                  profile.displayName.slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="max-w-[110px] truncate">{profile.displayName}</span>
            </button>

            {showNotifications && (
              <div className="absolute right-0 top-12 w-80 nexora-surface rounded-2xl shadow-2xl p-4 space-y-2.5 z-50">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Notificações</p>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-[11px] text-[#0066FF] font-medium cursor-pointer"
                    >
                      Marcar todas lidas
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500">Sem notificações novas.</p>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => markNotifRead(n.id)}
                        className={`w-full text-left py-2 text-xs cursor-pointer ${n.isRead ? 'opacity-55' : 'font-semibold'}`}
                      >
                        <p>{n.message}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {activeModule === 'feed' && (
            <FeedModule searchQuery={searchQuery} onStartDirectChat={handleStartDirectChat} />
          )}
          {activeModule === 'messages' && (
            <MessagesModule
              directTarget={directChatTarget}
              onClearDirectTarget={() => setDirectChatTarget(null)}
            />
          )}
          {activeModule === 'video' && <VideoModule searchQuery={searchQuery} />}
          {activeModule === 'live' && <LiveModule />}
          {activeModule === 'market' && <MarketModule searchQuery={searchQuery} />}
          {activeModule === 'wallet' && <WalletModule mode="wallet" />}
          {activeModule === 'creator' && <WalletModule mode="creator" />}
          {activeModule === 'hub' && (
            <HubModule searchQuery={searchQuery} onStartDirectChat={handleStartDirectChat} />
          )}
          {activeModule === 'ai' && <AiModule />}
          {activeModule === 'profile' && <ProfileModule />}
          {activeModule === 'admin' && <AdminModule />}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 h-14 nexora-glass border-t flex items-center justify-around px-1 z-30 overflow-x-auto">
        {navItems.slice(0, 7).map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveModule(item.id)}
              className={`flex flex-col items-center justify-center px-2 py-1 text-[10px] font-semibold shrink-0 ${
                active ? 'text-[#0066FF]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[54px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <CallOverlay />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RealtimeProvider>
          <NexoraWorkspace />
        </RealtimeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
