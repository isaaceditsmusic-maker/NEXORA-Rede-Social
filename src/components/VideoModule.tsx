import React, { useEffect, useState, useRef } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
  addDoc,
  setDoc,
  deleteDoc,
  doc,
  updateDoc,
  arrayUnion,
  serverTimestamp,
  increment,
} from 'firebase/firestore';
import {
  Play,
  ThumbsUp,
  ListPlus,
  History,
  Sparkles,
  Upload,
  UserPlus,
  UserCheck,
  Film,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { VideoRecord, PlaylistRecord, LIMITS } from '../types/nexora';

interface VideoModuleProps {
  searchQuery: string;
}

export function VideoModule({ searchQuery }: VideoModuleProps) {
  const { firebaseUser, profile, idToken, language } = useAuth();
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [history, setHistory] = useState<{ id: string; videoId: string; videoTitle: string }[]>([]);
  const [subscribedCreators, setSubscribedCreators] = useState<Set<string>>(new Set());

  const [activeVideo, setActiveVideo] = useState<VideoRecord | null>(null);
  const [formatFilter, setFormatFilter] = useState<'all' | 'long' | 'short'>('all');
  const [subTab, setSubTab] = useState<'catalog' | 'playlists' | 'history' | 'upload'>('catalog');
  const [aiSummary, setAiSummary] = useState<{ summary?: string; keyTakeaways?: string[] } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Upload form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Tecnologia');
  const [format, setFormat] = useState<'long' | 'short'>('long');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New playlist
  const [playlistTitle, setPlaylistTitle] = useState('');
  const videoFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const unsubVideos = onSnapshot(
      query(collection(db, 'videos'), where('visibility', '==', 'public'), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<VideoRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setVideos(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'videos')
    );

    const unsubPlaylists = onSnapshot(
      query(collection(db, 'playlists'), where('ownerId', '==', firebaseUser.uid), limit(20)),
      (snap) => {
        setPlaylists(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PlaylistRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'playlists')
    );

    const unsubHistory = onSnapshot(
      query(collection(db, 'watchHistory'), where('userId', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        const sorted = snap.docs
          .map((d) => ({
            id: d.id,
            videoId: String(d.data().videoId),
            videoTitle: String(d.data().videoTitle),
            ts: d.data().watchedAt?.toMillis?.() || 0,
          }))
          .sort((a, b) => b.ts - a.ts);
        setHistory(sorted);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'watchHistory')
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'subscriptions'), where('subscriberId', '==', firebaseUser.uid), limit(50)),
      (snap) => {
        setSubscribedCreators(new Set(snap.docs.map((d) => String(d.data().creatorId))));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'subscriptions')
    );

    return () => {
      unsubVideos();
      unsubPlaylists();
      unsubHistory();
      unsubSubs();
    };
  }, [firebaseUser]);

  const openVideo = async (video: VideoRecord) => {
    setActiveVideo(video);
    setAiSummary(null);
    setSubTab('catalog');
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'videos', video.id), {
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'watchHistory'), {
        userId: firebaseUser.uid,
        videoId: video.id,
        videoTitle: video.title.slice(0, 140),
        thumbnailUrl: video.thumbnailUrl || '',
        watchedAt: serverTimestamp(),
      });
    } catch {
      // non-fatal
    }
  };

  const handleVideoEnded = () => {
    if (!activeVideo || videos.length < 2) return;
    const idx = videos.findIndex((v) => v.id === activeVideo.id);
    const next = videos[(idx + 1) % videos.length];
    if (next) void openVideo(next);
  };

  const handleLikeVideo = async (video: VideoRecord) => {
    try {
      await updateDoc(doc(db, 'videos', video.id), {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setActiveVideo((prev) => (prev && prev.id === video.id ? { ...prev, likesCount: prev.likesCount + 1 } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `videos/${video.id}`);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    try {
      await deleteDoc(doc(db, 'videos', videoId));
      if (activeVideo?.id === videoId) setActiveVideo(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `videos/${videoId}`);
    }
  };

  const toggleSubscribe = async (creatorId: string) => {
    if (!firebaseUser || creatorId === firebaseUser.uid) return;
    const subId = `${firebaseUser.uid}_${creatorId}`;
    const ref = doc(db, 'subscriptions', subId);
    try {
      if (subscribedCreators.has(creatorId)) {
        await deleteDoc(ref);
      } else {
        await setDoc(ref, {
          subscriberId: firebaseUser.uid,
          creatorId,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `subscriptions/${subId}`);
    }
  };

  const addVideoToPlaylist = async (playlistId: string, videoId: string) => {
    try {
      await updateDoc(doc(db, 'playlists', playlistId), {
        videoIds: arrayUnion(videoId),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `playlists/${playlistId}`);
    }
  };

  const handleSummarize = async (video: VideoRecord) => {
    setAiLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ summary?: string; keyTakeaways?: string[] }>(
        '/api/ai/summarize',
        {
          method: 'POST',
          body: JSON.stringify({
            title: video.title,
            description: video.description || video.category,
            language,
          }),
        },
        idToken
      );
      setAiSummary(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao resumir vídeo.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleUploadVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !videoFile || title.trim().length < 2) {
      setErrorMsg('Selecione um ficheiro de vídeo e preencha o título.');
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadMediaFile(videoFile, videoFile.name, idToken);
      await addDoc(collection(db, 'videos'), {
        creatorId: firebaseUser.uid,
        creatorName: profile.displayName.slice(0, 80),
        title: title.trim().slice(0, LIMITS.TITLE_MAX),
        description: description.trim().slice(0, LIMITS.DESCRIPTION_MAX),
        category: category.slice(0, 40),
        format,
        visibility: 'public',
        videoUrl: uploaded.url,
        thumbnailUrl: '/src/assets/images/creator_studio_thumb_1796464865462.jpg',
        durationSec: 60,
        viewsCount: 0,
        likesCount: 0,
        isMonetized: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setDescription('');
      setVideoFile(null);
      setSubTab('catalog');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao enviar vídeo.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreatePlaylist = async () => {
    if (!firebaseUser || !playlistTitle.trim()) return;
    try {
      await addDoc(collection(db, 'playlists'), {
        ownerId: firebaseUser.uid,
        title: playlistTitle.trim().slice(0, 100),
        visibility: 'public',
        videoIds: activeVideo ? [activeVideo.id] : [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPlaylistTitle('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'playlists');
    }
  };

  const filteredVideos = videos.filter((v) => {
    if (formatFilter !== 'all' && v.format !== formatFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        v.title.toLowerCase().includes(q) ||
        v.creatorName.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const recommended = [...filteredVideos].sort((a, b) => {
    const aSub = subscribedCreators.has(a.creatorId) ? 1 : 0;
    const bSub = subscribedCreators.has(b.creatorId) ? 1 : 0;
    if (aSub !== bSub) return bSub - aSub;
    return b.viewsCount - a.viewsCount;
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
          {([
            ['catalog', 'Explorar Vídeos'],
            ['playlists', 'Playlists'],
            ['history', 'Histórico'],
            ['upload', 'Carregar Vídeo'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === key
                  ? 'bg-white dark:bg-[#0D111A] text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'catalog' && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
            {([
              ['all', 'Todos'],
              ['long', 'Longos'],
              ['short', 'Curtos'],
            ] as const).map(([fmt, label]) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  formatFilter === fmt
                    ? 'bg-[#0066FF] text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-600 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {activeVideo && subTab === 'catalog' && (
        <section className="nexora-surface rounded-2xl overflow-hidden grid lg:grid-cols-12">
          <div className="lg:col-span-8 bg-black">
            <video
              key={activeVideo.id}
              src={activeVideo.videoUrl}
              controls
              autoPlay
              onEnded={handleVideoEnded}
              className="w-full aspect-video bg-black"
            />
          </div>
          <div className="lg:col-span-4 p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="text-xs text-slate-500">
                {activeVideo.category} · {activeVideo.format === 'short' ? 'Vídeo Curto' : 'Vídeo Longo'}
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{activeVideo.title}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeVideo.description || 'Sem descrição adicional.'}
              </p>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">{activeVideo.creatorName}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">{activeVideo.viewsCount} visualizações</p>
                </div>
                {activeVideo.creatorId === firebaseUser?.uid ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteVideo(activeVideo.id)}
                    className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    title="Eliminar vídeo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleSubscribe(activeVideo.creatorId)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                      subscribedCreators.has(activeVideo.creatorId)
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        : 'bg-[#0066FF] text-white'
                    }`}
                  >
                    {subscribedCreators.has(activeVideo.creatorId) ? (
                      <UserCheck className="w-3.5 h-3.5" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>{subscribedCreators.has(activeVideo.creatorId) ? 'Subscrito' : 'Subscrever'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleLikeVideo(activeVideo)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <ThumbsUp className="w-3.5 h-3.5 text-[#0066FF]" />
                  <span className="tabular-nums">{activeVideo.likesCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSummarize(activeVideo)}
                  disabled={aiLoading}
                  className="px-3 py-1.5 rounded-lg border border-[#0066FF]/40 text-[#0066FF] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiLoading ? 'A resumir...' : 'Resumir IA'}</span>
                </button>
                {playlists.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        void addVideoToPlaylist(e.target.value, activeVideo.id);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#06080D] text-xs"
                  >
                    <option value="">+ Playlist</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>{pl.title}</option>
                    ))}
                  </select>
                )}
              </div>

              {aiSummary && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#06080D] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <p className="font-semibold text-[#0066FF]">Resumo NEXORA AI</p>
                  <p className="text-slate-700 dark:text-slate-300">{aiSummary.summary}</p>
                  {aiSummary.keyTakeaways && (
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                      {aiSummary.keyTakeaways.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {subTab === 'catalog' && (
        <section>
          {recommended.length === 0 ? (
            <div className="nexora-surface rounded-2xl p-12 text-center">
              <Film className="w-9 h-9 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Catálogo NEXORA Video vazio</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Carregue o seu primeiro vídeo longo ou curto para começar a construir o canal.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('upload')}
                className="nexora-btn-primary px-4 py-2 text-xs"
              >
                Carregar Vídeo
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {recommended.map((video) => (
                <button
                  key={video.id}
                  type="button"
                  onClick={() => openVideo(video)}
                  className="text-left nexora-surface rounded-2xl overflow-hidden hover:border-[#0066FF]/60 transition-all duration-150 cursor-pointer group"
                >
                  <div className="aspect-video bg-slate-950 relative overflow-hidden">
                    <img
                      src={video.thumbnailUrl || '/src/assets/images/creator_studio_thumb_1796464865462.jpg'}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-200"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent flex items-end p-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white">
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{video.format === 'short' ? 'Curto' : 'Vídeo'}</span>
                      </span>
                    </div>
                  </div>
                  <div className="p-4 space-y-1">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">
                      {video.title}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {video.creatorName} · {video.category} · <span className="tabular-nums">{video.viewsCount}</span> views
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {subTab === 'playlists' && (
        <section className="nexora-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ListPlus className="w-4 h-4 text-[#0066FF]" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">As suas Playlists</h3>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={playlistTitle}
              onChange={(e) => setPlaylistTitle(e.target.value)}
              placeholder="Nome da nova playlist..."
              className="nexora-input flex-1 px-3.5 py-2 text-xs"
            />
            <button type="button" onClick={handleCreatePlaylist} className="nexora-btn-primary px-4 py-2 text-xs">
              Criar Playlist
            </button>
          </div>
          {playlists.length === 0 ? (
            <p className="text-xs text-slate-500">Sem playlists criadas.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {playlists.map((pl) => (
                <div key={pl.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{pl.title}</p>
                    <span className="text-xs text-slate-500 tabular-nums">{pl.videoIds.length} vídeos</span>
                  </div>
                  {pl.videoIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const first = videos.find((v) => v.id === pl.videoIds[0]);
                        if (first) void openVideo(first);
                      }}
                      className="text-xs text-[#0066FF] hover:underline cursor-pointer"
                    >
                      Reproduzir Playlist
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {subTab === 'history' && (
        <section className="nexora-surface rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0066FF]" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Histórico de Visualização</h3>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">Ainda não reproduziu nenhum vídeo.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    const found = videos.find((v) => v.id === h.videoId);
                    if (found) void openVideo(found);
                  }}
                  className="w-full text-left py-2.5 text-sm text-slate-800 dark:text-slate-200 hover:text-[#0066FF] cursor-pointer"
                >
                  {h.videoTitle}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {subTab === 'upload' && (
        <form onSubmit={handleUploadVideo} className="nexora-surface rounded-2xl p-6 space-y-4 max-w-2xl">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#0066FF]" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Publicar Vídeo na NEXORA</h3>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Título</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Documentário Arquitetura Digital"
                className="nexora-input px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Categoria</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="nexora-input px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setFormat('long')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                format === 'long' ? 'bg-[#0066FF] text-white' : 'border border-slate-200 dark:border-slate-800'
              }`}
            >
              Vídeo Longo
            </button>
            <button
              type="button"
              onClick={() => setFormat('short')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                format === 'short' ? 'bg-[#0066FF] text-white' : 'border border-slate-200 dark:border-slate-800'
              }`}
            >
              Vídeo Curto
            </button>
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Descrição do vídeo..."
            className="nexora-input px-3.5 py-2.5 text-sm"
          />

          <div>
            <input
              ref={videoFileRef}
              type="file"
              accept="video/mp4,video/webm"
              onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => videoFileRef.current?.click()}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer"
            >
              {videoFile ? `Ficheiro: ${videoFile.name}` : 'Selecionar ficheiro MP4 / WebM'}
            </button>
          </div>

          <button
            type="submit"
            disabled={uploading}
            className="nexora-btn-primary px-5 py-2.5 text-xs disabled:opacity-50"
          >
            {uploading ? 'A carregar vídeo...' : 'Publicar Vídeo'}
          </button>
        </form>
      )}
    </div>
  );
}
