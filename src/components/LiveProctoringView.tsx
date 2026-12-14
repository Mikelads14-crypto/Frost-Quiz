import React, { useEffect, useRef, useState } from 'react';
import { LiveProctorSession } from '../types';
import {
  CreatorProctorRtcViewer,
  getProctorWsUrl,
  RtcSignalMessage,
  RtcStreamKind,
  RtcTransportStatus,
} from '../utils/liveProctorRtc';
import {
  Eye,
  Camera,
  Monitor,
  Mic,
  AlertTriangle,
  Globe,
  Send,
  Ban,
  Clock,
  Play,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RefreshCw,
  ExternalLink,
  Check,
} from 'lucide-react';

interface LiveProctoringViewProps {
  sessions: LiveProctorSession[];
  ownerId?: string;
  onSendAction: (sessionId: string, action: 'warn' | 'terminate', message?: string) => Promise<void> | void;
  onLaunchTestExam?: () => void;
  testQuizUrl?: string | null;
  compactSplit?: boolean;
}

interface LiveVideoStageProps {
  kind: RtcStreamKind;
  rtcStream: MediaStream | null;
  transportStatus: RtcTransportStatus;
  fallbackFrame?: string;
  muted?: boolean;
  fit?: 'cover' | 'contain';
  emptyLabel: string;
}

const LiveVideoStage: React.FC<LiveVideoStageProps> = ({
  rtcStream,
  transportStatus,
  fallbackFrame,
  muted = true,
  fit = 'cover',
  emptyLabel,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasStreamRef = useRef<MediaStream | null>(null);
  const [hasFrameDrawn, setHasFrameDrawn] = useState(false);

  const hasLiveRtcVideo = Boolean(
    rtcStream && rtcStream.getVideoTracks().some((t) => t.readyState === 'live')
  );

  // Reset frame indicator when stream changes
  useEffect(() => {
    if (!fallbackFrame) {
      setHasFrameDrawn(false);
    }
  }, [fallbackFrame]);

  // Attach primary WebRTC live MediaStream OR continuous canvas-captured video fallback
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (hasLiveRtcVideo && rtcStream) {
      if (videoEl.srcObject !== rtcStream) {
        videoEl.srcObject = rtcStream;
      }
      videoEl.play().catch(() => {});
      return;
    }

    // Fallback: pipe live incoming frames through a real <canvas>.captureStream() MediaStream
    if (!canvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 360;
      canvasRef.current = c;
    }
    if (!canvasStreamRef.current && typeof canvasRef.current.captureStream === 'function') {
      canvasStreamRef.current = canvasRef.current.captureStream(15);
    }
    if (canvasStreamRef.current && videoEl.srcObject !== canvasStreamRef.current) {
      videoEl.srcObject = canvasStreamRef.current;
    }
    videoEl.play().catch(() => {});
  }, [hasLiveRtcVideo, rtcStream]);

  // Sync muted state on the live <video> element
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
  }, [muted]);

  // Draw incoming fallback frames onto the canvas video stream smoothly
  useEffect(() => {
    if (hasLiveRtcVideo || !fallbackFrame) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setHasFrameDrawn(true);
      }
    };
    img.src = fallbackFrame;
    return () => {
      cancelled = true;
    };
  }, [fallbackFrame, hasLiveRtcVideo]);

  useEffect(() => {
    return () => {
      canvasStreamRef.current?.getTracks().forEach((t) => t.stop());
      canvasStreamRef.current = null;
    };
  }, []);

  const showOverlay = !hasLiveRtcVideo && !hasFrameDrawn;

  return (
    <div className="relative w-full h-full bg-slate-950 flex items-center justify-center overflow-hidden">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`w-full h-full ${fit === 'contain' ? 'object-contain' : 'object-cover'} ${
          showOverlay ? 'opacity-0' : 'opacity-100'
        } transition-opacity duration-200`}
      />
      {showOverlay && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
          <div className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
          <span className="text-xs text-slate-400">
            {transportStatus === 'connecting' ? 'Connecting live video stream...' : emptyLabel}
          </span>
        </div>
      )}
    </div>
  );
};

