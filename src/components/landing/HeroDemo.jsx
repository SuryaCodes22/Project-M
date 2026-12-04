import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, FileCode2, Lock } from 'lucide-react';
import { EASE } from '../../lib/motion';

// The hero's one orchestrated moment: a repo link is typed in, the files are read,
// and the curriculum path draws itself. Loops quietly; shows the end state for reduced motion.
const URL = 'github.com/pallets/flask/examples/tutorial';

const STEPS = [
  { type: 'Setup', title: 'Run Flaskr on your machine', state: 'done' },
  { type: 'Tour', title: 'Walk through the 14 files', state: 'done' },
  { type: 'Lesson', title: 'How the app factory works', state: 'done' },
  { type: 'Build', title: 'Rebuild login_required', state: 'active' },
  { type: 'Break & fix', title: 'Logins fail. Find out why', state: 'locked' },
  { type: 'Review', title: 'Read the blog views like a reviewer', state: 'locked' },
  { type: 'Wrap-up', title: 'What you built', state: 'locked' },
];

// Node centres as fractions of the box: a gentle snake down the left, labels in a column on the right
const ROW = 1 / STEPS.length;
const POINTS = STEPS.map((_, i) => ({ x: i % 2 === 0 ? 0.09 : 0.19, y: ROW * i + ROW / 2 }));
const ACTIVE = STEPS.findIndex((s) => s.state === 'active');

// The path through the nodes, in pixels for a box of w x h
function pathFor(w, h, upTo = POINTS.length - 1) {
  const pts = POINTS.slice(0, upTo + 1).map((p) => ({ x: p.x * w, y: p.y * h }));
  return pts.slice(1).reduce((d, p, i) => {
    const a = pts[i];
    const midY = (a.y + p.y) / 2;
    return `${d} C ${a.x} ${midY}, ${p.x} ${midY}, ${p.x} ${p.y}`;
  }, `M ${pts[0].x} ${pts[0].y}`);
}

const TIMING = { type: 38, read: 1500, hold: 6500 };

