import React, { useEffect, useState, useRef } from 'react';
import {
  doc,
  updateDoc,
  collection,
  query,
  where,
  getCountFromServer,
  getDocs,
  deleteDoc,
  serverTimestamp,
  limit,
} from 'firebase/firestore';
import { BadgeCheck, Camera, Lock, MonitorSmartphone, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { LIMITS } from '../types/nexora';

interface SessionRow {
  sessionId: string;
  userAgent: string;
  ip: string;
  lastSeenAt: string;
}

export function ProfileModule() {
  const { firebaseUser, profile, privateInfo, idToken, reloadProfile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [accountType, setAccountType] = useState<'personal' | 'professional'>(profile?.accountType || 'personal');
  const [phone, setPhone] = useState(privateInfo?.phone || '');
  const [privacyProfile, setPrivacyProfile] = useState<'public' | 'followers' | 'private'>(privateInfo?.privacyProfile || 'public');
  const [privacyMessages, setPrivacyMessages] = useState<'everyone' | 'followers'>(privateInfo?.privacyMessages || 'everyone');
  const [showOnlineStatus, setShowOnlineStatus] = useState(privateInfo?.showOnlineStatus ?? true);

  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [blockedUsers, setBlockedUsers] = useState<{ id: string; blockedUserId: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setUsername(profile.username);
      setBio(profile.bio || '');
      setAccountType(profile.accountType);
    }
    if (privateInfo) {
      setPhone(privateInfo.phone || '');
      setPrivacyProfile(privateInfo.privacyProfile);
      setPrivacyMessages(privateInfo.privacyMessages);
      setShowOnlineStatus(privateInfo.showOnlineStatus);
    }
  }, [profile, privateInfo]);

  useEffect(() => {
    if (!firebaseUser) return;

    getCountFromServer(query(collection(db, 'follows'), where('targetUserId', '==', firebaseUser.uid)))
      .then((snap) => setFollowersCount(snap.data().count))
      .catch(() => {});

    getCountFromServer(query(collection(db, 'follows'), where('followerId', '==', firebaseUser.uid)))
      .then((snap) => setFollowingCount(snap.data().count))
      .catch(() => {});

    getDocs(query(collection(db, 'blocks'), where('blockerId', '==', firebaseUser.uid), limit(50)))
      .then((snap) => {
        setBlockedUsers(snap.docs.map((d) => ({ id: d.id, blockedUserId: String(d.data().blockedUserId) })));
      })
      .catch(() => {});

    if (idToken) {
      apiFetch<{ sessions: SessionRow[]; currentSessionId: string }>('/api/sessions', {}, idToken)
        .then((res) => {
          setSessions(res.sessions);
          setCurrentSessionId(res.currentSessionId);
        })
        .catch(() => {});
    }
  }, [firebaseUser, idToken]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const cleanUsername = username.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, LIMITS.USERNAME_MAX);
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        displayName: displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
        username: cleanUsername || `user_${firebaseUser.uid.slice(0, 6)}`,
        bio: bio.trim().slice(0, LIMITS.BIO_MAX),
        accountType,
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
        phone: phone.trim().slice(0, 40),
        privacyProfile,
        privacyMessages,
        showOnlineStatus,
        updatedAt: serverTimestamp(),
      });

      await reloadProfile();
      setStatusMsg('Perfil e definições de privacidade guardados.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async (field: 'avatarUrl' | 'coverUrl', file?: File) => {
    if (!file || !firebaseUser) return;
    setSaving(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name, idToken);
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        [field]: uploaded.url,
        updatedAt: serverTimestamp(),
      });
      await reloadProfile();
      setStatusMsg('Imagem atualizada com sucesso.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Erro no upload.');
    } finally {
      setSaving(false);
    }
  };

  const revokeSession = async (sessionId: string) => {
    if (!idToken) return;
    await apiFetch(`/api/sessions/${sessionId}`, { method: 'DELETE' }, idToken);
    setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
  };

  const unblockUser = async (blockDocId: string) => {
    await deleteDoc(doc(db, 'blocks', blockDocId));
    setBlockedUsers((prev) => prev.filter((b) => b.id !== blockDocId));
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Profile Cover & Identity */}
      <section className="nexora-surface rounded-2xl overflow-hidden">
        <div className="h-44 bg-gradient-to-r from-[#06080D] via-[#0B172E] to-[#0066FF]/40 relative">
          {profile?.coverUrl && (
            <img src={profile.coverUrl} alt="Capa" className="w-full h-full object-cover" />
          )}
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handlePhotoUpload('coverUrl', e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => coverInputRef.current?.click()}
            className="absolute bottom-3 right-3 px-3.5 py-1.5 rounded-xl bg-black/70 backdrop-blur-md text-white text-xs font-medium flex items-center gap-1.5 hover:bg-black cursor-pointer transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Alterar Capa</span>
          </button>
        </div>

        <div className="p-6 flex flex-wrap items-end justify-between gap-4 -mt-12 relative">
          <div className="flex items-end gap-4">
            <div className="w-24 h-24 rounded-2xl border-4 border-white dark:border-[#0B0F17] bg-[#0066FF] text-white text-2xl font-bold flex items-center justify-center overflow-hidden relative group shadow-lg">
              {profile?.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
              ) : (
                profile?.displayName?.slice(0, 1).toUpperCase()
              )}
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handlePhotoUpload('avatarUrl', e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity cursor-pointer"
              >
                <Camera className="w-5 h-5" />
              </button>
            </div>
            <div className="pt-10">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{profile?.displayName}</h2>
                {profile?.isVerified && <BadgeCheck className="w-5 h-5 text-[#0066FF]" />}
              </div>
              <p className="text-xs text-slate-500">
                @{profile?.username} · {profile?.accountType === 'professional' ? 'Conta Profissional' : 'Conta Pessoal'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 text-sm pt-4">
            <div>
              <span className="font-bold tabular-nums text-slate-900 dark:text-white">{followersCount}</span>
              <span className="text-xs text-slate-500 ml-1.5">Seguidores</span>
            </div>
            <div>
              <span className="font-bold tabular-nums text-slate-900 dark:text-white">{followingCount}</span>
              <span className="text-xs text-slate-500 ml-1.5">A seguir</span>
            </div>
          </div>
        </div>
      </section>

      {/* Edit Profile & Privacy */}
      <form onSubmit={handleSaveProfile} className="nexora-surface rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#0066FF]" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Dados do Perfil, Contacto e Privacidade
          </h3>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Nome de apresentação</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="nexora-input px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="nexora-input px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Tipo de Conta</label>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as 'personal' | 'professional')}
              className="nexora-input px-3.5 py-2 text-sm"
            >
              <option value="personal">Pessoal</option>
              <option value="professional">Profissional / Criador</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Telefone (Privado)</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+351..."
              className="nexora-input px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Biografia</label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={3}
            maxLength={LIMITS.BIO_MAX}
            className="nexora-input px-3.5 py-2 text-sm"
          />
        </div>

        <div className="grid sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Visibilidade do Perfil</label>
            <select
              value={privacyProfile}
              onChange={(e) => setPrivacyProfile(e.target.value as 'public' | 'followers' | 'private')}
              className="nexora-input px-3 py-2 text-xs"
            >
              <option value="public">Público</option>
              <option value="followers">Apenas Seguidores</option>
              <option value="private">Privado</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Quem pode enviar mensagens</label>
            <select
              value={privacyMessages}
              onChange={(e) => setPrivacyMessages(e.target.value as 'everyone' | 'followers')}
              className="nexora-input px-3 py-2 text-xs"
            >
              <option value="everyone">Todos</option>
              <option value="followers">Seguidores</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={showOnlineStatus}
              onChange={(e) => setShowOnlineStatus(e.target.checked)}
            />
            <span>Mostrar indicador Online</span>
          </label>
        </div>

        {statusMsg && <p className="text-xs text-[#0066FF] font-medium">{statusMsg}</p>}

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="nexora-btn-primary px-5 py-2.5 text-xs">
            {saving ? 'A guardar...' : 'Guardar Alterações'}
          </button>
        </div>
      </form>

      {/* Active Sessions Management */}
      <section className="nexora-surface rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <MonitorSmartphone className="w-4 h-4 text-[#0066FF]" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">Gestão de Sessões Ativas</h3>
        </div>
        {sessions.length === 0 ? (
          <p className="text-xs text-slate-500">Sessão atual verificada.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {sessions.map((s) => (
              <div key={s.sessionId} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-white truncate">{s.userAgent}</p>
                  <p className="text-slate-500 mt-0.5">
                    IP: {s.ip} · Última atividade: {new Date(s.lastSeenAt).toLocaleString()}
                    {s.sessionId === currentSessionId ? ' · Sessão Atual' : ''}
                  </p>
                </div>
                {s.sessionId !== currentSessionId && (
                  <button
                    type="button"
                    onClick={() => revokeSession(s.sessionId)}
                    className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Revogar</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {blockedUsers.length > 0 && (
        <section className="nexora-surface rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Utilizadores Bloqueados</h3>
          <div className="space-y-2">
            {blockedUsers.map((b) => (
              <div key={b.id} className="flex items-center justify-between text-xs">
                <span className="font-mono text-slate-600 dark:text-slate-300">{b.blockedUserId}</span>
                <button
                  type="button"
                  onClick={() => unblockUser(b.id)}
                  className="text-[#0066FF] hover:underline cursor-pointer"
                >
                  Desbloquear
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
