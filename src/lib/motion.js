// Motion rules for the whole app, after Material Design's transition patterns:
// - fade through: between top-level places that aren't related (sidebar destinations)
// - shared axis Z: going into something and coming back out (a project, a curriculum, a step)
// - side sheet: a panel that slides in from the edge and pushes the page
import { createContext, useContext, useState } from 'react';

export const EASE = {
  standard: [0.2, 0, 0, 1],
  decelerate: [0.05, 0.7, 0.1, 1], // things arriving
  accelerate: [0.3, 0, 0.8, 0.15], // things leaving
};

export const DURATION = { enter: 0.3, exit: 0.15, short: 0.2 };

// How deep a page is: 0 = outside the app, 1 = a sidebar destination, 2 = something opened from one
export function routeDepth(path) {
  if (path === '/' || path.startsWith('/auth')) return 0;
  if (/^\/(dashboard|discover|projects|analytics|settings)\/?$/.test(path)) return 1;
  return 2;
}

// The transition from one page to the next: { kind: 'fade' | 'axis', dir: 1 (in) | -1 (out) }
export function transitionBetween(from, to) {
  const a = routeDepth(from);
  const b = routeDepth(to);
  if (a === b && b === 1) return { kind: 'fade', dir: 1 };
  return { kind: 'axis', dir: b >= a ? 1 : -1 };
}

// Remembers the previous path to work out the transition (the React way: state set during render)
export function useRouteTransition(path) {
  const [prev, setPrev] = useState(path);
  const [transition, setTransition] = useState({ kind: 'fade', dir: 1 });
  if (prev !== path) {
    setPrev(path);
    setTransition(transitionBetween(prev, path));
  }
  return transition;
}

export const RouteTransitionContext = createContext({ kind: 'fade', dir: 1 });
export const useRouteTransitionContext = () => useContext(RouteTransitionContext);

// Variants: pass the transition as `custom` (on the element and on its AnimatePresence)
export const pageVariants = {
  initial: (t) => (t?.kind === 'axis'
    ? { opacity: 0, scale: t.dir > 0 ? 0.94 : 1.04 }
    : { opacity: 0, scale: 0.98 }),
  animate: (t) => ({
    opacity: 1,
    scale: 1,
    transition: {
      duration: DURATION.enter,
      ease: EASE.decelerate,
      delay: t?.kind === 'axis' ? 0 : 0.05, // fade through: a short gap between old and new
    },
  }),
  exit: (t) => (t?.kind === 'axis'
    ? { opacity: 0, scale: t.dir > 0 ? 1.04 : 0.94, transition: { duration: DURATION.exit, ease: EASE.accelerate } }
    : { opacity: 0, transition: { duration: DURATION.exit * 0.6, ease: EASE.accelerate } }),
};

// Shared axis Z for screens inside one page (the curriculum map and its steps): dir 1 = in, -1 = out
export const depthVariants = {
  initial: (dir) => ({ opacity: 0, scale: dir > 0 ? 0.96 : 1.03 }),
  animate: { opacity: 1, scale: 1, transition: { duration: DURATION.enter, ease: EASE.decelerate } },
  exit: (dir) => ({ opacity: 0, scale: dir > 0 ? 1.03 : 0.96, transition: { duration: DURATION.exit, ease: EASE.accelerate } }),
};
