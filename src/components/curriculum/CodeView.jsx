import { useState } from 'react';
import { Highlight, themes } from 'prism-react-renderer';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { prismLanguage } from './utils';

/**
 * Highlighted code. `start` shows real line numbers from the file; `highlight` is a set of
 * line numbers to mark (used by diffs and compare views).
 */
export default function CodeView({ code, language, file, start, end, maxHeight = 520, highlight, tone }) {
  const [copied, setCopied] = useState(false);
  const first = start || 1;
  const copy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const border = tone === 'bad' ? 'border-[#f87171]/40' : tone === 'good' ? 'border-[#34d399]/40' : 'border-[#2a3136]';

  return (
    <div className={`bg-[#111518] border ${border} rounded-md overflow-hidden font-mono text-[13px] shadow-sm`}>
      {(file || code) && (
        <div className="flex items-center justify-between gap-3 px-4 py-2 bg-[#1b2024] border-b border-[#2a3136]">
          <div className="flex items-center gap-2 min-w-0 text-[12px] text-[#88929b]">
            {file && <FileCode2 size={14} className="flex-shrink-0 text-[#0ea5e9]" />}
            <span className="truncate">{file || language || 'code'}</span>
            {start && end && <span className="flex-shrink-0 text-[#5b6670]">lines {start}–{end}</span>}
          </div>
          <button onClick={copy} className="text-[#88929b] hover:text-white transition-colors p-1 flex-shrink-0" aria-label="Copy code">
            {copied ? <Check size={14} className="text-[#0ea5e9]" /> : <Copy size={14} />}
          </button>
        </div>
      )}
      <Highlight theme={themes.vsDark} code={code || ''} language={prismLanguage(language)}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre className="overflow-auto py-3 leading-relaxed" style={{ maxHeight, background: 'transparent' }}>
            {tokens.map((line, i) => {
              const n = first + i;
              const marked = highlight?.has?.(n);
              const { className, ...lineProps } = getLineProps({ line });
              return (
                <div key={i} {...lineProps} className={`${className} flex ${marked ? 'bg-[#0ea5e9]/10' : ''}`}>
                  <span className="select-none w-12 flex-shrink-0 pr-4 text-right text-[#4b5560]">{n}</span>
                  <span className="pr-4 whitespace-pre">
                    {line.map((token, k) => {
                      return <span key={k} {...getTokenProps({ token })} />;
                    })}
                  </span>
                </div>
              );
            })}
          </pre>
        )}
      </Highlight>
    </div>
  );
}
