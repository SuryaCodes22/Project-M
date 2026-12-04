import { motion, useReducedMotion } from 'framer-motion';
import { Bot } from 'lucide-react';
import { EASE } from '../../lib/motion';
import { Frame } from './StoryVisuals';
import { Parallax } from './scroll';

const CHAT = [
  ['you', 'My login test fails and I can’t see why.'],
  ['guide', 'Let’s narrow it down. Which argument does check_password_hash expect first: the saved hash, or what the user typed?'],
  ['you', 'Oh. I passed them the wrong way round.'],
  ['guide', 'That’s the one. Swap them and run the test again.'],
];

// A guide that asks before it tells: the conversation plays once when it scrolls into view
export function Guide({ className = 'px-5 sm:px-8 py-28 md:py-36 scroll-mt-20' }) {
  const reduce = useReducedMotion();
  return (
    <section id="guide" aria-labelledby="guide-title" className={className}>
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        <div className="lg:col-span-7 lg:order-2">
          <h2 id="guide-title" className="text-[32px] md:text-[44px] leading-[1.08] font-semibold tracking-tight text-white max-w-[16ch]">
            A guide that asks before it tells.
          </h2>
          <p className="mt-6 text-[17px] leading-relaxed text-[#9aa5af] max-w-[52ch]">
            Stuck? Ask the guide beside every step. It knows which step you’re on and which file you’re in, so its help fits what you’re doing. It points you to the answer with a question, because the part you work out yourself is the part you remember.
          </p>
        </div>

        <Parallax className="lg:col-span-5 lg:order-1">
          <Frame>
            <div className="flex items-center gap-2.5 px-5 h-12 border-b border-[#1b2024]">
              <span className="w-7 h-7 rounded-full bg-[#0ea5e9]/10 text-[#0ea5e9] flex items-center justify-center"><Bot size={15} /></span>
              <span className="text-[13.5px] font-semibold text-[#dee3e9]">Guide</span>
              <span className="ml-auto text-[12px] text-[#5b6670]">Break & fix, step 18</span>
            </div>
            <div className="p-5 flex flex-col gap-3 min-h-[300px]">
              {CHAT.map(([who, text], i) => (
                <motion.div
                  key={i}
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.6 }}
                  transition={{ delay: 0.2 + i * 0.55, duration: 0.4, ease: EASE.decelerate }}
                  className={`max-w-[85%] px-4 py-2.5 text-[14px] leading-relaxed rounded-2xl ${
                    who === 'you'
                      ? 'self-end bg-[#0ea5e9]/12 text-[#e2e8f0] rounded-br-md'
                      : 'self-start bg-white/[0.04] border border-white/[0.05] text-[#c4ccd4] rounded-bl-md'
                  }`}
                >
                  {text}
                </motion.div>
              ))}
            </div>
          </Frame>
        </Parallax>
      </div>
    </section>
  );
}

// Skills: you vs a target role, on the same eight skills the Analytics page uses
const SKILLS = ['Backend', 'Databases', 'Security', 'Frontend', 'Testing', 'Debugging', 'Architecture', 'DevOps'];
const YOU = [62, 48, 35, 30, 44, 57, 38, 22];
const TARGET = [80, 70, 55, 20, 60, 65, 55, 45]; // Backend Developer

function polygon(values, r = 120, c = 150) {
  return values.map((v, i) => {
    const a = (Math.PI * 2 * i) / values.length - Math.PI / 2;
    return `${c + Math.cos(a) * r * (v / 100)},${c + Math.sin(a) * r * (v / 100)}`;
  }).join(' ');
}

export function Growth({ className = 'px-5 sm:px-8 py-28 md:py-36' }) {
  const reduce = useReducedMotion();
  return (
    <section aria-labelledby="growth-title" className={className}>
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        <div className="lg:col-span-6">
          <h2 id="growth-title" className="text-[32px] md:text-[44px] leading-[1.08] font-semibold tracking-tight text-white max-w-[15ch]">
            See what you’re getting better at.
          </h2>
          <p className="mt-6 text-[17px] leading-relaxed text-[#9aa5af] max-w-[50ch]">
            Every step you finish counts toward eight skills, from databases to debugging. Pick the role you’re aiming for and the gaps show up straight away, each with the next step that practises it.
          </p>
          <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 max-w-[420px]">
            {[
              ['8', 'skills tracked'],
              ['38', 'target roles to pick from'],
            ].map(([n, label]) => (
              <div key={label} className="border-t border-[#1b2024] pt-4">
                <dt className="sr-only">{label}</dt>
                <dd className="text-[28px] font-semibold text-white tabular-nums">{n}</dd>
                <dd className="text-[13.5px] text-[#88929b]">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        <Parallax className="lg:col-span-6">
          <Frame>
            <div className="flex items-center justify-between px-5 h-12 border-b border-[#1b2024]">
              <span className="text-[13.5px] font-semibold text-[#dee3e9]">You vs. Backend Developer</span>
              <span className="flex items-center gap-4 text-[12px] text-[#88929b]">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#0ea5e9]" />You</span>
                <span className="flex items-center gap-1.5"><span className="w-3 border-t border-dashed border-[#88929b]" />Target</span>
              </span>
            </div>
            <div className="p-4 sm:p-6">
              <svg viewBox="-50 -10 400 320" className="w-full max-w-[440px] mx-auto block" role="img" aria-label="Radar chart of eight skills, you compared with the target role">
                {[0.25, 0.5, 0.75, 1].map((s) => (
                  <polygon key={s} points={polygon(SKILLS.map(() => 100 * s))} fill="none" stroke="#1b2024" strokeWidth="1" />
                ))}
                {SKILLS.map((name, i) => {
                  const a = (Math.PI * 2 * i) / SKILLS.length - Math.PI / 2;
                  const x = 150 + Math.cos(a) * 140;
                  const y = 150 + Math.sin(a) * 140;
                  return (
                    <text key={name} x={x} y={y} fill="#88929b" fontSize="10.5" textAnchor={Math.abs(Math.cos(a)) < 0.2 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end'} dominantBaseline="middle">
                      {name}
                    </text>
                  );
                })}
                <polygon points={polygon(TARGET)} fill="none" stroke="#88929b" strokeWidth="1.2" strokeDasharray="4 4" />
                <motion.polygon
                  points={polygon(YOU)}
                  fill="rgba(14,165,233,0.16)"
                  stroke="#0ea5e9"
                  strokeWidth="2"
                  style={{ transformOrigin: '150px 150px' }}
                  initial={reduce ? false : { scale: 0.2, opacity: 0 }}
                  whileInView={{ scale: 1, opacity: 1 }}
                  viewport={{ once: true, amount: 0.5 }}
                  transition={{ type: 'spring', stiffness: 90, damping: 18, delay: 0.15 }}
                />
              </svg>
            </div>
          </Frame>
        </Parallax>
      </div>
    </section>
  );
}