export const LiveProctoringView: React.FC<LiveProctoringViewProps> = ({
  sessions,
  ownerId,
  onSendAction,
  onLaunchTestExam,
  testQuizUrl,
  compactSplit = false,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.sessionId || '');
  const [warningNote, setWarningNote] = useState('Please keep your eyes on the exam window.');
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [faceAudioMuted, setFaceAudioMuted] = useState(true);
  const [expandedFeed, setExpandedFeed] = useState<RtcStreamKind | null>(null);

  const [faceRtcStream, setFaceRtcStream] = useState<MediaStream | null>(null);
  const [screenRtcStream, setScreenRtcStream] = useState<MediaStream | null>(null);
  const [faceStatus, setFaceStatus] = useState<RtcTransportStatus>('idle');
  const [screenStatus, setScreenStatus] = useState<RtcTransportStatus>('idle');
  const [wsFallbackFrames, setWsFallbackFrames] = useState<Record<string, { face?: string; screen?: string }>>({});

  const rtcViewerRef = useRef<CreatorProctorRtcViewer | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const activeSession =
    sessions.find((s) => s.sessionId === selectedSessionId) || sessions[0] || null;

  useEffect(() => {
    if (sessions.length === 0) {
      setSelectedSessionId('');
      return;
    }
    if (!sessions.some((s) => s.sessionId === selectedSessionId)) {
      setSelectedSessionId(sessions[0].sessionId);
    }
  }, [sessions, selectedSessionId]);

  const activeSid = activeSession?.sessionId || '';
  const activeQuizId = activeSession?.quizId || '';
  const activeOwnerId = activeSession?.ownerId || ownerId || '';

  // Connect WebSocket listener (for fast signaling & smooth fallback frames when on Node server)
  useEffect(() => {
    if (!activeOwnerId) return;
    const wsUrl = getProctorWsUrl();
    if (!wsUrl || typeof WebSocket === 'undefined') return;

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => {
        try {
          ws?.send(JSON.stringify({ type: 'creator:subscribe', ownerId: activeOwnerId }));
        } catch {}
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}'));
          if (msg?.type === 'rtc:signal') {
            rtcViewerRef.current?.handleWsSignal(msg as RtcSignalMessage);
          } else if (msg?.type === 'proctor:session_update' && msg.session?.sessionId) {
            const s = msg.session as LiveProctorSession;
            setWsFallbackFrames((prev) => ({
              ...prev,
              [s.sessionId]: {
                face: s.latestFaceFrame || prev[s.sessionId]?.face,
                screen: s.latestScreenFrame || prev[s.sessionId]?.screen,
              },
            }));
          }
        } catch {}
      };
      ws.onerror = () => {};
    } catch {}

    return () => {
      try {
        ws?.close();
      } catch {}
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
    };
  }, [activeOwnerId]);

  // Establish WebRTC live video viewer for the selected active candidate session
  useEffect(() => {
    setFaceRtcStream(null);
    setScreenRtcStream(null);
    setFaceAudioMuted(true);
    setExpandedFeed(null);

    if (!activeSid || !activeQuizId || !activeOwnerId) {
      setFaceStatus('idle');
      setScreenStatus('idle');
      return;
    }

    const viewer = new CreatorProctorRtcViewer({
      sessionId: activeSid,
      quizId: activeQuizId,
      ownerId: activeOwnerId,
      onStream: (kind, stream, status) => {
        if (kind === 'face') {
          setFaceRtcStream(stream ? new MediaStream(stream.getTracks()) : null);
          setFaceStatus(status);
        } else {
          setScreenRtcStream(stream ? new MediaStream(stream.getTracks()) : null);
          setScreenStatus(status);
        }
      },
      sendWs: (msg) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify(msg));
        }
      },
    });
    rtcViewerRef.current = viewer;

    return () => {
      viewer.stop();
      if (rtcViewerRef.current === viewer) {
        rtcViewerRef.current = null;
      }
    };
  }, [activeSid, activeQuizId, activeOwnerId]);

  const warningPresets = [
    'Please keep your face centered in the camera feed.',
    'Tab switch detected — please return to the exam tab.',
    'Talking or background noise detected. Please remain quiet.',
    'Multiple monitors or split window detected.',
  ];

  const handleActionClick = async (
    sessionId: string,
    action: 'warn' | 'terminate',
    message?: string
  ) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(
          JSON.stringify({
            type: 'creator:action',
            sessionId,
            action,
            message: message || 'Proctor notice received.',
          })
        );
      } catch {}
    }
    await onSendAction(sessionId, action, message);
    setSentNotice(action === 'warn' ? 'Warning sent to candidate' : 'Termination sent');
    setTimeout(() => setSentNotice(null), 2500);
  };

  const hasLiveFaceVideo = Boolean(
    faceRtcStream && faceRtcStream.getVideoTracks().some((t) => t.readyState === 'live')
  );
  const hasLiveFaceAudio = Boolean(
    faceRtcStream && faceRtcStream.getAudioTracks().some((t) => t.readyState === 'live')
  );
  const hasLiveScreenVideo = Boolean(
    screenRtcStream && screenRtcStream.getVideoTracks().some((t) => t.readyState === 'live')
  );

  const effectiveFaceFrame =
    (activeSession && wsFallbackFrames[activeSession.sessionId]?.face) ||
    activeSession?.latestFaceFrame ||
    '';
  const effectiveScreenFrame =
    (activeSession && wsFallbackFrames[activeSession.sessionId]?.screen) ||
    activeSession?.latestScreenFrame ||
    '';

  const getHeartbeatLabel = (s: LiveProctorSession) => {
    const hbMs = Date.parse(s.lastHeartbeatAt || s.startedAt || '');
    if (!Number.isFinite(hbMs)) return 'Syncing';
    const diffSec = Math.max(0, Math.round((Date.now() - hbMs) / 1000));
    if (diffSec <= 12) return 'Live';
    return `Idle ${diffSec}s`;
  };

  return (
    <div className={compactSplit ? 'space-y-4' : 'space-y-6'}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <h2 className={`${compactSplit ? 'text-base' : 'text-xl'} font-semibold text-slate-900 dark:text-white`}>
            Live Proctoring Monitor
          </h2>
          {!compactSplit && (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Watch examinees in real time — live face video, live screen display, spoken audio, and browser warnings.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {testQuizUrl && (
            <a
              href={testQuizUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl hover:bg-white/80 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Student Tab
            </a>
          )}
          {onLaunchTestExam && (
            <button
              type="button"
              onClick={onLaunchTestExam}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-xl shadow-sm transition-all whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Test Proctoring
            </button>
          )}
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {sessions.length} active session{sessions.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className={`fq-frost rounded-2xl ${compactSplit ? 'p-6' : 'p-12'} text-center space-y-4`}>
          <Eye className="w-10 h-10 mx-auto text-sky-500/70" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            No candidates are currently taking a proctored quiz
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Live Proctoring streams <strong>real-time live video</strong> as soon as an examinee starts their exam. Click Start on the exam to watch the live camera and screen video here.
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
            {onLaunchTestExam && (
              <button
                type="button"
                onClick={onLaunchTestExam}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold rounded-xl shadow-md shadow-sky-600/30 transition-all hover:scale-[1.02]"
              >
                <Play className="w-4 h-4" />
                Launch Split-Screen Test Exam
              </button>
            )}
            {testQuizUrl && (
              <a
                href={testQuizUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 fq-frost-soft text-slate-700 dark:text-slate-200 text-sm font-medium rounded-xl hover:bg-white/80 dark:hover:bg-slate-800"
              >
                <ExternalLink className="w-4 h-4" />
                Open Student Link in New Tab
              </a>
            )}
          </div>
        </div>
      ) : (
        <div className={`grid grid-cols-1 ${compactSplit ? '' : 'lg:grid-cols-12'} gap-5 items-start`}>
          {/* Active Sessions List */}
          <div
            className={`${
              compactSplit ? '' : 'lg:col-span-4'
            } fq-frost rounded-2xl divide-y divide-slate-200/50 dark:divide-slate-800/60 overflow-hidden`}
          >
            {sessions.map((s) => {
              const active = activeSession?.sessionId === s.sessionId;
              return (
                <button
                  key={s.sessionId}
                  type="button"
                  onClick={() => setSelectedSessionId(s.sessionId)}
                  className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                    active
                      ? 'bg-sky-500/10 dark:bg-sky-500/15'
                      : 'hover:bg-white/60 dark:hover:bg-slate-800/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      {s.candidateName}
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums font-medium ${
                        s.warningsCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {s.warningsCount} warn
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{s.candidateEmail}</div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {s.quizTitle} &middot; Q{s.currentQuestionIndex + 1}/{Math.max(1, s.totalQuestions)} &middot;{' '}
                    {Math.floor(s.elapsedSeconds / 60)}m {s.elapsedSeconds % 60}s &middot; {getHeartbeatLabel(s)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Feed Inspector */}
          {activeSession && (
            <div className={`${compactSplit ? '' : 'lg:col-span-8'} space-y-5`}>
              {/* Live Video & Screen Display */}
              <div className="fq-frost rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-slate-800/70">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {activeSession.candidateName} — {activeSession.quizTitle}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                      <span>{activeSession.candidateEmail}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3 h-3" />
                        {Math.floor(activeSession.elapsedSeconds / 60)}m {activeSession.elapsedSeconds % 60}s
                      </span>
                      <span aria-hidden="true">&middot;</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        {getHeartbeatLabel(activeSession)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        rtcViewerRef.current?.requestStream('face');
                        rtcViewerRef.current?.requestStream('screen');
                      }}
                      title="Refresh live video connection"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl hover:bg-white/80 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Reconnect
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleActionClick(
                          activeSession.sessionId,
                          'terminate',
                          'Session terminated by quiz creator.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-xl whitespace-nowrap shrink-0"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Terminate Exam
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Face Video Feed */}
                  <div className={expandedFeed === 'face' ? 'md:col-span-2 space-y-2' : 'space-y-2'}>
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5" />
                        Live Face Video
                        {hasLiveFaceVideo ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            LIVE VIDEO
                          </span>
                        ) : effectiveFaceFrame ? (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-mono text-[10px]">
                            STREAM
                          </span>
                        ) : null}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {hasLiveFaceAudio && (
                          <button
                            type="button"
                            onClick={() => setFaceAudioMuted((m) => !m)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                              faceAudioMuted
                                ? 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                            title={faceAudioMuted ? 'Unmute live microphone audio' : 'Mute microphone audio'}
                          >
                            {faceAudioMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                            {faceAudioMuted ? 'Unmute' : 'Audio On'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedFeed((cur) => (cur === 'face' ? null : 'face'))}
                          className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
                          title="Expand face video"
                        >
                          {expandedFeed === 'face' ? (
                            <Minimize2 className="w-3.5 h-3.5" />
                          ) : (
                            <Maximize2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
                      <LiveVideoStage
                        kind="face"
                        rtcStream={faceRtcStream}
                        transportStatus={faceStatus}
                        fallbackFrame={effectiveFaceFrame}
                        muted={faceAudioMuted}
                        fit="cover"
                        emptyLabel="Waiting for candidate camera video..."
                      />
                    </div>
                  </div>

                  {/* Screen Display Video Feed */}
                  <div className={expandedFeed === 'screen' ? 'md:col-span-2 space-y-2' : 'space-y-2'}>
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Monitor className="w-3.5 h-3.5" />
                        Live Screen Video
                        {hasLiveScreenVideo ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            LIVE SCREEN
                          </span>
                        ) : effectiveScreenFrame ? (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-mono text-[10px]">
                            STREAM
                          </span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedFeed((cur) => (cur === 'screen' ? null : 'screen'))}
                        className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
                        title="Expand screen video"
                      >
                        {expandedFeed === 'screen' ? (
                          <Minimize2 className="w-3.5 h-3.5" />
                        ) : (
                          <Maximize2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200/70 dark:border-slate-800/70">
                      <LiveVideoStage
                        kind="screen"
                        rtcStream={screenRtcStream}
                        transportStatus={screenStatus}
                        fallbackFrame={effectiveScreenFrame}
                        muted
                        fit="contain"
                        emptyLabel="Waiting for screen display video..."
                      />
                    </div>
                  </div>
                </div>

                {/* Live Creator Warning Presets & Input */}
                <div className="space-y-2 pt-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 font-medium">Quick Presets:</span>
                    {warningPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setWarningNote(preset);
                          void handleActionClick(activeSession.sessionId, 'warn', preset);
                        }}
                        className="text-left text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-amber-100 dark:hover:bg-amber-950/40 hover:text-amber-800 dark:hover:text-amber-300 transition-colors border border-slate-200/60 dark:border-slate-700/60"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      value={warningNote}
                      onChange={(e) => setWarningNote(e.target.value)}
                      placeholder="Send custom live warning message to examinee..."
                      className="flex-1 px-3.5 py-2 text-xs bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                    />
                    <button
                      type="button"
                      onClick={() => void handleActionClick(activeSession.sessionId, 'warn', warningNote)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-xl whitespace-nowrap shrink-0"
                    >
                      {sentNotice ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                      {sentNotice || 'Send Warning'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Warnings, Visited Sites & Spoken Audio Stream */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="fq-frost rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                    Warnings ({activeSession.warnings.length})
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {activeSession.warnings.length === 0 ? (
                      <p className="text-slate-400">No violations logged.</p>
                    ) : (
                      activeSession.warnings.map((w) => (
                        <div key={w.id} className="pb-2 border-b border-slate-200/50 dark:border-slate-800/60">
                          <div className="font-medium text-red-700 dark:text-red-400">{w.message}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {new Date(w.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="fq-frost rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Sites &amp; Window Activity ({activeSession.visitedSites.length})
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {activeSession.visitedSites.length === 0 ? (
                      <p className="text-slate-400">Stayed on exam tab.</p>
                    ) : (
                      activeSession.visitedSites.map((st) => (
                        <div key={st.id} className="pb-2 border-b border-slate-200/50 dark:border-slate-800/60">
                          <div className="font-medium text-slate-800 dark:text-slate-200">{st.site}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            Away {st.awaySeconds}s &middot; {new Date(st.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="fq-frost rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Mic className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Spoken Audio ({activeSession.audioTranscripts.length})
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {activeSession.audioTranscripts.length === 0 ? (
                      <p className="text-slate-400">No speech detected.</p>
                    ) : (
                      activeSession.audioTranscripts.map((a) => (
                        <div key={a.id} className="pb-2 border-b border-slate-200/50 dark:border-slate-800/60">
                          <div className="text-slate-800 dark:text-slate-200">&ldquo;{a.text}&rdquo;</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {new Date(a.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
