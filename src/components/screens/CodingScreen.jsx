import React from 'react';
import { Code2, FileCode, CheckCircle } from 'lucide-react';
import NodeLayout from '../layout/NodeLayout';

export default function CodingScreen({ node, onComplete, onBack }) {
  const codeStub = `def calculate_cart_total(items: list[CartItem], discount_code: str | None) -> Decimal:
    """
    Calculate the total price for all items in the cart.
    Apply discount_code if provided and valid.
    Returns the final total as a Decimal.
    """
    # YOUR IMPLEMENTATION HERE
    pass`;

  return (
    <NodeLayout
      onBack={onBack}
      subtitle="Step 3 • Implementation"
      title={node.title}
      description="Open the file in your local editor. The function has been hollowed out. Re-implement the logic to satisfy the contract defined in the docstring."
      onComplete={onComplete}
      completeText="Verify & Complete"
      completeIcon={CheckCircle}
    >
      {/* Doc Content section */}
      <div className="mb-10">
        <div className="flex items-center gap-2 mb-4 bg-[#111518] border border-[#2a3136] w-fit px-3 py-1.5 rounded-md shadow-sm">
          <FileCode size={16} className="text-[#88929b]" />
          <span className="font-mono text-[13px] text-[#dee3e9]">{node.fileContext || 'src/cart/utils.py'}</span>
        </div>

        {/* Code Block Container (Rigid) */}
        <div className="bg-[#111518] border border-[#2a3136] rounded-md overflow-hidden font-mono text-sm shadow-sm mb-10">
          <div className="flex items-center justify-between px-4 py-2 bg-[#1b2024] border-b border-[#2a3136]">
            <span className="text-[#88929b] text-[12px] font-medium">Starter Code</span>
            <CheckCircle size={16} className="text-[#88929b] hover:text-white cursor-pointer transition-colors opacity-0" />
          </div>
          <div className="p-4 overflow-x-auto text-[#dee3e9] leading-relaxed">
            <pre className="whitespace-pre-wrap">{codeStub}</pre>
          </div>
        </div>

        <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">Acceptance Criteria</h2>
        <div className="border border-[#2a3136] rounded-md overflow-hidden bg-[#0a0f13]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#1b2024] border-b border-[#2a3136]">
                <th className="px-4 py-3 font-semibold text-[#dee3e9] text-[14px]">Status</th>
                <th className="px-4 py-3 font-semibold text-[#dee3e9] text-[14px]">Requirement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a3136]">
              {["Calculates correct sum of all item prices", "Applies 10% discount if code is 'WELCOME10'", "Returns 0 if cart is empty"].map((criteria, i) => (
                <tr key={i} className="hover:bg-[#111518] transition-colors">
                  <td className="px-4 py-3 w-12 text-center"><CheckCircle size={18} className="text-[#3e4850] inline-block" /></td>
                  <td className="px-4 py-3 text-[15px] text-[#88929b]">{criteria}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </NodeLayout>
  );
}
