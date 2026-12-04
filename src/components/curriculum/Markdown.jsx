import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import CodeView from './CodeView';

// Markdown written by the curriculum builder, styled to match the app.
// Raw HTML is never rendered (react-markdown escapes it by default).
const components = {
  h1: ({ children }) => <h2 className="text-[24px] font-semibold text-white mt-8 mb-4 tracking-tight">{children}</h2>,
  h2: ({ children }) => <h2 className="text-[22px] font-semibold text-white mt-8 mb-3 tracking-tight">{children}</h2>,
  h3: ({ children }) => <h3 className="text-[18px] font-semibold text-white mt-6 mb-2">{children}</h3>,
  h4: ({ children }) => <h4 className="text-[16px] font-semibold text-[#dee3e9] mt-5 mb-2">{children}</h4>,
  p: ({ children }) => <p className="text-[16px] text-[#b4bcc4] leading-relaxed mb-4 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-6 mb-4 space-y-1.5 text-[16px] text-[#b4bcc4] marker:text-[#0ea5e9]">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-6 mb-4 space-y-1.5 text-[16px] text-[#b4bcc4] marker:text-[#0ea5e9]">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed pl-1">{children}</li>,
  strong: ({ children }) => <strong className="text-white font-semibold">{children}</strong>,
  em: ({ children }) => <em className="text-[#dee3e9]">{children}</em>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-[#38bdf8] underline underline-offset-2 hover:text-white">
      {children}
    </a>
  ),
  blockquote: ({ children }) => <blockquote className="border-l-2 border-[#2a3136] pl-4 my-4 text-[#88929b] italic">{children}</blockquote>,
  hr: () => <hr className="border-[#2a3136] my-6" />,
  table: ({ children }) => (
    <div className="overflow-x-auto mb-4 border border-[#2a3136] rounded-md">
      <table className="w-full text-[14px] text-left">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-[#1b2024] text-white">{children}</thead>,
  th: ({ children }) => <th className="px-3 py-2 font-semibold border-b border-[#2a3136]">{children}</th>,
  td: ({ children }) => <td className="px-3 py-2 text-[#b4bcc4] border-b border-[#2a3136]/60 align-top">{children}</td>,
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children }) => {
    const text = String(children ?? '');
    const lang = /language-(\w+)/.exec(className || '')?.[1];
    if (lang || text.includes('\n')) {
      return <div className="my-4"><CodeView code={text.replace(/\n$/, '')} language={lang} /></div>;
    }
    return (
      <code className="bg-[#1b2024] border border-[#2a3136] rounded px-1.5 py-0.5 text-[0.9em] text-[#dee3e9] font-mono break-words">
        {children}
      </code>
    );
  },
};

export default function Markdown({ children, className = '' }) {
  if (!children) return null;
  return (
    <div className={`min-w-0 ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {String(children)}
      </ReactMarkdown>
    </div>
  );
}
