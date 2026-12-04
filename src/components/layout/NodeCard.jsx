import { motion } from 'framer-motion';
import { Check, Lock, ArrowRight } from 'lucide-react';
import { GlowCard } from '../ui/GlowCard';


export default function NodeCard({ node, index, onClick }) {
  const { status, title, type, fileContext } = node;
  
  // Calculate alternating offset for the snake path
  const isLeft = index % 2 === 0;

  if (status === 'active') {
    return (
      <motion.div 
        initial={{ scale: 0.9, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 20 }}
        className="relative w-full max-w-[420px] flex justify-center items-center py-6 md:py-8"
      >
        {/* The target dot for the SVG to track */}
        <div className="snake-dot absolute top-1/2 left-1/2 -mt-2 -ml-2 w-4 h-4 opacity-0 pointer-events-none" />
        
        {/* Active Node Breathing Aura */}
        <motion.div 
          animate={{ scale: [1, 1.05, 1], opacity: [0.3, 0.6, 0.3] }}
          transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
          className="absolute inset-4 bg-[#0ea5e9]/20 rounded-3xl blur-2xl z-0 pointer-events-none"
        />

        <GlowCard 
          customSize={true} 
          glowColor="primary"
          interactive={true}
          onClick={onClick}
          glass={false}
          className="w-full !p-5 md:!p-6 border border-[#0ea5e9]/40 shadow-[0_0_40px_rgba(14,165,233,0.15)] hover:shadow-[0_0_60px_rgba(14,165,233,0.3)] z-20 flex flex-col text-left group bg-[#0a0f13]/90 backdrop-blur-xl"
        >
          <div className="flex items-center gap-2 mb-2">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0ea5e9] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#0ea5e9]"></span>
            </span>
            <span className="text-[10px] font-bold tracking-widest uppercase text-[#0ea5e9]">
              In Progress
            </span>
          </div>
          
          <h2 className="text-[20px] md:text-[22px] font-bold text-white mb-1 tracking-tight leading-tight">
            {title}
          </h2>
          <p className="text-[13px] text-[#88929b] mb-5 capitalize font-medium">
            {type.replace('_', ' ')} Phase
          </p>
          
          {fileContext && (
            <div className="w-full bg-[#0a0f13]/80 border border-white/5 rounded-[10px] p-3 mb-5 flex items-center justify-between shadow-inner">
              <span className="text-[12px] font-medium text-[#88929b]">Target Context</span>
              <code className="text-[#0ea5e9] bg-[#0ea5e9]/10 border border-[#0ea5e9]/20 px-2 py-0.5 rounded-[6px] font-mono text-[11px]">
                {fileContext}
              </code>
            </div>
          )}
          
          {/* The app's primary button look; the whole card is the click target */}
          <div className="relative w-full h-11 flex items-center justify-center gap-2 overflow-hidden rounded-full bg-[#0f1418] border border-[#2a3136] text-white text-[14px] font-bold tracking-wide transition-all duration-300 group-hover:border-[#0ea5e9] group-hover:shadow-[0_0_20px_rgba(14,165,233,0.3)]">
            <span className="absolute inset-0 flex justify-center [transform:skew(-12deg)_translateX(-100%)] group-hover:duration-700 group-hover:[transform:skew(-12deg)_translateX(100%)] pointer-events-none" aria-hidden="true">
              <span className="relative h-full w-12 bg-white/10" />
            </span>
            <span className="relative z-10">Enter Workspace</span>
            <ArrowRight size={16} className="relative z-10 text-[#0ea5e9] group-hover:text-[#38bdf8] group-hover:translate-x-1 transition-all" />
          </div>
        </GlowCard>
      </motion.div>
    );
  }

  // Completed or Locked
  const isCompleted = status === 'completed';
  const Icon = isCompleted ? Check : Lock;
  const dotColor = isCompleted ? "bg-[#0a0f13]/80 backdrop-blur-md border-2 border-[#0ea5e9] text-[#0ea5e9] shadow-[0_0_25px_rgba(14,165,233,0.3),inset_0_0_20px_rgba(14,165,233,0.2)]" : "bg-[#0f1418] text-[#3e4850] border-[2px] border-[#2a3136]";

  return (
    <div title={title} className={`relative flex flex-col justify-center items-center group w-[100px] md:w-[140px] py-4 md:py-8 ${isLeft ? 'mr-[140px] md:mr-[280px]' : 'ml-[140px] md:ml-[280px]'}`}>
      
      {/* Invisible anchor for SVG calculation */}
      <div className="snake-dot absolute top-1/2 left-1/2 -mt-2 -ml-2 w-4 h-4 opacity-0 pointer-events-none" />
      
      {/* The visible checkpoint circle */}
      <motion.div 
        onClick={isCompleted ? onClick : undefined}
        whileHover={isCompleted ? { scale: 1.15 } : {}}
        className={`w-20 h-20 md:w-24 md:h-24 rounded-full flex items-center justify-center z-20 transition-shadow duration-300 ${
          isCompleted ? "cursor-pointer hover:shadow-[0_0_40px_rgba(14,165,233,0.6),inset_0_0_30px_rgba(14,165,233,0.4)]" : "cursor-not-allowed"
        } ${dotColor}`}
      >
        <Icon size={isCompleted ? 36 : 28} strokeWidth={isCompleted ? 3 : 2.5} className={isCompleted ? "drop-shadow-[0_0_8px_rgba(14,165,233,0.8)]" : ""} />
      </motion.div>

      {/* Floating Title Tag */}
      <div className={`absolute top-1/2 -translate-y-1/2 w-[150px] md:w-[250px] transition-all duration-500 pointer-events-none ${
        isLeft ? 'right-full mr-3 md:mr-5 text-right group-hover:-translate-x-2' : 'left-full ml-3 md:ml-5 text-left group-hover:translate-x-2'
      }`}>
        <h3 className={`text-[15px] md:text-[18px] leading-snug font-bold tracking-tight line-clamp-3 break-words ${
          isCompleted ? 'text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.2)] group-hover:drop-shadow-[0_0_15px_rgba(255,255,255,0.4)] transition-all' : 'text-outline/70'
        }`}>
          {title}
        </h3>
        <span className={`text-[11px] md:text-[12px] font-bold tracking-widest uppercase mt-1 block ${
          isCompleted ? 'text-[#0ea5e9] drop-shadow-[0_0_8px_rgba(14,165,233,0.4)]' : 'text-outline/40'
        }`}>
          {type.replace('_', ' ')}
        </span>
      </div>
    </div>
  );
}
