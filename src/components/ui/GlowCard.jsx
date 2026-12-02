import React, { useEffect, useRef } from 'react';

const glowColorMap = {
  primary: { base: 205, spread: 50 },
  secondary: { base: 239, spread: 50 },
  tertiary: { base: 31, spread: 50 }
};

const sizeMap = {
  sm: 'w-[200px] h-[240px]',
  md: 'w-[280px] h-[320px]',
  lg: 'w-[360px] h-[400px]'
};

export const GlowCard = ({ 
  children, 
  className = '', 
  glowColor = 'primary',
  size = 'md',
  width,
  height,
  customSize = false,
  interactive = true,
  glass = true,
  ...props
}) => {
  const cardRef = useRef(null);
  const innerRef = useRef(null);

  const syncPointer = (e) => {
    if (cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      cardRef.current.style.setProperty('--x', x.toFixed(2));
      cardRef.current.style.setProperty('--xp', (e.clientX / window.innerWidth).toFixed(2));
      cardRef.current.style.setProperty('--y', y.toFixed(2));
      cardRef.current.style.setProperty('--yp', (e.clientY / window.innerHeight).toFixed(2));
    }
  };

  const handlePointerLeave = () => {
    if (cardRef.current) {
      // Move spotlight far away so it effectively disappears
      cardRef.current.style.setProperty('--x', '-1000');
      cardRef.current.style.setProperty('--y', '-1000');
    }
  };

  const { base, spread } = glowColorMap[glowColor] || glowColorMap.primary;

  const getSizeClasses = () => {
    if (customSize) return '';
    return sizeMap[size];
  };

  const getInlineStyles = () => {
    const baseStyles = {
      '--base': base,
      '--spread': spread,
      '--radius': '32',
      '--border': '1',
      '--backdrop': glass ? 'rgba(27, 32, 36, 0.5)' : '#0f1418',
      '--backup-border': 'var(--backdrop)',
      '--size': '300',
      '--outer': '1',
      '--border-size': 'calc(var(--border, 1) * 1px)',
      '--spotlight-size': 'calc(var(--size, 150) * 1px)',
      '--hue': 'calc(var(--base) + (var(--xp, 0) * var(--spread, 0)))',
      backgroundImage: `radial-gradient(
        var(--spotlight-size) var(--spotlight-size) at
        calc(var(--x, -1000) * 1px)
        calc(var(--y, -1000) * 1px),
        hsl(var(--hue, 210) calc(var(--saturation, 100) * 1%) calc(var(--lightness, 70) * 1%) / var(--bg-spot-opacity, 0.1)), transparent
      )`,
      backgroundColor: 'var(--backdrop, transparent)',
      backgroundSize: 'calc(100% + (2 * var(--border-size))) calc(100% + (2 * var(--border-size)))',
      backgroundPosition: '50% 50%',
      border: 'var(--border-size) solid var(--backup-border)',
      position: 'relative',
      touchAction: 'none',
    };

    if (width !== undefined) baseStyles.width = typeof width === 'number' ? `${width}px` : width;
    if (height !== undefined) baseStyles.height = typeof height === 'number' ? `${height}px` : height;

    return baseStyles;
  };

  return (
    <>
      <div
        ref={cardRef}
        data-glow
        style={getInlineStyles()}
        className={`
          transform-gpu
          ${getSizeClasses()}
          rounded-[32px] 
          relative 
          flex flex-col
          p-[24px] 
          ${glass ? 'backdrop-blur-md' : ''}
          ${interactive ? 'transition-all duration-300 hover:scale-[1.02] cursor-pointer' : ''}
          ${className}
        `}
        onPointerMove={syncPointer}
        onPointerLeave={handlePointerLeave}
        {...props}
      >
        <div ref={innerRef} data-glow></div>
        {children}
      </div>
    </>
  );
};
