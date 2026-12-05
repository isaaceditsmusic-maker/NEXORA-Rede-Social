import React, { useEffect, useState, useRef } from 'react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { Radio, Send, Gift, StopCircle, Camera, Users, Mic, MicOff, Video, VideoOff, Flag, Edit3 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { LiveStreamRecord, LiveMessageRecord, LIMITS } from '../types/nexora';

export function LiveModule() {
  const { firebaseUser, profile } = useAuth();
  const { roomCounts, joinRoom, leaveRoom } = useRealtime();

  const [streams, setStreams] = useState<LiveStreamRecord[]>([]);
  const [activeStream, setActiveStream] = useState<LiveStreamRecord | null>(null);
  const [liveMessages, setLiveMessages] = useState<LiveMessageRecord[]>([]);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Música & Tecnologia');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [chatText, setChatText] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState('');
  const [camMuted, setCamMuted] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [localPreviewStream, setLocalPreviewStream] = useState<MediaStream | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const q = query(collection(db, 'liveStreams'), where('status', '==', 'live'), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveStreamRecord, 'id'>) }))
          .filter((s) => s.visibility === 'public' || s.hostId === firebaseUser.uid)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setStreams(list);
        setActiveStream((prev) => {
          if (!prev) return null;
          const updated = list.find((s) => s.id === prev.id);
          return updated || null;
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'liveStreams')
    );

    return unsub;
  }, [firebaseUser]);

  useEffect(() => {
    if (!activeStream) return;
    const roomId = `live:${activeStream.id}`;
    joinRoom(roomId);

    const unsub = onSnapshot(
      query(collection(db, 'liveStreams', activeStream.id, 'messages'), orderBy('createdAt', 'asc'), limit(60)),
      (snap) => {
        setLiveMessages(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LiveMessageRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `liveStreams/${activeStream.id}/messages`)
    );

    return () => {
      leaveRoom(roomId);
      unsub();
    };
  }, [activeStream?.id, joinRoom, leaveRoom]);

  useEffect(() => {
    if (previewVideoRef.current && localPreviewStream) {
      previewVideoRef.current.srcObject = localPreviewStream;
    }
  }, [localPreviewStream]);

  useEffect(() => {
    return () => {
      localPreviewStream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [localPreviewStream]);

  const startBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || title.trim().length < 2) return;
    setFeedback(null);

    try {
      try {
        const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        setLocalPreviewStream(media);
        setCamMuted(false);
        setMicMuted(false);
      } catch {
        // Allow creating room even if browser denies camera
      }

      const ref = await addDoc(collection(db, 'liveStreams'), {
        hostId: firebaseUser.uid,
        hostName: profile.displayName.slice(0, 80),
        title: title.trim().slice(0, LIMITS.TITLE_MAX),
        category: category.slice(0, 40) || 'Geral',
        visibility,
        status: 'live',
        viewerCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setActiveStream({
        id: ref.id,
        hostId: firebaseUser.uid,
        hostName: profile.displayName,
        title: title.trim(),
        category: category.slice(0, 40) || 'Geral',
        visibility,
        status: 'live',
        viewerCount: 1,
      });
      setTitle('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'liveStreams');
    }
  };

  const toggleTrack = (kind: 'video' | 'audio') => {
    if (!localPreviewStream) return;
    const tracks = kind === 'video' ? localPreviewStream.getVideoTracks() : localPreviewStream.getAudioTracks();
    const nextMuted = kind === 'video' ? !camMuted : !micMuted;
    tracks.forEach((t) => {
      t.enabled = !nextMuted;
    });
    if (kind === 'video') setCamMuted(nextMuted);
    else setMicMuted(nextMuted);
  };

  const saveStreamTitle = async () => {
    if (!activeStream || !firebaseUser || activeStream.hostId !== firebaseUser.uid || editedTitle.trim().length < 2) return;
    try {
      await updateDoc(doc(db, 'liveStreams', activeStream.id), {
        title: editedTitle.trim().slice(0, LIMITS.TITLE_MAX),
        updatedAt: serverTimestamp(),
      });
      setEditingTitle(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveStreams/${activeStream.id}`);
    }
  };

  const endBroadcast = async () => {
    if (!activeStream || activeStream.hostId !== firebaseUser?.uid) return;
    localPreviewStream?.getTracks().forEach((tr) => tr.stop());
    setLocalPreviewStream(null);
    try {
      await updateDoc(doc(db, 'liveStreams', activeStream.id), {
        status: 'ended',
        updatedAt: serverTimestamp(),
      });
      setActiveStream(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveStreams/${activeStream.id}`);
    }
  };

  const sendLiveMessage = async (type: 'chat' | 'gift', text: string) => {
    if (!firebaseUser || !profile || !activeStream || !text.trim()) return;
    try {
      await addDoc(collection(db, 'liveStreams', activeStream.id, 'messages'), {
        senderId: firebaseUser.uid,
        senderName: profile.displayName.slice(0, 80),
        type,
        text: text.trim().slice(0, 400),
        createdAt: serverTimestamp(),
      });
      if (type === 'chat') setChatText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `liveStreams/${activeStream.id}/messages`);
    }
  };

  const reportStream = async () => {
    if (!firebaseUser || !activeStream) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: firebaseUser.uid,
        targetType: 'live',
        targetId: activeStream.id,
        reason: `Transmissão denunciada: ${activeStream.title}`.slice(0, LIMITS.REASON_MAX),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFeedback('Denúncia da transmissão registada para revisão.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  };

  const activeRoomViewers = activeStream ? roomCounts[`live:${activeStream.id}`] || 1 : 0;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {feedback && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/70 text-xs text-blue-700 dark:text-blue-200">
          {feedback}
        </div>
      )}

      {/* Start Broadcast Panel */}
      <form
        onSubmit={startBroadcast}
        className="nexora-surface rounded-2xl p-5 grid sm:grid-cols-12 gap-3.5 items-end"
      >
        <div className="sm:col-span-5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            Título da Transmissão ao Vivo
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Sessão Q&A Internacional ao Vivo"
            className="nexora-input px-3.5 py-2.5 text-sm"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Categoria</label>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="nexora-input px-3.5 py-2.5 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Sala</label>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
            className="nexora-input px-3 py-2.5 text-sm"
          >
            <option value="public">Pública</option>
            <option value="private">Privada</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="nexora-btn-primary w-full py-2.5 px-4 text-xs flex items-center justify-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Iniciar Live</span>
          </button>
        </div>
      </form>

      {/* Active Live Stage */}
      {activeStream && (
        <section className="nexora-surface rounded-2xl overflow-hidden grid lg:grid-cols-12">
          <div className="lg:col-span-8 bg-[#06080D] relative aspect-video flex flex-col justify-between p-5 text-white">
            {localPreviewStream && activeStream.hostId === firebaseUser?.uid && !camMuted ? (
              <video ref={previewVideoRef} autoPlay muted playsInline className="absolute inset-0 w-full h-full object-cover" />
            ) : (
              <img
                src="/src/assets/images/live_stage_backdrop_1796464866747.jpg"
                alt={activeStream.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-75"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/45" />

            <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2.5 text-xs font-semibold">
                <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white tracking-wide">AO VIVO</span>
                <span className="flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg tabular-nums">
                  <Users className="w-3.5 h-3.5" />
                  <span>{activeRoomViewers} na sala</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                {activeStream.hostId === firebaseUser?.uid ? (
                  <>
                    {localPreviewStream && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleTrack('audio')}
                          className="p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                          title={micMuted ? 'Ativar microfone' : 'Silenciar microfone'}
                        >
                          {micMuted ? <MicOff className="w-3.5 h-3.5 text-red-400" /> : <Mic className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleTrack('video')}
                          className="p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                          title={camMuted ? 'Ligar câmara' : 'Desligar câmara'}
                        >
                          {camMuted ? <VideoOff className="w-3.5 h-3.5 text-red-400" /> : <Video className="w-3.5 h-3.5" />}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditedTitle(activeStream.title);
                        setEditingTitle((v) => !v);
                      }}
                      className="p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                      title="Editar título"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={endBroadcast}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <StopCircle className="w-3.5 h-3.5" />
                      <span>Terminar</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={reportStream}
                      className="px-2.5 py-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Denunciar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveStream(null)}
                      className="px-3 py-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-white text-xs font-medium cursor-pointer"
                    >
                      Sair da Sala
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="relative z-10 space-y-2">
              <p className="text-xs text-slate-300">
                {activeStream.hostName} · {activeStream.category} · {activeStream.visibility === 'private' ? 'Privada' : 'Pública'}
              </p>
              {editingTitle ? (
                <div className="flex gap-2 max-w-md">
                  <input
                    type="text"
                    value={editedTitle}
                    onChange={(e) => setEditedTitle(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-black/70 border border-white/25 text-white text-sm"
                  />
                  <button
                    type="button"
                    onClick={saveStreamTitle}
                    className="px-3 py-1.5 rounded-lg bg-[#0066FF] text-white text-xs font-semibold cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              ) : (
                <h3 className="text-xl font-bold">{activeStream.title}</h3>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col border-t lg:border-t-0 lg:border-l border-slate-200/80 dark:border-slate-800/80 max-h-[460px]">
            <div className="p-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">Chat em Direto</span>
              <button
                type="button"
                onClick={() => sendLiveMessage('gift', 'Enviou um Presente Virtual Estrela NEXORA')}
                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Presente</span>
              </button>
            </div>
            <div className="flex-1 p-3.5 overflow-y-auto space-y-2.5">
              {liveMessages.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">Sem mensagens ainda. Envie a primeira!</p>
              ) : (
                liveMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`text-xs p-2.5 rounded-xl ${
                      m.type === 'gift'
                        ? 'bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300'
                        : 'bg-slate-50 dark:bg-[#06080D] text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span className="font-semibold mr-1.5">{m.senderName}:</span>
                    <span>{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendLiveMessage('chat', chatText);
              }}
              className="p-3 border-t border-slate-200/80 dark:border-slate-800/80 flex gap-2"
            >
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Comentar em direto..."
                className="nexora-input flex-1 px-3 py-2 text-xs"
              />
              <button type="submit" className="nexora-btn-primary p-2.5 shrink-0">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Active Live Rooms List */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Transmissões Ativas Agora</h3>
        {streams.length === 0 ? (
          <div className="nexora-surface rounded-2xl p-10 text-center">
            <Radio className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 dark:text-white">Nenhuma transmissão ao vivo neste momento</p>
            <p className="text-xs text-slate-500 mt-1">Inicie uma sala pública ou privada no formulário acima.</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {streams.map((stream) => (
              <button
                key={stream.id}
                type="button"
                onClick={() => setActiveStream(stream)}
                className="nexora-surface rounded-2xl overflow-hidden text-left hover:border-[#0066FF] hover:-translate-y-0.5 transition-all cursor-pointer"
              >
                <div className="aspect-video bg-slate-950 relative">
                  <img
                    src="/src/assets/images/live_stage_backdrop_1796464866747.jpg"
                    alt={stream.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-80"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold">
                    AO VIVO
                  </span>
                </div>
                <div className="p-4">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">{stream.title}</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    {stream.hostName} · {stream.category} · {stream.visibility === 'private' ? 'Privada' : 'Pública'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
