import React from 'react';
import { ArrowLeft } from 'lucide-react';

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
  return (
    <div className="w-full max-w-[1200px] mx-auto py-12 px-6 flex flex-col lg:flex-row gap-12 font-body-md animate-fade-in text-left">
      
      {/* Left Sidebar (TOC & Navigation) */}
      <div className="w-full lg:w-56 flex-shrink-0">
        <div className="sticky top-12 flex flex-col gap-10">
          {onBack && (
            <button 
              onClick={onBack}
              className="text-[#88929b] hover:text-white font-medium text-[13px] transition-colors flex items-center w-fit group relative pl-[18px]"
            >
              <div className="absolute left-[-6px]">
                <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
              </div>
              Back to curriculum
            </button>
          )}

          {tocItems && tocItems.length > 0 && (
            <div>
              <div className="text-[#0ea5e9] font-mono text-[11px] uppercase tracking-wider font-bold mb-4 pl-[18px]">
                On this page
              </div>
              <ul className="space-y-3 text-[14px] text-[#88929b] font-medium border-l-2 border-[#2a3136] pl-[16px]">
                {tocItems.map((item) => (
                  <li 
                    key={item.id}
                    onClick={() => onSectionClick && onSectionClick(item.id)}
                    className={`cursor-pointer transition-colors ${
                      activeSection === item.id 
                        ? 'text-white border-l-2 border-[#0ea5e9] -ml-[18px] pl-[16px]' 
                        : 'hover:text-[#dee3e9]'
                    }`}
                  >
                    {item.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      
      {/* Main Content */}
      <div className="flex-1 w-full max-w-[800px]">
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
            <button 
              onClick={onComplete}
              className="bg-white text-black font-semibold text-[14px] px-6 py-2.5 rounded hover:bg-[#e2e8f0] transition-colors flex items-center gap-2 shadow-sm"
            >
              {completeText}
              {CompleteIcon && <CompleteIcon size={16} />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
