import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Users,
  Newspaper,
  GraduationCap,
  Briefcase,
  Calendar,
  Music,
  Gamepad2,
  Plus,
  Play,
  Square,
  Trash2,
  MessageCircle,
  Check,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { CommunityRecord, HubItemRecord, LIMITS } from '../types/nexora';

type HubSection = 'communities' | 'news' | 'course' | 'job' | 'event' | 'music' | 'game';

interface HubModuleProps {
  searchQuery: string;
  onStartDirectChat: (targetUid: string, targetName: string) => void;
}

export function HubModule({ searchQuery, onStartDirectChat }: HubModuleProps) {
  const { firebaseUser, profile, sendNotification } = useAuth();
  const [section, setSection] = useState<HubSection>('communities');
  const [communities, setCommunities] = useState<CommunityRecord[]>([]);
  const [hubItems, setHubItems] = useState<HubItemRecord[]>([]);
  const [actionTakenIds, setActionTakenIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  // Community form
  const [commName, setCommName] = useState('');
  const [commDesc, setCommDesc] = useState('');
  const [commVis, setCommVis] = useState<'public' | 'private'>('public');

  // Hub item form
  const [itemTitle, setItemTitle] = useState('');
  const [itemSubtitle, setItemSubtitle] = useState('');
  const [itemBody, setItemBody] = useState('');
  const [itemLocation, setItemLocation] = useState('');

  // Playable Pulse Reflex Mini-Game state
  const [gameActive, setGameActive] = useState(false);
  const [gameScore, setGameScore] = useState(0);
  const [gameTimeLeft, setGameTimeLeft] = useState(15);
  const [activeCell, setActiveCell] = useState(4);

  // Licensed Music harmonic chord synthesizer
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const audioRef = useRef<{ ctx: AudioContext | null; oscs: OscillatorNode[]; timer?: number }>({
    ctx: null,
    oscs: [],
  });

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const unsubComm = onSnapshot(
      query(collection(db, 'communities'), where('visibility', '==', 'public'), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setCommunities(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'communities')
    );

    const unsubHub = onSnapshot(
      query(collection(db, 'hubItems'), where('status', '==', 'published'), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<HubItemRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setHubItems(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'hubItems')
    );

    return () => {
      unsubComm();
      unsubHub();
    };
  }, [firebaseUser]);

  const stopAudio = useCallback(() => {
    if (audioRef.current.timer) {
      window.clearInterval(audioRef.current.timer);
      audioRef.current.timer = undefined;
    }
    audioRef.current.oscs.forEach((o) => {
      try {
        o.stop();
      } catch {
        // ignore stopped oscillator
      }
    });
    audioRef.current.oscs = [];
    setPlayingTrackId(null);
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const finishGame = useCallback(
    async (finalScore: number) => {
      setGameActive(false);
      if (!firebaseUser || !profile || finalScore <= 0) return;
      try {
        await addDoc(collection(db, 'hubItems'), {
          authorId: firebaseUser.uid,
          authorName: profile.displayName.slice(0, 80),
          type: 'game_score',
          status: 'published',
          title: `NEXORA Reflex — ${profile.displayName}`,
          subtitle: 'Pontuação Oficial',
          body: `Pontuação registada em partida de 15 segundos.`,
          category: 'Arcade',
          score: finalScore,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    },
    [firebaseUser, profile]
  );

  useEffect(() => {
    if (!gameActive) return;
    const timer = setInterval(() => {
      setGameTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          void finishGame(gameScore);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [gameActive, gameScore, finishGame]);

  const startReflexGame = () => {
    setGameScore(0);
    setGameTimeLeft(15);
    setActiveCell(Math.floor(Math.random() * 9));
    setGameActive(true);
  };

  const hitReflexCell = (idx: number) => {
    if (!gameActive) return;
    if (idx === activeCell) {
      setGameScore((s) => s + 10);
      setActiveCell(Math.floor(Math.random() * 9));
    } else {
      setGameScore((s) => Math.max(0, s - 5));
    }
  };

  const toggleMusicPreview = (trackId: string, freqBase: number) => {
    if (playingTrackId === trackId) {
      stopAudio();
      return;
    }
    stopAudio();
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = audioRef.current.ctx || new Ctx();
    audioRef.current.ctx = ctx;

    const ratios = [1, 1.25, 1.5];
    const oscs = ratios.map((r) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freqBase * r;
      gain.gain.value = 0.025;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      return osc;
    });
    audioRef.current.oscs = oscs;
    setPlayingTrackId(trackId);
  };

  const createCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !commName.trim()) return;
    try {
      await addDoc(collection(db, 'communities'), {
        ownerId: firebaseUser.uid,
        name: commName.trim().slice(0, 100),
        description: commDesc.trim().slice(0, 600),
        category: 'Geral',
        visibility: commVis,
        memberIds: [firebaseUser.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCommName('');
      setCommDesc('');
      setFeedback('Comunidade criada com sucesso.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'communities');
    }
  };

  const toggleCommunityMembership = async (c: CommunityRecord) => {
    if (!firebaseUser) return;
    const isMember = c.memberIds.includes(firebaseUser.uid);
    try {
      await updateDoc(doc(db, 'communities', c.id), {
        memberIds: isMember ? arrayRemove(firebaseUser.uid) : arrayUnion(firebaseUser.uid),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `communities/${c.id}`);
    }
  };

  const publishHubItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !itemTitle.trim() || section === 'communities' || section === 'game') return;
    try {
      await addDoc(collection(db, 'hubItems'), {
        authorId: firebaseUser.uid,
        authorName: profile.displayName.slice(0, 80),
        type: section,
        status: 'published',
        title: itemTitle.trim().slice(0, LIMITS.TITLE_MAX),
        subtitle: itemSubtitle.trim().slice(0, 140),
        body: itemBody.trim().slice(0, LIMITS.DESCRIPTION_MAX),
        category: section.toUpperCase(),
        location: itemLocation.trim().slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setItemTitle('');
      setItemSubtitle('');
      setItemBody('');
      setItemLocation('');
      setFeedback('Publicação adicionada ao Hub Internacional.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'hubItems');
    }
  };

  const handleHubAction = async (item: HubItemRecord) => {
    if (!profile) return;
    const label =
      item.type === 'job'
        ? 'candidatou-se à vaga'
        : item.type === 'course'
          ? 'inscreveu-se no curso'
          : 'confirmou presença no evento';
    await sendNotification(item.authorId, 'system', `${profile.displayName} ${label}: ${item.title}`);
    setActionTakenIds((prev) => ({ ...prev, [item.id]: true }));
    setFeedback(`Ação registada e enviada a ${item.authorName}.`);
  };

  const deleteHubItem = async (itemId: string) => {
    try {
      await deleteDoc(doc(db, 'hubItems', itemId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `hubItems/${itemId}`);
    }
  };

  const qLower = searchQuery.trim().toLowerCase();
  const filteredCommunities = communities.filter((c) => {
    if (!qLower) return true;
    return c.name.toLowerCase().includes(qLower) || c.description.toLowerCase().includes(qLower);
  });

  const filteredItems = hubItems.filter((i) => {
    const matchType = section === 'game' ? i.type === 'game_score' : i.type === section;
    if (!matchType) return false;
    if (!qLower) return true;
    return (
      i.title.toLowerCase().includes(qLower) ||
      i.body.toLowerCase().includes(qLower) ||
      (i.subtitle || '').toLowerCase().includes(qLower)
    );
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-xl w-fit">
        {([
          ['communities', 'Comunidades', Users],
          ['news', 'Notícias', Newspaper],
          ['course', 'Educação', GraduationCap],
          ['job', 'Empregos', Briefcase],
          ['event', 'Eventos', Calendar],
          ['music', 'Música Licenciada', Music],
          ['game', 'Jogos Online', Gamepad2],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
              section === key
                ? 'bg-white dark:bg-[#0D111A] text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5 text-[#0066FF]" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/70 text-xs text-blue-700 dark:text-blue-200">
          {feedback}
        </div>
      )}

      {section === 'communities' ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={createCommunity} className="lg:col-span-4 nexora-surface rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#0066FF]" />
              <span>Criar Comunidade</span>
            </h3>
            <input
              type="text"
              required
              value={commName}
              onChange={(e) => setCommName(e.target.value)}
              placeholder="Nome da comunidade ou grupo"
              className="nexora-input px-3.5 py-2 text-xs"
            />
            <textarea
              value={commDesc}
              onChange={(e) => setCommDesc(e.target.value)}
              rows={3}
              placeholder="Descrição..."
              className="nexora-input px-3.5 py-2 text-xs"
            />
            <select
              value={commVis}
              onChange={(e) => setCommVis(e.target.value as 'public' | 'private')}
              className="nexora-input px-3 py-2 text-xs"
            >
              <option value="public">Grupo Público</option>
              <option value="private">Grupo Privado</option>
            </select>
            <button type="submit" className="nexora-btn-primary w-full py-2.5 text-xs">
              Criar Comunidade
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            {filteredCommunities.length === 0 ? (
              <div className="nexora-surface rounded-2xl p-8 text-center text-xs text-slate-500">
                Nenhuma comunidade pública criada ainda.
              </div>
            ) : (
              filteredCommunities.map((c) => {
                const isMember = firebaseUser ? c.memberIds.includes(firebaseUser.uid) : false;
                const isOwner = firebaseUser?.uid === c.ownerId;
                return (
                  <div
                    key={c.id}
                    className="nexora-surface rounded-2xl p-5 flex items-center justify-between gap-4"
                  >
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{c.name}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{c.description}</p>
                      <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        {c.visibility === 'public' ? 'Pública' : 'Privada'} · {c.memberIds.length} membros
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isOwner}
                      onClick={() => toggleCommunityMembership(c)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                        isOwner
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          : isMember
                            ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-red-400 cursor-pointer'
                            : 'nexora-btn-primary'
                      }`}
                    >
                      {isOwner ? 'Fundador' : isMember ? 'Sair' : 'Entrar'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : section === 'game' ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <section className="lg:col-span-6 nexora-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">NEXORA Pulse Reflex</h3>
                <p className="text-xs text-slate-500">Jogo de reflexos em tempo real com ranking persistido</p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <p className="text-lg font-bold text-[#0066FF]">{gameScore} pts</p>
                <p className="text-xs text-slate-500">{gameTimeLeft}s</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 max-w-xs mx-auto py-2">
              {Array.from({ length: 9 }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => hitReflexCell(idx)}
                  disabled={!gameActive}
                  className={`h-20 rounded-xl border transition-all cursor-pointer ${
                    gameActive && activeCell === idx
                      ? 'bg-[#0066FF] border-[#0066FF] shadow-[0_0_24px_rgba(0,102,255,0.55)] scale-[0.98]'
                      : 'bg-slate-50 dark:bg-[#06080D] border-slate-200 dark:border-slate-800'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={startReflexGame}
              disabled={gameActive}
              className="nexora-btn-primary w-full py-2.5 text-xs disabled:opacity-50"
            >
              {gameActive ? 'Partida em curso...' : 'Iniciar Partida (15s)'}
            </button>
          </section>

          <section className="lg:col-span-6 nexora-surface rounded-2xl p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Classificação Global</h3>
            {filteredItems.length === 0 ? (
              <p className="text-xs text-slate-500">Jogue uma partida para registar a primeira pontuação real.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredItems
                  .slice()
                  .sort((a, b) => (b.score || 0) - (a.score || 0))
                  .slice(0, 10)
                  .map((g, idx) => (
                    <div key={g.id} className="py-2.5 flex items-center justify-between text-xs">
                      <span>
                        #{idx + 1} · <span className="font-semibold">{g.authorName}</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-[#0066FF]">{g.score || 0} pts</span>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={publishHubItem} className="lg:col-span-4 nexora-surface rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Publicar em{' '}
              {section === 'news'
                ? 'Notícias'
                : section === 'course'
                  ? 'Educação'
                  : section === 'job'
                    ? 'Empregos'
                    : section === 'event'
                      ? 'Eventos'
                      : 'Música Licenciada'}
            </h3>
            <input
              type="text"
              required
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="Título"
              className="nexora-input px-3.5 py-2 text-xs"
            />
            <input
              type="text"
              value={itemSubtitle}
              onChange={(e) => setItemSubtitle(e.target.value)}
              placeholder={section === 'job' ? 'Empresa / Remuneração' : section === 'music' ? 'Artista / Licença' : 'Subtítulo'}
              className="nexora-input px-3.5 py-2 text-xs"
            />
            <input
              type="text"
              value={itemLocation}
              onChange={(e) => setItemLocation(e.target.value)}
              placeholder="Localização / Online"
              className="nexora-input px-3.5 py-2 text-xs"
            />
            <textarea
              value={itemBody}
              onChange={(e) => setItemBody(e.target.value)}
              rows={3}
              placeholder="Detalhes..."
              className="nexora-input px-3.5 py-2 text-xs"
            />
            <button type="submit" className="nexora-btn-primary w-full py-2.5 text-xs">
              Publicar
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            {filteredItems.length === 0 ? (
              <div className="nexora-surface rounded-2xl p-8 text-center text-xs text-slate-500">
                Nenhum registo publicado nesta secção ainda.
              </div>
            ) : (
              filteredItems.map((item, idx) => (
                <article
                  key={item.id}
                  className="nexora-surface rounded-2xl p-5 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="text-xs text-slate-500">
                      {item.authorName} {item.location ? `· ${item.location}` : ''} {item.subtitle ? `· ${item.subtitle}` : ''}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.body}</p>

                    {(section === 'job' || section === 'course' || section === 'event') && item.authorId !== firebaseUser?.uid && (
                      <div className="pt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={actionTakenIds[item.id]}
                          onClick={() => handleHubAction(item)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                            actionTakenIds[item.id]
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                              : 'nexora-btn-primary'
                          }`}
                        >
                          {actionTakenIds[item.id] && <Check className="w-3.5 h-3.5" />}
                          <span>
                            {actionTakenIds[item.id]
                              ? 'Confirmado'
                              : section === 'job'
                                ? 'Candidatar-me'
                                : section === 'course'
                                  ? 'Inscrever-me'
                                  : 'Confirmar Presença'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartDirectChat(item.authorId, item.authorName)}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1 cursor-pointer hover:border-[#0066FF]"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Contactar</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {section === 'music' && (
                      <button
                        type="button"
                        onClick={() => toggleMusicPreview(item.id, 220 + (idx % 5) * 44)}
                        className="nexora-btn-primary p-2.5"
                        title="Pré-escuta de Áudio"
                      >
                        {playingTrackId === item.id ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>
                    )}
                    {item.authorId === firebaseUser?.uid && (
                      <button
                        type="button"
                        onClick={() => deleteHubItem(item.id)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-red-500 cursor-pointer"
                        title="Eliminar registo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
