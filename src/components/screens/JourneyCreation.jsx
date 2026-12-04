import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ChevronDown, Link as LinkIcon, Loader2, CheckCircle2, AlertCircle, ArrowLeft } from 'lucide-react';
import { GlowCard } from '../ui/GlowCard';
import { SlideAction } from '../ui/SlideAction';
import { motion, AnimatePresence } from 'framer-motion';

import api from '../../lib/axios';
import { useAuth } from '../../context/AuthContext';

// Templates will be fetched from API


const AVAILABLE_SKILLS = [
  "Angular", "AWS", "Azure", "C#", "C++", "CSS", "Django", "Docker", "Express", 
  "FastAPI", "Flask", "Git", "Go", "Google Cloud", "GraphQL", "HTML", "Java", 
  "JavaScript", "Kubernetes", "Linux", "MongoDB", "MySQL", "Next.js", "Node.js", 
  "PHP", "PostgreSQL", "Python", "React", "Redis", "Ruby", "Rust", "Sass", 
  "Svelte", "Tailwind CSS", "TypeScript", "Vue.js"
];

export default function JourneyCreation() {
  const navigate = useNavigate();
  const [skillLevel, setSkillLevel] = useState('Intermediate');
  const [curatedTemplates, setCuratedTemplates] = useState([]);

  useEffect(() => {
    const fetchTemplates = async () => {
      try {
        const response = await api.get('/curriculums/');
        setCuratedTemplates(response.data);
      } catch (err) {
        console.error("Failed to fetch curated templates:", err);
      }
    };
    fetchTemplates();
  }, []);
  
  // Target Skill State
  const [targetSkill, setTargetSkill] = useState(null);
  const [targetInput, setTargetInput] = useState('');
  const [isTargetFocused, setIsTargetFocused] = useState(false);

  // Tags State
  const { user } = useAuth();
  const [tools, setTools] = useState(user?.preferences?.known_tools?.length ? user.preferences.known_tools : ['HTML', 'CSS']);
  const [toolInput, setToolInput] = useState('');
  const [isTagFocused, setIsTagFocused] = useState(false);

  // Repository Source State
  const [sourceType, setSourceType] = useState('template'); // 'template' or 'custom'
  
  // Template State
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const dropdownRef = useRef(null);
  const toolInputRef = useRef(null);

  // Custom URL State
  const [githubUrl, setGithubUrl] = useState('');
  const [urlStatus, setUrlStatus] = useState('idle'); // 'idle', 'validating', 'valid', 'error'

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // URL Validation Logic
  useEffect(() => {
    if (sourceType !== 'custom' || !githubUrl.trim()) {
      setUrlStatus('idle');
      return;
    }

    setUrlStatus('validating');
    const timeoutId = setTimeout(() => {
      const githubRegex = /^https?:\/\/(www\.)?github\.com\/[\w-]+\/[\w.-]+\/?$/;
      if (githubRegex.test(githubUrl.trim())) {
        setUrlStatus('valid');
      } else {
        setUrlStatus('error');
      }
    }, 600);

    return () => clearTimeout(timeoutId);
  }, [githubUrl, sourceType]);

  const filteredTargetSkills = AVAILABLE_SKILLS.filter(skill => 
    skill.toLowerCase().includes(targetInput.toLowerCase())
  );

  const handleAddTargetSkill = (skill) => {
    setTargetSkill(skill);
    setTargetInput('');
    setIsTargetFocused(false);
  };

  const handleTargetKeyDown = (e) => {
    if (e.key === 'Enter' && targetInput.trim()) {
      e.preventDefault();
      if (filteredTargetSkills.length > 0) {
        handleAddTargetSkill(filteredTargetSkills[0]);
      } else {
        const exactMatch = AVAILABLE_SKILLS.find(s => s.toLowerCase() === targetInput.toLowerCase().trim());
        if (exactMatch) handleAddTargetSkill(exactMatch);
      }
    }
  };

  const filteredSkills = AVAILABLE_SKILLS.filter(skill => 
    skill.toLowerCase().includes(toolInput.toLowerCase()) && !tools.includes(skill)
  );

  const handleAddToolFromSuggestion = (tool) => {
    if (!tools.includes(tool)) {
      setTools([...tools, tool]);
    }
    setToolInput('');
    toolInputRef.current?.blur();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && toolInput.trim()) {
      e.preventDefault();
      if (filteredSkills.length > 0) {
        handleAddToolFromSuggestion(filteredSkills[0]);
      } else {
        const exactMatch = AVAILABLE_SKILLS.find(s => s.toLowerCase() === toolInput.toLowerCase().trim());
        if (exactMatch) handleAddToolFromSuggestion(exactMatch);
      }
    }
  };

  const removeTool = (toolToRemove) => {
    setTools(tools.filter(t => t !== toolToRemove));
  };

  const isFormValid = (targetSkill !== null) && (sourceType === 'template' 
    ? selectedTemplate !== null 
    : urlStatus === 'valid');

  const handleCreateJourney = async () => {
    if (sourceType === 'template' && selectedTemplate) {
      try {
        const response = await api.post('/journeys/', { curriculum_id: selectedTemplate.id });
        navigate(`/curriculum/${response.data.id}`);
      } catch (err) {
        console.error("Failed to create journey:", err);
        return false; // the slider goes back so you can try again
      }
    } else {
      // A new repo is checked and saved in My Projects first, then turned into a curriculum
      navigate('/projects', { state: { importUrl: githubUrl.trim() } });
    }
  };

  return (
    <motion.div className="flex h-screen w-full overflow-hidden bg-[#0a0f13] relative items-center justify-center"
    >
      
      {/* Subtle Background Glows */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-primary-container/10 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-secondary-container/10 rounded-full blur-[120px] pointer-events-none"></div>

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ type: "spring", bounce: 0, duration: 0.5 }}
        className="w-full max-w-[480px] z-10"
      >
        <GlowCard 
          customSize={true} 
          glowColor="primary" 
          interactive={false} 
          className="w-full !p-8 shadow-2xl !bg-[#1b2024]/80 !border-0"
        >
          <div className="relative z-10 w-full">
            {/* Header */}
            <div className="flex justify-between items-center mb-7">
              <h2 className="font-h3 text-[24px] text-on-surface font-semibold tracking-[-0.02em]">Configure your Journey</h2>
              <button onClick={() => navigate(-1)} className="text-on-surface-variant hover:text-on-surface transition-colors focus:outline-none p-1.5 rounded-full hover:bg-white/5 -mr-1.5">
                <X size={22} />
              </button>
            </div>

          {/* Form Content */}
          <div className="space-y-6">
            
            {/* Input: Goal */}
            <div className="space-y-2">
              <label className="block text-[14px] font-medium text-on-surface-variant">What do you want to learn?</label>
              <div className="relative w-full">
                <div 
                  className={`w-full min-h-[48px] bg-[#0f1418]/40 backdrop-blur-md border rounded-[16px] p-2 flex flex-wrap gap-2 items-center transition-all ${
                    isTargetFocused ? 'border-primary-container ring-1 ring-primary-container' : 'border-[#3e4850]/50'
                  }`}
                >
                  <AnimatePresence mode="wait">
                    {targetSkill ? (
                      <motion.span 
                        key={targetSkill}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{ duration: 0.15 }}
                        className="inline-flex items-center gap-1 bg-primary-container/20 border border-primary/30 pl-3 pr-1 py-1 rounded-full text-sm text-primary shadow-sm w-full sm:w-auto"
                      >
                        {targetSkill}
                        <button 
                          onClick={() => setTargetSkill(null)} 
                          className="text-primary hover:bg-error/20 hover:text-error transition-colors focus:outline-none flex items-center justify-center p-1 rounded-full ml-1"
                        >
                          <X size={12} />
                        </button>
                      </motion.span>
                    ) : (
                      <motion.input 
                        key="input"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        type="text" 
                        value={targetInput}
                        onChange={(e) => setTargetInput(e.target.value)}
                        onKeyDown={handleTargetKeyDown}
                        onFocus={() => setIsTargetFocused(true)}
                        onBlur={() => setIsTargetFocused(false)}
                        placeholder="Search for a skill (e.g. React, Rust)..."
                        className="bg-transparent border-none outline-none text-on-surface placeholder:text-[#3e4850] flex-1 min-w-[120px] text-sm focus:ring-0 px-2 py-1"
                      />
                    )}
                  </AnimatePresence>
                </div>

                {/* Autocomplete Dropdown */}
                <AnimatePresence>
                  {!targetSkill && isTargetFocused && filteredTargetSkills.length > 0 && (
                    <motion.div 
                      initial={{ opacity: 0, y: 4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="absolute top-[calc(100%+8px)] left-0 w-full max-h-[180px] overflow-y-auto bg-[#1b2024] border border-[#3e4850]/50 rounded-[16px] shadow-xl z-50 py-2 scrollbar-thin scrollbar-thumb-[#3e4850] scrollbar-track-transparent"
                    >
                      {filteredTargetSkills.map(skill => (
                        <button
                          key={skill}
                          onMouseDown={(e) => {
                            e.preventDefault(); // Prevent input blur
                            handleAddTargetSkill(skill);
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-on-surface hover:bg-primary-container/10 hover:text-primary transition-colors focus:bg-primary-container/10 focus:text-primary focus:outline-none"
                        >
                          {skill}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Input: Repository Source Swapper */}
            <div className="space-y-2">
              <label className="block text-[14px] font-medium text-on-surface-variant">Repository</label>
              
              <AnimatePresence mode="wait">
                {sourceType === 'template' ? (
                  <motion.div 
                    key="template"
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div className="relative" ref={dropdownRef}>
                      <button 
                        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                        className={`w-full h-12 bg-[#0f1418]/40 backdrop-blur-md border ${isDropdownOpen ? 'border-primary-container ring-1 ring-primary-container' : 'border-[#3e4850]/50'} rounded-[16px] flex items-center justify-between px-4 transition-all focus:outline-none text-left`}
                      >
                        <span className={selectedTemplate ? "text-on-surface" : "text-[#3e4850]"}>
                          {selectedTemplate ? (selectedTemplate.title || selectedTemplate.name) : "Select a curated template..."}
                        </span>
                        <ChevronDown size={20} className={`text-on-surface-variant transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
                      </button>

                      {/* Dropdown Menu */}
                      <AnimatePresence>
                        {isDropdownOpen && (
                          <motion.div 
                            initial={{ opacity: 0, y: 4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute top-[calc(100%+8px)] left-0 w-full bg-[#1b2024] border border-[#3e4850]/50 rounded-[16px] shadow-xl overflow-hidden z-50 py-2"
                          >
                            {curatedTemplates.map(template => (
                              <button
                                key={template.id}
                                onClick={() => {
                                  setSelectedTemplate(template);
                                  setIsDropdownOpen(false);
                                }}
                                className={`w-full text-left px-4 py-3 text-sm transition-colors hover:bg-primary-container/10 ${selectedTemplate?.id === template.id ? 'text-primary font-medium bg-primary-container/5' : 'text-on-surface'}`}
                              >
                                {template.title || template.name}
                              </button>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <div className="mt-2.5 flex">
                      <button 
                        onClick={() => setSourceType('custom')}
                        className="text-[#0ea5e9] text-[13px] font-medium flex items-center gap-1.5 hover:text-primary transition-colors focus:outline-none"
                      >
                        <LinkIcon size={14} /> Import custom GitHub URL
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div 
                    key="custom"
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                        <LinkIcon size={18} className="text-[#3e4850]" />
                      </div>
                      <input 
                        type="url"
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/username/repo"
                        className={`w-full h-12 bg-[#0f1418]/40 backdrop-blur-md border rounded-[16px] pl-11 pr-12 text-on-surface placeholder:text-[#3e4850] outline-none transition-all ${
                          urlStatus === 'error' ? 'border-error ring-1 ring-error' :
                          urlStatus === 'valid' ? 'border-success ring-1 ring-success' :
                          'border-[#3e4850]/50 focus:border-primary-container focus:ring-1 focus:ring-primary-container'
                        }`}
                      />
                      <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
                        {urlStatus === 'validating' && <Loader2 size={18} className="text-on-surface-variant animate-spin" />}
                        {urlStatus === 'valid' && <CheckCircle2 size={18} className="text-success animate-in zoom-in" />}
                        {urlStatus === 'error' && <AlertCircle size={18} className="text-error animate-in zoom-in" />}
                      </div>
                    </div>
                    {urlStatus === 'error' && (
                      <p className="text-error text-[13px] mt-2 ml-1 animate-in slide-in-from-top-1">Please enter a valid GitHub repository URL.</p>
                    )}

                    <div className="mt-2.5 flex">
                      <button 
                        onClick={() => {
                          setSourceType('template');
                          setUrlStatus('idle');
                        }}
                        className="text-on-surface-variant text-[13px] font-medium flex items-center gap-1.5 hover:text-on-surface transition-colors focus:outline-none"
                      >
                        <ArrowLeft size={14} /> Back to curated templates
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Segmented Control: Skill Level with Sliding Pill */}
            <div className="space-y-2">
              <label className="block text-[14px] font-medium text-on-surface-variant">Current Skill Level</label>
              <div className="flex bg-[#0f1418]/40 backdrop-blur-md rounded-[16px] p-1 border border-[#3e4850]/50 relative isolate">
                {['Beginner', 'Intermediate', 'Advanced'].map(level => (
                  <button 
                    key={level}
                    onClick={() => setSkillLevel(level)}
                    className={`relative flex-1 py-2 text-sm font-medium rounded-xl transition-colors duration-200 z-10 outline-none ${
                      skillLevel === level 
                        ? 'text-on-surface' 
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {skillLevel === level && (
                      <motion.div 
                        layoutId="skill-pill"
                        className="absolute inset-0 bg-[#3e4850]/80 backdrop-blur-sm rounded-xl -z-10 shadow-sm border border-white/5"
                        transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
                      />
                    )}
                    {level}
                  </button>
                ))}
              </div>
            </div>

            {/* Faux Tag Input: Known Tools with Autocomplete */}
            <div className="space-y-2">
              <label className="block text-[14px] font-medium text-on-surface-variant">What tools do you already know?</label>
              <div className="relative w-full">
                <div 
                  className={`w-full min-h-[48px] max-h-[85px] overflow-y-auto scrollbar-thin scrollbar-thumb-[#3e4850] scrollbar-track-transparent bg-[#0f1418]/40 backdrop-blur-md border rounded-[16px] p-2 flex flex-wrap gap-2 items-center cursor-text transition-all ${
                    isTagFocused ? 'border-primary-container ring-1 ring-primary-container' : 'border-[#3e4850]/50'
                  }`}
                >
                  <AnimatePresence>
                    {tools.map((tool) => (
                      <motion.span 
                        key={tool}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{ duration: 0.15 }}
                        className="inline-flex items-center gap-1 bg-[#1b2024]/80 backdrop-blur-sm border border-[#3e4850] pl-3 pr-1 py-1 rounded-full text-sm text-on-surface shadow-sm"
                      >
                        {tool}
                        <button 
                          onClick={() => removeTool(tool)} 
                          className="text-on-surface-variant hover:bg-error/20 hover:text-error transition-colors focus:outline-none flex items-center justify-center p-1 rounded-full"
                        >
                          <X size={12} />
                        </button>
                      </motion.span>
                    ))}
                  </AnimatePresence>
                  <input 
                    ref={toolInputRef}
                    type="text" 
                    value={toolInput}
                    onChange={(e) => setToolInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onFocus={() => setIsTagFocused(true)}
                    onBlur={() => setIsTagFocused(false)}
                    placeholder={tools.length === 0 ? "Search for a tool..." : "Add more..."}
                    className="bg-transparent border-none outline-none text-on-surface placeholder:text-[#3e4850] flex-1 min-w-[120px] text-sm focus:ring-0 px-2 py-1"
                  />
                </div>

                {/* Autocomplete Dropdown */}
                <AnimatePresence>
                  {isTagFocused && filteredSkills.length > 0 && (
                    <motion.div 
                      initial={{ opacity: 0, y: 4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="absolute top-[calc(100%+8px)] left-0 w-full max-h-[180px] overflow-y-auto bg-[#1b2024] border border-[#3e4850]/50 rounded-[16px] shadow-xl z-50 py-2 scrollbar-thin scrollbar-thumb-[#3e4850] scrollbar-track-transparent"
                    >
                      {filteredSkills.map(skill => (
                        <button
                          key={skill}
                          onMouseDown={(e) => {
                            e.preventDefault(); // Prevent input blur
                            handleAddToolFromSuggestion(skill);
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-on-surface hover:bg-primary-container/10 hover:text-primary transition-colors focus:bg-primary-container/10 focus:text-primary focus:outline-none"
                        >
                          {skill}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
            
          </div>

          {/* Submit Action */}
          <div className="mt-8">
            <SlideAction 
              disabled={!isFormValid} 
              onComplete={handleCreateJourney} 
            />
          </div>
        </div>
        </GlowCard>
      </motion.div>
    </motion.div>
  );
}
