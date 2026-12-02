import React, { useState } from 'react';
import { AlertTriangle, TerminalSquare, CheckCircle2 } from 'lucide-react';
import NodeLayout from '../layout/NodeLayout';

export default function FaultInjectionScreen({ onComplete, onBack }) {
  const [broken, setBroken] = useState(false);

  return (
    <NodeLayout
      onBack={onBack}
      subtitle="Step 6 • Diagnostics"
      subtitleClassName="text-error"
      title="Break the DB"
      description="You're about to learn what a database integrity error looks like. That knowledge is permanent. This is normal—red text is a diagnostic tool, not a catastrophe."
    >
      {!broken ? (
        <div className="animate-fade-in">
          <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">Instructions</h2>
          <p className="text-[16px] text-[#88929b] mb-4">
            Open <code className="bg-[#1b2024] border border-[#2a3136] rounded px-1.5 py-0.5 font-mono text-[13px] text-[#dee3e9]">src/cart/views.py</code> and change line 42 to:
          </p>
          <div className="bg-[#111518] border border-error/30 rounded-md p-4 font-mono text-[13px] text-error line-through decoration-error/50 mb-8">
            {`item = CartItem.objects.create(product=None)`}
          </div>

          <div className="border-l-2 border-error bg-error/5 p-5 mb-12 rounded-r-md">
            <h3 className="text-error font-semibold mb-3 flex items-center gap-2">
              <TerminalSquare size={18} />
              Expected Console Output
            </h3>
            <pre className="font-mono text-[13px] text-[#dee3e9] overflow-x-auto">
              {`django.db.utils.IntegrityError: NOT NULL constraint failed: cart_item.product_id`}
            </pre>
          </div>

          <div className="flex justify-end items-center pt-8 border-t border-[#2a3136]">
            <button 
              onClick={() => setBroken(true)}
              className="bg-error text-white font-semibold text-[14px] px-6 py-2.5 rounded hover:bg-error/80 transition-colors flex items-center gap-2 shadow-sm"
            >
              I've broken it
              <AlertTriangle size={16} />
            </button>
          </div>
        </div>
      ) : (
        <div className="animate-fade-up">
          <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">Recovery Task</h2>
          <p className="text-[16px] text-[#88929b] mb-8 leading-relaxed">
            Great! You should now see the <code className="bg-[#1b2024] border border-[#2a3136] rounded px-1.5 py-0.5 font-mono text-[13px] text-[#dee3e9]">IntegrityError</code> in your terminal. This happens when a required foreign key is missing. Revert the line to its original state to fix the error.
          </p>
          
          <div className="flex justify-end items-center pt-8 border-t border-[#2a3136]">
            <button 
              onClick={onComplete}
              className="bg-white text-black font-semibold text-[14px] px-6 py-2.5 rounded hover:bg-[#e2e8f0] transition-colors flex items-center gap-2 shadow-sm"
            >
              I Fixed It
              <CheckCircle2 size={16} />
            </button>
          </div>
        </div>
      )}
    </NodeLayout>
  );
}
