import React, { useState } from 'react';
import { Target, CheckCircle2, Circle } from 'lucide-react';
import clsx from 'clsx';
import NodeLayout from '../layout/NodeLayout';

export default function QuestScreen({ onComplete, onBack }) {
  const [tasks, setTasks] = useState([
    { id: 1, text: 'Open localhost:3000 in your browser', completed: false },
    { id: 2, text: 'Add "Red Sneakers" to the cart', completed: false },
    { id: 3, text: 'Proceed to checkout', completed: false },
    { id: 4, text: 'Apply a discount code', completed: false }
  ]);

  const allCompleted = tasks.every(t => t.completed);

  const toggleTask = (id) => {
    setTasks(tasks.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  return (
    <NodeLayout
      onBack={onBack}
      subtitle="Step 2 • Familiarization"
      subtitleClassName="text-[#de8712]"
      title="Your Quest Awaits"
      description="Before diving into the code, experience the app as an end user to understand the goal. Complete the checklist below to unlock the architecture phase."
    >
      <div className="mb-10">
        <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">Interactive Checklist</h2>
        <div className="space-y-3 mb-12">
          {tasks.map(task => (
            <button 
              key={task.id}
              onClick={() => toggleTask(task.id)}
              className={clsx(
                "w-full text-left flex items-center gap-4 p-4 rounded-md border transition-all duration-200",
                task.completed ? "bg-[#111518] border-[#2a3136] opacity-70" : "bg-[#0a0f13] border-[#3e4850] hover:border-white/40"
              )}
            >
              {task.completed ? <CheckCircle2 className="text-[#0ea5e9]" size={20} /> : <Circle className="text-[#3e4850]" size={20} />}
              <span className={clsx("text-[15px]", task.completed ? "line-through text-[#88929b]" : "text-[#dee3e9]")}>
                {task.text}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-end items-center pt-8 border-t border-[#2a3136]">
        <button 
          onClick={onComplete}
          disabled={!allCompleted}
          className={clsx(
            "font-semibold text-[14px] px-6 py-2.5 rounded transition-colors flex items-center gap-2 shadow-sm",
            allCompleted ? "bg-[#de8712] text-[#1a0f02] hover:bg-[#ffb86e]" : "bg-[#2a3136] text-[#88929b] cursor-not-allowed"
          )}
        >
          Unlock Architecture
          <Target size={16} />
        </button>
      </div>
    </NodeLayout>
  );
}