function HeroDemo() {
  const reduce = useReducedMotion();
  const [typed, setTyped] = useState(reduce ? URL.length : 0);
  const [phase, setPhase] = useState(reduce ? 'path' : 'typing'); // typing -> reading -> path
  const [cycle, setCycle] = useState(0);
  const boxRef = useRef(null);
  const [box, setBox] = useState(null);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [phase]);

  useEffect(() => {
    if (reduce) return undefined;
    let timer;
    if (phase === 'typing') {
      if (typed < URL.length) timer = setTimeout(() => setTyped((n) => n + 1), TIMING.type);
      else timer = setTimeout(() => setPhase('reading'), 350);
    } else if (phase === 'reading') {
      timer = setTimeout(() => setPhase('path'), TIMING.read);
    } else {
      timer = setTimeout(() => { setTyped(0); setPhase('typing'); setCycle((c) => c + 1); }, TIMING.hold);
    }
    return () => clearTimeout(timer);
  }, [phase, typed, reduce]);

  const showPath = phase === 'path';

  return (
    <div className="relative">
      {/* soft light behind the window */}
      <div className="absolute -inset-10 rounded-[3rem] bg-[radial-gradient(ellipse_at_center,rgba(14,165,233,0.13),transparent_65%)] pointer-events-none" aria-hidden="true" />

      {/* the project's files, floating around the window */}
      {!reduce && CHIPS.map((c) => <FloatingChip key={c.name} {...c} />)}

      <div className="relative rounded-[1.75rem] border border-white/[0.07] bg-white/[0.02] p-2">
        <div className="rounded-[1.3rem] border border-[#1b2024] bg-[#0d1216] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] overflow-hidden">
          {/* address bar */}
          <div className="flex items-center gap-3 px-4 h-12 border-b border-[#1b2024]">
            <div className="flex gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2a3136]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#2a3136]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#2a3136]" />
            </div>
            <div className="flex-1 min-w-0 h-8 rounded-lg bg-[#0a0f13] border border-[#1b2024] flex items-center px-3 font-mono text-[12px] text-[#c4ccd4] overflow-hidden">
              <span className="truncate">{URL.slice(0, typed)}</span>
              {phase === 'typing' && <span className="ml-px w-[7px] h-4 bg-[#0ea5e9] animate-pulse flex-shrink-0" />}
            </div>
          </div>

          {/* body */}
          <div className="relative h-[420px] sm:h-[460px] px-5 sm:px-7 py-6">
            <div className="flex items-center justify-between mb-4 h-5">
              <span className="text-[13px] font-semibold text-[#dee3e9]">
                {showPath ? 'Build Flaskr, a Flask blog' : phase === 'reading' ? 'Reading the project' : 'Paste a repository'}
              </span>
              {phase === 'reading' && (
                <span className="text-[12px] text-[#88929b] tabular-nums">14 files</span>
              )}
              {showPath && <span className="text-[12px] text-[#88929b]">40 steps, Beginner</span>}
            </div>

            {phase === 'reading' && (
              <div className="h-1 rounded-full bg-[#1b2024] overflow-hidden">
                <motion.div
                  key={`bar-${cycle}`}
                  className="h-full bg-[#0ea5e9] origin-left"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: TIMING.read / 1000, ease: EASE.standard }}
                />
              </div>
            )}

            {showPath && (
              <div key={`path-${cycle}`} ref={boxRef} className="absolute inset-x-5 sm:inset-x-7 top-[64px] bottom-6">
                {box && (
                  <svg width={box.w} height={box.h} className="absolute inset-0 overflow-visible" aria-hidden="true">
                    <motion.path
                      d={pathFor(box.w, box.h)}
                      fill="none" stroke="#232a30" strokeWidth="2" strokeLinecap="round"
                      initial={reduce ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 1.6, ease: EASE.standard }}
                    />
                    <motion.path
                      d={pathFor(box.w, box.h, ACTIVE)}
                      fill="none" stroke="#0ea5e9" strokeWidth="2" strokeLinecap="round"
                      initial={reduce ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 1.0, ease: EASE.standard, delay: 0.1 }}
                    />
                  </svg>
                )}
                {STEPS.map((s, i) => (
                  <motion.div
                    key={s.title}
                    className="absolute left-0 right-0 flex items-center"
                    style={{ top: `${POINTS[i].y * 100}%`, translateY: '-50%' }}
                    initial={reduce ? false : { opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.15 + i * 0.2, duration: 0.45, ease: EASE.decelerate }}
                  >
                    <span className="absolute -translate-x-1/2" style={{ left: `${POINTS[i].x * 100}%` }}>
                      <Dot state={s.state} />
                    </span>
                    <div className="ml-[30%] min-w-0">
                      <div className={`text-[13.5px] sm:text-[14.5px] font-semibold truncate ${s.state === 'locked' ? 'text-[#5b6670]' : 'text-[#dee3e9]'}`}>{s.title}</div>
                      <div className={`text-[11.5px] ${s.state === 'active' ? 'text-[#0ea5e9]' : 'text-[#5b6670]'}`}>{s.type}</div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Files of the project drifting around the demo window (large screens only)
const CHIPS = [
  { name: 'auth.py', pos: '-left-12 top-[22%]', dur: 6, delay: 0 },
  { name: 'schema.sql', pos: '-left-6 bottom-[14%]', dur: 7.5, delay: 1.2 },
  { name: 'blog.py', pos: '-right-8 top-[34%]', dur: 6.8, delay: 0.6 },
  { name: 'test_auth.py', pos: '-right-12 bottom-[22%]', dur: 8, delay: 1.8 },
];

const FloatingChip = memo(function FloatingChip({ name, pos, dur, delay }) {
  return (
    <motion.div
      className={`hidden xl:flex absolute ${pos} z-10 items-center gap-2 h-9 pl-3 pr-3.5 rounded-xl bg-[#111a21]/80 backdrop-blur-md border border-white/[0.08] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.05)]`}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1, y: [0, -9, 0] }}
      transition={{
        opacity: { delay: 0.9 + delay * 0.3, duration: 0.6 },
        scale: { delay: 0.9 + delay * 0.3, duration: 0.6 },
        y: { duration: dur, delay, repeat: Infinity, ease: 'easeInOut' },
      }}
      aria-hidden="true"
    >
      <FileCode2 size={14} className="text-[#0ea5e9]" />
      <span className="font-mono text-[12px] text-[#c4ccd4]">{name}</span>
    </motion.div>
  );
});

function Dot({ state }) {
  if (state === 'done') {
    return (
      <span className="flex w-8 h-8 rounded-full items-center justify-center bg-[#0a0f13] border-2 border-[#0ea5e9] text-[#0ea5e9]">
        <Check size={14} strokeWidth={3} />
      </span>
    );
  }
  if (state === 'active') {
    return (
      <span className="relative flex w-8 h-8 items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-[#0ea5e9]/25 animate-ping" />
        <span className="relative w-8 h-8 rounded-full bg-[#0ea5e9] shadow-[0_0_24px_rgba(14,165,233,0.45)]" />
      </span>
    );
  }
  return (
    <span className="flex w-8 h-8 rounded-full items-center justify-center bg-[#0f1418] border-2 border-[#2a3136] text-[#3e4850]">
      <Lock size={12} strokeWidth={2.5} />
    </span>
  );
}

export default memo(HeroDemo);
