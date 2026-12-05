import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from './AuthContext';

export interface ActiveCallState {
  peerUid: string;
  peerName: string;
  mode: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connected';
}

interface WsListener {
  (event: Record<string, unknown>): void;
}

interface RealtimeContextValue {
  wsConnected: boolean;
  onlineUserIds: string[];
  roomCounts: Record<string, number>;
  joinRoom: (roomId: string) => void;
  leaveRoom: (roomId: string) => void;
  sendWs: (payload: Record<string, unknown>) => void;
  subscribeWs: (listener: WsListener) => () => void;
  callState: ActiveCallState | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  callError: string | null;
  startCall: (targetUid: string, targetName: string, mode: 'audio' | 'video') => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  endCall: () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, idToken } = useAuth();
  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<WsListener>>(new Set());
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [roomCounts, setRoomCounts] = useState<Record<string, number>>({});
  const [callState, setCallState] = useState<ActiveCallState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [callError, setCallError] = useState<string | null>(null);

  const cleanupCallMedia = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    setLocalStream((prev) => {
      prev?.getTracks().forEach((track) => track.stop());
      return null;
    });
    setRemoteStream(null);
    pendingOfferRef.current = null;
    setCallState(null);
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const createPeerConnection = useCallback((peerUid: string) => {
    const pc = new RTCPeerConnection(ICE_CONFIG);
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendWs({
          type: 'webrtc:signal',
          targetUid: peerUid,
          signalType: 'ice-candidate',
          payload: e.candidate.toJSON(),
        });
      }
    };
    pc.ontrack = (e) => {
      if (e.streams && e.streams[0]) {
        setRemoteStream(e.streams[0]);
      }
    };
    pcRef.current = pc;
    return pc;
  }, [sendWs]);

  useEffect(() => {
    if (!firebaseUser || !idToken || !firebaseUser.emailVerified) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
      return;
    }

    let closedByEffect = false;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    const connect = () => {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            token: idToken,
            displayName: profile?.displayName || firebaseUser.displayName || 'NEXORA User',
          })
        );
      };

      ws.onmessage = async (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === 'auth:ok') {
          setWsConnected(true);
        } else if (data.type === 'presence:update' && Array.isArray(data.onlineUserIds)) {
          setOnlineUserIds(data.onlineUserIds.filter((id): id is string => typeof id === 'string'));
        } else if (data.type === 'room:stats' && typeof data.roomId === 'string') {
          setRoomCounts((prev) => ({
            ...prev,
            [data.roomId as string]: Number(data.activeCount || 0),
          }));
        } else if (data.type === 'webrtc:unavailable') {
          setCallError('Utilizador indisponível ou offline neste momento.');
          cleanupCallMedia();
        } else if (data.type === 'webrtc:signal') {
          const fromUid = String(data.fromUid || '');
          const fromName = String(data.fromName || 'Utilizador');
          const signalType = String(data.signalType || '');
          const mode = data.callMode === 'video' ? 'video' : 'audio';

          if (signalType === 'offer' && data.payload) {
            pendingOfferRef.current = data.payload as RTCSessionDescriptionInit;
            setCallError(null);
            setCallState({
              peerUid: fromUid,
              peerName: fromName,
              mode,
              direction: 'incoming',
              status: 'ringing',
            });
          } else if (signalType === 'answer' && data.payload && pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.payload as RTCSessionDescriptionInit));
            setCallState((prev) => (prev ? { ...prev, status: 'connected' } : prev));
          } else if (signalType === 'ice-candidate' && data.payload && pcRef.current) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(data.payload as RTCIceCandidateInit));
            } catch {
              // ignore stale candidate
            }
          } else if (signalType === 'hangup' || signalType === 'reject') {
            cleanupCallMedia();
          }
        }

        for (const listener of listenersRef.current) {
          listener(data);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByEffect) {
          setTimeout(() => {
            if (!closedByEffect) connect();
          }, 3000);
        }
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
    };
  }, [firebaseUser, idToken, profile?.displayName, cleanupCallMedia]);

  const joinRoom = useCallback((roomId: string) => {
    sendWs({ type: 'room:join', roomId });
  }, [sendWs]);

  const leaveRoom = useCallback((roomId: string) => {
    sendWs({ type: 'room:leave', roomId });
  }, [sendWs]);

  const subscribeWs = useCallback((listener: WsListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const startCall = async (targetUid: string, targetName: string, mode: 'audio' | 'video') => {
    setCallError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
      setLocalStream(stream);
      const pc = createPeerConnection(targetUid);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      setCallState({
        peerUid: targetUid,
        peerName: targetName,
        mode,
        direction: 'outgoing',
        status: 'ringing',
      });

      sendWs({
        type: 'webrtc:signal',
        targetUid,
        signalType: 'offer',
        callMode: mode,
        payload: offer,
      });
    } catch (err) {
      setCallError(err instanceof Error ? err.message : 'Permissão de microfone/câmara necessária.');
      cleanupCallMedia();
    }
  };

  const acceptCall = async () => {
    if (!callState || !pendingOfferRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callState.mode === 'video',
      });
      setLocalStream(stream);
      const pc = createPeerConnection(callState.peerUid);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(pendingOfferRef.current));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      sendWs({
        type: 'webrtc:signal',
        targetUid: callState.peerUid,
        signalType: 'answer',
        callMode: callState.mode,
        payload: answer,
      });

      setCallState((prev) => (prev ? { ...prev, status: 'connected' } : prev));
    } catch (err) {
      setCallError(err instanceof Error ? err.message : 'Falha ao iniciar chamada WebRTC.');
      cleanupCallMedia();
    }
  };

  const rejectCall = () => {
    if (callState) {
      sendWs({
        type: 'webrtc:signal',
        targetUid: callState.peerUid,
        signalType: 'reject',
      });
    }
    cleanupCallMedia();
  };

  const endCall = () => {
    if (callState) {
      sendWs({
        type: 'webrtc:signal',
        targetUid: callState.peerUid,
        signalType: 'hangup',
      });
    }
    cleanupCallMedia();
  };

  return (
    <RealtimeContext.Provider
      value={{
        wsConnected,
        onlineUserIds,
        roomCounts,
        joinRoom,
        leaveRoom,
        sendWs,
        subscribeWs,
        callState,
        localStream,
        remoteStream,
        callError,
        startCall,
        acceptCall,
        rejectCall,
        endCall,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}
