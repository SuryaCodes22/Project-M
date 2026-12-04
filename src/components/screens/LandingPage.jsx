import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  ArrowRight, Bot, CloudSun, FileText, Layers, Link2, ListChecks, MessagesSquare, PenLine, Server, ShoppingBag, TerminalSquare, Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { EASE } from '../../lib/motion';
import Button from '../ui/Button';
import HeroDemo from '../landing/HeroDemo';
import Story from '../landing/Story';
import StepKinds from '../landing/StepKinds';
import { Growth, Guide } from '../landing/GuideAndGrowth';
import FlowDiagram, { FlowStack } from '../landing/FlowDiagram';
import { Marquee, ScrollProgress, WordReveal, ZoomIn } from '../landing/scroll';

// The landing page tells the app's story in order: what it is, how it works,
// what a course is made of, the guide, your progress, and where to start.
export default function LandingPage() {
  const { user } = useAuth();
  const reduce = useReducedMotion();
  // anchor links glide to their section (unless the learner prefers less motion)
  useEffect(() => {
    if (reduce) return undefined;
    const root = document.documentElement;
    root.style.scrollBehavior = 'smooth';
    return () => { root.style.scrollBehavior = ''; };
  }, [reduce]);

  // hero: as you scroll away, the demo tips back into the page and the words lift off
  const heroRef = useRef(null);
  const { scrollYProgress: heroOut } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const demoScale = useTransform(heroOut, [0, 1], [1, 0.86]);
  const demoTilt = useTransform(heroOut, [0, 1], [0, 16]);
  const demoY = useTransform(heroOut, [0, 1], [0, 90]);
  const demoFade = useTransform(heroOut, [0.3, 1], [1, 0.2]);
  const copyY = useTransform(heroOut, [0, 1], [0, -110]);
  const copyFade = useTransform(heroOut, [0, 0.7], [1, 0]);

  const start = user ? { to: '/dashboard', label: 'Open your dashboard' } : { to: '/auth?mode=signup', label: 'Sign up' };

  const enter = (i) => ({
    initial: reduce ? false : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: 0.1 + i * 0.1, duration: 0.7, ease: EASE.decelerate },
  });

  return (
    <div className="bg-[#0a0f13] text-[#dee3e9] antialiased min-h-[100dvh] selection:bg-[#0ea5e9]/30 selection:text-white">
      <Nav user={user} start={start} />

      {/* Hero: what it is, and the product showing itself */}
      <header ref={heroRef} className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none [background-image:linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(ellipse_at_30%_40%,black,transparent_70%)]" aria-hidden="true" />
        <div className="relative max-w-[1200px] mx-auto px-5 sm:px-8 min-h-[100dvh] pt-32 pb-20 lg:pt-28 lg:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-12 items-center">
          <motion.div className="lg:col-span-5" style={reduce ? undefined : { y: copyY, opacity: copyFade }}>
            <motion.h1 {...enter(0)} className="text-[42px] sm:text-[54px] lg:text-[60px] leading-[1.02] font-semibold tracking-[-0.035em] text-white">
              Learn to code by rebuilding real projects.
            </motion.h1>
            <motion.p {...enter(1)} className="mt-7 text-[17px] sm:text-[18px] leading-relaxed text-[#9aa5af] max-w-[44ch]">
              Paste a GitHub repository. Project-M reads every file and turns it into a course where you run the app, understand how it works, rebuild its parts and fix the bugs we add on purpose.
            </motion.p>
            <motion.div {...enter(2)} className="mt-10 flex flex-wrap items-center gap-3">
              <Button to={start.to} iconRight={ArrowRight}>{start.label}</Button>
              {!user && <Button to="/auth?mode=signin" variant="secondary">Sign in</Button>}
            </motion.div>
            <motion.p {...enter(3)} className="mt-8 text-[13.5px] text-[#5b6670]">
              Works with public GitHub repositories. Courses for beginners up to advanced.{' '}
              <a href="#how" className="text-[#88929b] underline decoration-[#3e4850] underline-offset-4 hover:text-white hover:decoration-[#0ea5e9] transition-colors">See how it works</a>
            </motion.p>
          </motion.div>

          <div className="lg:col-span-7 [perspective:1400px]">
            <motion.div
              style={reduce ? undefined : { scale: demoScale, rotateX: demoTilt, y: demoY, opacity: demoFade, transformOrigin: 'center top' }}
            >
              <motion.div
                initial={reduce ? false : { opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.25, duration: 0.9, ease: EASE.decelerate }}
              >
                <HeroDemo />
              </motion.div>
            </motion.div>
          </div>
        </div>
      </header>

      {/* Why: the gap it fills */}
      <section aria-labelledby="why-title" className="px-5 sm:px-8 py-28 md:py-40 border-t border-[#1b2024]">
        <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10">
          <WordReveal
            id="why-title"
            text="Tutorials teach you to follow along. Real projects ask you to find your way through files you didn’t write."
            className="lg:col-span-7 text-[30px] md:text-[42px] leading-[1.12] font-semibold tracking-tight text-white"
          />
          <div className="lg:col-span-4 lg:col-start-9 lg:pt-3 flex flex-col gap-5 text-[17px] leading-relaxed text-[#9aa5af]">
            <p>Most people get stuck in the gap between the two. You can follow a video, but opening a real codebase feels like starting from zero.</p>
            <p className="text-[#dee3e9]">Project-M closes that gap. You learn from a real project, but in small steps, in a sensible order, with help when you need it.</p>
          </div>
        </div>
      </section>

      {/* The idea in one picture */}
      <section aria-labelledby="flow-title" className="px-5 sm:px-8 pb-28 md:pb-40">
        <div className="max-w-[1200px] mx-auto">
          <ZoomIn className="relative rounded-[2rem] border border-white/[0.06] bg-[#0c1217] overflow-hidden px-6 sm:px-12 lg:px-16 pt-14 pb-12 md:pt-16 md:pb-14">
            <div className="absolute inset-0 pointer-events-none [background-image:radial-gradient(rgba(255,255,255,0.05)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]" aria-hidden="true" />
            <div className="relative text-center max-w-[560px] mx-auto mb-12 md:mb-14">
              <h2 id="flow-title" className="text-[28px] md:text-[38px] leading-[1.1] font-semibold tracking-tight text-white">Every file in. A course out.</h2>
              <p className="mt-4 text-[16px] md:text-[17px] leading-relaxed text-[#9aa5af]">
                Project-M reads the whole project, then lays it out as steps in the order it was built.
              </p>
            </div>
            <div className="relative hidden md:block"><FlowDiagram /></div>
            <div className="relative md:hidden"><FlowStack /></div>
          </ZoomIn>
        </div>
      </section>

      {/* The kind of projects people learn from: two rows sliding with the scroll */}
      <section aria-labelledby="any-title" className="pb-28 md:pb-40">
        <div className="px-5 sm:px-8 max-w-[1200px] mx-auto mb-10 md:mb-12 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          <h2 id="any-title" className="lg:col-span-7 text-[30px] md:text-[40px] leading-[1.1] font-semibold tracking-tight text-white">
            Learn from the kind of project you want to build.
          </h2>
          <p className="lg:col-span-4 lg:col-start-9 text-[16px] leading-relaxed text-[#9aa5af]">
            Any public GitHub repository works, in any language. Here are a few to get you thinking.
          </p>
        </div>
        <Marquee rows={PROJECT_IDEAS} />
      </section>

      <Story />
      <div className="border-t border-[#1b2024]" />
      <StepKinds />
      <div className="border-t border-[#1b2024]" />
      <Guide />
      <div className="border-t border-[#1b2024]" />
      <Growth />

      {/* Where to start */}
      <section aria-labelledby="cta-title" className="px-5 sm:px-8 pt-24 pb-28 md:pt-32 md:pb-36">
        <ZoomIn from={0.88} className="max-w-[1200px] mx-auto">
          <div className="relative overflow-hidden rounded-[2rem] border border-white/[0.07] bg-[#0d1216] px-7 sm:px-14 py-16 sm:py-20">
            <div className="absolute -right-24 -top-24 w-[420px] h-[420px] rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.16),transparent_65%)] pointer-events-none" aria-hidden="true" />
            <div className="relative max-w-[620px]">
              <h2 id="cta-title" className="text-[32px] md:text-[46px] leading-[1.06] font-semibold tracking-tight text-white">
                Pick a project you wish you understood.
              </h2>
              <p className="mt-5 text-[17px] leading-relaxed text-[#9aa5af]">
                A blog, an API, a tool you use every day. Paste the link and your first step is ready in a few minutes.
              </p>
              <div className="mt-10 flex flex-wrap gap-3">
                <Button to={start.to} iconRight={ArrowRight}>{start.label}</Button>
                {!user && <Button to="/auth?mode=signin" variant="secondary">Sign in</Button>}
              </div>
            </div>
          </div>
        </ZoomIn>
      </section>

      <footer className="border-t border-[#1b2024] px-5 sm:px-8 py-10">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row gap-4 justify-between text-[13.5px] text-[#5b6670]">
          <span className="flex items-center gap-2 font-semibold text-[#88929b]">
            <span className="w-6 h-6 rounded-[7px] bg-gradient-to-b from-[#38bdf8] to-[#0284c7] flex items-center justify-center text-[11px] font-black text-white">M</span>
            Project-M
          </span>
          <span>Learn from real code, one step at a time.</span>
        </div>
      </footer>
    </div>
  );
}

