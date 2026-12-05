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
  getDoc,
  getDocs,
  orderBy,
  serverTimestamp,
  increment,
} from 'firebase/firestore';
import {
  Heart,
  MessageSquare,
  Share2,
  Image as ImageIcon,
  Film,
  Sparkles,
  Languages,
  Flag,
  UserPlus,
  UserCheck,
  ShieldBan,
  Send,
  BadgeCheck,
  Trash2,
  Mail,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { PostItem, PostComment, LIMITS, PlatformConfigRecord } from '../types/nexora';
import { t } from '../lib/i18n';

interface FeedModuleProps {
  searchQuery: string;
  onStartDirectChat: (targetUid: string, targetName: string) => void;
}

export function FeedModule({ searchQuery, onStartDirectChat }: FeedModuleProps) {
  const { firebaseUser, profile, idToken, language, sendNotification } = useAuth();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'post' | 'reel' | 'story'>('all');
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [platformAd, setPlatformAd] = useState<PlatformConfigRecord | null>(null);

  // Composer state
  const [postType, setPostType] = useState<'post' | 'reel' | 'story'>('post');
  const [postText, setPostText] = useState('');
  const [hashtagsInput, setHashtagsInput] = useState('');
  const [taggedInput, setTaggedInput] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Comments & Translations
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, PostComment[]>>({});
  const [commentText, setCommentText] = useState('');
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [activeStory, setActiveStory] = useState<PostItem | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const q = query(
      collection(db, 'posts'),
      where('visibility', 'in', ['public', 'followers']),
      limit(60)
    );

    const unsub = onSnapshot(
      q,
      async (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PostItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setPosts(list);
        setLoading(false);

        // Restore persisted likes state for current user
        const likedChecks = await Promise.all(
          list.slice(0, 30).map(async (p) => {
            try {
              const likeSnap = await getDoc(doc(db, 'posts', p.id, 'likes', firebaseUser.uid));
              return likeSnap.exists() ? p.id : null;
            } catch {
              return null;
            }
          })
        );
        setLikedPostIds(new Set(likedChecks.filter((id): id is string => Boolean(id))));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts')
    );

    const unsubFollows = onSnapshot(
      query(collection(db, 'follows'), where('followerId', '==', firebaseUser.uid), limit(100)),
      (snap) => {
        setFollowingIds(new Set(snap.docs.map((d) => String(d.data().targetUserId))));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
    );

    const unsubBlocks = onSnapshot(
      query(collection(db, 'blocks'), where('blockerId', '==', firebaseUser.uid), limit(100)),
      (snap) => {
        setBlockedIds(new Set(snap.docs.map((d) => String(d.data().blockedUserId))));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'blocks')
    );

    const unsubConfig = onSnapshot(
      query(collection(db, 'platformConfig'), limit(1)),
      (snap) => {
        if (!snap.empty) {
          setPlatformAd(snap.docs[0].data() as PlatformConfigRecord);
        }
      },
      () => {}
    );

    return () => {
      unsub();
      unsubFollows();
      unsubBlocks();
      unsubConfig();
    };
  }, [firebaseUser]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaFile(file);
    setMediaPreview(URL.createObjectURL(file));
  };

  const handleGenerateCaption = async () => {
    if (!postText.trim() || postText.trim().length < 2) {
      setComposerError('Escreva uma ideia ou tema no campo de texto para a IA gerar a legenda.');
      return;
    }
    setComposerError(null);
    setAiBusy(true);
    try {
      const res = await apiFetch<{ caption?: string; hashtags?: string[] }>(
        '/api/ai/captions',
        {
          method: 'POST',
          body: JSON.stringify({ topic: postText.trim(), format: postType, language }),
        },
        idToken
      );
      if (res.caption) setPostText(res.caption.slice(0, LIMITS.POST_TEXT_MAX));
      if (Array.isArray(res.hashtags) && res.hashtags.length > 0) {
        setHashtagsInput(res.hashtags.map((h) => h.replace(/^#/, '')).join(', '));
      }
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Erro ao gerar legenda com IA.');
    } finally {
      setAiBusy(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!postText.trim() && !mediaFile) {
      setComposerError('Adicione texto ou um ficheiro multimédia.');
      return;
    }
    setComposerError(null);
    setPublishing(true);

    try {
      let mediaUrl = '';
      let mediaType: 'none' | 'image' | 'video' = 'none';

      if (mediaFile) {
        const uploaded = await uploadMediaFile(mediaFile, mediaFile.name, idToken);
        mediaUrl = uploaded.url;
        mediaType = uploaded.mimeType.startsWith('video/') ? 'video' : 'image';
      }

      const parsedTags = hashtagsInput
        .split(/[,\s#]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 10);

      const parsedMentions = taggedInput
        .split(/[,\s@]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);

      await addDoc(collection(db, 'posts'), {
        authorId: firebaseUser.uid,
        authorName: profile.displayName.slice(0, 80),
        authorAvatar: (profile.avatarUrl || '').slice(0, 500),
        authorVerified: Boolean(profile.isVerified),
        type: postType,
        visibility,
        text: postText.trim().slice(0, LIMITS.POST_TEXT_MAX),
        mediaUrl,
        mediaType,
        hashtags: parsedTags,
        taggedUserIds: parsedMentions,
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setPostText('');
      setHashtagsInput('');
      setTaggedInput('');
      setMediaFile(null);
      setMediaPreview(null);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Erro ao publicar.');
    } finally {
      setPublishing(false);
    }
  };

  const toggleLike = async (post: PostItem) => {
    if (!firebaseUser || !profile) return;
    const likeRef = doc(db, 'posts', post.id, 'likes', firebaseUser.uid);
    const postRef = doc(db, 'posts', post.id);
    const alreadyLiked = likedPostIds.has(post.id);

    try {
      if (alreadyLiked) {
        await deleteDoc(likeRef);
        await updateDoc(postRef, {
          likesCount: Math.max(0, post.likesCount - 1),
          updatedAt: serverTimestamp(),
        });
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          next.delete(post.id);
          return next;
        });
      } else {
        await setDoc(likeRef, {
          userId: firebaseUser.uid,
          reaction: 'like',
          createdAt: serverTimestamp(),
        });
        await updateDoc(postRef, {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        setLikedPostIds((prev) => new Set(prev).add(post.id));
        void sendNotification(post.authorId, 'like', `${profile.displayName} gostou da sua publicação.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/likes`);
    }
  };

  const loadComments = async (postId: string) => {
    if (openCommentsId === postId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(postId);
    try {
      const snap = await getDocs(
        query(collection(db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(30))
      );
      setCommentsMap((prev) => ({
        ...prev,
        [postId]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostComment, 'id'>) })),
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `posts/${postId}/comments`);
    }
  };

  const submitComment = async (post: PostItem) => {
    if (!firebaseUser || !profile || !commentText.trim()) return;
    const text = commentText.trim().slice(0, LIMITS.COMMENT_TEXT_MAX);
    try {
      const docRef = await addDoc(collection(db, 'posts', post.id, 'comments'), {
        authorId: firebaseUser.uid,
        authorName: profile.displayName,
        text,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setCommentsMap((prev) => ({
        ...prev,
        [post.id]: [
          ...(prev[post.id] || []),
          { id: docRef.id, authorId: firebaseUser.uid, authorName: profile.displayName, text },
        ],
      }));
      setCommentText('');
      void sendNotification(post.authorId, 'comment', `${profile.displayName} comentou: "${text.slice(0, 60)}"`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments`);
    }
  };

  const handleShare = async (post: PostItem) => {
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        sharesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${window.location.origin}/?post=${post.id}`).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteDoc(doc(db, 'posts', postId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
    }
  };

  const toggleFollow = async (targetUserId: string) => {
    if (!firebaseUser || !profile || targetUserId === firebaseUser.uid) return;
    const followId = `${firebaseUser.uid}_${targetUserId}`;
    const ref = doc(db, 'follows', followId);
    try {
      if (followingIds.has(targetUserId)) {
        await deleteDoc(ref);
      } else {
        await setDoc(ref, {
          followerId: firebaseUser.uid,
          targetUserId,
          createdAt: serverTimestamp(),
        });
        void sendNotification(targetUserId, 'follow', `${profile.displayName} começou a seguir-lhe.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
    }
  };

  const handleBlockUser = async (targetUserId: string) => {
    if (!firebaseUser || targetUserId === firebaseUser.uid) return;
    const blockId = `${firebaseUser.uid}_${targetUserId}`;
    try {
      await setDoc(doc(db, 'blocks', blockId), {
        blockerId: firebaseUser.uid,
        blockedUserId: targetUserId,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `blocks/${blockId}`);
    }
  };

  const handleTranslatePost = async (post: PostItem) => {
    if (!post.text) return;
    try {
      const res = await apiFetch<{ translatedText: string }>(
        '/api/ai/translate',
        {
          method: 'POST',
          body: JSON.stringify({ text: post.text, targetLanguage: language }),
        },
        idToken
      );
      setTranslations((prev) => ({ ...prev, [post.id]: res.translatedText }));
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Tradução indisponível.');
    }
  };

  const submitReport = async () => {
    if (!firebaseUser || !reportTargetId || reportReason.trim().length < 3) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: firebaseUser.uid,
        targetType: 'post',
        targetId: reportTargetId,
        reason: reportReason.trim().slice(0, LIMITS.REASON_MAX),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReportTargetId(null);
      setReportReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  };

  const nowMs = Date.now();
  const stories24h = posts.filter((p) => {
    if (p.type !== 'story' || blockedIds.has(p.authorId)) return false;
    const createdMs = p.createdAt?.toMillis ? p.createdAt.toMillis() : nowMs;
    return nowMs - createdMs <= 24 * 60 * 60 * 1000;
  });

  const visiblePosts = posts.filter((p) => {
    if (blockedIds.has(p.authorId)) return false;
    if (p.visibility === 'followers' && p.authorId !== firebaseUser?.uid && !followingIds.has(p.authorId)) {
      return false;
    }
    if (filterType !== 'all' && p.type !== filterType) return false;
    if (activeHashtag && !p.hashtags?.includes(activeHashtag)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchText = p.text.toLowerCase().includes(q) || p.authorName.toLowerCase().includes(q);
      const matchTags = p.hashtags?.some((tag) => tag.toLowerCase().includes(q));
      return matchText || Boolean(matchTags);
    }
    return true;
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {platformAd?.adActive && platformAd.adHeadline && (
        <div className="rounded-2xl p-5 border border-[#0066FF]/35 bg-[#0066FF]/[0.06] flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0066FF]">Patrocinado NEXORA</p>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
              {platformAd.adHeadline}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{platformAd.adBody}</p>
          </div>
        </div>
      )}

      {/* Stories 24h Strip */}
      <section className="nexora-surface rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Stories 24 Horas</h2>
          <span className="text-xs text-slate-500 tabular-nums">{stories24h.length} ativos</span>
        </div>
        {stories24h.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nenhum story publicado nas últimas 24 horas. Selecione "Story 24h" no compositor abaixo para publicar.
          </p>
        ) : (
          <div className="flex items-center gap-3.5 overflow-x-auto pb-1">
            {stories24h.map((story) => (
              <button
                key={story.id}
                type="button"
                onClick={() => setActiveStory(story)}
                className="shrink-0 w-28 text-left group cursor-pointer"
              >
                <div className="w-28 h-40 rounded-xl overflow-hidden border-2 border-[#0066FF] bg-slate-950 relative">
                  {story.mediaUrl ? (
                    <img
                      src={story.mediaUrl}
                      alt={story.authorName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full p-3 flex items-end bg-gradient-to-br from-[#0066FF]/40 to-slate-950">
                      <p className="text-xs text-white line-clamp-4">{story.text}</p>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent" />
                </div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate mt-1.5">
                  {story.authorName}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Post / Reel / Story Composer */}
      <form onSubmit={handlePublish} className="nexora-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
            {(['post', 'reel', 'story'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setPostType(tp)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  postType === tp
                    ? 'bg-white dark:bg-[#0D111A] text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tp === 'post' ? 'Publicação' : tp === 'reel' ? 'Reel' : 'Story 24h'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'public' | 'followers')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#06080D] text-xs"
            >
              <option value="public">Público</option>
              <option value="followers">Seguidores</option>
            </select>
            <button
              type="button"
              onClick={handleGenerateCaption}
              disabled={aiBusy}
              className="px-3 py-1.5 rounded-lg border border-[#0066FF]/40 text-[#0066FF] hover:bg-[#0066FF]/10 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiBusy ? 'A gerar...' : 'Legenda IA'}</span>
            </button>
          </div>
        </div>

        <textarea
          value={postText}
          onChange={(e) => setPostText(e.target.value)}
          maxLength={LIMITS.POST_TEXT_MAX}
          rows={3}
          placeholder="Partilhe novidades, ideias, fotos ou vídeos curtos com o mundo..."
          className="nexora-input px-4 py-3 text-sm resize-y"
        />

        <div className="grid sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={hashtagsInput}
            onChange={(e) => setHashtagsInput(e.target.value)}
            placeholder="Hashtags (ex: tecnologia, design, musica)"
            className="nexora-input px-3.5 py-2 text-xs"
          />
          <input
            type="text"
            value={taggedInput}
            onChange={(e) => setTaggedInput(e.target.value)}
            placeholder="Marcar pessoas (ex: @sofia, @tiago)"
            className="nexora-input px-3.5 py-2 text-xs"
          />
        </div>

        {mediaPreview && (
          <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 max-h-80">
            {mediaFile?.type.startsWith('video/') ? (
              <video src={mediaPreview} controls className="w-full max-h-80 bg-black" />
            ) : (
              <img src={mediaPreview} alt="Preview" className="w-full max-h-80 object-cover" />
            )}
            <button
              type="button"
              onClick={() => {
                setMediaFile(null);
                setMediaPreview(null);
              }}
              className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-black/75 text-white hover:bg-black cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {composerError && <p className="text-xs text-red-500">{composerError}</p>}

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={handleFilePick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ImageIcon className="w-4 h-4 text-[#0066FF]" />
              <span>Foto / Vídeo</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={publishing}
            className="nexora-btn-primary px-5 py-2.5 text-xs disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {publishing ? 'A publicar...' : t(language, 'publish')}
          </button>
        </div>
      </form>

      {/* Feed Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
          {(['all', 'post', 'reel', 'story'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterType(tab)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterType === tab
                  ? 'bg-white dark:bg-[#0D111A] text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab === 'all' ? 'Tudo' : tab === 'post' ? 'Publicações' : tab === 'reel' ? 'Reels' : 'Stories'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          {activeHashtag && (
            <button
              type="button"
              onClick={() => setActiveHashtag(null)}
              className="text-[#0066FF] hover:underline cursor-pointer"
            >
              Filtro #{activeHashtag} ×
            </button>
          )}
          <span className="tabular-nums">{visiblePosts.length} itens</span>
        </div>
      </div>

      {/* Feed Items */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-100 dark:bg-[#0B0F17] animate-pulse" />
          ))}
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="nexora-surface rounded-2xl p-12 text-center">
          <Film className="w-9 h-9 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Sem publicações no feed</p>
          <p className="text-xs text-slate-500 mt-1">
            Publique uma fotografia, texto, reel ou story acima para começar.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => {
            const isOwn = post.authorId === firebaseUser?.uid;
            const isFollowing = followingIds.has(post.authorId);
            const liked = likedPostIds.has(post.id);

            return (
              <article key={post.id} className="nexora-surface rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#0066FF]/15 text-[#0066FF] font-bold flex items-center justify-center shrink-0 overflow-hidden">
                      {post.authorAvatar ? (
                        <img
                          src={post.authorAvatar}
                          alt={post.authorName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        post.authorName.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {post.authorName}
                        </span>
                        {post.authorVerified && <BadgeCheck className="w-4 h-4 text-[#0066FF] shrink-0" />}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span>{post.type === 'reel' ? 'Reel' : post.type === 'story' ? 'Story 24h' : 'Publicação'}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {post.createdAt?.toDate ? post.createdAt.toDate().toLocaleString() : 'Agora mesmo'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isOwn ? (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        title="Eliminar publicação"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartDirectChat(post.authorId, post.authorName)}
                          title="Enviar mensagem direta"
                          className="p-2 rounded-lg text-slate-500 hover:text-[#0066FF] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Mail className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFollow(post.authorId)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                            isFollowing
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                              : 'bg-[#0066FF] text-white hover:bg-[#0052CC]'
                          }`}
                        >
                          {isFollowing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                          <span>{isFollowing ? t(language, 'following') : t(language, 'follow')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBlockUser(post.authorId)}
                          title={t(language, 'block')}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ShieldBan className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setReportTargetId(post.id)}
                          title={t(language, 'report')}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Flag className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {post.text && (
                  <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {post.text}
                  </p>
                )}

                {translations[post.id] && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#06080D] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-[#0066FF]">Tradução IA: </span>
                    {translations[post.id]}
                  </div>
                )}

                {((post.hashtags && post.hashtags.length > 0) || (post.taggedUserIds && post.taggedUserIds.length > 0)) && (
                  <div className="flex flex-wrap gap-3 text-xs">
                    {post.hashtags?.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setActiveHashtag(tag)}
                        className="text-[#0066FF] hover:underline cursor-pointer"
                      >
                        #{tag}
                      </button>
                    ))}
                    {post.taggedUserIds?.map((person) => (
                      <span key={person} className="text-slate-500">
                        @{person}
                      </span>
                    ))}
                  </div>
                )}

                {post.mediaUrl && post.mediaType === 'image' && (
                  <img
                    src={post.mediaUrl}
                    alt={post.authorName}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[480px] object-cover rounded-xl border border-slate-200 dark:border-slate-800"
                  />
                )}

                {post.mediaUrl && post.mediaType === 'video' && (
                  <video
                    src={post.mediaUrl}
                    controls
                    className="w-full max-h-[480px] rounded-xl bg-black border border-slate-200 dark:border-slate-800"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/70">
                  <div className="flex items-center gap-5">
                    <button
                      type="button"
                      onClick={() => toggleLike(post)}
                      className={`flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        liked ? 'text-rose-500' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                      <span className="tabular-nums">{post.likesCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => loadComments(post.id)}
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span className="tabular-nums">{post.commentsCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShare(post)}
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span className="tabular-nums">{post.sharesCount}</span>
                    </button>
                  </div>

                  {post.text && (
                    <button
                      type="button"
                      onClick={() => handleTranslatePost(post)}
                      className="flex items-center gap-1.5 text-xs font-medium text-[#0066FF] hover:underline cursor-pointer"
                    >
                      <Languages className="w-3.5 h-3.5" />
                      <span>{t(language, 'translate')}</span>
                    </button>
                  )}
                </div>

                {openCommentsId === post.id && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/70 space-y-3">
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {(commentsMap[post.id] || []).map((c) => (
                        <div key={c.id} className="text-xs bg-slate-50 dark:bg-[#06080D] p-3 rounded-xl">
                          <span className="font-semibold text-slate-900 dark:text-white mr-2">
                            {c.authorName}
                          </span>
                          <span className="text-slate-700 dark:text-slate-300">{c.text}</span>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Escreva um comentário..."
                        className="nexora-input flex-1 px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => submitComment(post)}
                        className="p-2.5 rounded-xl bg-[#0066FF] text-white hover:bg-[#0052CC] cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Story Modal */}
      {activeStory && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0B0F17] border border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 flex items-center justify-between border-b border-slate-800 text-white">
              <span className="text-sm font-semibold">{activeStory.authorName}</span>
              <button type="button" onClick={() => setActiveStory(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {activeStory.mediaUrl && (
              <img src={activeStory.mediaUrl} alt={activeStory.authorName} className="w-full max-h-[65vh] object-contain bg-black" />
            )}
            {activeStory.text && <p className="p-4 text-sm text-slate-200">{activeStory.text}</p>}
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTargetId && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full nexora-surface rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Denunciar Publicação</h3>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              rows={3}
              placeholder="Descreva o motivo da denúncia..."
              className="nexora-input px-3.5 py-2.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTargetId(null)}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer"
              >
                {t(language, 'cancel')}
              </button>
              <button
                type="button"
                onClick={submitReport}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 text-white cursor-pointer"
              >
                Enviar Denúncia
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
