'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic, MicOff, Send, BarChart3, ArrowLeft, ArrowRight,
  Volume2, VolumeX, BookOpen, Save, X, ChevronDown, Trash2,
  Calendar, Feather, MapPin, Heart, Hand, Lightbulb, Footprints,
  Plus, Clock, Loader2
} from 'lucide-react';
import { COGNITIVE_TRAPS, type CognitiveTrap } from '@/lib/distortions';

/* ─── Types ─── */
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

interface ThoughtRecord {
  id: string;
  date: string;
  situation?: string;
  emotions?: string;
  emotionIntensity?: number;
  physicalSensations?: string;
  thoughts?: string;
  behaviors?: string;
  cognitiveDistortions?: string[];
  reframedThoughts?: string[];
  summary?: string;
  status?: string;
}

type View = 'start' | 'chat' | 'dashboard';
type SttModel = { id: string; name: string; pricing: number | null };
type Session = { id: string; title: string | null; status: string; createdAt: string; updatedAt: string };

const PILLARS = [
  { key: 'situation' as const, label: 'Situation', icon: MapPin, desc: 'What happened?' },
  { key: 'emotions' as const, label: 'Emotions', icon: Heart, desc: 'What did you feel?' },
  { key: 'physicalSensations' as const, label: 'Physical', icon: Hand, desc: 'Body sensations?' },
  { key: 'thoughts' as const, label: 'Thoughts', icon: Lightbulb, desc: 'What were you thinking?' },
  { key: 'behaviors' as const, label: 'Behaviors', icon: Footprints, desc: 'What did you do?' },
];

