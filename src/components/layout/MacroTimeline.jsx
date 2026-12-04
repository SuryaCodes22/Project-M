import { ArrowLeft, Share2, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';

export default function MacroTimeline({ title = 'Curriculum', completed = 0, total = 0 }) {
  const percent = total ? Math.round((Math.min(completed, total) / total) * 100) : 0;
  return (
    <motion.header 
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="h-[72px] flex-shrink-0 border-b border-[#2a3136] bg-[#0a0f13]/80 backdrop-blur-xl z-50 px-6 md:px-10 flex items-center justify-between shadow-[inset_0_-1px_0_rgba(255,255,255,0.02)]"
    >
      
      {/* Left Area: Navigation & Breadcrumb */}
      <div className="flex items-center gap-4 md:gap-6">
        <Link to="/dashboard" aria-label="Go back to Dashboard" className="group flex items-center gap-3 text-[#88929b] hover:text-white transition-colors">
          <div className="w-9 h-9 rounded-full bg-[#1b2024] border border-[#2a3136] flex items-center justify-center group-hover:bg-[#2a3136] transition-colors shadow-sm">
            <ArrowLeft size={18} strokeWidth={2} className="group-hover:-translate-x-0.5 transition-transform" />
          </div>
          <span className="text-[14px] font-bold uppercase tracking-widest hidden md:block">Dashboard</span>
        </Link>
        
        <div className="w-px h-6 bg-gradient-to-b from-transparent via-[#2a3136] to-transparent hidden md:block"></div>
        
        <div className="flex flex-col gap-0.5 justify-center">
          <h1 className="text-[16px] md:text-[18px] font-bold tracking-tight text-white truncate max-w-[50vw]">
            {title}
          </h1>
        </div>
      </div>

      {/* Right Area: Progress & Actions */}
      <div className="flex items-center gap-6">
        
        {/* Minimalist Progress Indicator */}
        <div className="hidden lg:flex items-center">
          <div className="flex flex-col gap-1.5 min-w-[180px]">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest">
              <div className="flex items-center gap-2">
                <span className="text-white">Curriculum</span>
                <span className="text-[#88929b]">{Math.min(completed, total)} / {total}</span>
              </div>
              <span className="text-[#0ea5e9] font-black text-[11px]">{percent}%</span>
            </div>
            <div className="w-full h-1 bg-[#1b2024] rounded-full overflow-hidden">
              <div className="h-full bg-[#0ea5e9] rounded-full shadow-[0_0_10px_rgba(14,165,233,0.5)] transition-all duration-500" style={{ width: `${percent}%` }} />
            </div>
          </div>
        </div>
          


        <div className="w-px h-6 bg-gradient-to-b from-transparent via-[#2a3136] to-transparent hidden md:block"></div>

        <div className="flex items-center gap-2">
          <motion.button 
            whileHover={{ scale: 1.05, y: -1 }}
            whileTap={{ scale: 0.95 }}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#88929b] hover:text-white hover:bg-white/10 transition-colors border border-transparent hover:border-white/5" 
            aria-label="Share Curriculum"
          >
            <Share2 size={16} strokeWidth={2.5} />
          </motion.button>
          <motion.button 
            whileHover={{ scale: 1.05, y: -1 }}
            whileTap={{ scale: 0.95 }}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#88929b] hover:text-white hover:bg-white/10 transition-colors border border-transparent hover:border-white/5" 
            aria-label="Settings"
          >
            <Settings size={16} strokeWidth={2.5} />
          </motion.button>
        </div>

      </div>
    </motion.header>
  );
}
