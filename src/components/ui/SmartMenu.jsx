import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';

export function SmartMenu({ trigger, children, menuWidth = 180 }) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, origin: 'top right' });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const calculatePosition = (directDomUpdate = false) => {
    if (!triggerRef.current) return;
    
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    
    // We assume a max menu height of around 100px for simple menus
    const estimatedMenuHeight = 100;
    
    // Vertical positioning: Default to BELOW the trigger
    let top = rect.bottom + 8;
    let originY = 'top';
    
    // If not enough space below, place ABOVE
    if (top + estimatedMenuHeight > viewportHeight - 16) {
      top = rect.top - estimatedMenuHeight - 8;
      originY = 'bottom';
    }

    // Horizontal positioning: Default to expand RIGHTWARDS (away from card text)
    let left = rect.left;
    let originX = 'left';
    
    // If expanding right pushes it off the right screen edge, flip to expand LEFTWARDS
    if (left + menuWidth > viewportWidth - 16) {
      left = rect.right - menuWidth;
      originX = 'right';
    }

    const newOrigin = `${originY} ${originX}`;

    if (directDomUpdate && menuRef.current) {
      menuRef.current.style.top = `${top}px`;
      menuRef.current.style.left = `${left}px`;
      menuRef.current.style.transformOrigin = newOrigin;
    } else {
      setCoords(prev => {
        // Only update state if the coordinates actually changed to avoid render thrashing
        if (prev.top !== top || prev.left !== left || prev.origin !== newOrigin) {
          return { top, left, origin: newOrigin };
        }
        return prev;
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      calculatePosition(false);
      
      // Continuously track position to stay attached during CSS transitions (like sidebar expanding)
      let animationFrameId;
      const trackPosition = () => {
        calculatePosition(true); // Direct DOM update = zero React render lag
        animationFrameId = requestAnimationFrame(trackPosition);
      };
      
      trackPosition();
      
      // Update position on scroll or resize as a fallback
      const handleScrollOrResize = () => {
        calculatePosition(true);
      };
      
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('resize', handleScrollOrResize);
      
      return () => {
        cancelAnimationFrame(animationFrameId);
        window.removeEventListener('scroll', handleScrollOrResize, true);
        window.removeEventListener('resize', handleScrollOrResize);
      };
    }
  }, [isOpen, menuWidth]);

  // Handle click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        isOpen && 
        triggerRef.current && 
        !triggerRef.current.contains(e.target) &&
        menuRef.current &&
        !menuRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };
    
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  return (
    <>
      <div 
        ref={triggerRef} 
        onClick={(e) => {
          e.stopPropagation();
          if (!isOpen) {
            calculatePosition(false);
          }
          setIsOpen(!isOpen);
        }} 
        className="inline-block"
      >
        {trigger}
      </div>
      
      {isOpen && createPortal(
        <div 
          ref={menuRef}
          style={{ 
            position: 'fixed', 
            top: coords.top, 
            left: coords.left, 
            width: menuWidth,
            zIndex: 9999,
            transformOrigin: coords.origin,
            transition: 'none'
          }}
          className="bg-surface-container border border-outline-variant/30 rounded-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          onClick={() => setIsOpen(false)} // close on action click
        >
          {children}
        </div>,
        document.body
      )}
    </>
  );
}
