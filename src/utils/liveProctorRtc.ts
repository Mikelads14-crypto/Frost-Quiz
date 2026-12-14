import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { generateSafeId } from './sanitize';

export type RtcStreamKind = 'face' | 'screen';
export type RtcTransportStatus = 'idle' | 'connecting' | 'live' | 'fallback';

export interface RtcSignalMessage {
  signalId: string;
  sessionId: string;
  quizId: string;
  ownerId: string;
  viewerId: string;
  kind: RtcStreamKind;
  action: 'request' | 'offer' | 'answer' | 'stopped';
  sdp: string;
  iceCandidates: string[];
  nonce: number;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

function isNotFoundError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase();
  return code === 'not-found' || msg.includes('no document to update') || msg.includes('not_found');
}

async function upsertRtcSignalDoc(payload: RtcSignalMessage): Promise<void> {
  const signalRef = doc(db, 'liveSessions', payload.sessionId, 'rtcSignals', payload.signalId);
  const safeSdp = String(payload.sdp || '').slice(0, 29500);
  const safeCandidates = (Array.isArray(payload.iceCandidates) ? payload.iceCandidates : [])
    .slice(0, 30)
    .map((c) => String(c || '').slice(0, 1020));
  const safeNonce = Math.max(0, Math.floor(Number(payload.nonce) || 0));

  try {
    await updateDoc(signalRef, {
      viewerId: payload.viewerId,
      kind: payload.kind,
      action: payload.action,
      sdp: safeSdp,
      iceCandidates: safeCandidates,
      nonce: safeNonce,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isNotFoundError(err)) {
      await setDoc(signalRef, {
        signalId: payload.signalId,
        sessionId: payload.sessionId,
        quizId: payload.quizId,
        ownerId: payload.ownerId,
        viewerId: payload.viewerId,
        kind: payload.kind,
        action: payload.action,
        sdp: safeSdp,
        iceCandidates: safeCandidates,
        nonce: safeNonce,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      throw err;
    }
  }
}

export function getProctorWsUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/proctor`;
}

/**
 * Candidate-side WebRTC publisher: streams live camera+mic ('face') and screen ('screen')
 * over RTCPeerConnection using Firestore rtcSignals + BroadcastChannel + optional /ws/proctor.
 */
export class CandidateProctorRtcPublisher {
  private readonly sessionId: string;
  private readonly quizId: string;
  private readonly ownerId: string;
  private readonly getStream: (kind: RtcStreamKind) => MediaStream | null;
  private readonly onConnectionChange?: (kind: RtcStreamKind, connected: boolean) => void;
  private readonly sendWs?: (msg: unknown) => void;

  private pcs = new Map<RtcStreamKind, RTCPeerConnection>();
  private activeViewer = new Map<RtcStreamKind, { viewerId: string; nonce: number }>();
  private handledRequests = new Set<string>();
  private appliedAnswers = new Set<string>();
  private appliedIce = new Map<RtcStreamKind, Set<string>>();
  private localIce = new Map<RtcStreamKind, string[]>();
  private iceFlushTimers = new Map<RtcStreamKind, ReturnType<typeof setTimeout>>();
  private unsubs: Array<() => void> = [];
  private bc: BroadcastChannel | null = null;
  private stopped = false;

  constructor(opts: {
    sessionId: string;
    quizId: string;
    ownerId: string;
    getStream: (kind: RtcStreamKind) => MediaStream | null;
    onConnectionChange?: (kind: RtcStreamKind, connected: boolean) => void;
    sendWs?: (msg: unknown) => void;
  }) {
    this.sessionId = opts.sessionId;
    this.quizId = opts.quizId;
    this.ownerId = opts.ownerId;
    this.getStream = opts.getStream;
    this.onConnectionChange = opts.onConnectionChange;
    this.sendWs = opts.sendWs;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bc = new BroadcastChannel(`fq_rtc_${this.sessionId}`);
        this.bc.onmessage = (ev) => {
          const data = ev.data as RtcSignalMessage | undefined;
          if (data && (data.signalId === 'creator_face' || data.signalId === 'creator_screen')) {
            this.handleCreatorSignal(data);
          }
        };
      } catch {
        this.bc = null;
      }
    }

    (['face', 'screen'] as RtcStreamKind[]).forEach((kind) => {
      const ref = doc(db, 'liveSessions', this.sessionId, 'rtcSignals', `creator_${kind}`);
      const unsub = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          this.handleCreatorSignal(snap.data() as RtcSignalMessage);
        },
        () => {}
      );
      this.unsubs.push(unsub);
    });
  }

  public handleWsSignal(data: RtcSignalMessage) {
    if (this.stopped) return;
    if (data.signalId === 'creator_face' || data.signalId === 'creator_screen') {
      this.handleCreatorSignal(data);
    }
  }

  public notifyStreamUpdated(kind: RtcStreamKind) {
    if (this.stopped) return;
    const viewer = this.activeViewer.get(kind);
    if (!viewer) return;
    const nextNonce = Math.max(viewer.nonce + 1, Math.floor(Date.now()));
    this.activeViewer.set(kind, { viewerId: viewer.viewerId, nonce: nextNonce });
    void this.startOffer(kind, viewer.viewerId, nextNonce);
  }

  private handleCreatorSignal(data: RtcSignalMessage) {
    if (this.stopped || !data || data.sessionId !== this.sessionId) return;
    const kind: RtcStreamKind = data.kind === 'screen' ? 'screen' : 'face';
    const viewerId = String(data.viewerId || '');
    const nonce = Math.max(0, Math.floor(Number(data.nonce) || 0));
    if (!viewerId) return;

    if (data.action === 'request') {
      const reqKey = `${kind}:${viewerId}:${nonce}`;
      if (this.handledRequests.has(reqKey)) return;
      this.handledRequests.add(reqKey);
      this.activeViewer.set(kind, { viewerId, nonce });
      void this.startOffer(kind, viewerId, nonce);
      return;
    }

    if (data.action === 'answer') {
      const cur = this.activeViewer.get(kind);
      if (!cur || cur.viewerId !== viewerId || cur.nonce !== nonce) return;
      const pc = this.pcs.get(kind);
      if (!pc) return;

      const ansKey = `${kind}:${viewerId}:${nonce}`;
      if (data.sdp && !this.appliedAnswers.has(ansKey) && pc.signalingState === 'have-local-offer') {
        this.appliedAnswers.add(ansKey);
        pc.setRemoteDescription({ type: 'answer', sdp: data.sdp }).catch(() => {});
      }

      if (Array.isArray(data.iceCandidates)) {
        const seen = this.appliedIce.get(kind) || new Set<string>();
        this.appliedIce.set(kind, seen);
        for (const raw of data.iceCandidates) {
          if (!raw || seen.has(raw)) continue;
          seen.add(raw);
          try {
            const parsed = JSON.parse(raw);
            pc.addIceCandidate(parsed).catch(() => {});
          } catch {}
        }
      }
    }
  }

  private async startOffer(kind: RtcStreamKind, viewerId: string, nonce: number) {
    if (this.stopped || typeof RTCPeerConnection === 'undefined') return;

    const existingPc = this.pcs.get(kind);
    if (existingPc) {
      try {
        existingPc.close();
      } catch {}
      this.pcs.delete(kind);
    }
    const existingTimer = this.iceFlushTimers.get(kind);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.iceFlushTimers.delete(kind);
    }

    const stream = this.getStream(kind);
    const liveTracks = stream ? stream.getTracks().filter((t) => t.readyState === 'live') : [];
    if (!stream || liveTracks.length === 0) {
      this.onConnectionChange?.(kind, false);
      const stoppedPayload: RtcSignalMessage = {
        signalId: `candidate_${kind}`,
        sessionId: this.sessionId,
        quizId: this.quizId,
        ownerId: this.ownerId,
        viewerId,
        kind,
        action: 'stopped',
        sdp: '',
        iceCandidates: [],
        nonce,
      };
      this.broadcastFastSignal(stoppedPayload);
      upsertRtcSignalDoc(stoppedPayload).catch(() => {});
      return;
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pcs.set(kind, pc);
    this.localIce.set(kind, []);
    this.appliedIce.set(kind, new Set());

    liveTracks.forEach((track) => {
      pc.addTrack(track, stream);
    });

    const emitOffer = (candidates: string[]) => {
      if (this.stopped || this.pcs.get(kind) !== pc || !pc.localDescription?.sdp) return;
      const payload: RtcSignalMessage = {
        signalId: `candidate_${kind}`,
        sessionId: this.sessionId,
        quizId: this.quizId,
        ownerId: this.ownerId,
        viewerId,
        kind,
        action: 'offer',
        sdp: pc.localDescription.sdp,
        iceCandidates: candidates.slice(0, 30),
        nonce,
      };
      this.broadcastFastSignal(payload);
      upsertRtcSignalDoc(payload).catch(() => {});
    };

    pc.onicecandidate = (ev) => {
      if (!ev.candidate || this.stopped || this.pcs.get(kind) !== pc) return;
      const list = this.localIce.get(kind) || [];
      if (list.length >= 30) return;
      list.push(JSON.stringify(ev.candidate.toJSON()));
      this.localIce.set(kind, list);

      const prevTimer = this.iceFlushTimers.get(kind);
      if (prevTimer) clearTimeout(prevTimer);
      this.iceFlushTimers.set(
        kind,
        setTimeout(() => {
          this.iceFlushTimers.delete(kind);
          emitOffer(this.localIce.get(kind) || []);
        }, 160)
      );
    };

    pc.onconnectionstatechange = () => {
      if (this.pcs.get(kind) !== pc) return;
      const st = pc.connectionState;
      this.onConnectionChange?.(kind, st === 'connected');
    };

    try {
      const offer = await pc.createOffer();
      if (this.stopped || this.pcs.get(kind) !== pc) return;
      await pc.setLocalDescription(offer);
      emitOffer(this.localIce.get(kind) || []);
    } catch {
      this.onConnectionChange?.(kind, false);
    }
  }

  private broadcastFastSignal(payload: RtcSignalMessage) {
    try {
      this.bc?.postMessage(payload);
    } catch {}
    try {
      this.sendWs?.({ type: 'rtc:signal', ...payload });
    } catch {}
  }

  public stop() {
    this.stopped = true;
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.iceFlushTimers.forEach((t) => clearTimeout(t));
    this.iceFlushTimers.clear();
    this.pcs.forEach((pc) => {
      try {
        pc.close();
      } catch {}
    });
    this.pcs.clear();
    try {
      this.bc?.close();
    } catch {}
    this.bc = null;
  }
}

/**
 * Creator-side WebRTC viewer: requests & receives live MediaStreams ('face' and 'screen')
 * for a selected candidate session.
 */
export class CreatorProctorRtcViewer {
  private readonly sessionId: string;
  private readonly quizId: string;
  private readonly ownerId: string;
  private readonly viewerId: string;
  private readonly onStream: (kind: RtcStreamKind, stream: MediaStream | null, status: RtcTransportStatus) => void;
  private readonly sendWs?: (msg: unknown) => void;

  private pcs = new Map<RtcStreamKind, RTCPeerConnection>();
  private streams = new Map<RtcStreamKind, MediaStream>();
  private nonces = new Map<RtcStreamKind, number>();
  private handledOffers = new Set<string>();
  private appliedIce = new Map<RtcStreamKind, Set<string>>();
  private localIce = new Map<RtcStreamKind, string[]>();
  private iceFlushTimers = new Map<RtcStreamKind, ReturnType<typeof setTimeout>>();
  private retryTimers = new Map<RtcStreamKind, ReturnType<typeof setTimeout>>();
  private retryCounts = new Map<RtcStreamKind, number>();
  private unsubs: Array<() => void> = [];
  private bc: BroadcastChannel | null = null;
  private stopped = false;

  constructor(opts: {
    sessionId: string;
    quizId: string;
    ownerId: string;
    onStream: (kind: RtcStreamKind, stream: MediaStream | null, status: RtcTransportStatus) => void;
    sendWs?: (msg: unknown) => void;
  }) {
    this.sessionId = opts.sessionId;
    this.quizId = opts.quizId;
    this.ownerId = opts.ownerId;
    this.viewerId = generateSafeId('vw');
    this.onStream = opts.onStream;
    this.sendWs = opts.sendWs;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bc = new BroadcastChannel(`fq_rtc_${this.sessionId}`);
        this.bc.onmessage = (ev) => {
          const data = ev.data as RtcSignalMessage | undefined;
          if (data && (data.signalId === 'candidate_face' || data.signalId === 'candidate_screen')) {
            this.handleCandidateSignal(data);
          }
        };
      } catch {
        this.bc = null;
      }
    }

    (['face', 'screen'] as RtcStreamKind[]).forEach((kind) => {
      const ref = doc(db, 'liveSessions', this.sessionId, 'rtcSignals', `candidate_${kind}`);
      const unsub = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          this.handleCandidateSignal(snap.data() as RtcSignalMessage);
        },
        () => {}
      );
      this.unsubs.push(unsub);
      this.requestStream(kind);
    });
  }

  public handleWsSignal(data: RtcSignalMessage) {
    if (this.stopped) return;
    if (data.signalId === 'candidate_face' || data.signalId === 'candidate_screen') {
      this.handleCandidateSignal(data);
    }
  }

  public requestStream(kind: RtcStreamKind) {
    if (this.stopped) return;
    const nonce = Math.max(Date.now(), (this.nonces.get(kind) || 0) + 1);
    this.nonces.set(kind, nonce);
    this.onStream(kind, this.streams.get(kind) || null, 'connecting');

    const payload: RtcSignalMessage = {
      signalId: `creator_${kind}`,
      sessionId: this.sessionId,
      quizId: this.quizId,
      ownerId: this.ownerId,
      viewerId: this.viewerId,
      kind,
      action: 'request',
      sdp: '',
      iceCandidates: [],
      nonce,
    };
    this.broadcastFastSignal(payload);
    upsertRtcSignalDoc(payload).catch(() => {});

    const oldRetry = this.retryTimers.get(kind);
    if (oldRetry) clearTimeout(oldRetry);
    this.retryTimers.set(
      kind,
      setTimeout(() => {
        if (this.stopped) return;
        const pc = this.pcs.get(kind);
        const connected = pc && pc.connectionState === 'connected';
        if (!connected) {
          const count = this.retryCounts.get(kind) || 0;
          if (count < 2) {
            this.retryCounts.set(kind, count + 1);
            this.requestStream(kind);
          } else {
            this.onStream(kind, null, 'fallback');
          }
        }
      }, 4500)
    );
  }

  private async handleCandidateSignal(data: RtcSignalMessage) {
    if (this.stopped || !data || data.sessionId !== this.sessionId) return;
    const kind: RtcStreamKind = data.kind === 'screen' ? 'screen' : 'face';
    if (data.viewerId !== this.viewerId) return;
    const nonce = Math.max(0, Math.floor(Number(data.nonce) || 0));

    if (data.action === 'stopped') {
      this.streams.delete(kind);
      const pc = this.pcs.get(kind);
      if (pc) {
        try {
          pc.close();
        } catch {}
        this.pcs.delete(kind);
      }
      this.onStream(kind, null, 'fallback');
      return;
    }

    if (data.action !== 'offer' || !data.sdp) return;

    const offerKey = `${kind}:${data.viewerId}:${nonce}`;
    const currentPc = this.pcs.get(kind);

    if (!this.handledOffers.has(offerKey)) {
      this.handledOffers.add(offerKey);
      this.nonces.set(kind, nonce);

      if (currentPc) {
        try {
          currentPc.close();
        } catch {}
        this.pcs.delete(kind);
      }

      if (typeof RTCPeerConnection === 'undefined') {
        this.onStream(kind, null, 'fallback');
        return;
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pcs.set(kind, pc);
      this.localIce.set(kind, []);
      this.appliedIce.set(kind, new Set());
      const remoteStream = new MediaStream();
      this.streams.set(kind, remoteStream);

      pc.ontrack = (ev) => {
        if (this.stopped || this.pcs.get(kind) !== pc) return;
        const incomingStream = ev.streams?.[0];
        if (incomingStream) {
          incomingStream.getTracks().forEach((t) => {
            if (!remoteStream.getTracks().some((rt) => rt.id === t.id)) {
              remoteStream.addTrack(t);
            }
          });
        } else if (ev.track) {
          if (!remoteStream.getTracks().some((rt) => rt.id === ev.track.id)) {
            remoteStream.addTrack(ev.track);
          }
        }
        this.onStream(kind, remoteStream, 'live');
      };

      const emitAnswer = (candidates: string[]) => {
        if (this.stopped || this.pcs.get(kind) !== pc || !pc.localDescription?.sdp) return;
        const payload: RtcSignalMessage = {
          signalId: `creator_${kind}`,
          sessionId: this.sessionId,
          quizId: this.quizId,
          ownerId: this.ownerId,
          viewerId: this.viewerId,
          kind,
          action: 'answer',
          sdp: pc.localDescription.sdp,
          iceCandidates: candidates.slice(0, 30),
          nonce,
        };
        this.broadcastFastSignal(payload);
        upsertRtcSignalDoc(payload).catch(() => {});
      };

      pc.onicecandidate = (ev) => {
        if (!ev.candidate || this.stopped || this.pcs.get(kind) !== pc) return;
        const list = this.localIce.get(kind) || [];
        if (list.length >= 30) return;
        list.push(JSON.stringify(ev.candidate.toJSON()));
        this.localIce.set(kind, list);

        const prevTimer = this.iceFlushTimers.get(kind);
        if (prevTimer) clearTimeout(prevTimer);
        this.iceFlushTimers.set(
          kind,
          setTimeout(() => {
            this.iceFlushTimers.delete(kind);
            emitAnswer(this.localIce.get(kind) || []);
          }, 160)
        );
      };

      pc.onconnectionstatechange = () => {
        if (this.pcs.get(kind) !== pc) return;
        const st = pc.connectionState;
        if (st === 'connected') {
          this.retryCounts.set(kind, 0);
          const rt = this.retryTimers.get(kind);
          if (rt) {
            clearTimeout(rt);
            this.retryTimers.delete(kind);
          }
          if (remoteStream.getTracks().length > 0) {
            this.onStream(kind, remoteStream, 'live');
          }
        } else if (st === 'failed') {
          this.onStream(kind, null, 'fallback');
          const count = this.retryCounts.get(kind) || 0;
          if (count < 2) {
            this.retryCounts.set(kind, count + 1);
            setTimeout(() => this.requestStream(kind), 1200);
          }
        }
      };

      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
        const answer = await pc.createAnswer();
        if (this.stopped || this.pcs.get(kind) !== pc) return;
        await pc.setLocalDescription(answer);
        emitAnswer(this.localIce.get(kind) || []);
      } catch {
        this.onStream(kind, null, 'fallback');
        return;
      }
    }

    const activePc = this.pcs.get(kind);
    if (activePc && Array.isArray(data.iceCandidates)) {
      const seen = this.appliedIce.get(kind) || new Set<string>();
      this.appliedIce.set(kind, seen);
      for (const raw of data.iceCandidates) {
        if (!raw || seen.has(raw)) continue;
        seen.add(raw);
        try {
          const parsed = JSON.parse(raw);
          activePc.addIceCandidate(parsed).catch(() => {});
        } catch {}
      }
    }
  }

  private broadcastFastSignal(payload: RtcSignalMessage) {
    try {
      this.bc?.postMessage(payload);
    } catch {}
    try {
      this.sendWs?.({ type: 'rtc:signal', ...payload });
    } catch {}
  }

  public stop() {
    this.stopped = true;
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.iceFlushTimers.forEach((t) => clearTimeout(t));
    this.iceFlushTimers.clear();
    this.retryTimers.forEach((t) => clearTimeout(t));
    this.retryTimers.clear();
    this.pcs.forEach((pc) => {
      try {
        pc.close();
      } catch {}
    });
    this.pcs.clear();
    this.streams.clear();
    try {
      this.bc?.close();
    } catch {}
    this.bc = null;
  }
}