const FALLBACK_MODELS: SttModel[] = [
  { id: 'nvidia/parakeet-tdt-0.6b-v3', name: 'Parakeet TDT', pricing: 0.0001 },
  { id: 'openai/whisper-large-v3', name: 'Whisper Large v3', pricing: 0.0001 },
  { id: 'fal-ai/wizper', name: 'Wizper', pricing: 0.0001 },
  { id: 'elevenlabs/scribe-v2', name: 'Scribe v2', pricing: 0.000167 },
  { id: 'stt-xai-v1', name: 'xAI STT', pricing: 0.000031 },
];

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function dateLabel(date: string): string {
  const d = new Date(date);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today.getTime() - 86400000);
  const dDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (dDay.getTime() === today.getTime()) return 'Today';
  if (dDay.getTime() === yesterday.getTime()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

export default function MindShiftApp() {
  /* ─── View ─── */
  const [view, setView] = useState<View>('start');

  /* ─── Session state ─── */
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* ─── Recording ─── */
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /* ─── STT Models ─── */
  const [sttModels, setSttModels] = useState(FALLBACK_MODELS);
  const [selectedModel, setSelectedModel] = useState(FALLBACK_MODELS[0]);

  /* ─── TTS ─── */
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);

  /* ─── Captured pillars ─── */
  const [capturedPillars, setCapturedPillars] = useState<Record<string, string>>({});

  /* ─── Records ─── */
  const [records, setRecords] = useState<ThoughtRecord[]>([]);
  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);

  /* ─── Saving ─── */
  const [isSaving, setIsSaving] = useState(false);

  /* ─── Refs ─── */
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const micSupported = typeof navigator !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia);

  /* ─── Load records on mount ─── */
  useEffect(() => { fetchRecords(); }, []);
  useEffect(() => { fetchModels(); }, []);

  /* ─── Scroll chat to bottom ─── */
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, isLoading]);

  /* ─── Parse [FIELD: pillar|summary] from messages ─── */
  useEffect(() => {
    const allText = messages.map(m => m.content).join('\n');
    const fieldRegex = /\[FIELD:\s*(situation|emotions|physical|thoughts|behaviors)\s*\|\s*([^\]]+)\]/gi;
    const newCaptured: Record<string, string> = {};
    let match;
    while ((match = fieldRegex.exec(allText)) !== null) {
      const pillar = match[1].toLowerCase() === 'physical' ? 'physicalSensations' : match[1].toLowerCase();
      newCaptured[pillar] = match[2].trim();
    }
    if (Object.keys(newCaptured).length > 0) {
      setCapturedPillars(prev => ({ ...prev, ...newCaptured }));
    }
  }, [messages]);

  /* ─── API calls ─── */
  const fetchRecords = useCallback(async () => {
    try {
      const res = await fetch('/api/records');
      if (res.ok) {
        const data = await res.json();
        setRecords((data.records || []).map((r: any) => ({
          ...r,
          cognitiveDistortions: Array.isArray(r.cognitiveDistortions) ? r.cognitiveDistortions :
            (typeof r.cognitiveDistortions === 'string' ? JSON.parse(r.cognitiveDistortions) : []),
          reframedThoughts: Array.isArray(r.reframedThoughts) ? r.reframedThoughts :
            (typeof r.reframedThoughts === 'string' ? JSON.parse(r.reframedThoughts) : []),
        })));
      }
    } catch {}
  }, []);

  const fetchModels = useCallback(async () => {
    try {
      const res = await fetch('/api/models');
      if (res.ok) {
        const data = await res.json();
        if (data.models?.length) {
          const models = data.models.map((m: any) => ({
            id: m.id,
            name: m.name || m.id.split('/').pop(),
            pricing: m.pricing,
          }));
          setSttModels(models);
          if (!models.find((m: SttModel) => m.id === selectedModel.id)) {
            setSelectedModel(models[0]);
          }
        }
      }
    } catch {}
  }, []);

  /* ─── Create new session ─── */
  const startNewSession = useCallback(async () => {
    try {
      const res = await fetch('/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        setSessionId(data.session.id);
        return data.session.id;
      }
    } catch {}
    return null;
  }, []);

  /* ─── Send message ─── */
  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isLoading) return;
    setError(null);

    const userMsg: Message = { id: `u-${Date.now()}`, role: 'user', content: text.trim(), timestamp: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      // Create session if needed
      let sid = sessionId;
      if (!sid) {
        sid = await startNewSession() || null;
      }

      const chatHistory = [...messages, userMsg].map(m => ({ role: m.role, content: m.content }));
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: chatHistory }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.details || data.error || 'Failed to get response');

      const assistantMsg: Message = { id: `a-${Date.now()}`, role: 'assistant', content: data.content || "I'm having trouble. Try again?", timestamp: Date.now() };
      setMessages(prev => [...prev, assistantMsg]);

      // TTS
      if (ttsEnabled && assistantMsg.content) {
        try {
          const ttsRes = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: assistantMsg.content.replace(/\[FIELD:[^\]]+\]/g, '').trim() }),
          });
          if (ttsRes.ok) {
            const audioBlob = await ttsRes.arrayBuffer();
            const audioUrl = URL.createObjectURL(new Blob([audioBlob], { type: 'audio/mp3' }));
            if (currentAudioRef.current) currentAudioRef.current.pause();
            currentAudioRef.current = new Audio(audioUrl);
            setIsSpeaking(true);
            currentAudioRef.current.onended = () => setIsSpeaking(false);
            currentAudioRef.current.onerror = () => setIsSpeaking(false);
            currentAudioRef.current.play().catch(() => setIsSpeaking(false));
          }
        } catch { /* TTS failed silently */ }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  }, [messages, isLoading, ttsEnabled, sessionId, startNewSession]);

  /* ─── Voice recording ─── */
  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      audioChunksRef.current = [];
      setRecordingDuration(0);
      recorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (recordingTimerRef.current) { clearInterval(recordingTimerRef.current); recordingTimerRef.current = null; }
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setIsLoading(true);
        try {
          const formData = new FormData();
          formData.append('audio', blob, 'recording.webm');
          formData.append('model', selectedModel.id);
          const res = await fetch('/api/transcribe', { method: 'POST', body: formData });
          const data = await res.json();
          if (data.text) sendMessage(data.text);
          else setError('No speech detected. Try again.');
        } catch { setError('Voice transcription failed. Try typing.'); }
        finally { setIsLoading(false); }
      };
      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setIsRecording(true);
      recordingTimerRef.current = setInterval(() => setRecordingDuration(d => d + 1), 1000);
    } catch {
      setError('Microphone access denied');
    }
  }, [sendMessage, selectedModel.id]);

  const stopRecording = useCallback(() => {
    if (recordingTimerRef.current) { clearInterval(recordingTimerRef.current); recordingTimerRef.current = null; }
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  }, []);

  /* ─── Save thought record ─── */
  const saveRecord = useCallback(async () => {
    if (messages.length === 0) return;
    setIsSaving(true);
    try {
      const chatHistory = messages.map(m => ({ role: m.role, content: m.content }));
      const res = await fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: chatHistory, sessionId }),
      });
      if (!res.ok) throw new Error('Failed to save');
      const data = await res.json();
      setRecords(prev => [data.record, ...prev]);
      setView('dashboard');
    } catch (err) {
      setError('Failed to save record. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }, [messages, sessionId]);

  /* ─── Delete record ─── */
  const deleteRecord = useCallback(async (id: string) => {
    try {
      await fetch(`/api/records?id=${id}`, { method: 'DELETE' });
      setRecords(prev => prev.filter(r => r.id !== id));
    } catch {}
  }, []);

  /* ─── Auto-resize textarea ─── */
  const autoResize = useCallback(() => {
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.style.height = Math.min(inputRef.current.scrollHeight, 150) + 'px';
    }
  }, []);

  /* ─── Strip field markers for display ─── */
  const displayContent = (content: string) => content.replace(/\[FIELD:\s*[^\]]+\]/g, '').trim();

  /* ─── Detect if all pillars are captured ─── */
  const allPillarsCaptured = PILLARS.every(p => !!capturedPillars[p.key]);
  const pillarCount = PILLARS.filter(p => !!capturedPillars[p.key]).length;

  /* ─── Group records by date ─── */
  const groupedRecords = useMemo(() => {
    const groups: { label: string; records: ThoughtRecord[] }[] = [];
    const map = new Map<string, ThoughtRecord[]>();
    for (const r of records) {
      const d = new Date(r.date);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    for (const [, recs] of map) {
      groups.push({ label: dateLabel(recs[0].date), records: recs });
    }
    return groups;
  }, [records]);

  /* ─── Start screen ─── */
  if (view === 'start') {
    return (
      <div style={{ position: 'relative', zIndex: 1, maxWidth: 480, margin: '0 auto', padding: '40px 20px', minHeight: '100dvh', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div style={{ fontSize: 56, marginBottom: 16 }}>🧠</div>
            <h1 style={{ fontSize: 36, color: 'var(--gold)', marginBottom: 8 }}>MindShift</h1>
            <p style={{ color: 'var(--text-dim)', fontSize: 16, lineHeight: 1.5, maxWidth: 320, margin: '0 auto' }}>
              Your AI companion for identifying <em style={{ color: 'var(--gold)' }}>thinking traps</em> and reshaping thoughts through CBT
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <button className="btn btn-primary" style={{ width: '100%', padding: '16px 24px', fontSize: 16 }}
              onClick={() => { setMessages([]); setCapturedPillars({}); setSessionId(null); setView('chat'); }}>
              <Plus size={18} /> New Thought Record
            </button>

            {records.length > 0 && (
              <button className="btn btn-ghost" style={{ width: '100%', padding: '16px 24px', fontSize: 16 }}
                onClick={() => setView('dashboard')}>
                <BarChart3 size={18} /> My Journal ({records.length})
              </button>
            )}
          </div>

          {/* Cognitive traps preview */}
          <div style={{ marginTop: 40, textAlign: 'center' }}>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Thinking Traps We Detect
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
              {COGNITIVE_TRAPS.slice(0, 6).map(t => (
                <span key={t.id} className="trap-chip" style={{ fontSize: 11, padding: '3px 10px' }}>
                  {t.emoji} {t.label.split(' ')[0]}
                </span>
              ))}
              <span style={{ fontSize: 11, color: 'var(--text-muted)', padding: '3px 8px' }}>+4 more</span>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  /* ─── Dashboard ─── */
  if (view === 'dashboard') {
    const totalTraps = records.reduce((sum, r) => sum + (r.cognitiveDistortions?.length || 0), 0);
    const thisWeek = records.filter(r => Date.now() - new Date(r.date).getTime() < 7 * 86400000).length;

    return (
      <div style={{ position: 'relative', zIndex: 1, maxWidth: 600, margin: '0 auto', padding: '20px 16px' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button className="icon-btn" onClick={() => setView('start')}><ArrowLeft size={20} /></button>
          <h2 style={{ flex: 1, fontSize: 24 }}>Journal</h2>
          <button className="btn btn-primary" style={{ padding: '8px 16px', fontSize: 13 }}
            onClick={() => { setMessages([]); setCapturedPillars({}); setSessionId(null); setView('chat'); }}>
            <Plus size={16} /> New
          </button>
        </div>

        {/* Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 24 }}>
          <div className="stat-card">
            <div className="stat-value">{records.length}</div>
            <div className="stat-label">Records</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{thisWeek}</div>
            <div className="stat-label">This Week</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{totalTraps}</div>
            <div className="stat-label">Traps</div>
          </div>
        </div>

        {/* Records by date */}
        {groupedRecords.length === 0 && (
          <div style={{ textAlign: 'center', padding: '60px 24px', color: 'var(--text-muted)' }}>
            <BookOpen size={48} style={{ opacity: 0.3, marginBottom: 16 }} />
            <p style={{ fontSize: 15, color: 'var(--text-dim)' }}>No records yet</p>
            <p style={{ fontSize: 13, marginTop: 4 }}>Start a thought record to begin</p>
          </div>
        )}

        {groupedRecords.map(group => (
          <div key={group.label}>
            <div className="date-header">{group.label}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 8 }}>
              {group.records.map(r => {
                const isExpanded = expandedRecord === r.id;
                const traps: CognitiveTrap[] = (r.cognitiveDistortions || [])
                  .map((id: string) => COGNITIVE_TRAPS.find(t => t.id === id))
                  .filter(Boolean) as CognitiveTrap[];
                return (
                  <div key={r.id} className="record-card" style={{ cursor: 'pointer' }}
                    onClick={() => setExpandedRecord(isExpanded ? null : r.id)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                      <p style={{ fontSize: 14, color: 'var(--text)', flex: 1, lineHeight: 1.5, fontWeight: 500 }}>
                        {r.situation || r.thoughts?.slice(0, 80) || 'Thought record'}
                      </p>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap', marginLeft: 8 }}>
                        {timeAgo(r.date)}
                      </span>
                    </div>
                    {/* Trap chips */}
                    {traps.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                        {traps.slice(0, 3).map(t => (
                          <span key={t.id} className="trap-chip trap-chip" style={{ fontSize: 11, padding: '2px 8px' }}>
                            {t.emoji} {t.label.split(/(?=[A-Z])/)[0]}
                          </span>
                        ))}
                        {traps.length > 3 && (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)', padding: '2px 4px' }}>+{traps.length - 3}</span>
                        )}
                      </div>
                    )}
                    {/* Pillar progress dots */}
                    <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
                      {PILLARS.map(p => (
                        <div key={p.key} style={{
                          width: 24, height: 4, borderRadius: 2,
                          background: (r as any)[p.key] ? 'var(--gold)' : 'var(--border)',
                          transition: 'background 0.2s',
                        }} />
                      ))}
                    </div>

                    {/* Expanded detail */}
                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          style={{ overflow: 'hidden' }}
                        >
                          <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                            {PILLARS.map(p => (r as any)[p.key] && (
                              <div key={p.key} style={{ marginBottom: 10 }}>
                                <div style={{ fontSize: 11, color: 'var(--gold)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.06, marginBottom: 3 }}>
                                  {p.label}
                                </div>
                                <p style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.5 }}>{(r as any)[p.key]}</p>
                              </div>
                            ))}
                            {traps.length > 0 && (
                              <div style={{ marginTop: 8 }}>
                                <div style={{ fontSize: 11, color: 'var(--gold)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.06, marginBottom: 6 }}>
                                  Thinking Traps
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                  {traps.map(t => (
                                    <span key={t.id} className="trap-chip trap-chip" style={{ fontSize: 11 }}>
                                      {t.emoji} {t.label}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                            <button className="btn btn-danger" style={{ marginTop: 12, fontSize: 12, padding: '6px 12px' }}
                              onClick={(e) => { e.stopPropagation(); deleteRecord(r.id); }}>
                              <Trash2 size={14} /> Delete
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  /* ─── Chat View ─── */
  return (
    <div style={{ position: 'relative', zIndex: 1, maxWidth: 600, margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100dvh' }}>
      {/* ─── Header ─── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
        <button className="icon-btn" onClick={() => setView(records.length > 0 ? 'dashboard' : 'start')}>
          <ArrowLeft size={20} />
        </button>
        <div style={{ flex: 1 }}>
          <h3 style={{ fontSize: 16, color: 'var(--gold)' }}>MindShift</h3>
          <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>CBT Thought Record</p>
        </div>
        {/* Pillar progress */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {PILLARS.map(p => {
            const captured = !!capturedPillars[p.key];
            const Icon = p.icon;
            return (
              <div key={p.key} className={`pillar-dot ${captured ? 'captured' : ''}`} title={p.label}>
                <Icon size={14} />
              </div>
            );
          })}
        </div>
        {/* TTS toggle */}
        <button className="icon-btn gold" onClick={() => setTtsEnabled(!ttsEnabled)} title={ttsEnabled ? 'Voice responses on' : 'Voice responses off'}>
          {ttsEnabled ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </button>
      </div>

      {/* ─── Messages ─── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 8px' }}>
        {messages.length === 0 && !isLoading && (
          <div style={{ textAlign: 'center', padding: '40px 24px', color: 'var(--text-muted)' }}>
            <Feather size={40} style={{ opacity: 0.3, marginBottom: 12 }} />
            <p style={{ fontSize: 15, color: 'var(--text-dim)' }}>What&apos;s on your mind?</p>
            <p style={{ fontSize: 13, marginTop: 4 }}>Describe a situation that&apos;s troubling you, or just start talking.</p>
          </div>
        )}
        {messages.map(msg => {
          const isUser = msg.role === 'user';
          const content = displayContent(msg.content);
          return (
            <div key={msg.id} style={{ display: 'flex', justifyContent: isUser ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
              <div className={isUser ? 'msg-user' : 'msg-assistant'} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 14, lineHeight: 1.6 }}>
                {content}
              </div>
            </div>
          );
        })}
        {isLoading && (
          <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: 10 }}>
            <div className="msg-assistant">
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <Loader2 size={14} className="animate-spin" style={{ animation: 'spin 1s linear infinite' }} />
                <span style={{ color: 'var(--text-dim)', fontSize: 13 }}>Thinking…</span>
              </div>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* ─── Save prompt ─── */}
      {allPillarsCaptured && (
        <div style={{ padding: '0 16px 8px', animation: 'fade-up 0.3s ease-out' }}>
          <div style={{ background: 'var(--gold-subtle)', border: '1px solid rgba(212,168,75,0.2)', borderRadius: 12, padding: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 20 }}>✨</span>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--gold)' }}>All 5 pillars captured!</p>
              <p style={{ fontSize: 12, color: 'var(--text-dim)' }}>Save this thought record?</p>
            </div>
            <button className="btn btn-primary" style={{ padding: '8px 14px', fontSize: 13 }} onClick={saveRecord} disabled={isSaving}>
              {isSaving ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={14} />}
              Save
            </button>
          </div>
        </div>
      )}

      {/* ─── Error ─── */}
      {error && (
        <div style={{ padding: '0 16px 4px' }}>
          <div style={{ background: 'var(--red-glow)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '8px 12px', fontSize: 13, color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <X size={14} style={{ cursor: 'pointer' }} onClick={() => setError(null)} />
            {error}
          </div>
        </div>
      )}

      {/* ─── Input bar ─── */}
      <div style={{ padding: '8px 16px 16px', borderTop: '1px solid var(--border)', background: 'var(--bg)' }}>
        {/* Model selector */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            <Clock size={10} style={{ marginRight: 2 }} />
            {isRecording ? `${String(Math.floor(recordingDuration / 60)).padStart(2, '0')}:${String(recordingDuration % 60).padStart(2, '0')}` : ''}
          </span>
          <select
            value={selectedModel.id}
            onChange={e => { const m = sttModels.find(m => m.id === e.target.value); if (m) setSelectedModel(m); }}
            style={{ background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text-dim)', borderRadius: 8, padding: '3px 8px', fontSize: 10, fontFamily: 'inherit', outline: 'none' }}
          >
            {sttModels.map(m => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <textarea
            ref={inputRef}
            className="chat-input"
            placeholder="What's on your mind?"
            value={input}
            onChange={e => { setInput(e.target.value); autoResize(); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input); } }}
            rows={1}
            disabled={isLoading || isRecording}
          />
          {input.trim() ? (
            <button className="btn btn-primary" style={{ padding: 10, minWidth: 44 }} onClick={() => sendMessage(input)} disabled={isLoading}>
              <Send size={18} />
            </button>
          ) : micSupported ? (
            <button
              className={`mic-btn ${isRecording ? 'recording' : ''}`}
              onClick={isRecording ? stopRecording : startRecording}
              disabled={isLoading}
              style={{ width: 48, height: 48, minWidth: 48 }}
            >
              {isRecording ? (
                <div style={{ width: 16, height: 16, borderRadius: 3, background: 'white' }} />
              ) : (
                <Mic size={20} />
              )}
            </button>
          ) : null}
        </div>
      </div>

      {/* ─── Toast ─── */}
      {false && <div className="toast">Saved!</div>}
    </div>
  );

  // Animations keyframes for Tailwind-like spin (JSX style)
  useEffect(() => {
    const styleTag = document.createElement('style');
    styleTag.textContent = `@keyframes spin { to { transform: rotate(360deg); } } .animate-spin { animation: spin 1s linear infinite; }`;
    document.head.appendChild(styleTag);
    return () => { document.head.removeChild(styleTag); };
  }, []);
}