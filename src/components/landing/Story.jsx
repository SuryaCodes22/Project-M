import { useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useReducedMotion, useTransform } from 'framer-motion';
import { EASE } from '../../lib/motion';
import { CoursePlan, FileReading, RebuildStep, RepoCheck } from './StoryVisuals';

// How it works, as a story told by scrolling: the text and the picture change together.
// Large screens: one sticky stage, four scroll lengths. Small screens: a plain stack.
const STAGES = [
  {
    title: 'Paste a repository',
    body: 'Pick any public GitHub project you want to understand. We check it first: is it complete, does it run, and is it a sensible size to learn from. If it isn’t, you’ll know why before you spend any time on it.',
    Visual: RepoCheck,
  },
  {
    title: 'It reads every file',
    body: 'The AI goes through the code one file at a time and works out what each part does and how the parts depend on each other. Nothing is skipped, so the course covers the project you actually picked.',
    Visual: FileReading,
  },
  {
    title: 'It plans a course for you',
    body: 'Tell it your level and the tools you already know. It writes a course in the order the project was really put together, from getting it running to testing it, with quizzes and checks along the way.',
    Visual: CoursePlan,
  },
  {
    title: 'You rebuild it, piece by piece',
    body: 'Run the app, then write its parts yourself in the editor in your browser. Every build step gives you an outline to fill in, hints when you’re stuck, and clear checks for when it’s done.',
    Visual: RebuildStep,
  },
];

export default function Story() {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    setActive(Math.min(STAGES.length - 1, Math.max(0, Math.floor(v * STAGES.length))));
  });

  const stage = STAGES[active];
  const swap = {
    initial: reduce ? false : { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE.decelerate } },
    exit: reduce ? { opacity: 0 } : { opacity: 0, y: -10, transition: { duration: 0.2, ease: EASE.accelerate } },
  };

  return (
    <section id="how" aria-labelledby="how-title" className="relative scroll-mt-20">
      {/* large screens: sticky story */}
      <div ref={ref} className="hidden lg:block relative" style={{ height: `${STAGES.length * 85}vh` }}>
        <div className="sticky top-0 h-[100dvh] flex items-center">
          <div className="w-full max-w-[1200px] mx-auto px-8 grid grid-cols-12 gap-12 items-center">
            <div className="col-span-5">
              <h2 id="how-title" className="text-[15px] font-semibold text-[#0ea5e9] mb-8">How it works</h2>

              {/* progress: one mark per stage */}
              <ol className="flex gap-2 mb-10" aria-label="Stages">
                {STAGES.map((s, i) => (
                  <ProgressBar key={s.title} index={i} progress={scrollYProgress} current={i === active} still={reduce} />
                ))}
              </ol>

              <AnimatePresence mode="wait">
                <motion.div key={active} {...swap}>
                  <div className="text-[14px] text-[#5b6670] font-medium mb-3 tabular-nums">Step {active + 1} of {STAGES.length}</div>
                  <h3 className="text-[40px] leading-[1.08] font-semibold tracking-tight text-white">{stage.title}</h3>
                  <p className="mt-6 text-[17px] leading-relaxed text-[#9aa5af] max-w-[46ch]">{stage.body}</p>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="col-span-7">
              <AnimatePresence mode="wait">
                <motion.div key={active} {...swap}>
                  <stage.Visual />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* small screens: the same story as a simple stack */}
      <div className="lg:hidden px-5 sm:px-8 py-24 max-w-2xl mx-auto">
        <h2 className="text-[15px] font-semibold text-[#0ea5e9] mb-12">How it works</h2>
        <ol className="flex flex-col gap-20">
          {STAGES.map((s, i) => (
            <li key={s.title}>
              <div className="text-[14px] text-[#5b6670] font-medium mb-2">Step {i + 1} of {STAGES.length}</div>
              <h3 className="text-[30px] leading-tight font-semibold tracking-tight text-white">{s.title}</h3>
              <p className="mt-4 text-[16px] leading-relaxed text-[#9aa5af]">{s.body}</p>
              <div className="mt-8"><s.Visual /></div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// One stage's bar: fills smoothly while you scroll through that stage
function ProgressBar({ index, progress, current, still }) {
  const n = STAGES.length;
  const scaleX = useTransform(progress, [index / n, (index + 1) / n], [0, 1]);
  return (
    <li className="h-1 flex-1 rounded-full bg-[#1b2024] overflow-hidden" aria-current={current ? 'step' : undefined}>
      <motion.div className="h-full bg-[#0ea5e9] origin-left" style={{ scaleX: still ? (current ? 1 : 0) : scaleX }} />
    </li>
  );
}
