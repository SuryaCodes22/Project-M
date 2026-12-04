import { useState } from 'react';
import { ArrowLeft, Share2, Settings, Link2, ExternalLink, RotateCcw, Trash2, FolderGit2, Check } from 'lucide-react';
import { SmartMenu } from '../ui/SmartMenu';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';

const ITEM = 'w-full text-left px-4 py-2.5 text-[13px] font-medium text-[#c4ccd4] hover:bg-white/5 hover:text-white transition-colors flex items-center gap-2.5';

// "owner/name" or "owner/name:sub/folder" -> the GitHub page
function repoUrl(repo) {
  if (!repo) return null;
  const [name, folder] = repo.split(':');
  return `https://github.com/${name}${folder ? `/tree/HEAD/${folder}` : ''}`;
}

export default function MacroTimeline({ title = 'Curriculum', completed = 0, total = 0, repo, projectId, onReset, onRemove }) {
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy this link:', window.location.href);
    }
  };
  const github = repoUrl(repo);
  const percent = total ? Math.round((Math.min(completed, total) / total) * 100) : 0;
  return (
    <motion.header 
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="h-[72px] flex-shrink-0 border-b border-[#2a3136] bg-[#0a0f13]/80 backdrop-blur-xl z-50 px-6 md:px-10 flex items-center justify-between shadow-[inset_0_-1px_0_rgba(255,255,255,0.02)]"
    >
      
      {/* Left Area: Navigation & Breadcrumb */}
      <div className="flex items-center gap-4 md:gap-6">
        <Link to="/dashboard" aria-label="Go back to Dashboard" className="group flex items-center gap-3 text-[#88929b] hover:text-white transition-colors">
          <div className="w-9 h-9 rounded-full bg-[#1b2024] border border-[#2a3136] flex items-center justify-center group-hover:bg-[#2a3136] transition-colors shadow-sm">
            <ArrowLeft size={18} strokeWidth={2} className="group-hover:-translate-x-0.5 transition-transform" />
          </div>
          <span className="text-[14px] font-bold uppercase tracking-widest hidden md:block">Dashboard</span>
        </Link>
        
        <div className="w-px h-6 bg-gradient-to-b from-transparent via-[#2a3136] to-transparent hidden md:block"></div>
        
        <div className="flex flex-col gap-0.5 justify-center">
          <h1 className="text-[16px] md:text-[18px] font-bold tracking-tight text-white truncate max-w-[50vw]">
            {title}
          </h1>
        </div>
      </div>

      {/* Right Area: Progress & Actions */}
      <div className="flex items-center gap-6">
        
        {/* Minimalist Progress Indicator */}
        <div className="hidden lg:flex items-center">
          <div className="flex flex-col gap-1.5 min-w-[180px]">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest">
              <div className="flex items-center gap-2">
                <span className="text-white">Curriculum</span>
                <span className="text-[#88929b]">{Math.min(completed, total)} / {total}</span>
              </div>
              <span className="text-[#0ea5e9] font-black text-[11px]">{percent}%</span>
            </div>
            <div className="w-full h-1 bg-[#1b2024] rounded-full overflow-hidden">
              <div className="h-full bg-[#0ea5e9] rounded-full shadow-[0_0_10px_rgba(14,165,233,0.5)] transition-all duration-500" style={{ width: `${percent}%` }} />
            </div>
          </div>
        </div>
          


        <div className="w-px h-6 bg-gradient-to-b from-transparent via-[#2a3136] to-transparent hidden md:block"></div>

        <div className="flex items-center gap-2">
          <SmartMenu
            menuWidth={230}
            trigger={
              <motion.button
                whileHover={{ scale: 1.05, y: -1 }}
                whileTap={{ scale: 0.95 }}
                className="relative w-9 h-9 rounded-full flex items-center justify-center text-[#88929b] hover:text-white hover:bg-white/10 transition-colors border border-transparent hover:border-white/5"
                aria-label="Share"
                title="Share"
              >
                {copied ? <Check size={16} strokeWidth={2.5} className="text-[#22c55e]" /> : <Share2 size={16} strokeWidth={2.5} />}
              </motion.button>
            }
          >
            <div className="py-1.5">
              <button className={ITEM} onClick={copyLink}><Link2 size={15} /> Copy link to this curriculum</button>
              {github && (
                <a className={ITEM} href={github} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Open the repository on GitHub</a>
              )}
            </div>
          </SmartMenu>
          <SmartMenu
            menuWidth={230}
            trigger={
              <motion.button
                whileHover={{ scale: 1.05, y: -1 }}
                whileTap={{ scale: 0.95 }}
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#88929b] hover:text-white hover:bg-white/10 transition-colors border border-transparent hover:border-white/5"
                aria-label="Curriculum settings"
                title="Curriculum settings"
              >
                <Settings size={16} strokeWidth={2.5} />
              </motion.button>
            }
          >
            <div className="py-1.5">
              {projectId && (
                <Link className={ITEM} to={`/projects/${projectId}/learn`}><FolderGit2 size={15} /> Project and other levels</Link>
              )}
              <button className={ITEM} onClick={onReset}><RotateCcw size={15} /> Start again from step 1</button>
              <div className="my-1.5 border-t border-[#2a3136]" />
              <button className={`${ITEM} !text-[#f87171] hover:!bg-[#f87171]/10`} onClick={onRemove}><Trash2 size={15} /> Remove from my dashboard</button>
            </div>
          </SmartMenu>
        </div>

      </div>
    </motion.header>
  );
}
