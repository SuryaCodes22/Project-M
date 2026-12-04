import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

// The app's buttons. One look everywhere:
//   primary   - the main action of a screen (pill, cyan icon, light sweep and glow on hover)
//   secondary - other actions (same pill, quiet: thin border, muted text)
//   danger    - destructive actions (quiet until hovered, then red)
const BASE = 'group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full border font-medium whitespace-nowrap select-none transition-all duration-300 outline-none focus-visible:ring-2 focus-visible:ring-[#0ea5e9]/60 disabled:opacity-50 disabled:cursor-not-allowed';

const VARIANTS = {
  primary: 'bg-[#0f1418] text-white border-[#2a3136] enabled:hover:border-[#0ea5e9] enabled:hover:shadow-[0_0_20px_rgba(14,165,233,0.3)] enabled:hover:scale-105 [&[href]]:hover:border-[#0ea5e9] [&[href]]:hover:shadow-[0_0_20px_rgba(14,165,233,0.3)] [&[href]]:hover:scale-105',
  secondary: 'bg-transparent text-[#88929b] border-[#2a3136] enabled:hover:text-white enabled:hover:border-[#3e4850] enabled:hover:bg-white/[0.03] [&[href]]:hover:text-white [&[href]]:hover:border-[#3e4850]',
  danger: 'bg-transparent text-[#88929b] border-[#2a3136] enabled:hover:text-[#f87171] enabled:hover:border-[#f87171]/50 enabled:hover:bg-[#f87171]/5',
};

const SIZES = {
  sm: 'h-9 px-4 text-[13px]',
  md: 'h-11 px-6 md:px-8 text-[14px] md:text-[15px]',
};

const ICON_COLOR = {
  primary: 'text-[#0ea5e9] group-hover:text-[#38bdf8]',
  secondary: '',
  danger: '',
};

export default function Button({
  variant = 'primary', size = 'md', icon: Icon, iconRight: IconRight, busy = false,
  to, children, className = '', type = 'button', disabled, ...props
}) {
  const classes = `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
  const iconSize = size === 'sm' ? 15 : 18;
  const content = (
    <>
      {variant === 'primary' && (
        // the light sweep from the original Start Journey button
        <span className="absolute inset-0 flex h-full w-full justify-center [transform:skew(-12deg)_translateX(-100%)] group-hover:duration-700 group-hover:[transform:skew(-12deg)_translateX(100%)] pointer-events-none" aria-hidden="true">
          <span className="relative h-full w-12 bg-white/10" />
        </span>
      )}
      {busy
        ? <Loader2 size={iconSize} className={`animate-spin relative z-10 ${ICON_COLOR[variant]}`} />
        : Icon && <Icon size={iconSize} className={`relative z-10 transition-colors ${ICON_COLOR[variant]}`} />}
      <span className={`relative z-10 ${variant === 'primary' ? 'font-bold tracking-wide' : 'font-semibold'}`}>{children}</span>
      {IconRight && <IconRight size={iconSize - 2} className="relative z-10 transition-transform group-hover:translate-x-0.5" />}
    </>
  );
  if (to) {
    return <Link to={to} className={classes} {...props}>{content}</Link>;
  }
  return (
    <button type={type} className={classes} disabled={disabled || busy} {...props}>
      {content}
    </button>
  );
}
