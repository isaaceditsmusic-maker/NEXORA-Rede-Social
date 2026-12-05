import React, { useEffect, useState } from 'react';
import {
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  getCountFromServer,
  doc,
  updateDoc,
  setDoc,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { ShieldAlert, Users, FileCheck2, Megaphone, ClipboardList, BadgeCheck, Ban } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import {
  UserPublicProfile,
  PostItem,
  VideoRecord,
  ReportRecord,
  AuditLogRecord,
} from '../types/nexora';

export function AdminModule() {
  const { firebaseUser, isAdmin } = useAuth();
  const [tab, setTab] = useState<'stats' | 'users' | 'content' | 'reports' | 'ads' | 'audit'>('stats');

  const [stats, setStats] = useState({ users: 0, posts: 0, videos: 0, orders: 0, reports: 0 });
  const [users, setUsers] = useState<UserPublicProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  // Config & Ads
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [allowRegistrations, setAllowRegistrations] = useState(true);
  const [adHeadline, setAdHeadline] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adActive, setAdActive] = useState(false);
  const [minFollowers, setMinFollowers] = useState(100);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const writeAudit = async (action: string, targetType: string, targetId: string, details: string) => {
    if (!firebaseUser) return;
    await addDoc(collection(db, 'auditLogs'), {
      adminId: firebaseUser.uid,
      adminEmail: firebaseUser.email || 'admin',
      action: action.slice(0, 100),
      targetType: targetType.slice(0, 40),
      targetId: targetId.slice(0, 128),
      details: details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  };

  const loadAdminData = async () => {
    if (!isAdmin) return;
    try {
      const [uCnt, pCnt, vCnt, oCnt, rCnt] = await Promise.all([
        getCountFromServer(collection(db, 'users')),
        getCountFromServer(collection(db, 'posts')),
        getCountFromServer(collection(db, 'videos')),
        getCountFromServer(collection(db, 'orders')),
        getCountFromServer(collection(db, 'reports')),
      ]);
      setStats({
        users: uCnt.data().count,
        posts: pCnt.data().count,
        videos: vCnt.data().count,
        orders: oCnt.data().count,
        reports: rCnt.data().count,
      });

      const [uSnap, pSnap, vSnap, rSnap, aSnap, cfgSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(50))),
        getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(40))),
        getDocs(query(collection(db, 'videos'), orderBy('createdAt', 'desc'), limit(40))),
        getDocs(query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(40))),
        getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(40))),
        getDocs(query(collection(db, 'platformConfig'), limit(1))),
      ]);

      setUsers(uSnap.docs.map((d) => d.data() as UserPublicProfile));
      setPosts(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostItem, 'id'>) })));
      setVideos(vSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VideoRecord, 'id'>) })));
      setReports(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportRecord, 'id'>) })));
      setAuditLogs(aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) })));

      if (!cfgSnap.empty) {
        const cfg = cfgSnap.docs[0].data();
        setMaintenanceMode(Boolean(cfg.maintenanceMode));
        setAllowRegistrations(cfg.allowRegistrations !== false);
        setAdHeadline(String(cfg.adHeadline || ''));
        setAdBody(String(cfg.adBody || ''));
        setAdActive(Boolean(cfg.adActive));
        setMinFollowers(Number(cfg.creatorEligibilityMinFollowers ?? 100));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin');
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto border border-red-200 dark:border-red-900 rounded-xl p-8 bg-white dark:bg-[#0D111A] text-center">
        <ShieldAlert className="w-8 h-8 text-red-500 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">Acesso Administrativo Restrito</h2>
        <p className="text-xs text-slate-500 mt-1">
          Apenas contas com permissão administrativa verificada podem aceder a este painel.
        </p>
      </div>
    );
  }

  const toggleVerifyUser = async (u: UserPublicProfile) => {
    await updateDoc(doc(db, 'users', u.uid), {
      isVerified: !u.isVerified,
      updatedAt: serverTimestamp(),
    });
    await writeAudit('TOGGLE_VERIFY', 'user', u.uid, `isVerified=${!u.isVerified}`);
    await loadAdminData();
  };

  const toggleSuspendUser = async (u: UserPublicProfile) => {
    await updateDoc(doc(db, 'users', u.uid), {
      isSuspended: !u.isSuspended,
      updatedAt: serverTimestamp(),
    });
    await writeAudit('TOGGLE_SUSPEND', 'user', u.uid, `isSuspended=${!u.isSuspended}`);
    await loadAdminData();
  };

  const moderatePost = async (post: PostItem) => {
    const nextVis = post.visibility === 'removed' ? 'public' : 'removed';
    await updateDoc(doc(db, 'posts', post.id), {
      visibility: nextVis,
      updatedAt: serverTimestamp(),
    });
    await writeAudit('MODERATE_POST', 'post', post.id, `visibility=${nextVis}`);
    await loadAdminData();
  };

  const moderateVideo = async (video: VideoRecord) => {
    const nextVis = video.visibility === 'removed' ? 'public' : 'removed';
    await updateDoc(doc(db, 'videos', video.id), {
      visibility: nextVis,
      updatedAt: serverTimestamp(),
    });
    await writeAudit('MODERATE_VIDEO', 'video', video.id, `visibility=${nextVis}`);
    await loadAdminData();
  };

  const resolveReport = async (rep: ReportRecord, status: 'reviewed' | 'resolved' | 'dismissed') => {
    await updateDoc(doc(db, 'reports', rep.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await writeAudit('RESOLVE_REPORT', 'report', rep.id, `status=${status}`);
    await loadAdminData();
  };

  const saveConfigAndAds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    await setDoc(doc(db, 'platformConfig', 'global'), {
      updatedBy: firebaseUser.uid,
      maintenanceMode,
      allowRegistrations,
      adHeadline: adHeadline.slice(0, 120),
      adBody: adBody.slice(0, 300),
      adActive,
      creatorEligibilityMinFollowers: Math.max(0, Math.round(minFollowers)),
      updatedAt: serverTimestamp(),
    });
    await writeAudit('UPDATE_PLATFORM_CONFIG', 'platformConfig', 'global', `adActive=${adActive}, maintenance=${maintenanceMode}`);
    setStatusMsg('Configurações, anúncios e critérios de criadores atualizados com registo em auditoria.');
    await loadAdminData();
  };

  const [userFilter, setUserFilter] = useState('');
  const filteredAdminUsers = users.filter((u) => {
    if (!userFilter.trim()) return true;
    const q = userFilter.toLowerCase();
    return u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-xl w-fit">
        {([
          ['stats', 'Estatísticas Reais', FileCheck2],
          ['users', 'Utilizadores & Suspensões', Users],
          ['content', 'Publicações & Vídeos', FileCheck2],
          ['reports', 'Denúncias', ShieldAlert],
          ['ads', 'Anúncios & Config', Megaphone],
          ['audit', 'Auditoria', ClipboardList],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
              tab === key
                ? 'bg-white dark:bg-[#0D111A] text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5 text-[#0066FF]" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-700 dark:text-blue-200">
          {statusMsg}
        </div>
      )}

      {tab === 'stats' && (
        <section className="grid sm:grid-cols-5 gap-4">
          {[
            ['Utilizadores', stats.users],
            ['Publicações', stats.posts],
            ['Vídeos', stats.videos],
            ['Encomendas', stats.orders],
            ['Denúncias', stats.reports],
          ].map(([label, val]) => (
            <div key={String(label)} className="nexora-surface rounded-2xl p-5">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">{val}</p>
            </div>
          ))}
        </section>
      )}

      {tab === 'users' && (
        <section className="nexora-surface rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800/80">
            <input
              type="search"
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              placeholder="Filtrar utilizador por nome ou @username..."
              className="nexora-input max-w-sm px-3.5 py-2 text-xs"
            />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredAdminUsers.map((u) => (
              <div key={u.uid} className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <p className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>{u.displayName}</span>
                    {u.isVerified && <BadgeCheck className="w-4 h-4 text-[#0066FF]" />}
                  </p>
                  <p className="text-slate-500">
                    @{u.username} · {u.accountType} · {u.isSuspended ? 'SUSPENSO' : 'Ativo'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleVerifyUser(u)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 font-medium cursor-pointer hover:border-[#0066FF]"
                  >
                    {u.isVerified ? 'Remover Selo' : 'Verificar Conta'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSuspendUser(u)}
                    className={`px-3 py-1.5 rounded-xl font-medium flex items-center gap-1 cursor-pointer ${
                      u.isSuspended ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>{u.isSuspended ? 'Reativar' : 'Suspender'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'content' && (
        <div className="grid md:grid-cols-2 gap-6">
          <section className="nexora-surface rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Gestão de Publicações</h3>
            {posts.map((p) => (
              <div key={p.id} className="py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{p.authorName}</p>
                  <p className="text-slate-500 truncate">{p.text || p.type}</p>
                </div>
                <button
                  type="button"
                  onClick={() => moderatePost(p)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0 cursor-pointer hover:border-[#0066FF]"
                >
                  {p.visibility === 'removed' ? 'Restaurar' : 'Remover'}
                </button>
              </div>
            ))}
          </section>

          <section className="nexora-surface rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Gestão de Vídeos</h3>
            {videos.map((v) => (
              <div key={v.id} className="py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{v.title}</p>
                  <p className="text-slate-500 truncate">{v.creatorName} · {v.visibility}</p>
                </div>
                <button
                  type="button"
                  onClick={() => moderateVideo(v)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0 cursor-pointer hover:border-[#0066FF]"
                >
                  {v.visibility === 'removed' ? 'Restaurar' : 'Remover'}
                </button>
              </div>
            ))}
          </section>
        </div>
      )}

      {tab === 'reports' && (
        <section className="nexora-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Denúncias Submetidas</h3>
          {reports.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhuma denúncia pendente.</p>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="py-3 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold">{r.targetType} ({r.targetId}) — Estado: {r.status}</p>
                  <p className="text-slate-500 mt-0.5">{r.reason}</p>
                </div>
                {r.status !== 'resolved' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => resolveReport(r, 'resolved')}
                      className="nexora-btn-primary px-3 py-1.5"
                    >
                      Resolver
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveReport(r, 'dismissed')}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer"
                    >
                      Arquivar
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {tab === 'ads' && (
        <form onSubmit={saveConfigAndAds} className="nexora-surface rounded-2xl p-6 space-y-4 max-w-2xl">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Configurações Globais, Anúncios & Elegibilidade de Criadores
          </h3>
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={maintenanceMode} onChange={(e) => setMaintenanceMode(e.target.checked)} />
              <span>Modo Manutenção</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={allowRegistrations} onChange={(e) => setAllowRegistrations(e.target.checked)} />
              <span>Permitir Novos Registos</span>
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Mínimo de Seguidores para Monetização
            </label>
            <input
              type="number"
              min="0"
              value={minFollowers}
              onChange={(e) => setMinFollowers(Number(e.target.value))}
              className="nexora-input w-40 px-3 py-2 text-sm"
            />
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={adActive} onChange={(e) => setAdActive(e.target.checked)} />
              <span>Ativar Anúncio Patrocinado no Feed</span>
            </label>
            <input
              type="text"
              value={adHeadline}
              onChange={(e) => setAdHeadline(e.target.value)}
              placeholder="Título do anúncio"
              className="nexora-input px-3.5 py-2 text-sm"
            />
            <textarea
              value={adBody}
              onChange={(e) => setAdBody(e.target.value)}
              rows={2}
              placeholder="Mensagem do anúncio"
              className="nexora-input px-3.5 py-2 text-sm"
            />
          </div>
          <button type="submit" className="nexora-btn-primary px-5 py-2.5 text-xs">
            Guardar Configurações
          </button>
        </form>
      )}

      {tab === 'audit' && (
        <section className="nexora-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Registo de Auditoria Administrativa</h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">Sem ações registadas ainda.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 text-xs flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#0066FF] mr-2">{log.action}</span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {log.targetType}/{log.targetId} — {log.details}
                    </span>
                  </div>
                  <span className="text-slate-500">{log.adminEmail}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
