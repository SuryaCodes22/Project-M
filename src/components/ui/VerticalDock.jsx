'use client';

import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { Children, cloneElement, useRef, createContext, useContext } from 'react';
import clsx from 'clsx';

const DockContext = createContext(null);

export function VerticalDock({
  children,
  className = '',
  spring = { mass: 0.1, stiffness: 200, damping: 15 },
  magnification = 64, // Height when fully magnified
  distance = 120, // Pixel distance to trigger magnification
  baseItemSize = 40, // Base height of the item (h-10 = 40px)
}) {
  const mouseY = useMotionValue(Infinity);

  return (
    <DockContext.Provider value={{ mouseY, spring, magnification, distance, baseItemSize }}>
      <motion.div
        onMouseMove={({ clientY }) => mouseY.set(clientY)}
        onMouseLeave={() => mouseY.set(Infinity)}
        className={clsx("flex flex-col gap-1 w-full relative", className)}
        role="toolbar"
        aria-label="Vertical navigation dock"
      >
        {children}
      </motion.div>
    </DockContext.Provider>
  );
}

export function VerticalDockItem({ 
  children, 
  className = ''
}) {
  const context = useContext(DockContext);
  if (!context) throw new Error("VerticalDockItem must be used within a VerticalDock");
  
  const { mouseY, spring, distance, magnification, baseItemSize } = context;
  const ref = useRef(null);

  const mouseDistance = useTransform(mouseY, val => {
    const rect = ref.current?.getBoundingClientRect() ?? {
      y: 0,
      height: baseItemSize
    };
    // Calculate distance from the center of the item
    return val - rect.y - baseItemSize / 2;
  });

  // Scale the height of the item wrapper based on distance
  const targetSize = useTransform(
    mouseDistance, 
    [-distance, 0, distance], 
    [baseItemSize, magnification, baseItemSize]
  );
  
  const size = useSpring(targetSize, spring);

  return (
    <motion.div
      ref={ref}
      style={{ height: size }}
      className={clsx("w-full relative flex-shrink-0", className)}
    >
      {/* Pass motion values down to children so they can scale their internals */}
      {Children.map(children, child => 
        cloneElement(child, { size, baseItemSize, magnification })
      )}
    </motion.div>
  );
}
