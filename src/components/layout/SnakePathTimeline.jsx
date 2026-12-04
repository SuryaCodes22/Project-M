import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import NodeCard from './NodeCard';
import { motion } from 'framer-motion';

export default function SnakePathTimeline({ nodes, onNodeClick }) {
  const containerRef = useRef(null);
  const [dotPositions, setDotPositions] = useState([]);
  const activeNodeRef = useRef(null);

  // Where each dot sits inside the container, from layout offsets. Unlike getBoundingClientRect these
  // ignore CSS transforms, so the page's scale-in animation can't throw the path off the nodes.
  const calculatePositions = () => {
    const box = containerRef.current;
    if (!box) return;
    const positions = Array.from(box.querySelectorAll('.snake-dot')).map((dot) => {
      let x = dot.offsetWidth / 2;
      let y = dot.offsetHeight / 2;
      let el = dot;
      while (el && el !== box) {
        x += el.offsetLeft;
        y += el.offsetTop;
        el = el.offsetParent;
      }
      return { x, y };
    });
    setDotPositions(positions);
  };

  useLayoutEffect(() => {
    // Calculate immediately before paint to avoid mid-animation layout thrashing
    calculatePositions();
    
    // Setup debounced observer for ongoing layout changes
    let rafId;
    const debouncedCalculate = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(calculatePositions);
    };
    
    const observer = new ResizeObserver(debouncedCalculate);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener('resize', debouncedCalculate);
    document.fonts?.ready.then(debouncedCalculate); // titles reflow once the web font arrives
    
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', debouncedCalculate);
      observer.disconnect();
    };
  }, [nodes]);

  // Custom "Soft-Close Drawer" easing function (EaseOutQuint)
  const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);

  const scrollToActiveNode = () => {
    if (!activeNodeRef.current) return;
    
    const scrollContainer = document.getElementById('timeline-scroll-container');
    if (!scrollContainer) return;

    // Calculate center target
    const containerRect = scrollContainer.getBoundingClientRect();
    const nodeRect = activeNodeRef.current.getBoundingClientRect();
    const scrollTop = scrollContainer.scrollTop;
    
    // target = current scroll + distance to node from top of container - half container height + half node height
    const targetScroll = scrollTop + (nodeRect.top - containerRect.top) - (containerRect.height / 2) + (nodeRect.height / 2);
    
    // Animation config
    const duration = 1400; // 1.4 seconds for that luxurious long decay
    const startTime = performance.now();
    const startScroll = scrollTop;
    const distance = targetScroll - startScroll;

    let rafId;
    let isUserScrolling = false;

    const handleUserInteraction = () => {
      isUserScrolling = true;
      cancelAnimationFrame(rafId);
      scrollContainer.removeEventListener('wheel', handleUserInteraction);
      scrollContainer.removeEventListener('touchstart', handleUserInteraction);
    };

    scrollContainer.addEventListener('wheel', handleUserInteraction, { passive: true });
    scrollContainer.addEventListener('touchstart', handleUserInteraction, { passive: true });

    const animateScroll = (currentTime) => {
      if (isUserScrolling) return;
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      scrollContainer.scrollTop = startScroll + (distance * easeOutQuint(progress));
      
      if (progress < 1) {
        rafId = requestAnimationFrame(animateScroll);
      } else {
        scrollContainer.removeEventListener('wheel', handleUserInteraction);
        scrollContainer.removeEventListener('touchstart', handleUserInteraction);
      }
    };
    
    rafId = requestAnimationFrame(animateScroll);
  };

  useEffect(() => {
    if (activeNodeRef.current) {
      // Small delay to ensure the layout has fully settled before calculating rects
      setTimeout(scrollToActiveNode, 150);
    }
  }, [nodes]);

  return (
    <main id="timeline-scroll-container" className="flex-1 w-full bg-[#0a0f13] relative overflow-y-auto overflow-x-hidden">
      
      {/* Background ambient glows - original static subtle gradients */}
      <div 
        className="fixed top-0 left-1/4 w-[800px] h-[800px] rounded-full pointer-events-none z-0" 
        style={{ background: 'radial-gradient(circle, rgba(14,165,233,0.07) 0%, rgba(14,165,233,0) 70%)' }}
      />
      <div 
        className="fixed bottom-0 right-1/4 w-[600px] h-[600px] rounded-full pointer-events-none z-0" 
        style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.05) 0%, rgba(56,189,248,0) 70%)' }}
      />

      {/* The scrolling content container */}
      <div className="relative z-10 w-full max-w-5xl mx-auto px-6 py-24 md:py-32 flex flex-col items-center gap-10 md:gap-16" ref={containerRef}>
        
        {/* Dynamic SVG Snake Path Container */}
        <motion.svg 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.35, ease: "easeOut" }}
          className="absolute top-0 left-0 w-full h-full pointer-events-none z-0"
        >
          <defs>
            <linearGradient id="laserGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.4" />
              <stop offset="50%" stopColor="#0ea5e9" stopOpacity="1" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.1" />
            </linearGradient>
          </defs>

          {dotPositions.length > 0 && dotPositions.slice(0, -1).map((curr, i) => {
            const next = dotPositions[i + 1];
            // Extrapolate control points for a smooth, dramatic S-curve between checkpoints
            const cpY1 = curr.y + (next.y - curr.y) * 0.4;
            const cpY2 = curr.y + (next.y - curr.y) * 0.6;
            
            const isCompleted = nodes[i]?.status === 'completed';
            const isNextActiveOrCompleted = nodes[i+1]?.status === 'completed' || nodes[i+1]?.status === 'active';
            const isActivePath = isCompleted && isNextActiveOrCompleted;

            return (
              <g key={i}>
                {isActivePath && (
                  <motion.path 
                    d={`M ${curr.x} ${curr.y} C ${curr.x} ${cpY1}, ${next.x} ${cpY2}, ${next.x} ${next.y}`}
                    fill="none" 
                    stroke="url(#laserGradient)" 
                    strokeWidth="8" 
                    strokeLinecap="round"
                    className="opacity-40 blur-[4px]"
                  />
                )}
                <motion.path 
                  d={`M ${curr.x} ${curr.y} C ${curr.x} ${cpY1}, ${next.x} ${cpY2}, ${next.x} ${next.y}`}
                  fill="none" 
                  stroke={isActivePath ? "#0ea5e9" : "#2a3136"} 
                  strokeWidth="4" 
                  strokeDasharray="8 12"
                  strokeLinecap="round"
                  className={isActivePath ? "animate-flow opacity-100 transition-opacity duration-1000" : "opacity-60 transition-opacity duration-1000"}
                />
              </g>
            );
          })}
        </motion.svg>
        
        {nodes.map((node, index) => {
          return (
            <div key={node.id} className="w-full flex justify-center z-10 relative" ref={node.status === 'active' ? activeNodeRef : null}>
              <NodeCard 
                node={node} 
                index={index} 
                onClick={() => node.status !== 'locked' && onNodeClick(node)} 
              />
            </div>
          );
        })}
      </div>
    </main>
  );
}