function Nav({ user, start }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    // a sentinel at the top of the page: once it leaves, the nav gets its glass
    const el = document.getElementById('nav-sentinel');
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const links = [['How it works', '#how'], ['Steps', '#steps'], ['Guide', '#guide']];
  return (
    <>
      <div id="nav-sentinel" className="absolute top-0 h-4 w-full" aria-hidden="true" />
      <nav className="fixed top-4 inset-x-0 z-50 px-4 flex justify-center" aria-label="Main">
        <div className={`relative flex items-center gap-2 sm:gap-6 h-14 pl-2.5 pr-2 rounded-full border transition-all duration-500 ${
          scrolled ? 'bg-[#0d1216]/75 backdrop-blur-xl border-white/[0.08] shadow-[0_10px_40px_-10px_rgba(0,0,0,0.6)]' : 'bg-transparent border-transparent'
        }`}>
          <a href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex items-center gap-2.5 font-semibold tracking-tight text-white text-[16px] mr-2">
            <span className="w-8 h-8 rounded-[10px] bg-gradient-to-b from-[#38bdf8] to-[#0284c7] flex items-center justify-center text-[15px] font-black tracking-tighter shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_4px_14px_rgba(14,165,233,0.3)]">M</span>
            <span className="hidden sm:inline">Project-M</span>
          </a>
          <div className="hidden md:flex items-center gap-1">
            {links.map(([label, href]) => (
              <a key={href} href={href} className="px-3 py-2 rounded-full text-[14px] text-[#88929b] hover:text-white transition-colors">{label}</a>
            ))}
          </div>
          <ScrollProgress className={`absolute left-6 right-6 -bottom-px h-px bg-gradient-to-r from-transparent via-[#0ea5e9] to-transparent transition-opacity duration-500 ${scrolled ? 'opacity-100' : 'opacity-0'}`} />
          <div className="flex items-center gap-1.5 ml-auto">
            {!user && (
              <Button to="/auth?mode=signin" size="sm" variant="secondary">Sign in</Button>
            )}
            <Button to={start.to} size="sm">{user ? 'Dashboard' : 'Sign up'}</Button>
          </div>
        </div>
      </nav>
    </>
  );
}

// Real kinds of repositories, as [what it is, what it's built with, icon]
const PROJECT_IDEAS = [
  [['A Flask blog', 'Python', FileText], ['A REST API', 'Node.js and Express', Server], ['A todo app', 'React', ListChecks], ['A URL shortener', 'Go', Link2], ['An online shop', 'Django', ShoppingBag], ['A chat server', 'WebSockets', MessagesSquare]],
  [['A Discord bot', 'JavaScript', Bot], ['A CLI tool', 'Rust', TerminalSquare], ['A weather app', 'Vue', CloudSun], ['A job queue', 'Redis', Layers], ['A markdown editor', 'TypeScript', PenLine], ['A budget tracker', 'Next.js', Wallet]],
];
