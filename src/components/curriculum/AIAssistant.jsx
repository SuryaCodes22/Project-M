import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, X, Send, Loader2, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import api from '../../lib/axios';
import { EASE, DURATION } from '../../lib/motion';
import Markdown from './Markdown';

// Questions offered on an empty chat, by step type
const SUGGESTIONS = {
  build: ['Where should I start?', 'Give me a small hint', 'Can you review what I wrote?'],
  break: ['What should I look at first?', 'Give me a hint', 'I give up, what was the bug?'],
  lesson: ['Explain this step more simply', 'Why is the code written this way?', 'Give me an example'],
  review: ['Explain this practice simply', 'What would go wrong without it?'],
  setup: ["The app won't start, what should I check?", 'What does each command do?'],
  tour: ['Which file should I read first?', 'How do the parts fit together?'],
};

// Panel width: dragged by its right border, remembered on this browser
const WIDTH_KEY = 'projectm_assistant_width';
const DEFAULT_WIDTH = 380;
const MIN_WIDTH = 300;
const maxWidth = () => Math.max(MIN_WIDTH, Math.min(720, Math.round(window.innerWidth * 0.55)));
const clampWidth = (w) => Math.min(maxWidth(), Math.max(MIN_WIDTH, Math.round(w)));
const savedWidth = () => clampWidth(Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT_WIDTH);

function greeting(node) {
  if (!node) return 'Open a step and ask me anything about it.';
  const type = (node.type || node.node_type || '').toLowerCase();
  if (type === 'build') return `I know this task and your code. Stuck on **${node.title}**? I'll give you hints, not the answer.`;
  if (type === 'break') return "There's a bug to find here. I can help you hunt it without spoiling it.";
  return `Ask me anything about **${node.title}**. I've read the code for this step.`;
}

function errorText(err) {
  if (!err?.response) return "Couldn't reach the server. Check your connection and try again.";
  return err.response.data?.detail || 'Something went wrong. Try again.';
}

// A message arriving: a short fade and rise
const messageMotion = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: { duration: DURATION.short, ease: EASE.decelerate } },
};

