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
} from 'lucide-react';

interface LiveProctoringViewProps {
  sessions: LiveProctorSession[];
  onSendAction: (sessionId: string, action: 'warn' | 'terminate', message?: string) => void;
}

export const LiveProctoringView: React.FC<LiveProctoringViewProps> = ({
  sessions,
  onSendAction,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.sessionId || '');
  const [warningNote, setWarningNote] = useState('Please keep your eyes on the exam window.');

  const activeSession =
    sessions.find((s) => s.sessionId === selectedSessionId) || sessions[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Live Proctoring Monitor
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Watch examinees in real time — live face camera, screen display, spoken audio transcripts, and tab-switch warnings.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          {sessions.length} active live session{sessions.length === 1 ? '' : 's'}
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <Eye className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            No candidates are currently taking a proctored quiz
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Enable <strong>Live Proctoring</strong> inside a quiz&rsquo;s configuration and share the quiz link. The moment a candidate presses Start, their live face camera, screen feed, audio, and activity will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Active Sessions List */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {sessions.map((s) => {
              const active = activeSession?.sessionId === s.sessionId;
              return (
                <button
                  key={s.sessionId}
                  type="button"
                  onClick={() => setSelectedSessionId(s.sessionId)}
                  className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                    active
                      ? 'bg-sky-50/70 dark:bg-sky-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {s.candidateName}
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums font-medium ${
                        s.warningsCount > 0 ? 'text-red-600' : 'text-emerald-600'
                      }`}
                    >
                      {s.warningsCount} warnings
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 truncate">{s.candidateEmail}</div>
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
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {activeSession.candidateName} — {activeSession.quizTitle}
                    </h3>
                    <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg"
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
                    <div className="aspect-video rounded-lg overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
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
                    <div className="aspect-video rounded-lg overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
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

                {/* Live Creator Warning Input */}
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="text"
                    value={warningNote}
                    onChange={(e) => setWarningNote(e.target.value)}
                    placeholder="Send live warning message to examinee..."
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => onSendAction(activeSession.sessionId, 'warn', warningNote)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Live Warning
                  </button>
                </div>
              </div>

              {/* Live Warnings, Visited Sites & Spoken Audio Stream */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                    Warnings ({activeSession.warnings.length})
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {activeSession.warnings.length === 0 ? (
                      <p className="text-slate-400">No violations logged.</p>
                    ) : (
                      activeSession.warnings.map((w) => (
                        <div key={w.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
                          <div className="font-medium text-red-700 dark:text-red-400">{w.message}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {new Date(w.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Globe className="w-3.5 h-3.5 text-amber-600" />
                    Sites &amp; Window Activity ({activeSession.visitedSites.length})
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {activeSession.visitedSites.length === 0 ? (
                      <p className="text-slate-400">Stayed on exam tab.</p>
                    ) : (
                      activeSession.visitedSites.map((st) => (
                        <div key={st.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
                          <div className="font-medium text-slate-800 dark:text-slate-200">{st.site}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            Away {st.awaySeconds}s &middot; {new Date(st.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Mic className="w-3.5 h-3.5 text-sky-600" />
                    Spoken Audio ({activeSession.audioTranscripts.length})
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {activeSession.audioTranscripts.length === 0 ? (
                      <p className="text-slate-400">No speech detected.</p>
                    ) : (
                      activeSession.audioTranscripts.map((a) => (
                        <div key={a.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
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
