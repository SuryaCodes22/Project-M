import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Activity, Flame, TrendingUp, Target, Map, Zap, Play, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/axios';
import { useAuth } from '../../context/AuthContext';
import RolePicker from '../analytics/RolePicker';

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

const GAP_STYLES = [
  { color: 'text-red-400', bg: 'bg-red-400/10' },
  { color: 'text-orange-400', bg: 'bg-orange-400/10' },
  { color: 'text-amber-400', bg: 'bg-amber-400/10' },
];

// Activity level (colour) for a day's count
const levelFor = (count) => (count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 9 ? 3 : 4);

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function AnalyticsContent() {
  const navigate = useNavigate();
  const thisYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(thisYear);
  const { user, updateProfile } = useAuth();
  const [pickedRole, setPickedRole] = useState(null); // chosen here before the save comes back
  const [isYearDropdownOpen, setIsYearDropdownOpen] = useState(false);
  const [hoveredActivity, setHoveredActivity] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');

  // The learner's skills, XP, streak and activity for the chosen year
  useEffect(() => {
    let cancelled = false;
    api.get('/skills/profile/', { params: { year: selectedYear } })
      .then(({ data }) => { if (!cancelled) { setProfile(data); setLoadError(''); } })
      .catch(() => { if (!cancelled) setLoadError("Couldn't load your skills. Refresh to try again."); });
    return () => { cancelled = true; };
  }, [selectedYear]);

  // The target role: picked from the role catalog, saved in the learner's settings
  const roles = useMemo(() => profile?.roles || [], [profile]);
  const selectedTarget = pickedRole || user?.preferences?.target_role || profile?.target_role || 'Full Stack Developer';
  const targetRoles = useMemo(() => Object.fromEntries(roles.map((r) => [r.name, r.scores])), [roles]);
  const chooseRole = async (name) => {
    setPickedRole(name);
    setSaveError('');
    try {
      await updateProfile({ preferences: { target_role: name } });
    } catch {
      setSaveError("Couldn't save your target role. Try again.");
    }
  };

  const yearDropdownRef = useRef(null);

  // Close custom dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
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
  
  const radarData = useMemo(() => {
    const targetMap = targetRoles[selectedTarget];
    return (profile?.skills || []).map((s) => ({
      subject: s.name,
      current: s.score,
      target: targetMap ? targetMap[s.key] || 0 : 0,
      fullMark: 100
    }));
  }, [profile, selectedTarget, targetRoles]);

  // Activity calendar: this year shows the last 12 months, other years the whole year
  const activityData = useMemo(() => {
    const counts = Object.fromEntries((profile?.activity?.days || []).map((d) => [d.date, d.count]));
    const data = [];
    const end = selectedYear === thisYear ? new Date() : new Date(selectedYear, 11, 31);
    for (let i = 364; i >= 0; i--) {
      const date = new Date(end);
      date.setDate(date.getDate() - i);
      const day = isoDay(date);
      const count = counts[day] || 0;
      data.push({ date: day, count, level: levelFor(count) });
    }
    return data;
  }, [profile, selectedYear, thisYear]);

  // Calculate total activities for the fixed footer
  const totalActivities = useMemo(() => {
    return activityData.reduce((sum, day) => sum + day.count, 0);
  }, [activityData]);

  // The skills furthest below the chosen target, with the next step that practises each
  const growthAreas = useMemo(() => {
    const target = targetRoles[selectedTarget] || {};
    if (!profile || profile.totals.steps_done === 0) return []; // nothing learned yet: no gaps to rank
    return profile.skills
      .map((s) => ({ ...s, gap: Math.max(0, (target[s.key] || 0) - s.score), next: profile.next_by_skill?.[s.key] }))
      .filter((s) => s.gap > 0)
      .sort((a, b) => b.gap - a.gap)
      .slice(0, 3);
  }, [profile, selectedTarget, targetRoles]);

  const focus = profile?.focus;
  const xp = profile?.xp;
  const years = profile?.activity?.years || [thisYear];

  return (
    <div className="flex-1 p-8 md:p-12 lg:px-16 w-full max-w-[1400px] mx-auto min-h-full relative pb-24">
      
      {/* 1. Ultra-Minimalist Actionable Telemetry Bar */}
      <div className="mb-16">
        <h1 className="text-[32px] md:text-[42px] font-bold tracking-tight leading-tight text-white mb-8">Learning Analytics</h1>
        
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 pb-8 border-b border-[#1b2024]">
          {/* Metric 1: Current Focus */}
          <div
            onClick={() => focus && navigate(`/curriculum/${focus.journey_id}`)}
            title={focus ? `${focus.curriculum}: ${focus.step_title}` : undefined}
            className="flex flex-col gap-1.5 border-l-[3px] border-[#0ea5e9] pl-5 group cursor-pointer min-w-0"
          >
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Target size={14} className="text-[#0ea5e9]" />
              Current Focus
            </span>
            <div className="flex items-baseline gap-2 mt-1 min-w-0">
              <span className="text-[24px] font-bold text-white tracking-tight leading-none group-hover:text-[#0ea5e9] transition-colors truncate">
                {focus ? (focus.skills[0] || focus.module_title) : 'Nothing yet'}
              </span>
              {focus && (
                <span className="text-[11px] font-bold text-[#0ea5e9] bg-[#0ea5e9]/10 px-2 py-0.5 rounded-full uppercase whitespace-nowrap">
                  {focus.module_index ? `Module ${focus.module_index}` : 'Start'}
                </span>
              )}
            </div>
          </div>
          
          {/* Metric 2: Curriculum Progress */}
          <div className="flex flex-col gap-1.5 border-l-[3px] border-[#22c55e] pl-5 group cursor-pointer">
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Map size={14} className="text-[#22c55e]" />
              Curriculum Progress
            </span>
            <div className="flex items-center gap-3 mt-1">
              <span className="text-[26px] font-bold text-white tracking-tight leading-none group-hover:text-[#22c55e] transition-colors">{focus?.percent ?? 0}<span className="text-[#6b7c8a] text-[16px] font-medium ml-0.5">%</span></span>
              <div className="w-20 h-1.5 bg-[#1b2024] rounded-full overflow-hidden">
                <div className="h-full bg-[#22c55e] shadow-[0_0_10px_rgba(34,197,94,0.5)]" style={{ width: `${focus?.percent ?? 0}%` }}></div>
              </div>
            </div>
          </div>
          
          {/* Metric 3: Learning Streak */}
          <div className="flex flex-col gap-1.5 border-l-[3px] border-[#f59e0b] pl-5 group cursor-pointer">
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Flame size={14} className="text-[#f59e0b]" />
              Learning Streak
              {profile?.streak?.best > 0 && (
                <span className="px-1.5 py-[1px] rounded-[4px] bg-[#f59e0b]/15 text-[#f59e0b] text-[9px] font-extrabold uppercase tracking-wider ml-1">Best {profile.streak.best}</span>
              )}
            </span>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-[26px] font-bold text-white tracking-tight leading-none group-hover:text-[#f59e0b] transition-colors">{profile?.streak?.current ?? 0}</span>
              <span className="text-[14px] text-[#88929b] font-medium">{profile?.streak?.current === 1 ? 'day' : 'days'}</span>
            </div>
          </div>
          
          {/* Metric 4: Total Experience */}
          <div className="flex flex-col gap-1.5 border-l-[3px] border-[#8b5cf6] pl-5 group cursor-pointer">
            <span className="text-[11px] font-bold text-[#6b7c8a] tracking-widest uppercase flex items-center gap-1.5">
              <Zap size={14} className="text-[#8b5cf6]" />
              Total Experience
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-[26px] font-bold text-white tracking-tight leading-none group-hover:text-[#8b5cf6] transition-colors">{(xp?.total ?? 0).toLocaleString()}</span>
              <span className="text-[12px] font-medium text-[#8b5cf6] bg-[#8b5cf6]/10 px-2 py-0.5 rounded-full whitespace-nowrap">
                {xp ? `Level ${xp.level} · ${(xp.xp_for_next - xp.xp_in_level).toLocaleString()} to Level ${xp.level + 1}` : 'Level 1'}
              </span>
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
              
              <RolePicker roles={roles} value={selectedTarget} onChange={chooseRole} />
              {saveError && <p className="text-[12px] text-[#f87171] mt-2">{saveError}</p>}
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
                    {years.map((year) => (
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
              dir={selectedYear === thisYear ? "rtl" : "ltr"}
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
                <span className="text-white font-bold">{totalActivities}</span> activities in {selectedYear === thisYear ? 'the last 12 months' : selectedYear}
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
              {loadError && <p className="py-5 text-[14px] text-[#f87171]">{loadError}</p>}
              {profile && growthAreas.length === 0 && (
                <p className="py-5 text-[14px] text-[#88929b]">
                  {profile.totals.steps_done === 0
                    ? 'Finish your first steps in a curriculum to see where to grow next.'
                    : `You meet the ${selectedTarget} target in every skill. Pick a harder target to keep growing.`}
                </p>
              )}
              {growthAreas.map((s, i) => ({
                name: s.name, gap: `${s.gap}% Gap`, module: s.next ? s.next.module_title : 'No step left',
                next: s.next, ...GAP_STYLES[i],
              })).map((topic, i) => (
                <div
                  key={i}
                  onClick={() => topic.next && navigate(`/curriculum/${topic.next.journey_id}`)}
                  title={topic.next ? `Next: ${topic.next.title} (${topic.next.curriculum})` : undefined}
                  className="group relative py-5 border-b border-[#1b2024] flex items-center justify-between hover:bg-[#161b1f] transition-colors px-4 -mx-4 rounded-lg cursor-pointer"
                >
                  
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

    </div>
  );
}

export default function Analytics() {
  return (
    <ErrorBoundary>
      <AnalyticsContent />
    </ErrorBoundary>
  );
}
