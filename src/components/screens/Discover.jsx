import React, { useState, useEffect } from 'react';
import { Search, Compass, ArrowRight, Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { GlowCard } from '../ui/GlowCard';
import AnimatedTextCycle from '../ui/AnimatedTextCycle';
import api from '../../lib/axios';

const ANIMATED_WORDS = ["React", "Python", "Rust", "Next.js", "Go", "Vue.js"];

export default function Discover() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState(new Set());
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [templates, setTemplates] = useState([]);

  useEffect(() => {
    const fetchTemplates = async () => {
      try {
        const response = await api.get('/curriculums/');
        setTemplates(response.data);
      } catch (err) {
        console.error("Failed to fetch templates:", err);
      }
    };
    fetchTemplates();
  }, []);

  const toggleFavorite = (e, id) => {
    e.stopPropagation();
    setFavorites(prev => {
      const newFavs = new Set(prev);
      if (newFavs.has(id)) newFavs.delete(id);
      else newFavs.add(id);
      return newFavs;
    });
  };

  const filteredTemplates = templates.filter(t => {
    const matchesSearch = (t.title || t.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (t.learning_target || t.targetSkill || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFav = showFavoritesOnly ? favorites.has(t.id) : true;
    return matchesSearch && matchesFav;
  });

  const getDifficultyColor = (diff) => {
    switch(diff) {
      case 'Beginner': return 'text-teal-400 bg-transparent border-2 border-teal-500/50 shadow-[0_0_12px_rgba(45,212,191,0.3)]';
      case 'Intermediate': return 'text-[#0ea5e9] bg-transparent border-2 border-[#0ea5e9]/50 shadow-[0_0_12px_rgba(14,165,233,0.3)]';
      case 'Advanced': return 'text-indigo-400 bg-transparent border-2 border-indigo-500/50 shadow-[0_0_12px_rgba(129,140,248,0.3)]';
      default: return 'text-slate-400 bg-transparent border-2 border-slate-500/50';
    }
  };

  return (
    <div className="flex-1 p-8 md:p-12 lg:px-xl max-w-container-max mx-auto w-full pt-16 relative">
      
      {/* Header */}
      <header className="mb-10 animate-fade-down relative z-10">
        <h1 className="text-[32px] md:text-[42px] font-bold text-white tracking-tight leading-tight mb-3">
          Rebuild the best open-source <br className="hidden md:block" />
          <AnimatedTextCycle 
            words={['React', 'Python', 'Node.js', 'Go', 'Django']} 
            interval={4000}
            className="text-[#0ea5e9]"
          /> apps.
        </h1>
        <p className="text-[#88929b] text-[15px] md:text-[16px] max-w-2xl font-medium leading-relaxed">
          Explore our library of real-world projects, pre-sliced into step-by-step curriculums. Pick a build below and start coding.
        </p>
      </header>

      {/* Sticky Action Bar */}
      <div className="sticky top-0 z-30 bg-[#0f1418]/80 backdrop-blur-xl py-4 mb-8 -mx-4 px-4 border-b border-[#2a3136]/50 animate-fade-up flex items-center justify-between gap-4">
        <div className="relative w-full flex-1 min-w-[250px] max-w-md">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
            <Search size={18} className="text-[#88929b]" />
          </div>
          <input 
            type="text" 
            placeholder="Search templates or skills..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-12 bg-[#1b2024]/50 border border-[#3e4850]/50 rounded-[12px] pl-11 pr-4 text-white placeholder-[#88929b] focus:border-[#0ea5e9] focus:ring-1 focus:ring-[#0ea5e9] transition-all outline-none text-[15px]"
          />
        </div>
        
        <button 
          onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
          className={`h-12 px-5 flex-shrink-0 rounded-[12px] border font-medium flex items-center gap-2 transition-all ${
            showFavoritesOnly 
              ? 'bg-amber-400/10 border-amber-400/30 text-amber-400' 
              : 'bg-[#1b2024]/50 border-[#3e4850]/50 text-[#88929b] hover:text-[#dee3e9] hover:bg-[#2a3136]/50'
          }`}
        >
          <Star size={18} className={showFavoritesOnly ? "fill-amber-400" : ""} />
          Favorites
        </button>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter animate-fade-up animation-delay-200">
        {filteredTemplates.map((template) => (
          <GlowCard 
            key={template.id}
            customSize={true} 
            glowColor="primary" 
            className="w-full h-[320px] group flex flex-col cursor-pointer"
            onClick={() => navigate(`/preview/${template.id}`, { state: { template } })}
          >
            {/* Top Badge Row */}
            <div className="flex justify-between items-start relative z-40 mb-6">
              <div className={`px-sm py-xs rounded-full font-label text-[10px] uppercase tracking-widest border ${getDifficultyColor(template.difficulty)}`}>
                {template.difficulty}
              </div>
              <button 
                onClick={(e) => toggleFavorite(e, template.id)}
                className="text-on-surface-variant hover:text-amber-400 transition-colors focus:outline-none flex items-center justify-center p-1.5 rounded-full hover:bg-white/5"
              >
                <Star size={20} className={favorites.has(template.id) ? "fill-amber-400 text-amber-400" : ""} />
              </button>
            </div>

            {/* Title & Description */}
            <div className="relative z-10 flex-1">
              <h3 className="text-[22px] font-semibold text-[#dee3e9] leading-tight mb-2 line-clamp-2">
                {template.title || template.name}
              </h3>
              <p className="text-[14px] font-medium mb-4">
                <span className="text-[#88929b]">Learning: </span>
                <span className="text-[#0ea5e9]">{template.learning_target || template.targetSkill}</span>
              </p>
              <p className="text-[14px] text-[#88929b] leading-relaxed line-clamp-2">
                {template.description}
              </p>
            </div>

            {/* Action Bottom */}
            <div className="mt-auto relative z-10 pt-4 border-t border-outline-variant/30 flex items-center justify-between">
              <div className="text-white text-sm font-medium flex items-center gap-2 group-hover:gap-3 group-hover:text-primary transition-all">
                Preview Curriculum
                <ArrowRight size={16} />
              </div>
            </div>
          </GlowCard>
        ))}

        {filteredTemplates.length === 0 && (
          <div className="col-span-full py-12 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-full bg-[#1b2024] border border-[#3e4850] flex items-center justify-center mb-4">
              <Search size={24} className="text-[#88929b]" />
            </div>
            <h3 className="text-xl font-medium text-[#dee3e9] mb-2">No templates found</h3>
            <p className="text-[#88929b]">Try adjusting your search terms or filters.</p>
          </div>
        )}
      </div>

      <div className="h-xl w-full"></div>
    </div>
  );
}
