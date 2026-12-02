import React, { useState, useEffect } from 'react';
import { Copy, Check, Terminal } from 'lucide-react';
import NodeLayout from '../layout/NodeLayout';

export default function SetupScreen({ onComplete, onBack }) {
  const [os, setOs] = useState('mac');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const platform = navigator.platform.toLowerCase();
    if (platform.includes('win')) setOs('windows');
    else if (platform.includes('mac')) setOs('mac');
    else setOs('linux');
  }, []);

  const commands = {
    windows: `python -m venv venv\nvenv\\Scripts\\activate\npip install -r requirements.txt`,
    mac: `python3 -m venv venv\nsource venv/bin/activate\npip install -r requirements.txt`,
    linux: `python3 -m venv venv\nsource venv/bin/activate\npip install -r requirements.txt`
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(commands[os]);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <NodeLayout
      onBack={onBack}
      subtitle="Step 1 • Initialization"
      title="Environment Setup"
      description="Before diving into the code, we need to establish the local development environment. These commands will pull the necessary dependencies and isolate your workspace."
      onComplete={onComplete}
      completeText="Mark Complete & Continue"
      completeIcon={Check}
    >
      <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">System Dependencies</h2>
      <p className="text-[16px] text-[#88929b] mb-6">
        Ensure you have Python 3.10+ and pip installed. We highly recommend using a virtual environment to prevent global package conflicts.
      </p>

      {/* Code Block Container (Rigid) */}
      <div className="bg-[#111518] border border-[#2a3136] rounded-md overflow-hidden font-mono text-sm shadow-sm mb-6">
        <div className="flex items-center justify-between px-4 py-2 bg-[#1b2024] border-b border-[#2a3136]">
          <div className="flex gap-2">
            {['windows', 'mac', 'linux'].map(sys => (
              <button 
                key={sys}
                onClick={() => setOs(sys)}
                className={`px-3 py-1 rounded text-[12px] font-medium transition-colors ${os === sys ? 'bg-[#2a3136] text-white' : 'text-[#88929b] hover:text-[#dee3e9]'}`}
              >
                {sys.charAt(0).toUpperCase() + sys.slice(1)}
              </button>
            ))}
          </div>
          <button 
            onClick={handleCopy}
            className="text-[#88929b] hover:text-white transition-colors p-1"
          >
            {copied ? <Check size={16} className="text-[#0ea5e9]" /> : <Copy size={16} />}
          </button>
        </div>
        <div className="p-4 overflow-x-auto text-[#dee3e9] leading-relaxed">
          <pre className="whitespace-pre-wrap">{commands[os]}</pre>
        </div>
      </div>
      
      {/* Verification / Alert Box (Rigid) */}
      <div className="border-l-2 border-[#0ea5e9] bg-[#0ea5e9]/5 p-5 rounded-r-md">
        <h3 className="text-[#0ea5e9] font-semibold mb-2 flex items-center gap-2">
          <Terminal size={18} />
          Verification
        </h3>
        <p className="text-[#88929b] text-[15px]">
          If the installation is successful, running <code className="bg-[#1b2024] border border-[#2a3136] rounded px-1.5 py-0.5 text-[#dee3e9]">python manage.py runserver</code> should start the server without any module-not-found exceptions.
        </p>
      </div>
    </NodeLayout>
  );
}
