import React from 'react';
import { motion } from 'framer-motion';
import { Check, Lock, ArrowRight, Code, BookOpen, Wrench, AlertTriangle } from 'lucide-react';
import { GlowCard } from '../ui/GlowCard';

const getTypeIcon = (type, size = 16) => {
  switch (type) {
    case 'setup': return <Wrench size={size} />;
    case 'familiarization': return <BookOpen size={size} />;
    case 'coding': return <Code size={size} />;
    case 'resources': return <BookOpen size={size} />;
    case 'fault_injection': return <AlertTriangle size={size} />;
    default: return <Code size={size} />;
  }
};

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
        <div className="snake-dot absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 opacity-0 pointer-events-none" />
        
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
          
          <div className="relative flex items-center justify-center gap-2 text-white bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] border border-[#38bdf8]/50 w-full py-3 rounded-[12px] font-bold text-[14px] transition-all hover:shadow-[0_0_25px_rgba(14,165,233,0.5)] group-hover:scale-[1.02] overflow-hidden">
            <div className="absolute inset-0 bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity" />
            <span className="relative z-10 flex items-center gap-2 drop-shadow-md">
              Enter Workspace
              <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
            </span>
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
    <div className={`relative flex flex-col justify-center items-center group w-[100px] md:w-[140px] py-4 md:py-8 ${isLeft ? 'mr-[140px] md:mr-[280px]' : 'ml-[140px] md:ml-[280px]'}`}>
      
      {/* Invisible anchor for SVG calculation */}
      <div className="snake-dot absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 opacity-0 pointer-events-none" />
      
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
      <div className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap transition-all duration-500 pointer-events-none ${
        isLeft ? 'right-[115%] text-right pr-4 group-hover:-translate-x-2' : 'left-[115%] text-left pl-4 group-hover:translate-x-2'
      }`}>
        <h3 className={`text-[16px] md:text-[20px] font-bold tracking-tight ${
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