export default function AIAssistant({ journeyId, node }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadedFor, setLoadedFor] = useState(null); // the step whose chat is loaded
  const [error, setError] = useState('');
  const [width, setWidth] = useState(savedWidth);
  const [resizing, setResizing] = useState(false);
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const pendingCount = useRef(0);
  const nodeId = node?.id;
  const loading = isOpen && Boolean(nodeId) && loadedFor !== nodeId;
  const type = (node?.type || node?.node_type || '').toLowerCase();

  // Load this step's chat when the panel opens or the step changes
  useEffect(() => {
    if (!isOpen || !journeyId || !nodeId) return undefined;
    let cancelled = false;
    api.get(`/journeys/${journeyId}/assistant/`, { params: { node_id: nodeId } })
      .then(({ data }) => { if (!cancelled) { setMessages(data.messages || []); setError(''); } })
      .catch((err) => { if (!cancelled) { setMessages([]); setError(errorText(err)); } })
      .finally(() => { if (!cancelled) setLoadedFor(nodeId); });
    return () => { cancelled = true; };
  }, [isOpen, journeyId, nodeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending, isOpen]);

  // Keep the panel inside the window when the window gets smaller
  useEffect(() => {
    const onResize = () => setWidth((w) => clampWidth(w));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const startResize = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    let latest = startWidth;
    setResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (ev) => {
      latest = clampWidth(startWidth + ev.clientX - startX);
      setWidth(latest);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setResizing(false);
      localStorage.setItem(WIDTH_KEY, String(latest));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  };

  const resetWidth = () => {
    setWidth(clampWidth(DEFAULT_WIDTH));
    localStorage.removeItem(WIDTH_KEY);
  };

  const ask = async (text) => {
    const question = text.trim();
    if (!question || sending || !nodeId) return;
    setError('');
    setInput('');
    setSending(true);
    pendingCount.current += 1;
    const pending = { id: `pending-${pendingCount.current}`, role: 'user', content: question };
    setMessages((prev) => [...prev, pending]);
    try {
      const { data } = await api.post(`/journeys/${journeyId}/assistant/`, { node_id: nodeId, message: question });
      setMessages((prev) => [...prev.filter((m) => m.id !== pending.id), ...(data.messages || [])]);
    } catch (err) {
      // the question wasn't kept on the server: take it out and give the text back
      setMessages((prev) => prev.filter((m) => m.id !== pending.id));
      setInput(question);
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    ask(input);
  };

  const clearChat = async () => {
    if (!nodeId || sending) return;
    try {
      await api.delete(`/journeys/${journeyId}/assistant/`, { params: { node_id: nodeId } });
      setMessages([]);
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  };

  const suggestions = SUGGESTIONS[type] || SUGGESTIONS.lesson;

  return (
    <>
      {/* Open button: same glass style as the rest of the app */}
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            key="open"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: DURATION.short, ease: EASE.decelerate } }}
            exit={{ opacity: 0, scale: 0.8, transition: { duration: DURATION.exit, ease: EASE.accelerate } }}
            onClick={() => setIsOpen(true)}
            title="Ask the guide"
            className="fixed bottom-8 left-8 z-50 h-12 pl-3.5 pr-4 rounded-full flex items-center gap-2.5 bg-[#0f1418]/80 backdrop-blur-md border border-[#2a3136] text-[#dee3e9] shadow-[0_8px_32px_rgba(0,0,0,0.45)] hover:border-[#0ea5e9]/50 hover:shadow-[0_0_20px_rgba(14,165,233,0.15)] transition-[border-color,box-shadow] duration-300 group"
          >
            <span className="w-7 h-7 rounded-full bg-[#0ea5e9]/15 text-[#0ea5e9] flex items-center justify-center group-hover:bg-[#0ea5e9] group-hover:text-[#00344d] transition-colors duration-300">
              <Bot size={16} />
            </span>
            <span className="text-[13px] font-semibold tracking-tight">Ask the guide</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Side sheet: slides in from the left and pushes the page aside */}
      <AnimatePresence initial={false} onExitComplete={() => inputRef.current?.blur()}>
        {isOpen && (
          <motion.aside
            key="panel"
            initial={{ width: 0 }}
            animate={{ width, transition: resizing ? { duration: 0 } : { duration: DURATION.enter, ease: EASE.decelerate } }}
            exit={{ width: 0, transition: { duration: DURATION.short, ease: EASE.accelerate } }}
            className="relative h-full flex-shrink-0 max-w-[85vw] overflow-hidden bg-[#0d1216] border-r border-[#1b2024] z-40"
          >
            {/* Content keeps its full width while the panel slides, so nothing reflows */}
            <div className="h-full flex flex-col" style={{ width }}>
              {/* Header */}
              <div className="h-16 flex-shrink-0 px-4 flex items-center justify-between gap-3 border-b border-[#1b2024]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 flex-shrink-0 rounded-[12px] bg-[#0ea5e9]/10 border border-[#0ea5e9]/20 flex items-center justify-center text-[#0ea5e9]">
                    <Bot size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-white tracking-tight leading-tight">Guide</div>
                    {node && <div className="text-[12px] text-[#6b7c8a] truncate mt-0.5">{node.title}</div>}
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {messages.length > 0 && (
                    <button
                      onClick={clearChat}
                      title="Clear this step's chat"
                      className="w-8 h-8 rounded-md flex items-center justify-center text-[#6b7c8a] hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                  <button
                    onClick={() => setIsOpen(false)}
                    title="Close"
                    className="w-8 h-8 rounded-md flex items-center justify-center text-[#6b7c8a] hover:text-white hover:bg-white/5 transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
                <div className="flex justify-start">
                  <div className="max-w-[88%] rounded-2xl rounded-tl-md px-4 py-3 text-[14px] leading-relaxed bg-[#13171a] border border-[#1b2024] text-[#dee3e9]">
                    <Markdown className="assistant-md">{greeting(node)}</Markdown>
                  </div>
                </div>

                {loading && (
                  <div className="flex justify-center text-[#6b7c8a]"><Loader2 size={18} className="animate-spin" /></div>
                )}

                {!loading && messages.map((msg) => (
                  <motion.div
                    key={msg.id}
                    {...messageMotion}
                    className={clsx('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}
                  >
                    <div className={clsx(
                      'max-w-[88%] min-w-0 rounded-2xl px-4 py-3 text-[14px] leading-relaxed break-words border',
                      msg.role === 'user'
                        ? 'bg-[#0ea5e9]/10 border-[#0ea5e9]/25 text-[#e2e8f0] rounded-tr-md whitespace-pre-wrap'
                        : 'bg-[#13171a] border-[#1b2024] text-[#dee3e9] rounded-tl-md overflow-x-auto'
                    )}>
                      {msg.role === 'user' ? msg.content : <Markdown className="assistant-md">{msg.content}</Markdown>}
                    </div>
                  </motion.div>
                ))}

                {sending && (
                  <motion.div {...messageMotion} className="flex justify-start">
                    <div className="rounded-2xl rounded-tl-md px-4 py-3 bg-[#13171a] border border-[#1b2024] text-[#88929b] text-[13px] flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin text-[#0ea5e9]" /> Reading the code and thinking...
                    </div>
                  </motion.div>
                )}

                {!loading && !sending && messages.length === 0 && node && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        onClick={() => ask(s)}
                        className="text-left text-[13px] text-[#c4ccd4] bg-[#0f1418]/60 border border-[#2a3136] rounded-full px-3 py-1.5 hover:border-[#0ea5e9]/50 hover:text-[#0ea5e9] hover:bg-[#0ea5e9]/5 transition-colors"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                {error && (
                  <div className="text-[13px] text-[#f87171] border border-[#f87171]/30 bg-[#f87171]/10 rounded-md px-3 py-2">
                    {error}
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Input: same look as the app's search bars */}
              <form onSubmit={handleSend} className="p-4 border-t border-[#1b2024]">
                <div className="relative flex items-center group">
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    maxLength={2000}
                    disabled={!node}
                    placeholder={node ? 'Ask about this step...' : 'Open a step to ask about it'}
                    className="w-full bg-[#0f1418]/60 backdrop-blur-md border border-[#2a3136]/80 hover:border-[#3e4850] focus:border-[#0ea5e9]/50 focus:bg-[#13171a] focus:shadow-[0_0_15px_rgba(14,165,233,0.1)] rounded-[16px] pl-4 pr-12 py-3 text-[14px] text-white placeholder:text-[#6b7c8a] outline-none transition-all duration-300 disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim() || !node}
                    title="Send"
                    className="absolute right-2 w-8 h-8 rounded-[10px] text-[#6b7c8a] group-focus-within:text-[#0ea5e9] flex items-center justify-center hover:bg-[#0ea5e9] hover:!text-[#00344d] transition-colors duration-300 disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  </button>
                </div>
              </form>
            </div>

            {/* Resize handle on the border: drag to resize, double-click to reset */}
            <div
              onPointerDown={startResize}
              onDoubleClick={resetWidth}
              title="Drag to resize"
              className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize z-10 group/handle"
            >
              <div className={clsx(
                'ml-auto h-full w-px transition-colors duration-200',
                resizing ? 'bg-[#0ea5e9] shadow-[0_0_8px_rgba(14,165,233,0.6)]' : 'bg-transparent group-hover/handle:bg-[#0ea5e9]/60'
              )} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
