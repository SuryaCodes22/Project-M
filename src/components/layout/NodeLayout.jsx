import { ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';
import { EASE } from '../../lib/motion';
import Button from '../ui/Button';

export default function NodeLayout({
  onBack,
  subtitle,
  title,
  description,
  tocItems = [],
  activeSection,
  onSectionClick,
  children,
  onComplete,
  completeText = "Mark Complete & Continue",
  completeIcon: CompleteIcon,
  subtitleClassName = "text-[#0ea5e9]"
}) {
  const current = tocItems.some((t) => t.id === activeSection) ? activeSection : tocItems[0]?.id;
  return (
    // Sized by the space it has (the guide panel can take part of the screen), not by the window
    <div className="@container w-full">
    <div className="w-full max-w-[1200px] mx-auto py-12 px-6 flex flex-col @5xl:flex-row gap-10 @5xl:gap-12 font-body-md animate-fade-in text-left">

      {/* Left Sidebar (TOC & Navigation) */}
      <div className="w-full @5xl:w-56 flex-shrink-0">
        <div className="@5xl:sticky top-12 flex flex-col gap-10">
          {onBack && (
            <button
              onClick={onBack}
              className="text-[#88929b] hover:text-white font-medium text-[13px] transition-colors flex items-center gap-2 w-fit group"
            >
              <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
              Back to curriculum
            </button>
          )}

          {tocItems && tocItems.length > 0 && (
            <nav aria-label="On this page" className="hidden @5xl:block">
              <div className="text-[#0ea5e9] font-mono text-[11px] uppercase tracking-wider font-bold mb-4">
                On this page
              </div>
              <ul className="relative">
                {/* the rail, with the highlight sliding along it */}
                <span className="absolute left-0 top-0 bottom-0 w-px bg-[#2a3136]" aria-hidden="true" />
                {tocItems.map((item) => {
                  const active = current === item.id;
                  return (
                    <li key={item.id} className="relative">
                      {active && (
                        <motion.span
                          layoutId="toc-indicator"
                          transition={{ duration: 0.25, ease: EASE.standard }}
                          className="absolute left-0 top-1 bottom-1 w-[2px] -translate-x-[0.5px] rounded-full bg-[#0ea5e9] shadow-[0_0_8px_rgba(14,165,233,0.6)]"
                          aria-hidden="true"
                        />
                      )}
                      <button
                        onClick={() => onSectionClick && onSectionClick(item.id)}
                        aria-current={active ? 'location' : undefined}
                        className={`block w-full text-left pl-4 py-1.5 text-[14px] leading-snug font-medium transition-colors duration-200 ${
                          active ? 'text-white' : 'text-[#6b7c8a] hover:text-[#dee3e9]'
                        }`}
                      >
                        {item.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0 w-full max-w-[800px]">
        {/* Header */}
        <div className="mb-10">
          {subtitle && (
            <div className={`${subtitleClassName} font-mono text-[13px] uppercase tracking-wider font-semibold mb-3`}>
              {subtitle}
            </div>
          )}
          <h1 className="text-[40px] font-bold text-white tracking-tight leading-tight mb-4">
            {title}
          </h1>
          {description && (
            <p className="text-[18px] text-[#88929b] leading-relaxed">
              {description}
            </p>
          )}
        </div>

        {/* Optional divider if there is content */}
        {children && <hr className="border-[#2a3136] mb-10" />}

        {/* Content */}
        {children && (
          <div className="mb-12">
            {children}
          </div>
        )}

        {/* Footer Action */}
        {onComplete && (
          <div className="flex justify-end items-center pt-8 border-t border-[#2a3136]">
            <Button icon={CompleteIcon} onClick={onComplete}>
              {completeText}
            </Button>
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
