import React, { useState } from 'react';
import { LiveProctorSession } from '../types';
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
} from 'lucide-react';

interface LiveProctoringViewProps {
  sessions: LiveProctorSession[];
  onSendAction: (sessionId: string, action: 'warn' | 'terminate', message?: string) => void;
  onLaunchTestExam?: () => void;
}

export const LiveProctoringView: React.FC<LiveProctoringViewProps> = ({
  sessions,
  onSendAction,
  onLaunchTestExam,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.sessionId || '');
  const [warningNote, setWarningNote] = useState('Please keep your eyes on the exam window.');

  const activeSession =
    sessions.find((s) => s.sessionId === selectedSessionId) || sessions[0] || null;

  const warningPresets = [
    'Please keep your face centered in the camera feed.',
    'Tab switch detected — please return to the exam tab.',
    'Talking or background noise detected. Please remain quiet.',
    'Multiple monitors or split window detected.',
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Live Proctoring Monitor
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Watch examinees in real time — live face camera, screen display, spoken audio transcripts, and tab-switch warnings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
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
            {sessions.length} active live session{sessions.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="fq-frost rounded-2xl p-12 text-center space-y-4">
          <Eye className="w-10 h-10 mx-auto text-sky-500/70" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            No candidates are currently taking a proctored quiz
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Live Proctoring is <strong>active by default</strong>. As soon as any examinee begins their exam, their live face camera, screen feed, audio stream, and browser activity will synchronize directly here.
          </p>
          {onLaunchTestExam && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onLaunchTestExam}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold rounded-xl shadow-md shadow-sky-600/30 transition-all hover:scale-[1.02]"
              >
                <Play className="w-4 h-4" />
                Launch Test Exam with Live Proctoring
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Active Sessions List */}
          <div className="lg:col-span-4 fq-frost rounded-2xl divide-y divide-slate-200/50 dark:divide-slate-800/60 overflow-hidden">
            {sessions.map((s) => {
              const active = activeSession?.sessionId === s.sessionId;
              return (
                <button
                  key={s.sessionId}
                  type="button"
                  onClick={() => setSelectedSessionId(s.sessionId)}
                  className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                    active
                      ? 'bg-sky-500/10 dark:bg-sky-500/15'
                      : 'hover:bg-white/60 dark:hover:bg-slate-800/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {s.candidateName}
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums font-medium ${
                        s.warningsCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {s.warningsCount} warnings
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{s.candidateEmail}</div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {s.quizTitle} &middot; Q{s.currentQuestionIndex + 1}/{s.totalQuestions} &middot;{' '}
                    {Math.floor(s.elapsedSeconds / 60)}m {s.elapsedSeconds % 60}s
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Feed Inspector */}
          {activeSession && (
            <div className="lg:col-span-8 space-y-6">
              {/* Live Video & Screen Display */}
              <div className="fq-frost rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-slate-800/70">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {activeSession.candidateName} — {activeSession.quizTitle}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                      <span>{activeSession.candidateEmail}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3 h-3" />
                        {Math.floor(activeSession.elapsedSeconds / 60)}m {activeSession.elapsedSeconds % 60}s
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSendAction(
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

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Face Feed */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <Camera className="w-3.5 h-3.5" />
                      Live Face Camera
                    </div>
                    <div className="aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200/70 dark:border-slate-800/70 flex items-center justify-center">
                      {activeSession.latestFaceFrame ? (
                        <img
                          src={activeSession.latestFaceFrame}
                          alt="Live examinee face"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Waiting for camera frame...</span>
                      )}
                    </div>
                  </div>

                  {/* Screen Display Feed */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <Monitor className="w-3.5 h-3.5" />
                      Live Screen Display
                    </div>
                    <div className="aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200/70 dark:border-slate-800/70 flex items-center justify-center">
                      {activeSession.latestScreenFrame ? (
                        <img
                          src={activeSession.latestScreenFrame}
                          alt="Live examinee screen"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Waiting for screen display frame...</span>
                      )}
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
                          onSendAction(activeSession.sessionId, 'warn', preset);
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
                      onClick={() => onSendAction(activeSession.sessionId, 'warn', warningNote)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-xl whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send Warning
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
