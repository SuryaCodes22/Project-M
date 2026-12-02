import React, { useState } from 'react';
import { Bot, X, MessageSquare, Send } from 'lucide-react';
import clsx from 'clsx';

export default function AIAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: 'assistant', text: 'I am your Socratic guide. What have you tried so far?' }
  ]);
  const [input, setInput] = useState('');

  const handleSend = (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    
    setMessages(prev => [...prev, { role: 'user', text: input }]);
    setInput('');
    
    // Simulate AI response
    setTimeout(() => {
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        text: 'That is an interesting approach. Have you considered how this might affect the database query performance? Look at the resources section on Django ORM.'
      }]);
    }, 1000);
  };

  if (!isOpen) {
    return (
      <button 
        onClick={() => setIsOpen(true)}
        className="fixed bottom-8 left-8 w-14 h-14 bg-[#0ea5e9] text-[#00344d] rounded-full shadow-[0_0_20px_rgba(14,165,233,0.4)] flex items-center justify-center hover:scale-110 transition-transform z-50 animate-pulse-glow"
      >
        <Bot size={28} />
      </button>
    );
  }

  return (
    <div className="fixed top-0 left-0 w-[380px] h-screen bg-[#1b2024] border-r border-[#0ea5e9]/50 shadow-2xl flex flex-col z-50 overflow-hidden animate-fade-up">
      {/* Header */}
      <div className="h-16 bg-[#1b2024] border-b border-outline-variant px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-[#0ea5e9]/20 flex items-center justify-center text-[#0ea5e9]">
            <Bot size={18} />
          </div>
          <span className="font-body-lg text-body-lg text-on-surface font-medium">Guide</span>
        </div>
        <button onClick={() => setIsOpen(false)} className="text-on-surface-variant hover:text-on-surface transition-colors">
          <X size={20} />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, idx) => (
          <div key={idx} className={clsx("flex", msg.role === 'user' ? "justify-end" : "justify-start")}>
            <div className={clsx(
              "max-w-[80%] rounded-2xl px-4 py-3 font-body-md text-body-md shadow-sm",
              msg.role === 'user' 
                ? "bg-[#0ea5e9] text-[#00344d] rounded-br-sm" 
                : "bg-[#30353a] text-on-surface rounded-bl-sm"
            )}>
              {msg.text}
            </div>
          </div>
        ))}
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="p-4 border-t border-outline-variant bg-[#0f1418]">
        <div className="relative flex items-center">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question..."
            className="w-full bg-[#1b2024] border border-outline-variant rounded-full pl-4 pr-12 py-3 font-body-md text-on-surface focus:outline-none focus:border-[#0ea5e9] transition-colors"
          />
          <button 
            type="submit"
            className="absolute right-2 w-8 h-8 rounded-full bg-[#0ea5e9]/10 text-[#0ea5e9] flex items-center justify-center hover:bg-[#0ea5e9] hover:text-[#00344d] transition-colors"
          >
            <Send size={16} />
          </button>
        </div>
      </form>
    </div>
  );
}
