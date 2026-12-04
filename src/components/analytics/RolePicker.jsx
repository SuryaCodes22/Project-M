import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, ChevronDown, Search } from 'lucide-react';
import { EASE, DURATION } from '../../lib/motion';

// Pick the target role for the radar from the fixed role catalog (searchable, grouped)
export default function RolePicker({ roles = [], value, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = roles.filter((r) => !q || `${r.name} ${r.group} ${r.summary}`.toLowerCase().includes(q));
    const byGroup = new Map();
    found.forEach((r) => byGroup.set(r.group, [...(byGroup.get(r.group) || []), r]));
    return [...byGroup.entries()];
  }, [roles, query]);

  const pick = (name) => {
    setOpen(false);
    setQuery('');
    if (name !== value) onChange(name);
  };

  return (
    <div className="relative z-20" ref={boxRef}>
      <button
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center justify-between gap-3 w-[240px] sm:w-[280px] bg-[#0f1418]/40 backdrop-blur-md border border-[#3e4850]/50 hover:border-[#3e4850] px-3.5 py-2 rounded-md transition-all shadow-sm"
      >
        <span className="text-[13px] font-semibold text-[#e2e8f0] tracking-tight truncate">{value || 'Pick a role'}</span>
        <ChevronDown size={14} className={`flex-shrink-0 text-[#6b7c8a] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: DURATION.short, ease: EASE.decelerate } }}
            exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: DURATION.exit, ease: EASE.accelerate } }}
            style={{ transformOrigin: 'top left' }}
            className="absolute top-[calc(100%+8px)] left-0 w-[340px] bg-[#13171a] border border-[#2a3136] rounded-lg shadow-[0_16px_48px_rgba(0,0,0,0.55)] overflow-hidden z-50"
          >
            <div className="p-2 border-b border-[#1b2024]">
              <div className="relative group flex items-center">
                <Search size={15} className="absolute left-3 text-[#6b7c8a] group-focus-within:text-[#0ea5e9] transition-colors duration-300 pointer-events-none" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${roles.length} roles...`}
                  className="w-full h-9 bg-[#0f1418]/60 border border-[#2a3136]/80 focus:border-[#0ea5e9]/50 rounded-[10px] pl-9 pr-3 text-[13px] text-white placeholder:text-[#6b7c8a] outline-none transition-colors duration-300"
                />
              </div>
            </div>
            <div role="listbox" className="max-h-[340px] overflow-y-auto py-1">
              {groups.length === 0 && (
                <p className="px-4 py-6 text-center text-[13px] text-[#6b7c8a]">No role matches “{query}”.</p>
              )}
              {groups.map(([group, list]) => (
                <div key={group} className="py-1">
                  <div className="px-4 pt-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#5b6670]">{group}</div>
                  {list.map((r) => {
                    const selected = r.name === value;
                    return (
                      <button
                        key={r.name}
                        role="option"
                        aria-selected={selected}
                        onClick={() => pick(r.name)}
                        className={`w-full text-left px-4 py-2 flex items-start gap-3 transition-colors ${selected ? 'bg-[#0ea5e9]/10' : 'hover:bg-white/[0.04]'}`}
                      >
                        <span className="flex-1 min-w-0">
                          <span className={`block text-[13px] font-semibold ${selected ? 'text-[#0ea5e9]' : 'text-[#dee3e9]'}`}>{r.name}</span>
                          <span className="block text-[12px] text-[#6b7c8a] leading-snug">{r.summary}</span>
                        </span>
                        {selected && <Check size={15} className="text-[#0ea5e9] mt-0.5 flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
