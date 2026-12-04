import { useRef, useState, useEffect } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'framer-motion';
import { ArrowRight, Check, ChevronRight, Loader2 } from 'lucide-react';
import { EASE } from '../../lib/motion';

const THUMB = 44;
const PAD = 4;
const SPRING = { type: 'spring', stiffness: 500, damping: 38 };

// Slide to confirm. Same pill look as the app's primary buttons.
// onComplete may be async: if it returns false or throws, the slider goes back so you can try again.
export function SlideAction({ onComplete, disabled, label = 'Slide to create journey', doneLabel = 'Creating your journey...' }) {
  const [state, setState] = useState('idle'); // idle | dragging | done
  const trackRef = useRef(null);
  const [trackWidth, setTrackWidth] = useState(320);
  const x = useMotionValue(0);

  useEffect(() => {
    const measure = () => trackRef.current && setTrackWidth(trackRef.current.offsetWidth);
    const observer = new ResizeObserver(measure);
    if (trackRef.current) observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, []);

  const maxDrag = Math.max(0, trackWidth - THUMB - PAD * 2);
  const progress = useTransform(x, [0, maxDrag || 1], [0, 1]);
  const fillWidth = useTransform(x, (v) => v + THUMB + PAD);
  const labelOpacity = useTransform(progress, [0, 0.6], [1, 0]);
  const labelShift = useTransform(progress, [0, 0.6], [0, 24]);
  // the thumb fills with cyan as it travels
  const thumbFill = useTransform(progress, [0, 1], ['rgba(14,165,233,0)', 'rgba(14,165,233,1)']);
  const arrowColor = useTransform(progress, [0, 0.7], ['#0ea5e9', '#00344d']);

  const finish = async () => {
    setState('done');
    animate(x, maxDrag, SPRING);
    let ok;
    try {
      await new Promise((r) => setTimeout(r, 450)); // let the finish land before moving on
      ok = (await onComplete?.()) !== false;
    } catch {
      ok = false;
    }
    if (!ok) {
      setState('idle');
      animate(x, 0, SPRING);
    }
  };

  const handleDragEnd = () => {
    if (state === 'done') return;
    if (x.get() >= maxDrag * 0.85) {
      finish();
    } else {
      setState('idle');
      animate(x, 0, SPRING);
    }
  };

  const handleKey = (e) => {
    if (disabled || state === 'done') return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      finish();
    }
  };

  const done = state === 'done';

  return (
    <div
      ref={trackRef}
      className={`relative flex items-center h-[52px] w-full rounded-full overflow-hidden border transition-[border-color,box-shadow] duration-300 ${
        disabled
          ? 'bg-[#0f1418]/30 border-[#2a3136]/60 cursor-not-allowed'
          : done
            ? 'bg-[#0f1418] border-[#0ea5e9] shadow-[0_0_20px_rgba(14,165,233,0.3)]'
            : 'bg-[#0f1418] border-[#2a3136] hover:border-[#3e4850]'
      }`}
    >
      {/* Trail behind the thumb */}
      {!disabled && (
        <motion.div
          className="absolute left-0 top-0 bottom-0 rounded-full bg-gradient-to-r from-[#0ea5e9]/5 via-[#0ea5e9]/15 to-[#0ea5e9]/30"
          style={{ width: done ? '100%' : fillWidth }}
        />
      )}

      {/* Label */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 pl-12">
        {disabled ? (
          <span className="text-[14px] font-semibold tracking-wide text-[#5b6670]">Complete the form to continue</span>
        ) : done ? (
          <motion.span
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE.decelerate } }}
            className="flex items-center gap-2 text-[14px] font-bold tracking-wide text-[#0ea5e9]"
          >
            <Loader2 size={16} className="animate-spin" /> {doneLabel}
          </motion.span>
        ) : (
          <motion.span style={{ opacity: labelOpacity, x: labelShift }} className="relative flex items-center gap-2 overflow-hidden">
            <span className="text-[14px] font-bold tracking-wide text-[#c4ccd4]">{label}</span>
            <span className="flex text-[#0ea5e9]/70" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  animate={{ opacity: [0.2, 1, 0.2] }}
                  transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
                  className="-ml-1.5 first:ml-0"
                >
                  <ChevronRight size={15} />
                </motion.span>
              ))}
            </span>
            {/* the light sweep of the primary buttons, passing over the text now and then */}
            <motion.span
              className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/15 to-transparent skew-x-[-12deg]"
              initial={{ left: '-30%' }}
              animate={{ left: '130%' }}
              transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.8, ease: EASE.standard }}
              aria-hidden="true"
            />
          </motion.span>
        )}
      </div>

      {/* Thumb */}
      {disabled ? (
        <div className="absolute left-[4px] z-20 flex h-[44px] w-[44px] items-center justify-center rounded-full bg-[#13171a] border border-[#2a3136]">
          <ArrowRight className="text-[#3e4850] w-[18px] h-[18px]" />
        </div>
      ) : (
        <motion.div
          role="button"
          tabIndex={0}
          aria-label={label}
          onKeyDown={handleKey}
          drag={done ? false : 'x'}
          dragConstraints={{ left: 0, right: maxDrag }}
          dragElastic={0.04}
          dragMomentum={false}
          onDragStart={() => setState('dragging')}
          onDragEnd={handleDragEnd}
          style={{ x, backgroundColor: thumbFill }}
          whileHover={state === 'idle' ? { scale: 1.06 } : undefined}
          whileTap={{ scale: 0.96 }}
          className={`absolute left-[4px] z-20 flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[#0ea5e9] shadow-[0_0_15px_rgba(14,165,233,0.35)] outline-none focus-visible:ring-2 focus-visible:ring-[#0ea5e9]/60 ${
            done ? 'cursor-default' : state === 'dragging' ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {done ? (
            <motion.span initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0, transition: SPRING }}>
              <Check className="w-[18px] h-[18px] text-[#00344d]" strokeWidth={3} />
            </motion.span>
          ) : (
            <motion.span style={{ color: arrowColor }} className="flex">
              <ArrowRight className="w-[18px] h-[18px]" strokeWidth={2.5} />
            </motion.span>
          )}
        </motion.div>
      )}
    </div>
  );
}
