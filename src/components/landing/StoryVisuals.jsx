import { motion, useReducedMotion } from 'framer-motion';
import { Check, FileCode2, CircleDot } from 'lucide-react';
import { EASE } from '../../lib/motion';

// Small, honest mock-ups of the real screens, one per stage of the story.
// They play once when shown; with reduced motion they appear in their final state.

export function Frame({ children, className = '' }) {
  return (
    <div className={`rounded-[1.75rem] border border-white/[0.07] bg-white/[0.02] p-2 ${className}`}>
      <div className="rounded-[1.3rem] border border-[#1b2024] bg-[#0d1216] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] overflow-hidden">
        {children}
      </div>
    </div>
  );
}

const rise = (reduce, i = 0) => ({
  initial: reduce ? false : { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.12 + i * 0.09, duration: 0.45, ease: EASE.decelerate },
});

// 1. Paste a repository: the check before anything is built
export function RepoCheck() {
  const reduce = useReducedMotion();
  const rows = [
    ['Language', 'Python'],
    ['Framework', 'Flask'],
    ['Size', '14 files, about 900 lines'],
    ['Runs locally', 'Yes, with SQLite'],
    ['Tests', 'Included'],
  ];
  return (
    <Frame>
      <div className="p-6 sm:p-7">
        <div className="h-11 rounded-xl bg-[#0a0f13] border border-[#2a3136] flex items-center px-4 font-mono text-[12.5px] text-[#c4ccd4] overflow-hidden">
          <span className="truncate">github.com/pallets/flask/examples/tutorial</span>
        </div>
        <motion.div {...rise(reduce, 1)} className="mt-5 rounded-xl border border-[#34d399]/20 bg-[#34d399]/[0.05] p-5">
          <div className="flex items-center gap-3">
            <span className="w-7 h-7 rounded-full bg-[#34d399]/15 text-[#34d399] flex items-center justify-center"><Check size={15} strokeWidth={3} /></span>
            <div>
              <div className="text-[15px] font-semibold text-white">Good to learn from</div>
              <div className="text-[12.5px] text-[#88929b]">Small, complete and it runs. A solid first project.</div>
            </div>
          </div>
          <dl className="mt-4 divide-y divide-white/[0.05]">
            {rows.map(([k, v], i) => (
              <motion.div key={k} {...rise(reduce, i + 2)} className="flex justify-between py-2.5 text-[13px]">
                <dt className="text-[#88929b]">{k}</dt>
                <dd className="text-[#dee3e9] font-medium">{v}</dd>
              </motion.div>
            ))}
          </dl>
        </motion.div>
      </div>
    </Frame>
  );
}

// 2. It reads every file: what each part does
export function FileReading() {
  const reduce = useReducedMotion();
  const files = [
    ['flaskr/__init__.py', 'Creates the app and wires everything together'],
    ['flaskr/db.py', 'Opens the SQLite database and sets up the tables'],
    ['flaskr/auth.py', 'Registers users, logs them in, guards pages'],
    ['flaskr/blog.py', 'Lists, writes, edits and deletes posts'],
    ['flaskr/schema.sql', 'The user and post tables'],
    ['tests/test_auth.py', 'Checks that login and logout behave'],
  ];
  return (
    <Frame>
      <div className="p-3 sm:p-4">
        {files.map(([f, note], i) => (
          <motion.div key={f} {...rise(reduce, i)} className="flex items-start gap-3 rounded-xl px-3 py-3 hover:bg-white/[0.02]">
            <FileCode2 size={16} className="text-[#0ea5e9] mt-0.5 flex-shrink-0" />
            <div className="min-w-0">
              <div className="font-mono text-[12.5px] text-[#dee3e9] truncate">{f}</div>
              <div className="text-[13px] text-[#88929b] leading-snug">{note}</div>
            </div>
          </motion.div>
        ))}
      </div>
    </Frame>
  );
}

