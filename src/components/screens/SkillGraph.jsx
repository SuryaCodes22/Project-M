import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Activity, Flame, Trophy, Code2, TrendingUp, Target, Map, Zap, Play, ChevronDown, Plus, X } from 'lucide-react';
import { GlowCard } from '../ui/GlowCard';

import { Radar, RadarChart, PolarGrid, PolarAngleAxis, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts/umd/Recharts';
import { ActivityCalendar } from 'react-activity-calendar';
import 'react-activity-calendar/tooltips.css';

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null }; }
  static getDerivedStateFromError(error) { return { hasError: true, error }; }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex-1 p-8 md:p-12 lg:px-16 w-full max-w-7xl mx-auto min-h-screen relative overflow-y-auto bg-[#0a0f13]">
          <h1 className="text-[32px] font-semibold text-white mb-8">Fatal Render Error Caught</h1>
          <div className="text-red-500 font-mono text-sm p-6 bg-red-500/10 rounded-lg border border-red-500/20 whitespace-pre-wrap">
            {this.state.error?.toString()}
            {'\n\n'}
            {this.state.error?.stack}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const CustomRadarTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#0a0f13] border border-[#1b2024] p-3 rounded shadow-xl flex flex-col gap-1.5 min-w-[140px] animate-fade-up" style={{ animationDuration: '0.2s' }}>
        <span className="text-[11px] font-semibold text-white mb-1">{label}</span>
        
        {payload.map((entry, index) => (
          <div key={index} className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div 
                className={`w-2 h-2 rounded-full ${entry.name === 'Target Role' ? 'bg-transparent border-[1.5px] border-dashed border-[#88929b]' : 'bg-[#0ea5e9]'}`}
              ></div>
              <span className="text-[12px] font-medium text-[#88929b]">{entry.name === 'Target Role' ? 'Target' : 'You'}</span>
            </div>
            <span className="text-[12px] font-bold text-white">{entry.value}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

function SkillGraphContent() {
  const [selectedYear, setSelectedYear] = useState(2026);
  const [selectedTarget, setSelectedTarget] = useState('Senior Frontend');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isYearDropdownOpen, setIsYearDropdownOpen] = useState(false);
  const [hoveredActivity, setHoveredActivity] = useState(null);
  
  // Custom Target Modal State
  const [isAddTargetModalOpen, setIsAddTargetModalOpen] = useState(false);
  const [newTargetData, setNewTargetData] = useState({
    name: '',
    scores: { 'React / Next.js': 50, 'State Mgmt': 50, 'UI / UX': 50, 'Performance': 50, 'Testing': 50, 'Architecture': 50 }
  });
  
  // Dynamic Target Roles State
  const [targetRoles, setTargetRoles] = useState({
    'Senior Frontend': { 'React / Next.js': 90, 'State Mgmt': 80, 'UI / UX': 70, 'Performance': 85, 'Testing': 75, 'Architecture': 80 },
    'Full Stack Lead': { 'React / Next.js': 80, 'State Mgmt': 70, 'UI / UX': 50, 'Performance': 70, 'Testing': 70, 'Architecture': 85 },
    'Backend Master': { 'React / Next.js': 40, 'State Mgmt': 50, 'UI / UX': 30, 'Performance': 90, 'Testing': 85, 'Architecture': 95 },
  });

  const calendarScrollRef = useRef(null);
  const targetDropdownRef = useRef(null);
  const yearDropdownRef = useRef(null);

  // Close custom dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (targetDropdownRef.current && !targetDropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
      if (yearDropdownRef.current && !yearDropdownRef.current.contains(event.target)) {
        setIsYearDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMouseEnter = (e, activity) => {
    const rect = e.target.getBoundingClientRect();
    setHoveredActivity({
      x: rect.left + window.scrollX + rect.width / 2,
      y: rect.top + window.scrollY - 8,
      date: activity.date,
      count: activity.count
    });
  };

  const handleMouseLeave = () => {
    setHoveredActivity(null);
  };
  
  const handleSaveTarget = () => {
    if (!newTargetData.name.trim()) return;
    setTargetRoles(prev => ({
      ...prev,
      [newTargetData.name]: newTargetData.scores
    }));
    setSelectedTarget(newTargetData.name);
    setIsAddTargetModalOpen(false);
    // Reset form
    setNewTargetData({
      name: '',
      scores: { 'React / Next.js': 50, 'State Mgmt': 50, 'UI / UX': 50, 'Performance': 50, 'Testing': 50, 'Architecture': 50 }
    });
  };

  const radarData = useMemo(() => {
    const baseCurrent = { 'React / Next.js': 85, 'State Mgmt': 60, 'UI / UX': 90, 'Performance': 40, 'Testing': 30, 'Architecture': 65 };
    const targetMap = targetRoles[selectedTarget];
    
    return Object.keys(baseCurrent).map(subject => ({
      subject,
      current: baseCurrent[subject],
      target: targetMap ? targetMap[subject] : 0,
      fullMark: 100
    }));
  }, [selectedTarget, targetRoles]);

  // Activity Calendar Data Generator (Always 365 days to prevent layout shifts)
  const activityData = useMemo(() => {
    const data = [];
    const baseDate = selectedYear === 2026 ? new Date() : new Date(`${selectedYear}-12-31T12:00:00Z`);
    
    for (let i = 364; i >= 0; i--) {
      const date = new Date(baseDate);
      date.setDate(date.getDate() - i);
      
      let level = 0;
      let count = 0;
      if (Math.random() > 0.6) { level = 1; count = Math.floor(Math.random() * 3) + 1; }
      if (Math.random() > 0.8) { level = 2; count = Math.floor(Math.random() * 4) + 4; }
      if (Math.random() > 0.95) { level = 3; count = Math.floor(Math.random() * 5) + 8; }
      if (Math.random() > 0.98) { level = 4; count = Math.floor(Math.random() * 10) + 12; }
      
      data.push({
        date: date.toISOString().split('T')[0],
        count: count,
        level: level
      });
    }
    return data;
  }, [selectedYear]);

  // Calculate total activities for the fixed footer
  const totalActivities = useMemo(() => {
    return activityData.reduce((sum, day) => sum + day.count, 0);
  }, [activityData]);

  return (
    <div className="flex-1 p-8 md:p-12 lg:px-16 w-full max-w-[1400px] mx-auto min-h-full relative pb-24">
      
      {/* 1. Ultra-Minimalist Actionable Telemetry Bar */}
      <div className="mb-16">
        <h1 className="text-[32px] font-semibold tracking-tight text-white mb-8">Learning Analytics</h1>
        
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 pb-8 border-b border-[#1b2024]">
          {/* Metric 1: Current Focus */}
          <div className="flex flex-col gap-1.5 border-l-[3px] border-[#0ea5e9] pl-5 group cursor-pointer">
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Target size={14} className="text-[#0ea5e9]" />
              Current Focus
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-[24px] font-bold text-white tracking-tight leading-none group-hover:text-[#0ea5e9] transition-colors">Architecture</span>
              <span className="text-[11px] font-bold text-[#0ea5e9] bg-[#0ea5e9]/10 px-2 py-0.5 rounded-full uppercase">Module 4</span>
            </div>
          </div>
          
          {/* Metric 2: Curriculum Progress */}
          <div className="flex flex-col gap-1.5 border-l-[3px] border-[#22c55e] pl-5 group cursor-pointer">
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Map size={14} className="text-[#22c55e]" />
              Curriculum Progress
            </span>
            <div className="flex items-center gap-3 mt-1">
              <span className="text-[26px] font-bold text-white tracking-tight leading-none group-hover:text-[#22c55e] transition-colors">85<span className="text-[#6b7c8a] text-[16px] font-medium ml-0.5">%</span></span>
              <div className="w-20 h-1.5 bg-[#1b2024] rounded-full overflow-hidden">
                <div className="h-full bg-[#22c55e] w-[85%] shadow-[0_0_10px_rgba(34,197,94,0.5)]"></div>
              </div>
            </div>
          </div>
          
          {/* Metric 3: Learning Streak */}
          <div className="flex flex-col gap-1.5 border-l-[3px] border-[#f59e0b] pl-5 group cursor-pointer">
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Flame size={14} className="text-[#f59e0b]" />
              Learning Streak
              <span className="px-1.5 py-[1px] rounded-[4px] bg-[#f59e0b]/15 text-[#f59e0b] text-[9px] font-extrabold uppercase tracking-wider ml-1">1.5x Boost</span>
            </span>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-[26px] font-bold text-white tracking-tight leading-none group-hover:text-[#f59e0b] transition-colors">14</span>
              <span className="text-[14px] text-[#88929b] font-medium">days</span>
            </div>
          </div>
          
          {/* Metric 4: Total Experience */}
          <div className="flex flex-col gap-1.5 border-l-[3px] border-[#8b5cf6] pl-5 group cursor-pointer">
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Zap size={14} className="text-[#8b5cf6]" />
              Total Experience
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-[26px] font-bold text-white tracking-tight leading-none group-hover:text-[#8b5cf6] transition-colors">14,250</span>
              <span className="text-[12px] font-medium text-[#8b5cf6] bg-[#8b5cf6]/10 px-2 py-0.5 rounded-full whitespace-nowrap">5,750 to Level Up</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Analytical Split (Radar & Heatmap) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-16 animate-fade-up" style={{ animationDelay: '150ms' }}>
        
        {/* Left: Actionable Competency Radar (Col Span 5) */}
        <div className="lg:col-span-5 flex flex-col relative">
          <div className="mb-6 flex items-start justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-white tracking-tight flex items-center gap-2">
                <Target size={16} className="text-[#0ea5e9]" />
                Competency Radar
              </h3>
              <p className="text-[13px] text-[#6b7c8a] mt-1 mb-4">You vs. Target Role</p>
              
              {/* Dropdown & Add Button Row */}
              <div className="flex items-center gap-3">
                {/* Custom Web App Themed Dropdown (Squared Minimalist) */}
                <div className="relative z-20" ref={targetDropdownRef}>
                  <button 
                    onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                    className="flex items-center justify-between w-[160px] sm:w-[200px] bg-[#0f1418]/40 backdrop-blur-md border border-[#3e4850]/50 hover:border-[#3e4850] px-3.5 py-2 rounded-md transition-all shadow-sm"
                  >
                    <span className="text-[13px] font-semibold text-[#e2e8f0] tracking-tight">{selectedTarget}</span>
                    <ChevronDown size={14} className={`text-[#6b7c8a] transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>
                  
                  {isDropdownOpen && (
                    <div className="absolute top-[calc(100%+8px)] left-0 w-full bg-[#1b2024] border border-[#3e4850]/50 rounded-md shadow-xl overflow-hidden z-50 py-1.5">
                      {Object.keys(targetRoles).map((t) => (
                        <button
                          key={t}
                          onClick={() => { setSelectedTarget(t); setIsDropdownOpen(false); }}
                          className={`w-full text-left px-4 py-2 text-[13px] font-medium transition-colors ${selectedTarget === t ? 'bg-[#0ea5e9]/10 text-[#0ea5e9]' : 'text-[#88929b] hover:bg-[#2a3136] hover:text-white'}`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Add New Target Button */}
                <button 
                  onClick={() => setIsAddTargetModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#0f1418]/40 backdrop-blur-md border border-[#3e4850]/50 hover:bg-[#1b2024] hover:border-[#0ea5e9]/50 text-[#88929b] hover:text-[#0ea5e9] transition-all shadow-sm group"
                  title="Create New Target Profile"
                >
                  <Plus size={14} className="group-hover:scale-110 transition-transform" />
                  <span className="text-[12px] font-semibold tracking-wide hidden sm:block">Add</span>
                </button>
              </div>
            </div>
            
            {/* Legend */}
            <div className="flex flex-col gap-1.5 mt-1">
              <div className="flex items-center gap-2 text-[10px] font-bold text-[#88929b] uppercase tracking-wider">
                <div className="w-3 h-3 rounded-full bg-[#0ea5e9]/50 border border-[#0ea5e9]"></div>
                You
              </div>
              <div className="flex items-center gap-2 text-[10px] font-bold text-[#88929b] uppercase tracking-wider">
                <div className="w-3 h-0.5 border-t-2 border-dashed border-[#6b7c8a]"></div>
                Target
              </div>
            </div>
          </div>
          
          <div className="w-full h-[320px] sm:h-[380px] relative bg-[#0a0f13]/50 border border-[#1b2024] rounded-2xl p-6 flex items-center justify-center shadow-inner">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="70%" data={radarData}>
                <PolarGrid stroke="#1b2024" />
                <PolarAngleAxis 
                  dataKey="subject" 
                  tick={{ fill: '#88929b', fontSize: 11, fontWeight: 600 }} 
                />
                <RechartsTooltip content={<CustomRadarTooltip />} cursor={false} />
                {/* Target Role Radar */}
                <Radar 
                  name="Target Role" 
                  dataKey="target" 
                  stroke="#4b5563" 
                  strokeDasharray="4 4"
                  fill="none" 
                  strokeWidth={2}
                />
                {/* Current User Radar */}
                <Radar 
                  name="Your Mastery" 
                  dataKey="current" 
                  stroke="#0ea5e9" 
                  fill="#0ea5e9" 
                  fillOpacity={0.25} 
                  strokeWidth={2}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: React Activity Calendar & Growth Areas (Col Span 7) */}
        <div className="lg:col-span-7 flex flex-col">
          
          {/* Heatmap with Year Toggle */}
          <div className="mb-14">
            <div className="flex items-start justify-between mb-6">
              <div>
                <h3 className="text-[15px] font-semibold text-white tracking-tight flex items-center gap-2">
                  <Activity size={16} className="text-[#22c55e]" />
                  Activity Matrix
                </h3>
                <p className="text-[13px] text-[#6b7c8a] mt-1">Consistency tracking across all learning modules.</p>
              </div>
              
              {/* Year Dropdown */}
              <div className="relative z-20" ref={yearDropdownRef}>
                <button 
                  onClick={() => setIsYearDropdownOpen(!isYearDropdownOpen)}
                  className="flex items-center justify-between w-[120px] bg-[#0f1418]/40 backdrop-blur-md border border-[#3e4850]/50 hover:border-[#3e4850] px-3.5 py-2 rounded-md transition-all shadow-sm"
                >
                  <span className="text-[13px] font-semibold text-[#e2e8f0] tracking-tight">{selectedYear}</span>
                  <ChevronDown size={14} className={`text-[#6b7c8a] transition-transform duration-200 ${isYearDropdownOpen ? 'rotate-180' : ''}`} />
                </button>
                
                {isYearDropdownOpen && (
                  <div className="absolute top-[calc(100%+8px)] right-0 w-full bg-[#1b2024] border border-[#3e4850]/50 rounded-md shadow-xl overflow-hidden z-50 py-1.5">
                    {[2026, 2025, 2024, 2023].map((year) => (
                      <button
                        key={year}
                        onClick={() => { setSelectedYear(year); setIsYearDropdownOpen(false); }}
                        className={`w-full text-left px-4 py-2 text-[13px] font-medium transition-colors ${selectedYear === year ? 'bg-[#0ea5e9]/10 text-[#0ea5e9]' : 'text-[#88929b] hover:bg-[#2a3136] hover:text-white'}`}
                      >
                        {year}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div 
              className="w-full overflow-x-auto overflow-y-hidden pb-4"
              dir={selectedYear === 2026 ? "rtl" : "ltr"}
            >
              <div dir="ltr" className="inline-block min-w-max">
                <ActivityCalendar 
                  key={selectedYear}
                  data={activityData}
                  colorScheme="dark"
                  theme={{
                    light: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
                    dark: ['#161b1f', '#0284c740', '#0284c780', '#0ea5e9', '#38bdf8']
                  }}
                  blockSize={14}
                  blockRadius={3}
                  blockMargin={5}
                  fontSize={12}
                  showColorLegend={false}
                  hideTotalCount={true}
                  showWeekdayLabels={true}
                  labels={{
                    totalCount: ' '
                  }}
                  renderBlock={(block, activity) => (
                    React.cloneElement(block, {
                      onMouseEnter: (e) => handleMouseEnter(e, activity),
                      onMouseLeave: handleMouseLeave,
                    })
                  )}
                />
              </div>
            </div>

            {/* Fixed Footer for Heatmap */}
            <div className="flex items-center justify-between mt-2 px-2">
              <span className="text-[12px] text-[#88929b] font-medium tracking-wide">
                <span className="text-white font-bold">{totalActivities}</span> activities in {selectedYear === 2026 ? 'the last 12 months' : selectedYear}
              </span>
              
              <div className="flex items-center gap-1.5 text-[11px] text-[#6b7c8a] font-medium">
                <span>Less</span>
                <div className="flex gap-1 mx-1">
                  {['#161b1f', '#0284c740', '#0284c780', '#0ea5e9', '#38bdf8'].map((color, i) => (
                    <div key={i} className="w-3.5 h-3.5 rounded-[3px]" style={{ backgroundColor: color }}></div>
                  ))}
                </div>
                <span>More</span>
              </div>
            </div>
          </div>

          {/* Priority Growth Areas (Actionable) */}
          <div>
            <h3 className="text-[15px] font-semibold text-white tracking-tight mb-6 flex items-center gap-2">
              <TrendingUp size={16} className="text-[#f59e0b]" />
              Priority Growth Areas
            </h3>
            
            <div className="flex flex-col gap-0 border-t border-[#1b2024]">
              {[
                { name: 'Testing & Mocking', gap: '45% Gap', module: 'Module 7', color: 'text-red-400', bg: 'bg-red-400/10' },
                { name: 'Performance Optimization', gap: '45% Gap', module: 'Module 9', color: 'text-orange-400', bg: 'bg-orange-400/10' },
                { name: 'State Management (Zustand)', gap: '20% Gap', module: 'Module 3', color: 'text-amber-400', bg: 'bg-amber-400/10' },
              ].map((topic, i) => (
                <div key={i} className="group relative py-5 border-b border-[#1b2024] flex items-center justify-between hover:bg-[#161b1f] transition-colors px-4 -mx-4 rounded-lg cursor-pointer">
                  
                  <div className="flex items-center gap-4">
                    <span className="text-[15px] font-semibold text-[#e2e8f0] group-hover:text-white transition-colors">{topic.name}</span>
                    <span className={`text-[10px] font-bold ${topic.color} ${topic.bg} px-2 py-0.5 rounded-full uppercase tracking-wider`}>
                      {topic.gap}
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-6">
                    <span className="text-[12px] font-bold text-[#6b7c8a] tracking-widest uppercase text-right">
                      {topic.module}
                    </span>
                    <button className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0ea5e9]/10 text-[#0ea5e9] rounded-md font-semibold text-[12px] hover:bg-[#0ea5e9]/20 transition-colors opacity-0 group-hover:opacity-100 transform translate-x-4 group-hover:translate-x-0 duration-200">
                      <Play size={12} fill="currentColor" />
                      Start Practice
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
      
      <div className="h-24 w-full"></div>

      {/* Custom Global Tooltip for Heatmap */}
      {hoveredActivity && (
        <div 
          className="fixed z-[100] bg-[#13171a] border border-[#2a3136] text-white text-[11px] font-semibold px-3 py-1.5 rounded-md shadow-[0_10px_30px_rgba(0,0,0,0.5)] pointer-events-none transform -translate-x-1/2 -translate-y-full"
          style={{ left: hoveredActivity.x, top: hoveredActivity.y }}
        >
          {hoveredActivity.count} activities on {hoveredActivity.date}
          {/* Tooltip Arrow pointing down */}
          <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[5px] border-t-[#2a3136]"></div>
        </div>
      )}

      {/* Add Target Modal Overlay (Portaled to avoid CSS transform constraints) */}
      {isAddTargetModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#0a0f13]/90 backdrop-blur-md" onClick={() => setIsAddTargetModalOpen(false)}></div>
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
          >
            <GlowCard 
              customSize={true} 
              interactive={false}
              glowColor="primary"
              className="w-[90vw] max-w-[480px] shadow-[0_20px_80px_rgba(0,0,0,0.8)] !p-6 md:!p-8"
            >
             {/* Header */}
             <div className="flex justify-between items-center mb-8 border-b border-[#1b2024] pb-4">
                <h3 className="text-white font-bold text-[18px] tracking-tight flex items-center gap-2">
                  <Target size={18} className="text-[#0ea5e9]" />
                  Create Target Role
                </h3>
                <button onClick={() => setIsAddTargetModalOpen(false)} className="text-[#6b7c8a] hover:text-white transition-colors bg-[#13171a] p-1.5 rounded-md border border-[#1b2024] hover:border-[#2a3136]">
                  <X size={16} />
                </button>
             </div>
             
             {/* Body */}
             <div className="space-y-6">
               <div>
                 <label className="block text-[11px] font-bold text-[#6b7c8a] uppercase tracking-wider mb-2">Target Role Name</label>
                 <input 
                   type="text" 
                   value={newTargetData.name}
                   onChange={e => setNewTargetData({...newTargetData, name: e.target.value})}
                   className="w-full bg-[#0f1418]/40 backdrop-blur-md border border-[#3e4850]/50 rounded-xl px-4 py-3.5 text-white text-[14px] font-semibold focus:outline-none focus:border-[#0ea5e9] focus:ring-1 focus:ring-[#0ea5e9] transition-all placeholder-[#4b5563] shadow-inner"
                   placeholder="e.g. Senior Backend Engineer"
                   autoFocus
                 />
               </div>
               
               <div>
                 <label className="block text-[11px] font-bold text-[#6b7c8a] uppercase tracking-wider mb-3">Required Competencies (0-100)</label>
                 <div className="grid gap-2.5">
                   {Object.keys(newTargetData.scores).map(skill => (
                     <div key={skill} className="flex items-center gap-4 bg-[#0f1418]/40 backdrop-blur-md px-4 py-3 rounded-xl border border-[#3e4850]/50 shadow-sm hover:border-[#3e4850] transition-colors">
                       <span className="w-32 text-[13px] font-semibold text-[#e2e8f0] truncate">{skill}</span>
                       <input 
                         type="range" min="0" max="100" 
                         value={newTargetData.scores[skill]}
                         onChange={e => setNewTargetData({...newTargetData, scores: {...newTargetData.scores, [skill]: parseInt(e.target.value)}})}
                         className="flex-1 h-1.5 bg-[#1b2024] border border-[#3e4850]/50 rounded-full appearance-none cursor-pointer accent-[#0ea5e9]"
                       />
                       <span className="w-10 text-right text-[14px] font-bold text-[#0ea5e9]">{newTargetData.scores[skill]}</span>
                     </div>
                   ))}
                 </div>
               </div>
             </div>
             
             {/* Footer */}
             <div className="mt-8 flex justify-end gap-3 pt-6 border-t border-[#1b2024]">
               <button 
                 onClick={() => setIsAddTargetModalOpen(false)} 
                 className="px-5 py-2.5 text-[13px] font-semibold text-[#88929b] hover:text-white bg-[#13171a] hover:bg-[#161b1f] border border-[#1b2024] hover:border-[#2a3136] transition-colors rounded-lg"
               >
                 Cancel
               </button>
               <button 
                 onClick={handleSaveTarget}
                 disabled={!newTargetData.name.trim()}
                 className="px-6 py-2.5 text-[13px] font-bold bg-[#0ea5e9] text-white rounded-lg hover:bg-[#0284c7] transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(14,165,233,0.3)] hover:shadow-[0_0_25px_rgba(14,165,233,0.5)]"
               >
                 Save Target
               </button>
             </div>
            </GlowCard>
          </motion.div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default function SkillGraph() {
  return (
    <ErrorBoundary>
      <SkillGraphContent />
    </ErrorBoundary>
  );
}
