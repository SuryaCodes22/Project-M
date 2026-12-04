import { motion } from 'framer-motion';
import { pageVariants, useRouteTransitionContext } from '../../lib/motion';

// Wraps a page so it enters and leaves with the app's page transition (see lib/motion.js)
export default function PageTransition({ children, className = 'w-full' }) {
  const transition = useRouteTransitionContext();
  return (
    <motion.div
      custom={transition}
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
      style={{ transformOrigin: '50% 40%' }}
    >
      {children}
    </motion.div>
  );
}
