import { Children, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';

// Scroll-linked effects for the landing page. Each one is tied to the scroll position
// (no timers), and each one turns itself off when the learner prefers reduced motion.

// True while the window is at least `px` wide
function useMinWidth(px) {
  const query = `(min-width: ${px}px)`;
  const [ok, setOk] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setOk(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return ok;
}

// A thin line that fills as you read down the page
export function ScrollProgress({ className = '' }) {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  return <motion.div aria-hidden="true" className={`origin-left ${className}`} style={{ scaleX }} />;
}

// A heading whose words light up one after another as it scrolls through the view
export function WordReveal({ text, className = '', as = 'h2', ...props }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.45'] });
  const words = text.split(' ');
  const Tag = motion[as];
  return (
    <Tag ref={ref} className={className} {...props}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <Word key={i} progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]} still={reduce}>
            {w}
          </Word>
        ))}
      </span>
    </Tag>
  );
}

function Word({ progress, range, still, children }) {
  const opacity = useTransform(progress, range, [0.16, 1]);
  return (
    <motion.span style={{ opacity: still ? 1 : opacity }} className="inline-block mr-[0.25em]">
      {children}
    </motion.span>
  );
}

// Grows from slightly small to full size as it comes up the screen
export function ZoomIn({ children, className = '', from = 0.9 }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.3'] });
  const scale = useTransform(scrollYProgress, [0, 1], [from, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.6], [0.35, 1]);
  return (
    <motion.div ref={ref} className={className} style={reduce ? undefined : { scale, opacity }}>
      {children}
    </motion.div>
  );
}

// Two rows of cards that glide sideways in opposite directions while the band crosses
// the screen. The movement is small and smoothed, so it drifts rather than races.
export function Marquee({ rows }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 60, damping: 24, restDelta: 0.001 });
  const left = useTransform(smooth, [0, 1], ['-4%', '-16%']);
  const right = useTransform(smooth, [0, 1], ['-16%', '-4%']);
  return (
    <div ref={ref} className="relative overflow-hidden py-2 [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
      {rows.map((row, r) => (
        <motion.div
          key={r}
          className="flex gap-4 w-max py-2"
          style={reduce ? undefined : { x: r % 2 === 0 ? left : right }}
        >
          {[...row, ...row, ...row].map(([name, stack, Icon], i) => (
            <div
              key={i}
              className="group flex items-center gap-4 h-[76px] pl-3 pr-7 rounded-2xl border border-white/[0.06] bg-gradient-to-b from-[#10171d] to-[#0c1217] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] whitespace-nowrap transition-colors duration-300 hover:border-[#0ea5e9]/30"
            >
              <span className="w-[52px] h-[52px] rounded-xl bg-[#0ea5e9]/[0.08] border border-[#0ea5e9]/15 flex items-center justify-center text-[#38bdf8] transition-colors group-hover:bg-[#0ea5e9]/15">
                <Icon size={22} strokeWidth={1.75} />
              </span>
              <span className="flex flex-col">
                <span className="text-[16px] font-semibold text-[#e2e8f0]">{name}</span>
                <span className="text-[13px] text-[#6b7c8a]">{stack}</span>
              </span>
            </div>
          ))}
        </motion.div>
      ))}
    </div>
  );
}

// Moves a little slower or faster than the page, for a sense of depth
export function Parallax({ children, className = '', distance = 70 }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [distance, -distance]);
  return (
    <motion.div ref={ref} className={className} style={reduce ? undefined : { y }}>
      {children}
    </motion.div>
  );
}

// Cards that stick to the top and stack: each new card slides over the last one,
// which shrinks and dims behind it. Large screens only; a plain stack elsewhere.
export function StackedCards({ children, offset = 28, gap = 'lg:gap-[18vh]' }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const wide = useMinWidth(1024);
  const stack = wide && !reduce;
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const items = Children.toArray(children);
  return (
    <div ref={ref} className={`relative px-5 sm:px-8 ${stack ? 'pb-[12vh]' : ''}`}>
      <div className={`max-w-[1200px] mx-auto flex flex-col gap-8 ${gap}`}>
        {items.map((child, i) => (
          <StackCard key={i} index={i} count={items.length} progress={scrollYProgress} stack={stack} offset={offset}>
            {child}
          </StackCard>
        ))}
      </div>
    </div>
  );
}

function StackCard({ index, count, progress, stack, offset, children }) {
  const behind = count - 1 - index; // how many cards will land on top of this one
  const start = index / count;
  const scale = useTransform(progress, [start, 1], [1, 1 - Math.min(behind, 4) * 0.035]);
  const brightness = useTransform(progress, [start, 1], [1, 1 - Math.min(behind * 0.12, 0.55)]);
  const filter = useTransform(brightness, (b) => `brightness(${b})`);
  return (
    <div className={stack ? 'sticky' : ''} style={stack ? { top: `${96 + index * offset}px` } : undefined}>
      <motion.div
        style={stack ? { scale, filter, transformOrigin: 'top center' } : undefined}
        className="rounded-[2rem] border border-white/[0.07] bg-[#0c1217] shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.7)] overflow-hidden"
      >
        {children}
      </motion.div>
    </div>
  );
}
