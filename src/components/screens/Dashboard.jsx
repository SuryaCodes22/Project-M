import { useState, useEffect } from 'react';
import { MoreHorizontal, ArrowRight, Plus, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { GlowCard } from '../ui/GlowCard';
import { SmartMenu } from '../ui/SmartMenu';
import { Typewriter } from '../ui/Typewriter';
import api from '../../lib/axios';
import ConfirmDialog from '../ui/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';

const greetingForNow = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning,";
  if (hour < 18) return "Good afternoon,";
  return "Good evening,";
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const greeting = greetingForNow();
  const firstName = (user?.display_name || user?.username || "there").split(/[\s._-]/)[0];
  const displayName = `${firstName.charAt(0).toUpperCase()}${firstName.slice(1)}.`;

  // Real data from API
  const [journeys, setJourneys] = useState([]);
  
  useEffect(() => {
    const fetchJourneys = async () => {
      try {
        const response = await api.get('/journeys/');
        setJourneys(response.data);
      } catch (err) {
        console.error("Failed to fetch journeys", err);
      }
    };
    fetchJourneys();
  }, []);

  // Removing a curriculum asks first (it deletes progress and undoes the steps' changes)
  const [removing, setRemoving] = useState(null); // the journey being asked about
  const [removeBusy, setRemoveBusy] = useState(false);
  const removeJourney = async () => {
    setRemoveBusy(true);
    try {
      await api.delete(`/journeys/${removing.id}/`);
      setJourneys((list) => list.filter((j) => j.id !== removing.id));
      setRemoving(null);
    } catch (err) {
      console.error("Failed to remove journey", err);
    } finally {
      setRemoveBusy(false);
    }
  };

  const getDifficultyColor = (diff) => {
    switch(diff) {
      case 'Beginner': return 'text-teal-400 bg-transparent border-2 border-teal-500/50 shadow-[0_0_12px_rgba(45,212,191,0.3)]';
      case 'Intermediate': return 'text-[#0ea5e9] bg-transparent border-2 border-[#0ea5e9]/50 shadow-[0_0_12px_rgba(14,165,233,0.3)]';
      case 'Advanced': return 'text-indigo-400 bg-transparent border-2 border-indigo-500/50 shadow-[0_0_12px_rgba(129,140,248,0.3)]';
      default: return 'text-slate-400 bg-transparent border-2 border-slate-500/50';
    }
  };

  return (
    <div className="flex-1 p-8 md:p-12 lg:px-xl max-w-container-max mx-auto w-full pt-16">
      <div className="mb-10 animate-fade-up">
        <h1 className="text-[32px] md:text-[42px] font-bold text-white tracking-tight leading-tight mb-1 min-h-[40px] md:min-h-[52px]">
          <Typewriter words={[greeting]} speed={40} loop={false} hideCursorOnComplete={true} className="font-bold mr-2" />
          <Typewriter words={[displayName]}speed={40} initialDelay={650} loop={false} hideCursorOnComplete={true} className="font-bold text-[#0ea5e9] drop-shadow-[0_0_12px_rgba(14,165,233,0.6)]" />
        </h1>
        <p className="text-[#88929b] text-[15px] md:text-[16px] max-w-2xl font-medium leading-relaxed min-h-[24px]">
          <Typewriter words={["Ready to jump back into the codebase?"]} speed={30} initialDelay={1100} loop={false} />
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter max-w-[1200px] animate-fade-up">
        {/* Render all active journeys */}
        {journeys.map((journey) => {
          const progressPercent = journey.totalNodes > 0 ? Math.round((journey.completedNodes / journey.totalNodes) * 100) : 0;
          
          return (
            <GlowCard 
              key={journey.id}
              customSize={true} 
              glowColor="primary" 
              className="w-full max-w-[340px] min-h-[320px] group z-10 select-none flex flex-col"
              onClick={() => navigate(`/curriculum/${journey.id}`)}
            >
              <div className="flex justify-between items-start relative z-40 mb-4">
                <div className={`px-sm py-xs rounded-full font-label text-[10px] uppercase tracking-widest ${getDifficultyColor(journey.skillLevel || 'Intermediate')}`}>
                  {journey.skillLevel || 'Intermediate'}
                </div>
                <div className="relative">
                  <SmartMenu 
                    trigger={
                      <button className="text-on-surface-variant hover:text-on-surface transition-colors focus:outline-none flex items-center justify-center p-1 rounded-full hover:bg-white/5">
                        <MoreHorizontal size={24} />
                      </button>
                    }
                  >
                    <button 
                      className="w-full text-left px-4 py-3 text-sm font-medium text-error/90 hover:bg-error/10 hover:text-error transition-colors duration-150 flex items-center gap-2.5"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRemoving(journey);
                      }}
                    >
                      <Trash2 size={16} />
                      Remove from dashboard
                    </button>
                  </SmartMenu>
                </div>
              </div>
              
              <div className="flex flex-col relative z-10 flex-1 mt-2">
                <h3 className="text-[20px] font-semibold text-[#dee3e9] leading-tight mb-2 line-clamp-3">{journey.title}</h3>
                <p className="text-[14px] font-medium mb-6">
                  <span className="text-[#88929b]">Learning: </span>
                  <span className="text-[#0ea5e9]">{journey.targetSkill || 'Workspace'}</span>
                </p>
                
                <div className="mb-4 mt-auto">
                  <div className="flex justify-between items-center mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold tracking-wider text-[#dee3e9]">PROGRESS</span>
                      <span className="text-[12px] font-bold text-[#0ea5e9]">{progressPercent}%</span>
                    </div>
                    <span className="text-[11px] font-medium text-[#88929b]">{journey.completedNodes} / {journey.totalNodes} Nodes</span>
                  </div>
                  <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-[#0ea5e9] rounded-full shadow-[0_0_10px_rgba(14,165,233,0.5)]"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>
              
              <div className="mt-auto relative z-10 pt-4 border-t border-outline-variant/30 flex items-center justify-between">
                <div className="text-white text-sm font-medium flex items-center gap-2 group-hover:gap-3 group-hover:text-primary transition-all">
                  Resume Project
                  <ArrowRight size={16} />
                </div>
              </div>
            </GlowCard>
          );
        })}

        {/* Card 2: Create New */}
        <GlowCard 
          customSize={true} 
          glowColor="primary" 
          className="w-full max-w-[340px] min-h-[320px] group flex flex-col items-center justify-center cursor-pointer transition-all"
          onClick={() => navigate('/journeys/new')}
        >
          <div className="w-16 h-16 rounded-full bg-[#1b2024] border border-[#3e4850] flex items-center justify-center mb-md group-hover:scale-110 group-hover:bg-primary-container/10 group-hover:border-primary/40 transition-all duration-300 shadow-xl group-hover:shadow-[0_0_30px_rgba(14,165,233,0.15)] relative overflow-hidden">
            <Plus size={32} className="text-on-surface-variant group-hover:text-primary transition-colors relative z-10" />
          </div>
          <h3 className="text-[20px] font-medium text-[#dee3e9] mb-xs group-hover:text-white transition-colors">Create New</h3>
          <p className="text-[14px] text-on-surface-variant">Start a new project</p>
        </GlowCard>
      </div>
      
      <div className="h-xl w-full"></div>

      <ConfirmDialog
        open={removing !== null}
        busy={removeBusy}
        title="Remove this curriculum from your dashboard?"
        message={`"${removing?.title || ''}": your progress and chat with the guide are deleted, and any changes its steps made to your copy of the project are undone. The project itself stays, so you can build a new curriculum from it any time.`}
        confirmText="Remove"
        danger
        onConfirm={removeJourney}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
