import { Component, useState } from 'react';
import {
  AlertTriangle, ArrowDown, BookOpen, Check, CheckCircle2, ChevronRight, Copy, ExternalLink,
  Info, Lightbulb, ListChecks, MousePointerClick, Sparkles, Target, X,
} from 'lucide-react';
import Markdown from './Markdown';
import CodeView from './CodeView';
import { langFromFile } from './utils';

/*
 * One component per content block type made by the curriculum builder.
 * Every block can be rendered with no saved state; `state` / `onState` save the learner's
 * interaction (checklist ticks, quiz answer, hints opened) per block id.
 * Unknown block types render nothing, so new types never break old screens.
 */

const Section = ({ icon: Icon, title, children, accent = 'text-[#0ea5e9]' }) => (
  <div>
    {title && (
      <div className={`flex items-center gap-2 mb-3 font-mono text-[11px] uppercase tracking-wider font-bold ${accent}`}>
        {Icon && <Icon size={14} />}
        {title}
      </div>
    )}
    {children}
  </div>
);

function TextBlock({ block }) {
  return <Markdown>{block.md}</Markdown>;
}

function CodeBlock({ block }) {
  return (
    <div>
      <CodeView code={block.code} language={block.language} file={block.file} start={block.start} end={block.end} />
      {block.truncated && <p className="text-[12px] text-[#5b6670] mt-2">Showing the first part. Open the file to see the rest.</p>}
      {block.note && (
        <div className="mt-3 flex gap-2 text-[15px] text-[#b4bcc4]">
          <ChevronRight size={18} className="flex-shrink-0 mt-0.5 text-[#0ea5e9]" />
          <Markdown>{block.note}</Markdown>
        </div>
      )}
    </div>
  );
}

const OS_LABELS = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

function detectOs() {
  const p = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  if (p.includes('win')) return 'windows';
  if (p.includes('mac')) return 'macos';
  return 'linux';
}

function CommandsBlock({ block }) {
  const available = Object.keys(OS_LABELS).filter((os) => block[os]?.length);
  const [os, setOs] = useState(() => (available.includes(detectOs()) ? detectOs() : available[0]));
  const [copied, setCopied] = useState(null);
  const lines = block[os] || [];
  const copy = (text, i) => {
    navigator.clipboard?.writeText(text);
    setCopied(i);
    setTimeout(() => setCopied(null), 1500);
  };
  if (!available.length) return null;
  return (
    <div>
      <div className="bg-[#111518] border border-[#2a3136] rounded-md overflow-hidden font-mono text-sm shadow-sm">
        <div className="flex items-center justify-between px-4 py-2 bg-[#1b2024] border-b border-[#2a3136]">
          <div className="flex gap-2">
            {available.map((sys) => (
              <button
                key={sys}
                onClick={() => setOs(sys)}
                className={`px-3 py-1 rounded text-[12px] font-medium transition-colors ${os === sys ? 'bg-[#2a3136] text-white' : 'text-[#88929b] hover:text-[#dee3e9]'}`}
              >
                {OS_LABELS[sys]}
              </button>
            ))}
          </div>
          <button onClick={() => copy(lines.join('\n'), 'all')} className="text-[#88929b] hover:text-white transition-colors p-1" aria-label="Copy all commands">
            {copied === 'all' ? <Check size={16} className="text-[#0ea5e9]" /> : <Copy size={16} />}
          </button>
        </div>
        <div className="py-2 overflow-x-auto text-[#dee3e9] leading-relaxed">
          {lines.map((line, i) => (
            <div key={i} className="group flex items-start gap-3 px-4 py-1 hover:bg-white/[0.03]">
              <span className="select-none text-[#0ea5e9]">{line.trim().startsWith('#') ? ' ' : '$'}</span>
              <pre className={`flex-1 whitespace-pre-wrap break-all ${line.trim().startsWith('#') ? 'text-[#6a9955]' : ''}`}>{line}</pre>
              <button onClick={() => copy(line, i)} className="opacity-0 group-hover:opacity-100 text-[#88929b] hover:text-white transition p-0.5" aria-label="Copy command">
                {copied === i ? <Check size={13} className="text-[#0ea5e9]" /> : <Copy size={13} />}
              </button>
            </div>
          ))}
        </div>
      </div>
      {block.note && <div className="mt-3 text-[15px]"><Markdown>{block.note}</Markdown></div>}
    </div>
  );
}

