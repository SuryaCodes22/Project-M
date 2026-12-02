import React, { useEffect, useState } from 'react';
import { motion, useMotionValue } from 'framer-motion';

export const InfiniteCarousel = ({ items, renderItem, itemWidth }) => {
  const x = useMotionValue(0);
  const [isReady, setIsReady] = useState(false);
  
  const gap = 12; // Tailwind gap-3 is 12px
  const singleSetWidth = items.length * (itemWidth + gap);

  useEffect(() => {
    // Start at -singleSetWidth to be right in the middle
    x.set(-singleSetWidth);
    setIsReady(true);

    const unsubscribe = x.on('change', (latestX) => {
      // Loop seamlessly without breaking momentum
      if (latestX <= -singleSetWidth * 2) {
        x.set(latestX + singleSetWidth);
      } else if (latestX >= 0) {
        x.set(latestX - singleSetWidth);
      }
    });

    return () => unsubscribe();
  }, [singleSetWidth, x]);

  // Render 4 sets: enough padding on left and right to never see the edge during a single frame jump
  const renderArray = [...items, ...items, ...items, ...items];

  return (
    <div className="w-full overflow-hidden flex items-center cursor-grab active:cursor-grabbing pb-8 pt-8 px-2 -mx-2 -my-8"
         style={{ 
           maskImage: 'linear-gradient(to right, transparent, black 40px, black calc(100% - 40px), transparent)',
           WebkitMaskImage: 'linear-gradient(to right, transparent, black 40px, black calc(100% - 40px), transparent)'
         }}
    >
      <motion.div
        drag="x"
        style={{ x, opacity: isReady ? 1 : 0 }}
        dragConstraints={{ left: -singleSetWidth * 3, right: singleSetWidth }} 
        className="flex gap-3 w-max"
      >
        {renderArray.map((item, index) => (
          <div key={`${item.id}-${index}`} className="shrink-0 flex items-center justify-center">
            {renderItem(item)}
          </div>
        ))}
      </motion.div>
    </div>
  );
};
