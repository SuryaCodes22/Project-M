import { useState, useMemo, useEffect } from 'react';
import { Search, Plus, Trash2, CheckCircle2, Archive, FolderGit2, X, Loader2, AlertCircle, GraduationCap } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { GlowCard } from '../ui/GlowCard';
import api from '../../lib/axios';

const GithubIcon = ({ size = 24, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"></path>
  </svg>
);

export default function Projects() {
  const location = useLocation();
  const importUrl = location.state?.importUrl;
  const [searchQuery, setSearchQuery] = useState('');
  // Arriving from "New journey" with a GitHub URL opens the import box with it filled in
  const [isImportModalOpen, setIsImportModalOpen] = useState(Boolean(importUrl));

  // Analysis State
  const [repoUrl, setRepoUrl] = useState(importUrl || '');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [analysisError, setAnalysisError] = useState(null);
  const [pollingIntervalId, setPollingIntervalId] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const resetAnalysisState = () => {
    setRepoUrl('');
    setIsAnalyzing(false);
    setAnalysisResult(null);
    setAnalysisError(null);
    if (pollingIntervalId) {
      clearInterval(pollingIntervalId);
      setPollingIntervalId(null);
    }
  };

  const handleCloseModal = () => {
    setIsImportModalOpen(false);
    resetAnalysisState();
  };

  const handleSaveProject = async () => {
    if (!analysisResult) return;
    
    if (analysisResult.verdict === 'REJECTED' || isSaving || isAlreadySaved) return;

    setIsSaving(true);
    try {
      // The server attaches the saved analysis result itself (manifest_config)
      const response = await api.post('/projects/', {
        title: analysisResult.repo?.split('/').pop() || repoUrl.split('/').pop() || 'Imported Project',
        description: analysisResult.summary || '',
        github_url: analysisResult.url || repoUrl,
      });
      setRepositories(prev => [response.data, ...prev]);
      handleCloseModal();
    } catch (err) {
      console.error("Failed to save project", err);
      const data = err.response?.data;
      const message = data?.github_url?.[0] || data?.detail || "Failed to save project";
      alert(message);
    } finally {
      setIsSaving(false);
    }
  };

  // Stop polling after ~3 minutes (e.g. if the background worker isn't running)
  const MAX_POLLS = 72;

  const startAnalysis = async () => {
    if (!repoUrl) return;
    
    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisResult(null);

    try {
      // 1. Trigger the background job
      const response = await api.post('/analyze/', { repo_url: repoUrl });
      const analysisId = response.data.id;

      // 2. Poll every 2.5 seconds
      let polls = 0;
      const interval = setInterval(async () => {
        polls += 1;
        if (polls > MAX_POLLS) {
          clearInterval(interval);
          setIsAnalyzing(false);
          setAnalysisError("The analysis is taking too long. Please try again in a moment.");
          return;
        }
        try {
          const pollRes = await api.get(`/analyze/${analysisId}/`);
          const status = pollRes.data.status;

          if (status === 'COMPLETED') {
            clearInterval(interval);
            setIsAnalyzing(false);
            setAnalysisResult(pollRes.data.result);
          } else if (status === 'FAILED') {
            clearInterval(interval);
            setIsAnalyzing(false);
            setAnalysisError(pollRes.data.error_message || "Analysis failed.");
          }
          // if PENDING or PROCESSING, do nothing and wait for next tick
        } catch (pollErr) {
          console.error("Polling error", pollErr);
          clearInterval(interval);
          setIsAnalyzing(false);
          setAnalysisError("Network error while checking status.");
        }
      }, 2500);

      setPollingIntervalId(interval);

    } catch (err) {
      console.error("Failed to start analysis", err);
      setIsAnalyzing(false);
      
      // Extract error message from API if available
      const errMsg = err.response?.data?.repo_url?.[0]
        || err.response?.data?.detail
        || "Failed to connect to analyzer service.";
      
      setAnalysisError(typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg));
    }
  };

  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (pollingIntervalId) clearInterval(pollingIntervalId);
    };
  }, [pollingIntervalId]);

  // Real Data from API
  const [repositories, setRepositories] = useState([]);
  
  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const response = await api.get('/projects/');
        setRepositories(response.data);
      } catch (err) {
        console.error("Failed to fetch projects", err);
      }
    };
    fetchProjects();
  }, []);

  const deleteRepository = async (id) => {
    try {
      await api.delete(`/projects/${id}/`);
      const updated = repositories.filter(repo => repo.id !== id);
      setRepositories(updated);
    } catch(err) {
      console.error("Failed to delete project", err);
    }
  };

  // Is the analyzed repo already in the user's projects?
  const savedUrl = analysisResult?.url?.toLowerCase();
  const isAlreadySaved = Boolean(savedUrl) && Array.isArray(repositories)
    && repositories.some(repo => repo?.github_url?.toLowerCase() === savedUrl);

  const filteredRepos = useMemo(() => {
    if (!Array.isArray(repositories)) return [];
    return repositories.filter(repo => {
      const nameMatch = repo?.title ? repo.title.toLowerCase().includes(searchQuery.toLowerCase()) : false;
      return nameMatch;
    });
  }, [repositories, searchQuery]);

  return (
    <div className="flex-1 p-8 md:p-12 lg:px-xl max-w-container-max mx-auto w-full pt-16 relative">
      
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 animate-fade-up">
        <div>
          <h1 className="text-[28px] md:text-[34px] font-semibold text-white tracking-tight mb-2">
            My Projects
          </h1>
          <p className="text-[#88929b] text-[14px] md:text-[15px] font-medium leading-relaxed max-w-2xl">
            Your library of analyzed GitHub repositories. These verified codebases form the foundation of your learning curriculums.
          </p>
        </div>
        
        <button 
          onClick={() => setIsImportModalOpen(true)}
          className="group relative inline-flex h-11 items-center justify-center overflow-hidden rounded-full bg-[#0f1418] px-8 font-medium text-white border border-[#2a3136] hover:border-[#0ea5e9] transition-all duration-300 hover:shadow-[0_0_20px_rgba(14,165,233,0.3)] hover:scale-105"
        >
          <div className="absolute inset-0 flex h-full w-full justify-center [transform:skew(-12deg)_translateX(-100%)] group-hover:duration-700 group-hover:[transform:skew(-12deg)_translateX(100%)]">
            <div className="relative h-full w-12 bg-white/10" />
          </div>
          <Plus size={18} className="mr-2 text-[#0ea5e9] group-hover:text-[#38bdf8] transition-colors relative z-10" />
          <span className="text-[14px] md:text-[15px] font-bold tracking-wide relative z-10">Import Repository</span>
        </button>
      </div>

      {/* Ultra-Sleek Search Bar */}
      <div className="mb-10 animate-fade-up" style={{ animationDelay: '100ms' }}>
        <div className="relative w-full max-w-[480px] group flex items-center">
          <div className="absolute left-5 z-10 flex items-center justify-center pointer-events-none">
            <Search size={18} className="text-[#6b7c8a] group-focus-within:text-[#0ea5e9] transition-colors duration-300" />
          </div>
          <input 
            type="text" 
            placeholder="Search repositories..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#0f1418]/60 backdrop-blur-md border border-[#2a3136]/80 focus:border-[#0ea5e9]/50 focus:bg-[#13171a] rounded-[16px] pl-12 pr-6 py-3.5 text-[14px] font-medium text-white placeholder:text-[#6b7c8a] outline-none transition-all duration-300 shadow-sm focus:shadow-[0_0_15px_rgba(14,165,233,0.1)] hover:border-[#3e4850]"
          />
        </div>
      </div>

      {/* Table-Style List View */}
      <div className="flex flex-col animate-fade-up" style={{ animationDelay: '200ms' }}>
        {filteredRepos.length > 0 && (
          <div className="flex items-center justify-between px-6 pb-3 mb-2 border-b border-white/5 text-[11px] font-bold text-[#6b7c8a] uppercase tracking-widest">
            <div className="flex-1">Repository</div>
            <div className="w-32 flex justify-end mr-6">Status</div>
            <div className="w-32 flex justify-end">Actions</div>
          </div>
        )}

        <AnimatePresence>
          {filteredRepos.length > 0 ? (
            filteredRepos.map((repo, index) => (
              <motion.div
                key={repo.id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98, duration: 0.2 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
                className="group flex items-center justify-between py-4 px-6 border-b border-white/5 hover:bg-white/[0.02] transition-colors duration-300"
              >
                
                {/* Left: Repo Info */}
                <div className="flex items-center gap-4 flex-1 min-w-0">
                  <div className="flex items-center justify-center flex-shrink-0 text-[#6b7c8a] group-hover:text-[#0ea5e9] transition-colors mt-0.5">
                    <FolderGit2 size={18} strokeWidth={2} />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <h3 className="text-[15px] font-semibold text-[#dee3e9] group-hover:text-white transition-colors truncate mb-0.5">
                      {repo.title}
                    </h3>
                    <p className="text-[14px] text-[#88929b] truncate">
                      {repo.description}
                    </p>
                  </div>
                </div>

                {/* Middle & Right: Status and Actions */}
                <div className="flex items-center flex-shrink-0">
                  
                  {/* Status Badge */}
                  <div className="flex items-center justify-end w-32 mr-6">
                    {repo.local_path ? (
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 size={14} strokeWidth={2.5} className="text-emerald-500" />
                        <span className="text-[11px] font-bold text-emerald-500 uppercase tracking-wider">Downloaded</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 animate-pulse">
                        <Archive size={14} strokeWidth={2.5} className="text-amber-500" />
                        <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider">Downloading...</span>
                      </div>
                    )}
                  </div>
                  
                  {/* Actions */}
                  <div className="flex items-center justify-end gap-1 w-32">
                    {repo.local_path && (
                      <Link
                        to={`/projects/${repo.id}/learn`}
                        className="p-2 text-[#6b7c8a] hover:text-[#0ea5e9] hover:bg-[#0ea5e9]/10 rounded-lg transition-all duration-300"
                        title="Learn from this project"
                      >
                        <GraduationCap size={16} />
                      </Link>
                    )}
                    <a 
                      href={repo.github_url} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="p-2 text-[#6b7c8a] hover:text-white hover:bg-white/5 rounded-lg transition-all duration-300"
                      title="View on GitHub"
                    >
                      <GithubIcon size={16} />
                    </a>
                    
                    <button 
                      onClick={() => deleteRepository(repo.id)}
                      className="p-2 text-[#6b7c8a] hover:text-error hover:bg-error/10 rounded-lg transition-all duration-300"
                      title="Remove Repository"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                </div>

              </motion.div>
            ))
          ) : (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center justify-center py-20 text-center"
            >
              <div className="w-16 h-16 bg-[#0f1418] rounded-full flex items-center justify-center mb-5 border border-[#2a3136]/50 shadow-inner">
                <FolderGit2 size={24} className="text-[#6b7c8a]" />
              </div>
              <h3 className="text-[16px] font-bold text-[#dee3e9] mb-1.5">No repositories found</h3>
              <p className="text-[#6b7c8a] text-[14px] max-w-[320px] leading-relaxed">
                {searchQuery ? "No imported projects match your search criteria." : "You haven't imported any GitHub repositories yet. Get started by clicking the import button."}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="h-24 w-full"></div>

      {/* Import Modal */}
      <AnimatePresence>
        {isImportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center px-4 py-8 overflow-y-auto">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={!isAnalyzing ? handleCloseModal : undefined}
              className="fixed inset-0 bg-[#0a0f13]/80 backdrop-blur-sm"
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: "spring", bounce: 0, duration: 0.5 }}
              className="relative w-full max-w-[540px] z-10 my-auto"
            >
              <GlowCard 
                customSize={true} 
                glowColor={analysisResult ? (analysisResult.verdict === 'REJECTED' ? "error" : "success") : analysisError ? "error" : "primary"}
                interactive={false} 
                className="w-full !p-8 shadow-2xl !bg-[#1b2024]/95 !border-0"
              >
                <div className="relative z-10 w-full">
                  <div className="flex justify-between items-center mb-7">
                    <h2 className="font-h3 text-[24px] text-white font-semibold tracking-[-0.02em]">
                      {analysisResult ? "Analysis Complete" : "Import Repository"}
                    </h2>
                    {!isAnalyzing && (
                      <button onClick={handleCloseModal} className="text-[#88929b] hover:text-white transition-colors focus:outline-none p-1.5 rounded-full hover:bg-white/5 -mr-1.5">
                        <X size={22} />
                      </button>
                    )}
                  </div>

                  {/* LOADING STATE */}
                  {isAnalyzing && (
                    <div className="flex flex-col items-center justify-center py-10 space-y-4">
                      <Loader2 size={40} className="text-[#0ea5e9] animate-spin" />
                      <p className="text-[#88929b] text-[15px] animate-pulse">Analyzing repository structure & generating curriculum...</p>
                    </div>
                  )}

                  {/* ERROR STATE */}
                  {!isAnalyzing && analysisError && (
                    <div className="mb-6 p-4 bg-error/10 border border-error/20 rounded-xl flex items-start gap-3 text-error">
                      <AlertCircle size={20} className="mt-0.5 flex-shrink-0" />
                      <div>
                        <h4 className="font-bold text-[14px] mb-1">Analysis Failed</h4>
                        <p className="text-[13px] opacity-90">{analysisError}</p>
                      </div>
                    </div>
                  )}

                  {/* RESULT STATE */}
                  {!isAnalyzing && analysisResult && (
                    <div className="space-y-6 animate-fade-up">
                      <div className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-white/10">
                        <span className="text-[#88929b] text-[14px]">Verdict</span>
                        <div className="flex flex-wrap justify-end gap-2">
                          {analysisResult.visibility === 'PRIVATE_ONLY' && (
                            <span className="px-3 py-1 rounded-full text-[13px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400">
                              Private only
                            </span>
                          )}
                          {analysisResult.difficulty && analysisResult.verdict !== 'REJECTED' && (
                            <span className="px-3 py-1 rounded-full text-[13px] font-bold uppercase tracking-wider bg-blue-500/20 text-blue-400">
                              {analysisResult.difficulty}
                            </span>
                          )}
                          <span className={`px-3 py-1 rounded-full text-[13px] font-bold uppercase tracking-wider ${
                            analysisResult.verdict === 'ACCEPTED' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-error/20 text-error'
                          }`}>
                            {analysisResult.verdict === 'ACCEPTED' ? 'Accepted' : 'Rejected'}
                          </span>
                        </div>
                      </div>

                      {analysisResult.verdict === 'REJECTED' && analysisResult.reject_reasons?.length > 0 && (
                        <div className="p-4 bg-error/10 border border-error/20 rounded-xl flex items-start gap-3 text-error">
                          <AlertCircle size={20} className="mt-0.5 flex-shrink-0" />
                          <div>
                            <h4 className="font-bold text-[14px] mb-1">Why it can't be used</h4>
                            <ul className="text-[13px] opacity-90 space-y-1">
                              {analysisResult.reject_reasons.map(reason => (
                                <li key={reason}>{reason}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}

                      {analysisResult.summary && (
                        <div className="space-y-2">
                          <h4 className="text-[14px] font-medium text-white">Summary</h4>
                          <div className="p-4 bg-[#0f1418] rounded-xl border border-[#2a3136] text-[14px] text-[#88929b] leading-relaxed max-h-[200px] overflow-y-auto">
                            {analysisResult.summary}
                          </div>
                        </div>
                      )}

                      {analysisResult.verdict === 'ACCEPTED' && [...(analysisResult.technologies || []), ...(analysisResult.concepts || [])].length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-[14px] font-medium text-white">What you'll learn</h4>
                          <div className="flex flex-wrap gap-2">
                            {[...new Set([...(analysisResult.technologies || []), ...(analysisResult.concepts || [])])].map(tag => (
                              <span key={tag} className="px-2.5 py-1 text-[12px] font-medium text-[#0ea5e9] bg-[#0ea5e9]/10 rounded-md border border-[#0ea5e9]/20">
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {analysisResult.verdict === 'ACCEPTED' && analysisResult.warnings?.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-[14px] font-medium text-white">Good to know</h4>
                          <div className="p-4 bg-[#0f1418] rounded-xl border border-[#2a3136] text-[14px] text-[#88929b] leading-relaxed max-h-[200px] overflow-y-auto">
                            <ul className="list-disc pl-4 space-y-1">
                              {analysisResult.warnings.map(warning => (
                                <li key={warning}>{warning}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}

                      <div className="pt-4 flex gap-3">
                        <button 
                          onClick={handleCloseModal}
                          className="flex-1 h-[48px] bg-white/5 hover:bg-white/10 text-white rounded-[14px] font-medium transition-colors"
                        >
                          Close
                        </button>
                        <button
                          onClick={handleSaveProject}
                          disabled={analysisResult.verdict === 'REJECTED' || isSaving || isAlreadySaved}
                          className="flex-1 h-[48px] bg-[#0ea5e9] hover:bg-[#0284c7] disabled:bg-[#3e4850] disabled:text-[#88929b] disabled:cursor-not-allowed text-white rounded-[14px] font-medium transition-colors flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 size={18} />
                          {isAlreadySaved ? 'Already saved' : isSaving ? 'Saving...' : 'Save Project'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* INPUT STATE */}
                  {!isAnalyzing && !analysisResult && (
                    <>
                      <p className="text-[14px] text-[#88929b] mb-6 leading-relaxed">
                        Paste a public GitHub repository URL. Our engine will analyze the codebase and construct a personalized learning curriculum.
                      </p>

                      <div className="space-y-6">
                        <div className="space-y-2">
                          <label className="block text-[14px] font-medium text-[#88929b]">Repository URL</label>
                          <input 
                            type="url" 
                            value={repoUrl}
                            onChange={(e) => setRepoUrl(e.target.value)}
                            placeholder="https://github.com/username/repo" 
                            className="w-full h-12 bg-[#0f1418]/40 backdrop-blur-md border border-[#3e4850]/50 focus:border-[#0ea5e9] focus:ring-1 focus:ring-[#0ea5e9] rounded-[16px] px-4 text-white placeholder:text-[#3e4850] outline-none transition-all shadow-inner"
                          />
                        </div>
                        
                        <div className="mt-8">
                          <button 
                            onClick={startAnalysis}
                            disabled={!repoUrl}
                            className="w-full h-[52px] bg-[#0ea5e9] hover:bg-[#0284c7] disabled:bg-[#3e4850] disabled:text-[#88929b] text-white rounded-[16px] font-bold text-[15px] transition-colors shadow-[0_4px_20px_rgba(14,165,233,0.3)] flex items-center justify-center gap-2"
                          >
                            <FolderGit2 size={18} />
                            Analyze & Import
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </GlowCard>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
