import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Loader2,
  Lock,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { AIService } from '../../services/aiService';

interface SupportAIAgentSectionProps {
  onOpenNewTicket?: () => void;
  showTicketButton?: boolean;
}

interface SupportGuideMessage {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  timestamp: string;
  blockedByPrivacy?: boolean;
  isError?: boolean;
}

export const SupportAIAgentSection: React.FC<SupportAIAgentSectionProps> = ({
  onOpenNewTicket,
  showTicketButton = true,
}) => {
  const { language } = useLanguage();
  const [messages, setMessages] = useState<SupportGuideMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  const buildWelcomeMessage = (lang: 'bn' | 'en'): SupportGuideMessage => ({
    id: 'support_ai_welcome',
    sender: 'agent',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    text:
      lang === 'en'
        ? 'Hello! I am the **Smart School BD ERP AI Support Guide**.\n\nAsk me step-by-step how to use any module — Fee Collection, Mark Entry, Student Admission & Print, Results/Marksheets, Attendance, Homework, Routine, or HR Staff Documents.\n\n🔒 Privacy Notice: For your security, I never access or share anyone’s PIN, username, password, or another user’s private data.'
        : 'আসসালামু আলাইকুম / নমস্কার! আমি **স্মার্ট স্কুল বিডি ERP-এর এআই সাপোর্ট সহায়িকা**।\n\nসফটওয়্যারের কোন কাজটি কীভাবে করবেন তা বুঝতে অসুবিধা হলে আমাকে সরাসরি জিজ্ঞাসা করুন—যেমন: **ফি আদায়, পরীক্ষার নম্বর এন্ট্রি, শিক্ষার্থী ভর্তি ও প্রিন্ট, ফলাফল/মার্কশিট দেখা, হাজিরা বা বাড়ির কাজ**।\n\n🔒 **গোপনীয়তা সুরক্ষা:** আমি কারো **পিন, ইউজারনেম, পাসওয়ার্ড** কিংবা **একজনের ব্যক্তিগত তথ্য অন্য কাউকে** কখনোই বলি না বা দেখি না।',
  });

  useEffect(() => {
    setMessages((prev) => (prev.length === 0 ? [buildWelcomeMessage(language)] : prev));
  }, [language]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const quickQuestions =
    language === 'en'
      ? [
          'How to collect student fees & print receipt?',
          'How to do exam mark entry?',
          'How to admit a new student & print form?',
          'How to view & print exam results / marksheet?',
          'How to take attendance & use QR scanner?',
          'How can I change my own password?',
        ]
      : [
          'ফি আদায় ও মানি রসিদ প্রিন্ট কীভাবে করব?',
          'পরীক্ষার নম্বর এন্ট্রি (Mark Entry) কীভাবে করতে হয়?',
          'নতুন শিক্ষার্থী ভর্তি ও ভর্তি ফরম প্রিন্ট কীভাবে করব?',
          'পরীক্ষার ফলাফল ও মার্কশিট কীভাবে দেখব?',
          'হাজিরা ও QR গেট স্ক্যানার কীভাবে ব্যবহার করব?',
          'আমি নিজের পাসওয়ার্ড কীভাবে পরিবর্তন করব?',
        ];

  const handleToggleSpeech = (msgId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[*#_`$]/g, '').trim();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = language === 'en' ? 'en-US' : 'bn-BD';
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopy = (msgId: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(msgId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSend = async (presetText?: string) => {
    const textToSend = (presetText !== undefined ? presetText : input).trim();
    if (!textToSend || loading) return;

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: SupportGuideMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: now,
    };

    const historyPayload = messages
      .filter((m) => m.id !== 'support_ai_welcome' && !m.isError)
      .slice(-8)
      .map((m) => ({
        role: m.sender === 'user' ? ('user' as const) : ('model' as const),
        parts: [{ text: m.text }],
      }));

    setMessages((prev) => [...prev, userMsg]);
    if (presetText === undefined) setInput('');
    setLoading(true);

    try {
      const res = await AIService.askSupportGuide({
        message: textToSend,
        history: historyPayload,
        language,
      });

      if (res.success && res.text) {
        setMessages((prev) => [
          ...prev,
          {
            id: `ai_${Date.now()}`,
            sender: 'agent',
            text: res.text!,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            blockedByPrivacy: Boolean(res.blockedByPrivacy),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            sender: 'agent',
            text:
              res.message ||
              (language === 'en'
                ? 'Could not reach AI Support Guide. Please try again or submit a support ticket.'
                : 'এআই সাপোর্ট সহায়িকা এই মুহূর্তে উত্তর দিতে পারেনি। অনুগ্রহ করে আবার চেষ্টা করুন বা সাপোর্ট টিকেট পাঠান।'),
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isError: true,
          },
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
    setMessages([buildWelcomeMessage(language)]);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
      {/* Header Bar */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-indigo-900 via-blue-900 to-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black">
                {language === 'en'
                  ? 'AI Support Help Guide'
                  : 'সাপোর্ট টিম এআই সহায়িকা (কিভাবে ব্যবহার করবেন)'}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 inline-flex items-center gap-1">
                <Lock className="w-2.5 h-2.5" />
                <span>{language === 'en' ? 'Zero-PII Protected' : 'গোপনীয়তা সুরক্ষিত'}</span>
              </span>
            </div>
            <p className="text-[11px] text-indigo-100 mt-0.5">
              {language === 'en'
                ? 'Instant step-by-step instructions for fees, mark entry, admissions, results, and more.'
                : 'ফি আদায়, নম্বর এন্ট্রি, ভর্তি, ফলাফল দেখা সহ সফটওয়্যারের যেকোনো কাজের নিয়ম সাথে সাথে জেনে নিন।'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 border border-white/15 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{language === 'en' ? 'New Chat' : 'নতুন চ্যাট'}</span>
          </button>
          {showTicketButton && onOpenNewTicket && (
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>{language === 'en' ? 'Human Support' : 'মাস্টার অ্যাডমিনকে মেসেজ'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Strict Privacy Guard Notice */}
      <div className="px-4 py-2.5 bg-amber-50/90 border-b border-amber-200/80 flex items-center gap-2 text-[11px] text-amber-900 font-semibold">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          {language === 'en'
            ? 'Security Policy: This AI assistant cannot view or share anyone’s PIN, username, password, or another user’s private data.'
            : 'নিরাপত্তা নীতিমালা: এই এআই সহায়িকা কারো পিন (PIN), ইউজারনেম, পাসওয়ার্ড কিংবা একজনের ব্যক্তিগত তথ্য অন্য কাউকে দেয় না।'}
        </span>
      </div>

      {/* Quick Suggestions */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200/80">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-indigo-600" />
          <span>{language === 'en' ? 'Popular How-To Questions' : 'জনপ্রিয় প্রশ্নসমূহ (ক্লিক করে জানুন)'}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {quickQuestions.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void handleSend(q)}
              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-800 border border-slate-200 hover:border-indigo-300 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 text-left"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Messages Thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5 min-h-[320px] max-h-[460px] bg-slate-50/40">
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[90%] sm:max-w-[78%] rounded-2xl p-3.5 text-xs border space-y-2 ${
                  isUser
                    ? 'bg-blue-600 text-white border-blue-600'
                    : msg.blockedByPrivacy
                    ? 'bg-amber-50 text-amber-950 border-amber-300'
                    : msg.isError
                    ? 'bg-rose-50 text-rose-900 border-rose-200'
                    : 'bg-white text-slate-800 border-slate-200 shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between gap-3 text-[10px]">
                  <span className={`font-bold flex items-center gap-1 ${isUser ? 'text-blue-100' : 'text-indigo-700'}`}>
                    {!isUser && <Bot className="w-3.5 h-3.5" />}
                    <span>
                      {isUser
                        ? language === 'en'
                          ? 'You'
                          : 'আপনি'
                        : language === 'en'
                        ? 'AI Support Guide'
                        : 'এআই সাপোর্ট সহায়িকা'}
                    </span>
                  </span>
                  <span className={isUser ? 'text-blue-100/80' : 'text-slate-400'}>{msg.timestamp}</span>
                </div>

                <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>

                {!isUser && (
                  <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.text)}
                      className="text-[10px] font-bold text-slate-500 hover:text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-700">{language === 'en' ? 'Copied' : 'কপি হয়েছে'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{language === 'en' ? 'Copy' : 'কপি'}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleSpeech(msg.id, msg.text)}
                      className="text-[10px] font-bold text-slate-500 hover:text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {speakingId === msg.id ? (
                        <>
                          <VolumeX className="w-3 h-3 text-rose-600" />
                          <span className="text-rose-600">{language === 'en' ? 'Stop' : 'থামান'}</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3" />
                          <span>{language === 'en' ? 'Listen' : 'শুনুন'}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl px-4 py-3 bg-white border border-slate-200 text-xs text-slate-600 inline-flex items-center gap-2 shadow-2xs">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>
                {language === 'en' ? 'Preparing step-by-step guide...' : 'সহজ নির্দেশিকা তৈরি হচ্ছে...'}
              </span>
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="p-3.5 bg-white border-t border-slate-200 flex items-end gap-2"
      >
        <textarea
          rows={2}
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            language === 'en'
              ? 'Ask how to collect fees, enter marks, admit students, view results...'
              : 'জিজ্ঞাসা করুন: ফি আদায়, নম্বর এন্ট্রি, ভর্তি বা ফলাফল কীভাবে দেখব...'
          }
          className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500 resize-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>{language === 'en' ? 'Ask' : 'জিজ্ঞাসা করুন'}</span>
        </button>
      </form>
    </div>
  );
};
