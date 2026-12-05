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
  getDocs,
  serverTimestamp,
  arrayUnion,
} from 'firebase/firestore';
import {
  Send,
  Paperclip,
  Mic,
  Square,
  Phone,
  Video,
  Search,
  Plus,
  CheckCheck,
  Languages,
  Users,
  FileText,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { ConversationItem, ChatMessageItem, UserPublicProfile, LIMITS } from '../types/nexora';
import { t } from '../lib/i18n';

interface MessagesModuleProps {
  directTarget?: { uid: string; name: string } | null;
  onClearDirectTarget?: () => void;
}

export function MessagesModule({ directTarget, onClearDirectTarget }: MessagesModuleProps) {
  const { firebaseUser, profile, idToken, language, sendNotification } = useAuth();
  const { onlineUserIds, joinRoom, leaveRoom, sendWs, subscribeWs, startCall } = useRealtime();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selectedConv, setSelectedConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [usersList, setUsersList] = useState<UserPublicProfile[]>([]);
  const [convSearch, setConvSearch] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatType, setNewChatType] = useState<'direct' | 'group'>('direct');
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  const [textInput, setTextInput] = useState('');
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [translatedMsgs, setTranslatedMsgs] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const q = query(
      collection(db, 'conversations'),
      where('memberIds', 'array-contains', firebaseUser.uid),
      limit(50)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ConversationItem, 'id'>) }))
          .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
        setConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    getDocs(query(collection(db, 'users'), where('isSuspended', '==', false), limit(50)))
      .then((snap) => {
        setUsersList(
          snap.docs
            .map((d) => d.data() as UserPublicProfile)
            .filter((u) => u.uid !== firebaseUser.uid)
        );
      })
      .catch((err) => handleFirestoreError(err, OperationType.LIST, 'users'));

    return unsub;
  }, [firebaseUser]);

  // Auto-open or create direct conversation when launched from Feed
  useEffect(() => {
    if (!directTarget || !firebaseUser) return;
    const existing = conversations.find(
      (c) => c.type === 'direct' && c.memberIds.includes(directTarget.uid)
    );
    if (existing) {
      setSelectedConv(existing);
      onClearDirectTarget?.();
    } else {
      const members = [firebaseUser.uid, directTarget.uid];
      addDoc(collection(db, 'conversations'), {
        type: 'direct',
        title: directTarget.name.slice(0, 100),
        memberIds: members,
        createdBy: firebaseUser.uid,
        lastMessageText: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
        .then((ref) => {
          setSelectedConv({
            id: ref.id,
            type: 'direct',
            title: directTarget.name,
            memberIds: members,
            createdBy: firebaseUser.uid,
            lastMessageText: '',
          });
          onClearDirectTarget?.();
        })
        .catch(() => {});
    }
  }, [directTarget, firebaseUser, conversations, onClearDirectTarget]);

  useEffect(() => {
    if (!selectedConv || !firebaseUser) return;
    const roomId = `conv:${selectedConv.id}`;
    joinRoom(roomId);

    const q = query(
      collection(db, 'conversations', selectedConv.id, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(80)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessageItem, 'id'>) }));
        setMessages(list);

        list.forEach((msg) => {
          if (msg.senderId !== firebaseUser.uid && !msg.readBy.includes(firebaseUser.uid)) {
            updateDoc(doc(db, 'conversations', selectedConv.id, 'messages', msg.id), {
              readBy: arrayUnion(firebaseUser.uid),
            }).catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `conversations/${selectedConv.id}/messages`)
    );

    const unsubWs = subscribeWs((ev) => {
      if (ev.type === 'chat:typing' && ev.roomId === roomId && ev.uid !== firebaseUser.uid) {
        setTypingUser(ev.isTyping ? String(ev.displayName || 'Utilizador') : null);
      }
    });

    return () => {
      leaveRoom(roomId);
      unsub();
      unsubWs();
      setTypingUser(null);
    };
  }, [selectedConv, firebaseUser, joinRoom, leaveRoom, subscribeWs]);

  const handleCreateConversation = async () => {
    if (!firebaseUser || selectedMemberIds.length === 0) return;
    const members = Array.from(new Set([firebaseUser.uid, ...selectedMemberIds])).slice(0, 50);
    const title =
      newChatType === 'group'
        ? groupTitle.trim() || 'Grupo NEXORA'
        : usersList.find((u) => u.uid === selectedMemberIds[0])?.displayName || 'Conversa Privada';

    try {
      const ref = await addDoc(collection(db, 'conversations'), {
        type: newChatType,
        title: title.slice(0, 100),
        memberIds: members,
        createdBy: firebaseUser.uid,
        lastMessageText: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowNewChat(false);
      setGroupTitle('');
      setSelectedMemberIds([]);
      setSelectedConv({
        id: ref.id,
        type: newChatType,
        title,
        memberIds: members,
        createdBy: firebaseUser.uid,
        lastMessageText: '',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'conversations');
    }
  };

  const sendMessageRecord = async (
    type: ChatMessageItem['type'],
    text: string,
    mediaUrl = '',
    fileName = ''
  ) => {
    if (!firebaseUser || !profile || !selectedConv) return;
    try {
      await addDoc(collection(db, 'conversations', selectedConv.id, 'messages'), {
        senderId: firebaseUser.uid,
        senderName: profile.displayName.slice(0, 80),
        type,
        text: text.slice(0, LIMITS.MESSAGE_TEXT_MAX),
        mediaUrl: mediaUrl.slice(0, 500),
        fileName: fileName.slice(0, 160),
        readBy: [firebaseUser.uid],
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'conversations', selectedConv.id), {
        lastMessageText: (text || fileName || type).slice(0, 280),
        updatedAt: serverTimestamp(),
      });
      sendWs({
        type: 'chat:typing',
        roomId: `conv:${selectedConv.id}`,
        isTyping: false,
      });
      const recipientId = selectedConv.memberIds.find((id) => id !== firebaseUser.uid);
      if (recipientId) {
        void sendNotification(recipientId, 'message', `Nova mensagem de ${profile.displayName}`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `conversations/${selectedConv.id}/messages`);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    const msg = textInput.trim();
    setTextInput('');
    await sendMessageRecord('text', msg);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const uploaded = await uploadMediaFile(file, file.name, idToken);
      let msgType: ChatMessageItem['type'] = 'document';
      if (uploaded.mimeType.startsWith('image/')) msgType = 'image';
      else if (uploaded.mimeType.startsWith('video/')) msgType = 'video';
      else if (uploaded.mimeType.startsWith('audio/')) msgType = 'audio';

      await sendMessageRecord(msgType, '', uploaded.url, uploaded.originalName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro no envio de ficheiro.');
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        try {
          const uploaded = await uploadMediaFile(blob, `voice_${Date.now()}.webm`, idToken);
          await sendMessageRecord('audio', 'Mensagem de voz', uploaded.url, 'voice.webm');
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao enviar áudio.');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setErrorMsg('Permissão de microfone necessária para gravar mensagens de voz.');
    }
  };

  const handleTranslateMsg = async (msg: ChatMessageItem) => {
    if (!msg.text) return;
    try {
      const res = await apiFetch<{ translatedText: string }>(
        '/api/ai/translate',
        {
          method: 'POST',
          body: JSON.stringify({ text: msg.text, targetLanguage: language }),
        },
        idToken
      );
      setTranslatedMsgs((prev) => ({ ...prev, [msg.id]: res.translatedText }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha na tradução.');
    }
  };

  const filteredConvs = conversations.filter((c) =>
    c.title.toLowerCase().includes(convSearch.toLowerCase()) ||
    c.lastMessageText.toLowerCase().includes(convSearch.toLowerCase())
  );

  const peerUid =
    selectedConv && selectedConv.type === 'direct'
      ? selectedConv.memberIds.find((id) => id !== firebaseUser?.uid) || null
      : null;
  const isPeerOnline = peerUid ? onlineUserIds.includes(peerUid) : false;

  return (
    <div className="max-w-6xl mx-auto nexora-surface rounded-2xl overflow-hidden grid md:grid-cols-12 min-h-[650px]">
      {/* Conversations Sidebar */}
      <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Mensagens em Tempo Real</h2>
            <button
              type="button"
              onClick={() => setShowNewChat((v) => !v)}
              className="p-2 rounded-xl bg-[#0066FF] text-white hover:bg-[#0052CC] cursor-pointer transition-colors"
              title="Nova conversa ou grupo"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Pesquisar conversas..."
              className="nexora-input pl-8 pr-3 py-2 text-xs"
            />
          </div>
        </div>

        {showNewChat && (
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#06080D] space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setNewChatType('direct')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-lg ${
                  newChatType === 'direct' ? 'bg-[#0066FF] text-white' : 'bg-white dark:bg-[#0D111A] text-slate-600'
                }`}
              >
                Privada
              </button>
              <button
                type="button"
                onClick={() => setNewChatType('group')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-lg ${
                  newChatType === 'group' ? 'bg-[#0066FF] text-white' : 'bg-white dark:bg-[#0D111A] text-slate-600'
                }`}
              >
                Grupo
              </button>
            </div>
            {newChatType === 'group' && (
              <input
                type="text"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Nome do grupo"
                className="nexora-input px-3 py-2 text-xs"
              />
            )}
            <div className="max-h-36 overflow-y-auto space-y-1">
              {usersList.length === 0 ? (
                <p className="text-xs text-slate-500">Outros utilizadores aparecerão aqui após o registo.</p>
              ) : (
                usersList.map((u) => {
                  const checked = selectedMemberIds.includes(u.uid);
                  const online = onlineUserIds.includes(u.uid);
                  return (
                    <label key={u.uid} className="flex items-center justify-between text-xs p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            if (newChatType === 'direct') {
                              setSelectedMemberIds([u.uid]);
                            } else {
                              setSelectedMemberIds((prev) =>
                                checked ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]
                              );
                            }
                          }}
                        />
                        <span>{u.displayName}</span>
                      </span>
                      <span className="text-[11px] text-slate-400">{online ? 'Online' : 'Offline'}</span>
                    </label>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onClick={handleCreateConversation}
              disabled={selectedMemberIds.length === 0}
              className="nexora-btn-primary w-full py-2 text-xs disabled:opacity-40"
            >
              Iniciar Conversa
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {filteredConvs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Sem conversas. Clique em + para iniciar uma conversa privada ou grupo.
            </div>
          ) : (
            filteredConvs.map((conv) => {
              const otherId = conv.type === 'direct' ? conv.memberIds.find((m) => m !== firebaseUser?.uid) : null;
              const online = otherId ? onlineUserIds.includes(otherId) : false;
              const active = selectedConv?.id === conv.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedConv(conv)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    active ? 'bg-[#0066FF]/10' : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {conv.title}
                    </span>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {conv.type === 'group' ? `${conv.memberIds.length} membros` : online ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-1">
                    {conv.lastMessageText || 'Sem mensagens ainda'}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Chat Area */}
      <section className="md:col-span-8 flex flex-col bg-slate-50/40 dark:bg-[#06080D]/60">
        {!selectedConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <Users className="w-10 h-10 text-slate-400 mb-3" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Selecione uma conversa</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Mensagens de texto, voz, fotos, vídeos, documentos e chamadas WebRTC diretas em tempo real.
            </p>
          </div>
        ) : (
          <>
            <header className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{selectedConv.title}</h3>
                <p className="text-xs text-slate-500">
                  {typingUser
                    ? `${typingUser} está a escrever...`
                    : selectedConv.type === 'group'
                    ? `${selectedConv.memberIds.length} participantes`
                    : isPeerOnline
                    ? t(language, 'online')
                    : t(language, 'offline')}
                </p>
              </div>
              {peerUid && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startCall(peerUid, selectedConv.title, 'audio')}
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title={t(language, 'audioCall')}
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startCall(peerUid, selectedConv.title, 'video')}
                    className="p-2 rounded-xl bg-[#0066FF] text-white hover:bg-[#0052CC] cursor-pointer"
                    title={t(language, 'videoCall')}
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              )}
            </header>

            <div className="flex-1 p-4 overflow-y-auto space-y-3 max-h-[460px]">
              {messages.map((m) => {
                const mine = m.senderId === firebaseUser?.uid;
                const readByOther = m.readBy.some((id) => id !== m.senderId);
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[78%] rounded-2xl p-3.5 space-y-1.5 ${
                        mine
                          ? 'bg-[#0066FF] text-white shadow-[0_4px_14px_-4px_rgba(0,102,255,0.45)]'
                          : 'bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {!mine && <p className="text-[11px] font-semibold opacity-75">{m.senderName}</p>}

                      {m.type === 'image' && m.mediaUrl && (
                        <img src={m.mediaUrl} alt={m.fileName || 'Imagem'} className="rounded-xl max-h-60 object-cover" />
                      )}
                      {m.type === 'video' && m.mediaUrl && (
                        <video src={m.mediaUrl} controls className="rounded-xl max-h-60 bg-black" />
                      )}
                      {m.type === 'audio' && m.mediaUrl && (
                        <audio src={m.mediaUrl} controls className="max-w-full" />
                      )}
                      {m.type === 'document' && m.mediaUrl && (
                        <a
                          href={m.mediaUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2 text-xs underline"
                        >
                          <FileText className="w-4 h-4" />
                          <span>{m.fileName || 'Documento'}</span>
                        </a>
                      )}
                      {m.text && <p className="text-sm whitespace-pre-wrap">{m.text}</p>}

                      {translatedMsgs[m.id] && (
                        <p className="text-xs opacity-90 pt-1 border-t border-white/20">
                          IA: {translatedMsgs[m.id]}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-3 pt-0.5 text-[10px] opacity-75">
                        {m.text && (
                          <button
                            type="button"
                            onClick={() => handleTranslateMsg(m)}
                            className="flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <Languages className="w-3 h-3" />
                            <span>Traduzir</span>
                          </button>
                        )}
                        {mine && (
                          <span className="flex items-center gap-1 ml-auto">
                            <CheckCheck className={`w-3.5 h-3.5 ${readByOther ? 'text-sky-200' : 'opacity-60'}`} />
                            <span>{readByOther ? 'Lida' : 'Enviada'}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {errorMsg && <p className="px-4 py-1 text-xs text-red-500">{errorMsg}</p>}

            <form
              onSubmit={handleSendText}
              className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] flex items-center gap-2"
            >
              <input ref={fileRef} type="file" onChange={handleFileUpload} className="hidden" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title={t(language, 'attachFile')}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleVoiceRecording}
                title={t(language, 'voiceNote')}
                className={`p-2.5 rounded-xl border cursor-pointer ${
                  recording
                    ? 'border-red-500 bg-red-600 text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={textInput}
                onChange={(e) => {
                  setTextInput(e.target.value);
                  sendWs({
                    type: 'chat:typing',
                    roomId: `conv:${selectedConv.id}`,
                    isTyping: e.target.value.length > 0,
                  });
                }}
                placeholder="Escreva uma mensagem..."
                className="nexora-input flex-1 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                className="nexora-btn-primary px-4 py-2 text-xs flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t(language, 'send')}</span>
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
