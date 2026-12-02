import React, { useRef, useState, useEffect } from 'react';
import { motion, useMotionValue, useTransform, animate, AnimatePresence } from 'framer-motion';
import { ArrowRight, Loader2 } from 'lucide-react';

export function SlideAction({ onComplete, disabled }) {
  const [completed, setCompleted] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const trackRef = useRef(null);
  const [trackWidth, setTrackWidth] = useState(300);

  useEffect(() => {
    if (trackRef.current) {
      setTrackWidth(trackRef.current.offsetWidth);
    }
    
    const handleResize = () => {
      if (trackRef.current) setTrackWidth(trackRef.current.offsetWidth);
    };
    
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const thumbWidth = 56; 
  const padding = 4;
  const maxDrag = Math.max(0, trackWidth - thumbWidth - (padding * 2));

  const x = useMotionValue(0);
  
  const fillWidth = useTransform(x, (val) => val + (thumbWidth / 2));
  const textOpacity = useTransform(x, [0, maxDrag * 0.7], [1, 0]);

  const handleDragEnd = () => {
    setIsDragging(false);
    if (completed) return;

    if (x.get() >= maxDrag * 0.85) {
      setCompleted(true);
      animate(x, maxDrag, { type: "spring", stiffness: 400, damping: 40 });
      setTimeout(() => {
        if (onComplete) onComplete();
      }, 1200);
    } else {
      animate(x, 0, { type: "spring", stiffness: 400, damping: 40 });
    }
  };

  return (
    <div 
      ref={trackRef}
      className={`relative flex items-center h-[52px] w-full rounded-[16px] overflow-hidden transition-colors duration-300 ${
        disabled 
          ? 'bg-[#0f1418]/20 backdrop-blur-sm border border-[#3e4850]/30 cursor-not-allowed opacity-70' 
          : 'bg-[#0f1418]/40 backdrop-blur-md border border-[#3e4850]/50 hover:border-[#3e4850]/80 shadow-inner'
      }`}
    >
      {/* Glassmorphic Glowing Trail */}
      {!disabled && (
        <motion.div 
          className="absolute left-[4px] top-[4px] bottom-[4px] bg-gradient-to-r from-transparent via-[#0ea5e9]/10 to-[#0ea5e9]/30 rounded-l-[12px] z-0"
          style={completed ? { width: 'calc(100% - 8px)', borderRadius: '12px' } : { width: fillWidth }}
        />
      )}

      {/* Track Text */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
        <motion.div 
          style={{ opacity: completed ? 1 : textOpacity }}
          className={`flex items-center gap-3 font-semibold text-[15px] tracking-wide transition-colors duration-500 ${
            disabled ? 'text-on-surface-variant/50' : 
            completed ? 'text-[#0ea5e9] drop-shadow-[0_0_10px_rgba(14,165,233,0.8)]' : 
            'text-[#88929b]'
          }`}
        >
          {disabled ? (
            "Complete form to continue"
          ) : completed ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Building Curriculum...
            </>
          ) : (
            "Slide to Create Journey"
          )}
        </motion.div>
      </div>

      {/* Draggable Thumb */}
      <AnimatePresence>
        {!disabled && (
          <motion.div
            key="thumb"
            drag={completed ? false : "x"}
            dragConstraints={{ left: 0, right: maxDrag }}
            dragElastic={0.05}
            dragMomentum={false}
            onDragStart={() => setIsDragging(true)}
            onDragEnd={handleDragEnd}
            style={{ x }}
            animate={{ opacity: completed ? 0 : 1, scale: completed ? 0.9 : (isDragging ? 1.05 : 1) }}
            whileHover={!completed && !isDragging ? { scale: 1.05 } : {}}
            transition={{ duration: 0.2 }}
            className={`absolute left-[4px] z-20 flex h-[44px] w-[56px] items-center justify-center rounded-[12px] transition-colors duration-300 ${
              isDragging ? 'cursor-grabbing bg-[#0ea5e9]' : 'cursor-grab bg-[#0ea5e9]'
            } shadow-[0_0_15px_rgba(14,165,233,0.5)]`}
          >
            <ArrowRight className="text-white w-5 h-5" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Disabled Thumb Placeholder */}
      {disabled && (
        <div className="absolute left-[4px] z-20 flex h-[44px] w-[56px] items-center justify-center rounded-[12px] bg-[#2a3136] border border-[#3e4850]/50">
          <ArrowRight className="text-white/20 w-5 h-5" />
        </div>
      )}
    </div>
  );
}