// 3. It plans your course: your level, your tools, modules in build order
export function CoursePlan() {
  const reduce = useReducedMotion();
  const modules = [
    ['Get it running', 4],
    ['The app factory and the database', 7],
    ['Users, sessions and login', 10],
    ['The blog', 11],
    ['Testing what you built', 8],
  ];
  return (
    <Frame>
      <div className="p-6 sm:p-7">
        <div className="text-[12px] text-[#88929b] mb-2">Your level</div>
        <div className="inline-flex rounded-full border border-[#2a3136] p-1 text-[13px]">
          {['Beginner', 'Intermediate', 'Advanced'].map((l) => (
            <span key={l} className={`px-3.5 py-1.5 rounded-full ${l === 'Beginner' ? 'bg-[#0ea5e9]/15 text-[#0ea5e9] font-semibold' : 'text-[#88929b]'}`}>{l}</span>
          ))}
        </div>
        <div className="text-[12px] text-[#88929b] mt-5 mb-2">Tools you already know</div>
        <div className="flex flex-wrap gap-2">
          {['Python', 'HTML'].map((t) => (
            <span key={t} className="px-3 py-1 rounded-full border border-[#2a3136] text-[12.5px] text-[#dee3e9]">{t}</span>
          ))}
        </div>
        <div className="mt-6 border-t border-[#1b2024] pt-4">
          {modules.map(([m, n], i) => (
            <motion.div key={m} {...rise(reduce, i)} className="flex items-center gap-4 py-2.5">
              <span className="w-6 text-[12px] font-mono text-[#5b6670]">{i + 1}</span>
              <span className="flex-1 text-[14px] text-[#dee3e9]">{m}</span>
              <span className="text-[12px] text-[#88929b] tabular-nums">{n} steps</span>
            </motion.div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

// 4. You rebuild it: an outline to fill in, and tests to pass
export function RebuildStep() {
  const reduce = useReducedMotion();
  // [indent, keyword, text, kind]  kind: code | note | blank
  const lines = [
    [0, 'def ', 'login_required(view):', 'code'],
    [1, '', '# wrap the view so it keeps its name', 'note'],
    [1, '', '@functools.wraps(view)', 'code'],
    [1, 'def ', 'wrapped_view(**kwargs):', 'code'],
    [2, '', '# nobody logged in? send them to the login page', 'note'],
    [2, '', '', 'blank'],
    [2, '', '# otherwise run the view as normal', 'note'],
    [2, '', '', 'blank'],
    [1, 'return ', 'wrapped_view', 'code'],
  ];
  return (
    <Frame>
      <div className="flex items-center justify-between px-5 h-11 border-b border-[#1b2024]">
        <span className="font-mono text-[12px] text-[#88929b]">flaskr/auth.py</span>
        <span className="text-[12px] text-[#0ea5e9] font-semibold">Build</span>
      </div>
      <div className="p-5 font-mono text-[12.5px] leading-[1.9]">
        {lines.map(([indent, kw, text, kind], i) => (
          <div key={i} className="flex gap-4">
            <span className="w-5 text-right text-[#3e4850] select-none">{i + 1}</span>
            <span className="flex-1 flex whitespace-pre" style={{ paddingLeft: `${indent * 2}ch` }}>
              {kind === 'blank' ? (
                <motion.span
                  className="flex-1 my-[5px] rounded bg-[#0ea5e9]/[0.07] border border-dashed border-[#0ea5e9]/30"
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.4 + i * 0.05 }}
                />
              ) : (
                <span className={`truncate ${kind === 'note' ? 'text-[#5b6670]' : 'text-[#c4ccd4]'}`}>
                  {kw && <span className="text-[#0ea5e9]">{kw}</span>}{text}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
      <div className="border-t border-[#1b2024] px-5 py-3.5 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px]">
        {['Redirects when logged out', 'Runs the view when logged in', 'Keeps the view name'].map((t, i) => (
          <motion.span key={t} {...rise(reduce, i + 4)} className="flex items-center gap-2 text-[#88929b]">
            <CircleDot size={13} className="text-[#3e4850]" /> {t}
          </motion.span>
        ))}
      </div>
    </Frame>
  );
}
