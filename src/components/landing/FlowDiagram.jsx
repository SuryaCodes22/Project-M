import { memo, useLayoutEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { Check, FileCode2, Lock } from 'lucide-react';
import { EASE } from '../../lib/motion';

// The idea of the app in one picture: a repository's files flow into Project-M,
// and a course comes out the other side. Lines are drawn in real pixels from the
// measured box, with small lights travelling along them.
const FILES = ['__init__.py', 'db.py', 'auth.py', 'blog.py', 'schema.sql', 'test_auth.py'];
const STEPS = [
  { type: 'Setup', state: 'done' },
  { type: 'Tour', state: 'done' },
  { type: 'Lesson', state: 'done' },
  { type: 'Build', state: 'active' },
  { type: 'Break & fix', state: 'locked' },
  { type: 'Review', state: 'locked' },
];

// Layout as fractions of the box
const FILE_X = 0.2; // right edge of the file chips
const CORE = { x: 0.5, y: 0.5 };
const STEP_X = [0.76, 0.84]; // the course snakes between these
const rowY = (i, n) => 0.1 + (0.8 * i) / (n - 1);

function curve(a, b) {
  const mid = (a.x + b.x) / 2;
  return `M ${a.x} ${a.y} C ${mid} ${a.y}, ${mid} ${b.y}, ${b.x} ${b.y}`;
}

function FlowDiagram() {
  const boxRef = useRef(null);
  const reduce = useReducedMotion();
  const inView = useInView(boxRef, { once: true, amount: 0.35 });
  const [box, setBox] = useState(null);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const show = reduce || inView;
  let inLines = [];
  let outLines = [];
  let courseLine = '';
  if (box) {
    const px = (x, y) => ({ x: x * box.w, y: y * box.h });
    const core = px(CORE.x, CORE.y);
    const coreL = { x: core.x - 56, y: core.y };
    const coreR = { x: core.x + 56, y: core.y };
    inLines = FILES.map((_, i) => curve(px(FILE_X, rowY(i, FILES.length)), coreL));
    const stepPts = STEPS.map((_, i) => px(STEP_X[i % 2], rowY(i, STEPS.length)));
    outLines = [curve(coreR, { x: stepPts[0].x - 18, y: stepPts[0].y })];
    courseLine = stepPts.slice(1).reduce((d, p, i) => {
      const a = stepPts[i];
      const midY = (a.y + p.y) / 2;
      return `${d} C ${a.x} ${midY}, ${p.x} ${midY}, ${p.x} ${p.y}`;
    }, `M ${stepPts[0].x} ${stepPts[0].y}`);
  }

  const draw = (delay, duration = 0.9) => ({
    initial: reduce ? false : { pathLength: 0, opacity: 0 },
    animate: show ? { pathLength: 1, opacity: 1 } : {},
    transition: { delay, duration, ease: EASE.standard },
  });

  return (
    <div className="relative">
      {/* column labels */}
      <div className="grid grid-cols-3 text-[13px] font-medium text-[#5b6670] mb-4">
        <span>Your repository</span>
        <span className="text-center">Project-M</span>
        <span className="text-right">Your course</span>
      </div>

      <div ref={boxRef} className="relative h-[380px] md:h-[420px]">
        {box && (
          <svg width={box.w} height={box.h} className="absolute inset-0 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="flow-in" x1="0" x2="1">
                <stop offset="0%" stopColor="#2a3136" />
                <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="flow-out" x1="0" x2="1">
                <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.4" />
              </linearGradient>
            </defs>

            {inLines.map((d, i) => (
              <g key={`in-${i}`}>
                <motion.path d={d} fill="none" stroke="url(#flow-in)" strokeWidth="1.5" {...draw(0.1 + i * 0.07)} />
                {!reduce && show && (
                  <circle r="2.5" fill="#7dd3fc">
                    <animateMotion dur="2.6s" begin={`${1.1 + i * 0.37}s`} repeatCount="indefinite" path={d} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.4 0 0.2 1" />
                  </circle>
                )}
              </g>
            ))}

            {outLines.map((d) => (
              <g key={d}>
                <motion.path d={d} fill="none" stroke="url(#flow-out)" strokeWidth="2" {...draw(0.9, 0.6)} />
                {!reduce && show && (
                  <circle r="3" fill="#7dd3fc">
                    <animateMotion dur="1.8s" begin="1.8s" repeatCount="indefinite" path={d} calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.4 0 0.2 1" />
                  </circle>
                )}
              </g>
            ))}
            <motion.path d={courseLine} fill="none" stroke="#2a3136" strokeWidth="2" {...draw(1.3, 1.1)} />
          </svg>
        )}

        {/* file chips */}
        {FILES.map((f, i) => (
          <motion.div
            key={f}
            className="absolute right-[80%] -translate-y-1/2 flex items-center gap-2 h-9 pl-3 pr-3.5 rounded-xl bg-[#0f1418] border border-[#1b2024] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] whitespace-nowrap"
            style={{ top: `${rowY(i, FILES.length) * 100}%` }}
            initial={reduce ? false : { opacity: 0, x: -10 }}
            animate={show ? { opacity: 1, x: 0 } : {}}
            transition={{ delay: i * 0.06, duration: 0.5, ease: EASE.decelerate }}
          >
            <FileCode2 size={14} className="text-[#0ea5e9]/80 flex-shrink-0" />
            <span className="font-mono text-[12px] text-[#c4ccd4]">{f}</span>
          </motion.div>
        ))}

        {/* the core */}
        <motion.div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          initial={reduce ? false : { opacity: 0, scale: 0.85 }}
          animate={show ? { opacity: 1, scale: 1 } : {}}
          transition={{ delay: 0.55, type: 'spring', stiffness: 160, damping: 18 }}
        >
          <div className="relative w-[112px] h-[112px]">
            {!reduce && (
              <motion.div
                className="absolute -inset-5 rounded-[2.2rem] border border-[#0ea5e9]/20"
                animate={{ opacity: [0.25, 0.7, 0.25], scale: [0.97, 1.03, 0.97] }}
                transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
              />
            )}
            <div className="absolute -inset-10 rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.22),transparent_65%)] pointer-events-none" />
            <div className="relative w-full h-full rounded-[1.6rem] bg-gradient-to-b from-[#12202b] to-[#0c151c] border border-[#0ea5e9]/40 shadow-[0_0_50px_rgba(14,165,233,0.25),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col items-center justify-center gap-1.5">
              <span className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#38bdf8] to-[#0284c7] flex items-center justify-center text-white font-black text-[18px] tracking-tighter shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]">M</span>
              <span className="text-[11px] font-medium text-[#88929b]">reads and plans</span>
            </div>
          </div>
        </motion.div>

        {/* the course */}
        {STEPS.map((s, i) => (
          <motion.div
            key={s.type}
            className="absolute -translate-y-1/2 -translate-x-1/2 flex items-center"
            style={{ top: `${rowY(i, STEPS.length) * 100}%`, left: `${STEP_X[i % 2] * 100}%` }}
            initial={reduce ? false : { opacity: 0, scale: 0.6 }}
            animate={show ? { opacity: 1, scale: 1 } : {}}
            transition={{ delay: 1.35 + i * 0.12, type: 'spring', stiffness: 260, damping: 20 }}
          >
            <StepDot state={s.state} />
            <span className={`absolute left-[calc(100%+12px)] whitespace-nowrap text-[13px] font-medium ${s.state === 'locked' ? 'text-[#5b6670]' : s.state === 'active' ? 'text-[#0ea5e9]' : 'text-[#c4ccd4]'}`}>
              {s.type}
            </span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function StepDot({ state }) {
  if (state === 'done') {
    return <span className="w-7 h-7 rounded-full bg-[#0a0f13] border-2 border-[#0ea5e9] text-[#0ea5e9] flex items-center justify-center"><Check size={12} strokeWidth={3} /></span>;
  }
  if (state === 'active') {
    return (
      <span className="relative w-7 h-7">
        <span className="absolute inset-0 rounded-full bg-[#0ea5e9]/30 animate-ping" />
        <span className="relative block w-7 h-7 rounded-full bg-[#0ea5e9] shadow-[0_0_20px_rgba(14,165,233,0.5)]" />
      </span>
    );
  }
  return <span className="w-7 h-7 rounded-full bg-[#0f1418] border-2 border-[#2a3136] text-[#3e4850] flex items-center justify-center"><Lock size={11} strokeWidth={2.5} /></span>;
}

export default memo(FlowDiagram);

// Small screens: the same idea, top to bottom
export function FlowStack() {
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex flex-wrap justify-center gap-2">
        {FILES.map((f) => (
          <span key={f} className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0f1418] border border-[#1b2024] font-mono text-[11.5px] text-[#c4ccd4]">
            <FileCode2 size={12} className="text-[#0ea5e9]/80" />{f}
          </span>
        ))}
      </div>
      <span className="w-px h-8 bg-gradient-to-b from-[#2a3136] to-[#0ea5e9]" />
      <span className="w-16 h-16 rounded-2xl bg-gradient-to-b from-[#12202b] to-[#0c151c] border border-[#0ea5e9]/40 shadow-[0_0_40px_rgba(14,165,233,0.25)] flex items-center justify-center">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#38bdf8] to-[#0284c7] flex items-center justify-center text-white font-black text-[16px]">M</span>
      </span>
      <span className="w-px h-8 bg-gradient-to-b from-[#0ea5e9] to-[#2a3136]" />
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-3">
        {STEPS.map((s) => (
          <span key={s.type} className="flex items-center gap-2">
            <StepDot state={s.state} />
            <span className={`text-[13px] ${s.state === 'locked' ? 'text-[#5b6670]' : 'text-[#c4ccd4]'}`}>{s.type}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
