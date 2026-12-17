import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { FrostChatThread, FrostModelId, UserPlan, UserProfileRecord } from '../types';
import { normalizeUserPlan } from '../data/frostPlans';
import { FrostMarkdown } from './FrostMarkdown';
import {
  ShieldCheck,
  Search,
  MessageSquare,
  Users,
  Sparkles,
  Trash2,
  Clock,
  Infinity as InfinityIcon,
  User as UserIcon,
  Cloud,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface AdminConsoleViewProps {
  adminEmail: string;
  allChats: FrostChatThread[];
  allUsers: UserProfileRecord[];
  onDeleteAnyChat?: (userId: string, chatId: string) => Promise<void>;
  onUpdateUserPlan?: (userId: string, plan: UserPlan, unlimitedAi?: boolean) => Promise<void>;
}

function toMs(val: any): number {
  if (!val) return 0;
  if (typeof val === 'string') return new Date(val).getTime() || 0;
  if (typeof val?.toDate === 'function') return val.toDate().getTime();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  return 0;
}

function formatTimeLabel(val: any): string {
  const ms = toMs(val);
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  adminEmail,
  allChats,
  allUsers,
  onDeleteAnyChat,
  onUpdateUserPlan,
}) => {
  const [subTab, setSubTab] = useState<'chats' | 'users' | 'ai_sync'>('chats');
  const [searchQuery, setSearchQuery] = useState('');
  const [modelFilter, setModelFilter] = useState<'all' | FrostModelId>('all');
  const [selectedChatKey, setSelectedChatKey] = useState<string>('');

  // Netlify & Cloud AI Sync Diagnostics state
  const [healthInfo, setHealthInfo] = useState<{
    ok: boolean;
    runtime?: string;
    aiConfigured?: boolean;
    aiKeySource?: string;
  } | null>(null);
  const [cloudDocPresent, setCloudDocPresent] = useState<boolean | null>(null);
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [syncingKey, setSyncingKey] = useState(false);
  const [testingModels, setTestingModels] = useState(false);
  const [modelTestResults, setModelTestResults] = useState<
    Record<FrostModelId, { status: 'idle' | 'ok' | 'error'; detail: string; ms?: number }>
  >({
    'glace-1.0': { status: 'idle', detail: 'Not tested yet' },
    'sub-zero-0.5': { status: 'idle', detail: 'Not tested yet' },
    'frost-1.5': { status: 'idle', detail: 'Not tested yet' },
    'cool-2.0': { status: 'idle', detail: 'Not tested yet' },
  });

  const refreshAiDiagnostics = async () => {
    setDiagMessage(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/health', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        setHealthInfo(await res.json());
      }
    } catch {
      setHealthInfo({ ok: false, aiConfigured: false });
    }
    try {
      const snap = await getDoc(doc(db, 'systemConfig', 'ai'));
      setCloudDocPresent(snap.exists() && Boolean(snap.data()?.geminiApiKey));
    } catch {
      setCloudDocPresent(false);
    }
  };

  useEffect(() => {
    refreshAiDiagnostics();
  }, []);

  const handleSyncKeyToCloud = async () => {
    setSyncingKey(true);
    setDiagMessage(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Sign in required.');
      const res = await fetch('/api/frost/ai-sync-key', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setDiagMessage(
          'This endpoint does not expose a server key yet. Add GEMINI_API_KEY in Netlify Site Settings -> Environment variables, or open the studio app once as Admin to sync automatically.'
        );
        return;
      }
      const data = await res.json();
      if (!data?.configured || !data?.geminiApiKey) {
        setDiagMessage('Server GEMINI_API_KEY is missing.');
        return;
      }
      await setDoc(
        doc(db, 'systemConfig', 'ai'),
        {
          id: 'ai',
          geminiApiKey: String(data.geminiApiKey).trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setCloudDocPresent(true);
      setDiagMessage('AI key synced to Firestore cloud config. Netlify AI endpoints can now authenticate cleanly.');
      await refreshAiDiagnostics();
    } catch (err: any) {
      setDiagMessage(err?.message || 'Unable to sync AI key.');
    } finally {
      setSyncingKey(false);
    }
  };

  const handleTestAllModels = async () => {
    setTestingModels(true);
    setDiagMessage(null);
    const token = await auth.currentUser?.getIdToken().catch(() => '');
    const models: FrostModelId[] = ['cool-2.0', 'frost-1.5', 'glace-1.0', 'sub-zero-0.5'];
    await Promise.all(
      models.map(async (modelId) => {
        const started = performance.now();
        try {
          const res = await fetch('/api/frost/chat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              modelId,
              prompt: 'Reply with OK in one short word.',
              history: [],
            }),
          });
          const elapsed = Math.round(performance.now() - started);
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.text) {
            setModelTestResults((prev) => ({
              ...prev,
              [modelId]: {
                status: 'error',
                detail: data?.error || `HTTP ${res.status}`,
                ms: elapsed,
              },
            }));
          } else {
            setModelTestResults((prev) => ({
              ...prev,
              [modelId]: {
                status: 'ok',
                detail: String(data.text).slice(0, 60),
                ms: elapsed,
              },
            }));
          }
        } catch (err: any) {
          setModelTestResults((prev) => ({
            ...prev,
            [modelId]: {
              status: 'error',
              detail: err?.message || 'Network error',
            },
          }));
        }
      })
    );
    setTestingModels(false);
  };

  const userByUid = useMemo(() => {
    const map = new Map<string, UserProfileRecord>();
    allUsers.forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers]);

  const sortedChats = useMemo(() => {
    return [...allChats].sort((a, b) => toMs(b.updatedAt || b.createdAt) - toMs(a.updatedAt || a.createdAt));
  }, [allChats]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedChats.filter((chat) => {
      if (modelFilter !== 'all' && chat.modelId !== modelFilter) return false;
      if (!q) return true;
      const profile = userByUid.get(chat.userId);
      const email = (chat.userEmail || profile?.email || '').toLowerCase();
      const name = (chat.userDisplayName || profile?.displayName || '').toLowerCase();
      const title = (chat.title || '').toLowerCase();
      const msgMatch = (chat.messages || []).some((m) =>
        (m.text || '').toLowerCase().includes(q)
      );
      return (
        email.includes(q) ||
        name.includes(q) ||
        chat.userId.toLowerCase().includes(q) ||
        title.includes(q) ||
        msgMatch
      );
    });
  }, [sortedChats, modelFilter, searchQuery, userByUid]);

  const activeChat = useMemo(() => {
    if (filteredChats.length === 0) return null;
    const found = filteredChats.find((c) => `${c.userId}:${c.id}` === selectedChatKey);
    return found || filteredChats[0];
  }, [filteredChats, selectedChatKey]);

  const totalMessages = useMemo(
    () => allChats.reduce((sum, c) => sum + (c.messages?.length || 0), 0),
    [allChats]
  );

  const uniqueChatUsers = useMemo(() => {
    const set = new Set<string>();
    allChats.forEach((c) => set.add(c.userId));
    return set.size;
  }, [allChats]);

  return (
    <div className="space-y-6">
      {/* Admin Header Banner */}
      <div className="fq-frost rounded-2xl p-6 space-y-5 border border-sky-500/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-cyan-600 text-white shadow-md shadow-sky-500/25 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                  Admin Control Center
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold uppercase tracking-wider rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                  Super Admin
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                  <InfinityIcon className="w-3.5 h-3.5" />
                  Unlimited AI Models
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Signed in as <span className="font-mono text-slate-700 dark:text-slate-200">{adminEmail}</span> &middot; Live app-wide Frost AI chat surveillance &amp; user directory
              </p>
            </div>
          </div>

          <div className="fq-frost-soft flex items-center gap-1 p-1 rounded-xl overflow-x-auto no-scrollbar max-w-full self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setSubTab('chats')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'chats'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              All Chats ({allChats.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('users')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'users'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Users ({allUsers.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('ai_sync');
                refreshAiDiagnostics();
              }}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'ai_sync'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              AI &amp; Netlify Sync
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
          <div className="fq-frost-soft rounded-xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Live App Chats</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {allChats.length}
            </div>
          </div>
          <div className="fq-frost-soft rounded-xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Chat Messages</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {totalMessages}
            </div>
          </div>
          <div className="fq-frost-soft rounded-xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active Chatting Users</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
              {Math.max(uniqueChatUsers, allUsers.length)}
            </div>
          </div>
          <div className="fq-frost-soft rounded-xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Admin AI Quota</div>
            <div className="text-base font-semibold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              All 4 Models Unlimited
            </div>
          </div>
        </div>
      </div>

      {subTab === 'chats' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Global Chat Stream List */}
          <div className="lg:col-span-4 fq-frost rounded-2xl overflow-hidden flex flex-col max-h-72 lg:max-h-[680px]">
            <div className="p-3.5 border-b border-slate-200/60 dark:border-slate-800/70 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search user email, name, or message..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(['all', 'cool-2.0', 'frost-1.5', 'glace-1.0', 'sub-zero-0.5'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModelFilter(m)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-lg whitespace-nowrap transition-colors ${
                      modelFilter === m
                        ? 'bg-sky-600 text-white'
                        : 'bg-white/60 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:bg-white'
                    }`}
                  >
                    {m === 'all' ? 'All Models' : m}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60 overflow-y-auto flex-1">
              {filteredChats.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No chats match the current filter.
                </div>
              ) : (
                filteredChats.map((c) => {
                  const key = `${c.userId}:${c.id}`;
                  const active = activeChat && `${activeChat.userId}:${activeChat.id}` === key;
                  const profile = userByUid.get(c.userId);
                  const ownerLabel =
                    c.userDisplayName || profile?.displayName || c.userEmail || profile?.email || c.userId;
                  const ownerEmail = c.userEmail || profile?.email || c.userId;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedChatKey(key)}
                      className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                        active
                          ? 'bg-sky-500/10 dark:bg-sky-500/15'
                          : 'hover:bg-white/60 dark:hover:bg-slate-800/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {c.title || 'Untitled Conversation'}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 shrink-0">
                          {c.modelId}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate flex items-center gap-1">
                        <UserIcon className="w-3 h-3 shrink-0 text-slate-400" />
                        <span className="font-medium truncate">{ownerLabel}</span>
                        {ownerEmail && ownerEmail !== ownerLabel && (
                          <span className="text-slate-400 truncate">({ownerEmail})</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>{c.messages?.length || 0} messages</span>
                        <span>{formatTimeLabel(c.updatedAt || c.createdAt)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Live Transcript Inspector */}
          <div className="lg:col-span-8 fq-frost rounded-2xl flex flex-col h-[460px] sm:h-[580px] lg:h-[680px] overflow-hidden min-w-0">
            {!activeChat ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 text-slate-500 dark:text-slate-400">
                <MessageSquare className="w-8 h-8 opacity-40" />
                <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Select any conversation to inspect live messages
                </div>
                <p className="text-xs max-w-sm">
                  Every Frost AI conversation across all users in the app syncs here in real time.
                </p>
              </div>
            ) : (
              <>
                <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {activeChat.title}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {activeChat.userDisplayName ||
                          userByUid.get(activeChat.userId)?.displayName ||
                          'User'}
                      </span>
                      <span>
                        ({activeChat.userEmail || userByUid.get(activeChat.userId)?.email || activeChat.userId})
                      </span>
                      <span aria-hidden="true">&middot;</span>
                      <span className="font-mono text-[11px]">{activeChat.modelId}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <Clock className="w-3 h-3" />
                        {formatTimeLabel(activeChat.updatedAt || activeChat.createdAt)}
                      </span>
                    </div>
                  </div>
                  {onDeleteAnyChat && (
                    <button
                      type="button"
                      onClick={() => onDeleteAnyChat(activeChat.userId, activeChat.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 rounded-xl transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Thread
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
                  {(activeChat.messages || []).length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-12">
                      This thread has no messages yet.
                    </div>
                  ) : (
                    activeChat.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[92%] sm:max-w-[84%] min-w-0 rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 space-y-2 text-sm leading-relaxed ${
                            m.role === 'user'
                              ? 'bg-sky-600 text-white shadow-sm'
                              : 'fq-frost-soft text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[11px] opacity-80">
                            <span>
                              {m.role === 'user'
                                ? activeChat.userEmail ||
                                  userByUid.get(activeChat.userId)?.email ||
                                  'User'
                                : `Frost AI · ${m.modelId}`}
                            </span>
                            {m.timestamp && (
                              <span className="font-mono text-[10px]">
                                {new Date(m.timestamp).toLocaleTimeString()}
                              </span>
                            )}
                          </div>
                          {m.generatedImage && (
                            <img
                              src={m.generatedImage}
                              alt="Generated illustration"
                              referrerPolicy="no-referrer"
                              className="max-h-60 rounded-lg border border-slate-200/70 bg-white"
                            />
                          )}
                          <FrostMarkdown text={m.text} isUser={m.role === 'user'} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : subTab === 'users' ? (
        /* Registered Users Table */
        <div className="fq-frost rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Registered Accounts ({allUsers.length})
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Admin privileges synced from verified identity
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/60 dark:border-slate-800/70 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5 font-medium">User</th>
                  <th className="py-3 px-4 font-medium">Email</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Plan Tier</th>
                  <th className="py-3 px-4 font-medium">AI Access</th>
                  <th className="py-3 px-4 font-medium">Chats</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                {allUsers.map((u) => {
                  const userChatCount = allChats.filter((c) => c.userId === u.uid).length;
                  const isUserAdmin =
                    u.role === 'admin' || u.email?.toLowerCase() === 'mikelads14@gmail.com';
                  const currentPlan = normalizeUserPlan(u.plan);
                  return (
                    <tr key={u.uid} className="hover:bg-white/40 dark:hover:bg-slate-800/35">
                      <td className="py-3.5 px-5 font-medium text-slate-900 dark:text-white">
                        {u.displayName}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 font-mono">
                        {u.email}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-mono rounded-md ${
                            isUserAdmin
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                              : 'bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {isUserAdmin ? 'admin' : 'user'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {isUserAdmin ? (
                          <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                            Admin
                          </span>
                        ) : onUpdateUserPlan ? (
                          <select
                            aria-label={`Plan for ${u.email}`}
                            value={currentPlan}
                            onChange={(e) => onUpdateUserPlan(u.uid, e.target.value as UserPlan)}
                            className="px-2.5 py-1 text-xs font-medium bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70 rounded-lg"
                          >
                            <option value="free">Free</option>
                            <option value="plus">Plus</option>
                            <option value="pro">Pro (5×)</option>
                          </select>
                        ) : (
                          <span className="text-xs font-mono uppercase">{currentPlan}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {isUserAdmin || u.unlimitedAi ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            Unlimited All Models
                          </span>
                        ) : currentPlan === 'pro' ? (
                          <span className="text-violet-600 dark:text-violet-400 font-medium">
                            Pro 5× Limits (60 Qs)
                          </span>
                        ) : currentPlan === 'plus' ? (
                          <span className="text-sky-600 dark:text-sky-400 font-medium">
                            Plus (Glace 3× · Cool/Frost 2×)
                          </span>
                        ) : (
                          <span className="text-slate-500">Free Daily Limits</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                        {userChatCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Netlify & Cloud AI Sync Diagnostics */
        <div className="fq-frost rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/60 dark:border-slate-800/70">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Netlify &amp; Cloud AI Model Diagnostics
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sync server AI configuration to Firestore cloud storage and test Cool 2.0, Frost 1.5, Glace 1.0, and Sub Zero 0.5 live.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncingKey}
                onClick={handleSyncKeyToCloud}
                className="fq-frost-soft inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingKey ? 'animate-spin' : ''}`} />
                {syncingKey ? 'Syncing...' : 'Sync AI Key to Cloud'}
              </button>
              <button
                type="button"
                disabled={testingModels}
                onClick={handleTestAllModels}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl disabled:opacity-50 shadow-sm shadow-sky-600/20"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {testingModels ? 'Testing 4 Models...' : 'Verify All 4 Models'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="fq-frost-soft rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">API Endpoint Runtime</div>
              <div className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                {healthInfo?.runtime || (healthInfo?.ok ? 'online' : 'unreachable')}
              </div>
            </div>
            <div className="fq-frost-soft rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">AI Endpoint Status</div>
              <div
                className={`text-sm font-semibold ${
                  healthInfo?.aiConfigured
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {healthInfo?.aiConfigured
                  ? `Ready (${healthInfo.aiKeySource || 'configured'})`
                  : 'Needs Cloud Sync or Env Var'}
              </div>
            </div>
            <div className="fq-frost-soft rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Firestore Cloud Sync</div>
              <div
                className={`text-sm font-semibold ${
                  cloudDocPresent
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {cloudDocPresent === null
                  ? 'Checking...'
                  : cloudDocPresent
                  ? 'Synced in /systemConfig/ai'
                  : 'Not yet synced'}
              </div>
            </div>
          </div>

          {diagMessage && (
            <div className="p-3.5 text-xs rounded-xl bg-sky-50/80 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border border-sky-200/80 dark:border-sky-800/60">
              {diagMessage}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {(['cool-2.0', 'frost-1.5', 'glace-1.0', 'sub-zero-0.5'] as FrostModelId[]).map((m) => {
              const r = modelTestResults[m];
              return (
                <div key={m} className="fq-frost-soft rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
                      {m}
                    </span>
                    {r.status === 'ok' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {r.ms}ms
                      </span>
                    )}
                    {r.status === 'error' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Error
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                    {r.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
