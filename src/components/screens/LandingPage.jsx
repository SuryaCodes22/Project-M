import React from 'react';
import { Link as LinkIcon, Terminal, Brain } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      className="bg-background text-on-surface font-sans antialiased min-h-screen flex flex-col selection:bg-primary-container/30 selection:text-white"
    >
      {/* TopNavBar */}
      <nav className="bg-background/80 backdrop-blur-md sticky w-full top-0 z-50 border-b border-outline-variant/30 transition-all duration-200 ease-in-out">
        <div className="flex justify-between items-center w-full px-gutter h-20 max-w-container-max mx-auto">
          <div className="font-h3 font-bold text-on-surface tracking-tighter text-xl">Project-M</div>
          <div className="hidden md:flex items-center gap-x-8">
          </div>
          <div className="flex gap-3 items-center">
            <button onClick={() => navigate('/auth?mode=signin')} className="h-10 px-6 font-sans text-sm font-semibold text-slate-300 bg-transparent border border-slate-700/50 rounded-full hover:bg-slate-800/50 hover:text-white transition-colors flex items-center justify-center">Sign In</button>
            <button onClick={() => navigate('/auth?mode=signup')} className="h-10 px-6 font-sans text-sm font-semibold bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] text-white rounded-full hover:opacity-90 transition-all border border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] hover:shadow-[0_0_25px_rgba(14,165,233,0.5)] flex items-center justify-center">
              Start for free
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content Canvas */}
      <main className="flex-grow flex flex-col items-center justify-center px-lg py-xl relative overflow-hidden">
        {/* Background decorative glow */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-primary-container/10 blur-[120px] rounded-full pointer-events-none"></div>
        
        {/* Hero Section */}
        <div className="max-w-4xl w-full text-center space-y-lg relative z-10 pt-12 pb-16">
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight text-on-surface">
            Don't just watch tutorials. <br className="hidden md:block"/>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-secondary">Build the codebase.</span>
          </h1>
          <p className="text-lg leading-relaxed text-slate-400 max-w-2xl mx-auto mt-6 font-sans">
            Paste a GitHub URL and let AI generate an adaptive, Socratic learning curriculum. Stop copying. Start understanding.
          </p>
          
          {/* The Hook Input */}
          <div className="mt-xl max-w-3xl mx-auto flex flex-col sm:flex-row gap-xs bg-surface-container-low/80 backdrop-blur-sm border border-outline-variant/50 rounded-full focus-within:shadow-[0_0_25px_rgba(14,165,233,0.15)] focus-within:border-primary/40 transition-all duration-300 p-2.5">
            <div className="flex-grow flex items-center px-6">
              <LinkIcon className="text-on-surface-variant/70 mr-4" size={24} />
              <input className="w-full bg-transparent border-none outline-none font-code text-on-surface placeholder:text-on-surface-variant/50 focus:ring-0 p-0 h-12" placeholder="https://github.com/username/repo" type="text" />
            </div>
            <button onClick={() => navigate('/dashboard')} className="flex items-center justify-center gap-2 bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] text-white font-sans text-base font-semibold px-8 py-3.5 rounded-full hover:opacity-90 transition-all border-t border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] hover:shadow-[0_0_25px_rgba(14,165,233,0.5)] whitespace-nowrap">
              <Terminal size={20} fill="currentColor" />
              Decompile Project
            </button>
          </div>
        </div>

        {/* Narrative Storytelling Sections */}
        <div className="absolute left-1/2 -translate-x-1/2 top-[600px] bottom-0 w-px z-0 pointer-events-none hidden md:block">
          <div className="h-full w-full bg-[#0ea5e9]/10 shadow-[0_0_15px_rgba(14,165,233,0.05)]">
            <div className="absolute inset-0 w-full h-40 bg-gradient-to-b from-transparent via-[#0ea5e9] to-transparent animate-flow-beam blur-sm"></div>
          </div>
          <div className="absolute top-[165px] left-1/2 -translate-x-1/2">
            <div className="w-3 h-3 bg-[#0ea5e9] rounded-full shadow-[0_0_20px_#0ea5e9]"></div>
          </div>
          <div className="absolute top-[675px] left-1/2 -translate-x-1/2">
            <div className="w-3 h-3 bg-[#0ea5e9] rounded-full shadow-[0_0_20px_#0ea5e9]"></div>
          </div>
        </div>

        <div className="w-full flex flex-col z-10 relative">
          {/* Section 1: The Decompiler */}
          <div className="flex flex-col md:flex-row items-center justify-between gap-16 w-full max-w-6xl mx-auto py-32">
            <div className="flex-1 space-y-6">
              <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-on-surface leading-tight">Step 1: Deconstruct the Monolith.</h2>
              <p className="text-lg leading-relaxed text-slate-400 mt-4 font-sans">Don't get lost in thousands of lines of undocumented code. Our engine parses the Abstract Syntax Tree (AST) of any repository to instantly generate a visual, step-by-step roadmap tailored exactly to your current skill level.</p>
            </div>
            <div className="flex-1 w-full relative">
              <div className="bg-surface-container-low/40 backdrop-blur-xl border border-outline-variant/30 rounded-[2rem] p-8 md:p-12 relative overflow-hidden shadow-2xl">
                <svg className="absolute top-0 bottom-0 left-12 h-full w-24 text-primary/30" fill="none" preserveAspectRatio="none" viewBox="0 0 100 400" xmlns="http://www.w3.org/2000/svg">
                  <path d="M50 0 C50 100 100 150 50 200 C0 250 50 300 50 400" stroke="currentColor" strokeDasharray="8 8" strokeWidth="4"></path>
                </svg>
                <div className="relative z-10 flex flex-col gap-12 ml-4">
                  <div className="flex items-center gap-6 group">
                    <div className="w-4 h-4 rounded-full bg-primary shadow-[0_0_20px_rgba(137,206,255,0.8)] relative before:absolute before:inset-[-8px] before:rounded-full before:bg-primary/20"></div>
                    <div className="bg-surface-container/80 backdrop-blur-sm border border-outline-variant/30 rounded-xl p-4 flex-1 transition-transform group-hover:translate-x-2">
                      <div className="w-1/3 h-2 bg-on-surface-variant/30 rounded mb-2"></div>
                      <div className="w-2/3 h-2 bg-on-surface-variant/20 rounded"></div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 group">
                    <div className="w-4 h-4 rounded-full bg-secondary shadow-[0_0_15px_rgba(192,193,255,0.6)]"></div>
                    <div className="bg-surface-container/80 backdrop-blur-sm border border-outline-variant/30 rounded-xl p-4 flex-1 transition-transform group-hover:translate-x-2">
                      <div className="w-1/2 h-2 bg-on-surface-variant/30 rounded mb-2"></div>
                      <div className="w-3/4 h-2 bg-on-surface-variant/20 rounded"></div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 group">
                    <div className="w-4 h-4 rounded-full bg-tertiary shadow-[0_0_15px_rgba(255,184,110,0.6)]"></div>
                    <div className="bg-surface-container/80 backdrop-blur-sm border border-outline-variant/30 rounded-xl p-4 flex-1 transition-transform group-hover:translate-x-2">
                      <div className="w-1/4 h-2 bg-on-surface-variant/30 rounded mb-2"></div>
                      <div className="w-1/2 h-2 bg-on-surface-variant/20 rounded"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: The Workspace */}
          <div className="flex flex-col-reverse md:flex-row items-center justify-between gap-16 w-full max-w-6xl mx-auto py-32">
            <div className="flex-1 w-full relative">
              <div className="flex rounded-2xl overflow-hidden border border-outline-variant/40 shadow-[0_0_60px_-15px_rgba(14,165,233,0.4)] bg-surface-container-lowest h-[400px]">
                <div className="w-1/3 border-r border-outline-variant/20 bg-surface-container-low/50 flex flex-col p-4 gap-4">
                  <div className="flex gap-2 items-start">
                    <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                      <Brain className="text-primary" size={14} />
                    </div>
                    <div className="bg-surface-container border border-outline-variant/30 rounded-lg rounded-tl-none p-3 w-full">
                      <div className="w-full h-1.5 bg-on-surface-variant/30 rounded mb-1.5"></div>
                      <div className="w-4/5 h-1.5 bg-on-surface-variant/30 rounded mb-1.5"></div>
                      <div className="w-2/3 h-1.5 bg-on-surface-variant/30 rounded"></div>
                    </div>
                  </div>
                  <div className="flex gap-2 items-start flex-row-reverse">
                    <div className="w-6 h-6 rounded-full bg-surface-container-high border border-outline-variant/50 shrink-0"></div>
                    <div className="bg-primary-container text-white rounded-lg rounded-tr-none p-3 w-[85%]">
                      <div className="w-full h-1.5 bg-white/40 rounded mb-1.5"></div>
                      <div className="w-3/4 h-1.5 bg-white/40 rounded"></div>
                    </div>
                  </div>
                </div>
                <div className="w-2/3 bg-[#0d1117] p-6 font-code text-xs text-on-surface-variant/70 overflow-hidden relative">
                  <div className="flex items-center gap-2 mb-6 border-b border-white/10 pb-2">
                    <div className="w-3 h-3 rounded-full bg-error"></div>
                    <div className="w-3 h-3 rounded-full bg-tertiary"></div>
                    <div className="w-3 h-3 rounded-full bg-primary"></div>
                    <div className="ml-4 text-white/50">main.rs</div>
                  </div>
                  <div className="space-y-2 opacity-80">
                    <div className="text-primary-fixed">fn <span className="text-secondary-fixed">main</span>() {"{"}</div>
                    <div className="pl-4">let config = Config::<span className="text-secondary">build</span>(env::args()).<span className="text-secondary">unwrap_or_else</span>(|err| {"{"}</div>
                    <div className="pl-8 text-tertiary">eprintln!("Problem parsing arguments: {'{'}err{'}'}");</div>
                    <div className="pl-8">process::<span className="text-secondary">exit</span>(1);</div>
                    <div className="pl-4">{"}"});</div>
                    <br/>
                    <div className="pl-4">if let <span className="text-error">Err</span>(e) = minigrep::<span className="text-secondary">run</span>(config) {"{"}</div>
                    <div className="pl-8 text-tertiary">eprintln!("Application error: {'{'}e{'}'}");</div>
                    <div className="pl-8">process::<span className="text-secondary">exit</span>(1);</div>
                    <div className="pl-4">{"}"}</div>
                    <div>{"}"}</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex-1 space-y-6">
              <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-on-surface leading-tight">Step 2: Enter the Flow State.</h2>
              <p className="text-lg leading-relaxed text-slate-400 mt-4 font-sans">Meet your Socratic AI mentor. It doesn't just spoon-feed you copy-paste answers. It analyzes your live code, highlights logical flaws, and asks guiding questions so you actually learn the architecture.</p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-surface-container-lowest border-t border-outline-variant/30 flex flex-col md:flex-row justify-between items-center px-lg py-xl gap-md mt-auto z-10 relative">
        {/* Footer content removed for now as requested */}
      </footer>
    </motion.div>
  );
}
