import React, { useEffect, useRef } from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { useRealtime } from '../contexts/RealtimeContext';

export function CallOverlay() {
  const { callState, localStream, remoteStream, callError, acceptCall, rejectCall, endCall } = useRealtime();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  if (!callState && !callError) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-lg nexora-surface rounded-2xl overflow-hidden p-6 space-y-5 shadow-2xl">
        {callError ? (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Estado da Chamada</h3>
            <p className="text-sm text-red-600 dark:text-red-400">{callError}</p>
            <button
              type="button"
              onClick={endCall}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-medium cursor-pointer"
            >
              Fechar
            </button>
          </div>
        ) : callState ? (
          <>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-[#0066FF] font-semibold">
                  {callState.mode === 'video' ? 'Videochamada WebRTC' : 'Chamada de Áudio WebRTC'}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {callState.peerName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {callState.status === 'ringing'
                    ? callState.direction === 'incoming'
                      ? 'Chamada a receber...'
                      : 'A chamar...'
                    : 'Ligação em curso'}
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#0066FF]/10 text-[#0066FF] flex items-center justify-center">
                {callState.mode === 'video' ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
              </div>
            </div>

            {callState.mode === 'video' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800">
                  <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
                </div>
                <div className="aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800">
                  <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                </div>
              </div>
            )}

            {callState.mode === 'audio' && (
              <audio ref={remoteVideoRef as unknown as React.RefObject<HTMLAudioElement>} autoPlay className="hidden" />
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              {callState.direction === 'incoming' && callState.status === 'ringing' ? (
                <>
                  <button
                    type="button"
                    onClick={rejectCall}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>Recusar</span>
                  </button>
                  <button
                    type="button"
                    onClick={acceptCall}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Atender</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={endCall}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>Terminar Chamada</span>
                </button>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
