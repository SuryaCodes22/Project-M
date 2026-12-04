import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { EASE, DURATION } from '../../lib/motion';
import Button from './Button';

// A yes/no question in the app's style. Material dialog motion: fades in while growing slightly.
export default function ConfirmDialog({ open, title, message, confirmText = 'Confirm', danger = false, busy = false, onConfirm, onCancel }) {
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="dialog"
          className="fixed inset-0 z-[100] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.short, ease: EASE.standard } }}
          exit={{ opacity: 0, transition: { duration: DURATION.exit, ease: EASE.accelerate } }}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={busy ? undefined : onCancel} />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: DURATION.enter, ease: EASE.decelerate } }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: DURATION.exit, ease: EASE.accelerate } }}
            className="relative w-full max-w-[420px] bg-[#13171a] border border-[#2a3136] rounded-2xl p-6 shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
          >
            <h2 id="confirm-title" className="text-[17px] font-semibold text-white tracking-tight">{title}</h2>
            {message && <p className="text-[14px] text-[#88929b] leading-relaxed mt-2">{message}</p>}
            <div className="flex justify-end gap-3 mt-6">
              <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>Cancel</Button>
              <Button variant={danger ? 'danger' : 'primary'} size="sm" busy={busy} onClick={onConfirm}
                className={danger ? '!text-[#f87171] !border-[#f87171]/40' : ''}>
                {confirmText}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