function ChecklistBlock({ block, state, onState }) {
  const checked = new Set(state?.checked || []);
  const toggle = (i) => {
    const next = new Set(checked);
    next.has(i) ? next.delete(i) : next.add(i);
    onState?.({ checked: [...next].sort((a, b) => a - b) });
  };
  const done = block.items.length && checked.size === block.items.length;
  return (
    <Section icon={ListChecks} title={`Checklist · ${checked.size}/${block.items.length}`} accent={done ? 'text-[#34d399]' : 'text-[#0ea5e9]'}>
      <ul className="space-y-2">
        {block.items.map((item, i) => (
          <li key={i}>
            <button
              onClick={() => toggle(i)}
              className={`w-full flex items-start gap-3 text-left px-4 py-3 rounded-md border transition-colors ${
                checked.has(i) ? 'border-[#34d399]/30 bg-[#34d399]/5' : 'border-[#2a3136] bg-[#111518] hover:border-[#3e4850]'
              }`}
            >
              <span className={`mt-0.5 w-5 h-5 flex-shrink-0 rounded border flex items-center justify-center ${
                checked.has(i) ? 'bg-[#34d399] border-[#34d399] text-[#0a0f13]' : 'border-[#3e4850]'
              }`}>
                {checked.has(i) && <Check size={14} strokeWidth={3} />}
              </span>
              <span className={`text-[15px] leading-relaxed min-w-0 ${checked.has(i) ? 'text-[#88929b]' : 'text-[#dee3e9]'}`}>
                <Markdown>{item}</Markdown>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function CriteriaBlock({ block }) {
  return (
    <Section icon={Target} title="Done when">
      <ul className="space-y-2">
        {block.items.map((item, i) => (
          <li key={i} className="flex gap-3 text-[15px] text-[#dee3e9]">
            <CheckCircle2 size={18} className="flex-shrink-0 mt-0.5 text-[#0ea5e9]" />
            <Markdown>{item}</Markdown>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function StepsBlock({ block }) {
  return (
    <ol className="space-y-4">
      {block.items.map((item, i) => (
        <li key={i} className="flex gap-4">
          <span className="w-7 h-7 flex-shrink-0 rounded-full bg-[#0ea5e9]/10 border border-[#0ea5e9]/30 text-[#0ea5e9] text-[13px] font-bold flex items-center justify-center">
            {i + 1}
          </span>
          <div className="min-w-0 pt-0.5">
            <div className="text-[16px] font-semibold text-white mb-1">{item.title}</div>
            {item.md && <Markdown>{item.md}</Markdown>}
          </div>
        </li>
      ))}
    </ol>
  );
}

const TONES = {
  tip: { icon: Lightbulb, color: '#facc15' },
  warning: { icon: AlertTriangle, color: '#fb923c' },
  info: { icon: Info, color: '#0ea5e9' },
  success: { icon: Sparkles, color: '#34d399' },
};

function CalloutBlock({ block }) {
  const tone = TONES[block.tone] || TONES.info;
  const Icon = tone.icon;
  return (
    <div className="border-l-2 p-5 rounded-r-md" style={{ borderColor: tone.color, background: `${tone.color}0d` }}>
      {block.title && (
        <h3 className="font-semibold mb-2 flex items-center gap-2" style={{ color: tone.color }}>
          <Icon size={18} />
          {block.title}
        </h3>
      )}
      <div className="text-[15px]"><Markdown>{block.md}</Markdown></div>
    </div>
  );
}

function TermsBlock({ block }) {
  return (
    <Section icon={BookOpen} title="Key terms">
      <dl className="divide-y divide-[#2a3136] border border-[#2a3136] rounded-md bg-[#111518]">
        {block.items.map((t, i) => (
          <div key={i} className="px-4 py-3 sm:flex sm:gap-6">
            <dt className="font-mono text-[14px] text-[#38bdf8] sm:w-48 flex-shrink-0 mb-1 sm:mb-0 break-words">{t.term}</dt>
            <dd className="text-[15px] text-[#b4bcc4] min-w-0"><Markdown>{t.meaning}</Markdown></dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function AnalogyBlock({ block }) {
  return (
    <div className="relative rounded-md border border-[#a78bfa]/25 bg-[#a78bfa]/5 p-5">
      <div className="flex items-center gap-2 mb-2 font-mono text-[11px] uppercase tracking-wider font-bold text-[#a78bfa]">
        <Sparkles size={14} /> Think of it like this
      </div>
      <div className="text-[15px]"><Markdown>{block.md}</Markdown></div>
    </div>
  );
}

function QuizBlock({ block, state, onState }) {
  const picked = state?.picked;
  const answered = picked !== undefined && picked !== null;
  const right = answered && picked === block.answer;
  return (
    <Section icon={Target} title="Quick check">
      <div className="border border-[#2a3136] rounded-md bg-[#111518] p-5">
        <div className="text-[16px] text-white font-medium mb-4"><Markdown>{block.question}</Markdown></div>
        <div className="space-y-2">
          {block.options.map((opt, i) => {
            const isPicked = picked === i;
            const isAnswer = answered && i === block.answer;
            let cls = 'border-[#2a3136] hover:border-[#3e4850] text-[#dee3e9]';
            if (isAnswer) cls = 'border-[#34d399]/50 bg-[#34d399]/10 text-white';
            else if (isPicked) cls = 'border-[#f87171]/50 bg-[#f87171]/10 text-white';
            else if (answered) cls = 'border-[#2a3136] text-[#5b6670]';
            return (
              <button
                key={i}
                disabled={answered && right}
                onClick={() => onState?.({ picked: i })}
                className={`w-full flex items-center gap-3 text-left px-4 py-3 rounded-md border transition-colors text-[15px] ${cls}`}
              >
                <span className="w-6 h-6 flex-shrink-0 rounded-full border border-current flex items-center justify-center text-[12px] font-bold">
                  {isAnswer ? <Check size={13} strokeWidth={3} /> : isPicked ? <X size={13} strokeWidth={3} /> : String.fromCharCode(65 + i)}
                </span>
                <span className="min-w-0"><Markdown>{opt}</Markdown></span>
              </button>
            );
          })}
        </div>
        {answered && (
          <div className={`mt-4 text-[15px] ${right ? 'text-[#34d399]' : 'text-[#fb923c]'}`}>
            <strong>{right ? 'Correct.' : 'Not quite. Try again or read why:'}</strong>
            {block.explain && <div className="mt-1"><Markdown>{block.explain}</Markdown></div>}
          </div>
        )}
      </div>
    </Section>
  );
}

const HINT_LABELS = ['Gentle nudge', 'Where to look', 'Partial solution', 'Almost there'];

function HintsBlock({ block, state, onState }) {
  const opened = state?.opened || 0;
  return (
    <Section icon={Lightbulb} title="Hints" accent="text-[#facc15]">
      <div className="space-y-2">
        {block.levels.slice(0, opened).map((hint, i) => (
          <div key={i} className="border border-[#facc15]/20 bg-[#facc15]/5 rounded-md p-4">
            <div className="text-[12px] font-bold uppercase tracking-wider text-[#facc15] mb-1">{HINT_LABELS[i] || `Hint ${i + 1}`}</div>
            <div className="text-[15px]"><Markdown>{hint}</Markdown></div>
          </div>
        ))}
        {opened < block.levels.length && (
          <button
            onClick={() => onState?.({ opened: opened + 1 })}
            className="text-[14px] font-medium text-[#facc15] border border-[#facc15]/30 hover:bg-[#facc15]/10 rounded-md px-4 py-2 transition-colors"
          >
            {opened === 0 ? 'Stuck? Show a hint' : `Show next hint (${opened + 1}/${block.levels.length})`}
          </button>
        )}
      </div>
    </Section>
  );
}

function FlowBlock({ block }) {
  return (
    <Section icon={ArrowDown} title="How it flows">
      <div className="flex flex-col items-stretch">
        {block.steps.map((s, i) => (
          <div key={i} className="flex flex-col items-center">
            <div className="w-full border border-[#2a3136] bg-[#111518] rounded-md px-4 py-3 flex gap-3 items-start">
              <span className="font-mono text-[12px] text-[#0ea5e9] mt-0.5">{String(i + 1).padStart(2, '0')}</span>
              <div className="text-[15px] min-w-0"><Markdown>{s}</Markdown></div>
            </div>
            {i < block.steps.length - 1 && <ArrowDown size={16} className="text-[#3e4850] my-1" />}
          </div>
        ))}
      </div>
    </Section>
  );
}

function DiffBlock({ block }) {
  return (
    <Section icon={Sparkles} title={block.file ? `Suggested change · ${block.file}` : 'Suggested change'}>
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-[#f87171] mb-1.5">Now</div>
          <CodeView code={block.before} language={langFromFile(block.file)} file={block.file || undefined} tone="bad" maxHeight={360} />
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-[#34d399] mb-1.5">Better</div>
          <CodeView code={block.after} language={langFromFile(block.file)} file={block.file || undefined} tone="good" maxHeight={360} />
        </div>
      </div>
      {block.note && <div className="mt-3 text-[15px]"><Markdown>{block.note}</Markdown></div>}
    </Section>
  );
}

function LinksBlock({ block }) {
  return (
    <Section icon={BookOpen} title="Read more (official docs)">
      <div className="grid gap-2 sm:grid-cols-2">
        {block.items.map((l, i) => (
          <a
            key={i}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-3 border border-[#2a3136] bg-[#111518] hover:border-[#0ea5e9]/40 rounded-md px-4 py-3 transition-colors"
          >
            <span className="min-w-0">
              <span className="block text-[14px] text-white font-medium truncate">{l.title}</span>
              <span className="block text-[12px] text-[#5b6670] truncate">{safeHost(l.url)}</span>
            </span>
            <ExternalLink size={14} className="flex-shrink-0 text-[#88929b] group-hover:text-[#0ea5e9]" />
          </a>
        ))}
      </div>
    </Section>
  );
}

function MappingBlock({ block }) {
  return (
    <Section icon={MousePointerClick} title="What you did → where it lives in the code">
      <div className="space-y-2">
        {block.items.map((m, i) => (
          <div key={i} className="border border-[#2a3136] bg-[#111518] rounded-md p-4">
            <div className="text-[15px] text-white font-medium mb-2"><Markdown>{m.action}</Markdown></div>
            {m.files?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {m.files.map((f) => (
                  <code key={f} className="text-[#0ea5e9] bg-[#0ea5e9]/10 border border-[#0ea5e9]/20 px-2 py-0.5 rounded font-mono text-[12px] break-all">{f}</code>
                ))}
              </div>
            )}
            {m.explain && <div className="text-[14px]"><Markdown>{m.explain}</Markdown></div>}
          </div>
        ))}
      </div>
    </Section>
  );
}

function safeHost(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

const RENDERERS = {
  text: TextBlock, code: CodeBlock, commands: CommandsBlock, checklist: ChecklistBlock, criteria: CriteriaBlock,
  steps: StepsBlock, callout: CalloutBlock, terms: TermsBlock, analogy: AnalogyBlock, quiz: QuizBlock,
  hints: HintsBlock, flow: FlowBlock, diff: DiffBlock, links: LinksBlock, mapping: MappingBlock,
};

export default function BlockList({ blocks = [], state = {}, onBlockState }) {
  return (
    <div className="flex flex-col gap-8">
      {blocks.map((block, i) => {
        const Renderer = RENDERERS[block?.type];
        if (!Renderer) return null;
        const id = block.id || `b${i}`;
        return (
          <section key={id} id={`block-${id}`} className="scroll-mt-8 min-w-0">
            <SafeBlock>
              <Renderer block={block} state={state[`b:${id}`]} onState={(v) => onBlockState?.(id, v)} />
            </SafeBlock>
          </section>
        );
      })}
    </div>
  );
}

class SafeBlock extends Component {
  // One broken block hides itself instead of blanking the whole step
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
