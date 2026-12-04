import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, Clock, FileSearch, GraduationCap, Loader2, Plus, RotateCcw, Sparkles, X,
} from 'lucide-react';
import api from '../../lib/axios';

const LEVELS = [
  { id: 'BEGINNER', label: 'Beginner', hint: 'New to programming. Small steps, lots of explanation.' },
  { id: 'INTERMEDIATE', label: 'Intermediate', hint: 'Know the basics. Learn how real apps fit together.' },
  { id: 'ADVANCED', label: 'Advanced', hint: 'Comfortable coding. Focus on design and best practices.' },
];

const STAGES = [
  { id: 'reading', label: 'Scan the repository' },
  { id: 'notes', label: 'AI reads every file, line by line' },
  { id: 'planning', label: 'Plan the modules' },
  { id: 'setup', label: 'Write the setup guide' },
  { id: 'tour', label: 'Write the app tour' },
  { id: 'modules', label: 'Write lessons, builds and break & fix steps' },
  { id: 'saving', label: 'Save your curriculum' },
];

const ACTIVE = ['PENDING', 'RUNNING', 'WAITING'];

function errorText(err) {
  const data = err?.response?.data;
  if (data?.user_project) return [].concat(data.user_project).join(' ');
  return data?.detail || 'Something went wrong. Try again.';
}

function BuildForm({ onStart, starting, error }) {
  const [level, setLevel] = useState('INTERMEDIATE');
  const [tools, setTools] = useState([]);
  const [toolInput, setToolInput] = useState('');
  const [goal, setGoal] = useState('');

  const addTool = () => {
    const t = toolInput.trim();
    if (t && !tools.includes(t) && tools.length < 20) setTools([...tools, t]);
    setToolInput('');
  };

  return (
    <div className="flex flex-col gap-8">
      <div>
        <div className="text-[13px] font-semibold text-white mb-3">Your level</div>
        <div className="grid gap-3 sm:grid-cols-3">
          {LEVELS.map((l) => (
            <button
              key={l.id}
              onClick={() => setLevel(l.id)}
              className={`text-left rounded-md border p-4 transition-colors ${
                level === l.id ? 'border-[#0ea5e9]/60 bg-[#0ea5e9]/10' : 'border-[#2a3136] bg-[#0f1418] hover:border-[#3e4850]'
              }`}
            >
              <div className={`text-[15px] font-semibold mb-1 ${level === l.id ? 'text-white' : 'text-[#dee3e9]'}`}>{l.label}</div>
              <div className="text-[13px] text-[#88929b] leading-snug">{l.hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="text-[13px] font-semibold text-white mb-1">What do you already know? <span className="text-[#5b6670] font-normal">(optional)</span></div>
        <p className="text-[13px] text-[#88929b] mb-3">We use these to explain new ideas with things you know.</p>
        <div className="flex flex-wrap items-center gap-2 border border-[#2a3136] bg-[#0f1418] rounded-md p-2 focus-within:border-[#0ea5e9]/50">
          {tools.map((t) => (
            <span key={t} className="flex items-center gap-1 bg-[#1b2024] border border-[#2a3136] rounded px-2 py-1 text-[13px] text-[#dee3e9]">
              {t}
              <button onClick={() => setTools(tools.filter((x) => x !== t))} className="text-[#88929b] hover:text-white" aria-label={`Remove ${t}`}>
                <X size={12} />
              </button>
            </span>
          ))}
          <input
            value={toolInput}
            onChange={(e) => setToolInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTool(); }
              if (e.key === 'Backspace' && !toolInput && tools.length) setTools(tools.slice(0, -1));
            }}
            onBlur={addTool}
            placeholder={tools.length ? '' : 'e.g. Python basics, HTML, React'}
            maxLength={60}
            className="flex-1 min-w-[160px] bg-transparent outline-none text-[14px] text-white placeholder:text-[#5b6670] px-1 py-1"
          />
        </div>
      </div>

      <div>
        <div className="text-[13px] font-semibold text-white mb-1">Your goal <span className="text-[#5b6670] font-normal">(optional)</span></div>
        <input
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          maxLength={200}
          placeholder="e.g. Get a job as a backend developer"
          className="w-full border border-[#2a3136] bg-[#0f1418] focus:border-[#0ea5e9]/50 rounded-md px-3 py-2.5 text-[14px] text-white placeholder:text-[#5b6670] outline-none"
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 text-[14px] text-[#f87171]">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-4 flex-wrap border-t border-[#2a3136] pt-6">
        <p className="text-[13px] text-[#88929b] flex items-center gap-2">
          <Clock size={14} /> Takes about 20–60 minutes. You can leave this page.
        </p>
        <button
          onClick={() => onStart({ level, known_tools: tools, goal: goal.trim() })}
          disabled={starting}
          className="bg-white text-black font-semibold text-[14px] px-6 py-2.5 rounded hover:bg-[#e2e8f0] transition-colors flex items-center gap-2 disabled:opacity-60"
        >
          {starting ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
          Build my curriculum
        </button>
      </div>
    </div>
  );
}

function BuildProgress({ build, onRetry, retrying }) {
  const current = STAGES.findIndex((s) => s.id === build.stage);
  const failed = build.status === 'FAILED';
  const waiting = build.status === 'WAITING';

  return (
    <div className="flex flex-col gap-8">
      <div>
        <div className="flex items-center justify-between text-[12px] font-bold uppercase tracking-widest mb-2">
          <span className={failed ? 'text-[#f87171]' : waiting ? 'text-[#facc15]' : 'text-[#0ea5e9]'}>
            {failed ? 'Stopped' : waiting ? 'Paused' : 'Building'}
          </span>
          <span className="text-white">{build.progress}%</span>
        </div>
        <div className="w-full h-1.5 bg-[#1b2024] rounded-full overflow-hidden">
          <motion.div
            className={`h-full rounded-full ${failed ? 'bg-[#f87171]' : waiting ? 'bg-[#facc15]' : 'bg-[#0ea5e9]'}`}
            initial={false}
            animate={{ width: `${Math.max(2, build.progress)}%` }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          />
        </div>
        <p className="text-[15px] text-[#dee3e9] mt-4">{build.message || 'Starting...'}</p>
        {waiting && build.retry_at && (
          <p className="text-[13px] text-[#88929b] mt-1">
            We use free AI models, which have usage limits. It continues by itself at {new Date(build.retry_at).toLocaleTimeString()}.
          </p>
        )}
      </div>

      <ol className="flex flex-col gap-1">
        {STAGES.map((s, i) => {
          const done = current > i || build.status === 'COMPLETED';
          const now = current === i && !done;
          return (
            <li key={s.id} className="flex items-center gap-3 py-2">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 border ${
                done ? 'bg-[#0ea5e9] border-[#0ea5e9] text-[#0a0f13]'
                  : now ? (failed ? 'border-[#f87171] text-[#f87171]' : 'border-[#0ea5e9] text-[#0ea5e9]')
                    : 'border-[#2a3136] text-[#3e4850]'
              }`}>
                {done ? <Check size={13} strokeWidth={3} />
                  : now ? (failed ? <X size={13} /> : waiting ? <Clock size={12} /> : <Loader2 size={13} className="animate-spin" />)
                    : <span className="text-[11px] font-bold">{i + 1}</span>}
              </span>
              <span className={`text-[14px] ${done ? 'text-[#88929b]' : now ? 'text-white font-medium' : 'text-[#5b6670]'}`}>{s.label}</span>
            </li>
          );
        })}
      </ol>

      {failed && (
        <div className="border border-[#f87171]/30 bg-[#f87171]/5 rounded-md p-4 flex flex-col gap-3">
          <p className="text-[14px] text-[#fca5a5]">{build.error || 'The build stopped.'}</p>
          <button
            onClick={onRetry}
            disabled={retrying}
            className="self-start flex items-center gap-2 border border-[#2a3136] rounded-md px-4 py-2 text-[14px] text-white hover:bg-white/5 disabled:opacity-50"
          >
            {retrying ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
            Continue from where it stopped
          </button>
        </div>
      )}
    </div>
  );
}

export default function BuildCurriculum() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [builds, setBuilds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, b] = await Promise.all([
        api.get(`/projects/${projectId}/`),
        api.get('/curriculum-builds/', { params: { project: projectId } }),
      ]);
      setProject(p.data);
      setBuilds(Array.isArray(b.data) ? b.data : b.data.results || []);
    } catch (err) {
      setLoadError(err?.response?.status === 404 ? 'Project not found.' : 'Could not load this project.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const latest = builds[0];
  const isActive = latest && ACTIVE.includes(latest.status);

  // Poll while a build is running
  useEffect(() => {
    if (!isActive) return undefined;
    const timer = setInterval(async () => {
      try {
        const { data } = await api.get(`/curriculum-builds/${latest.id}/`);
        setBuilds((prev) => [data, ...prev.slice(1)]);
      } catch (err) {
        console.error('Failed to check build progress:', err);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [isActive, latest?.id]);

  const start = async (options) => {
    setStarting(true);
    setStartError('');
    try {
      const { data } = await api.post('/curriculum-builds/', { user_project: projectId, ...options });
      setBuilds((prev) => [data, ...prev.filter((b) => b.id !== data.id)]);
      setShowForm(false);
    } catch (err) {
      setStartError(errorText(err));
    } finally {
      setStarting(false);
    }
  };

  const retry = async () => {
    setRetrying(true);
    try {
      const { data } = await api.post(`/curriculum-builds/${latest.id}/retry/`);
      setBuilds((prev) => [data, ...prev.slice(1)]);
    } catch (err) {
      console.error('Failed to retry build:', err);
    } finally {
      setRetrying(false);
    }
  };

  const finished = builds.filter((b) => b.status === 'COMPLETED' && b.journey);
  const view = showForm || (!latest && !loading) ? 'form' : isActive || latest?.status === 'FAILED' ? 'progress' : 'done';

  return (
    <div className="flex-1 p-8 md:p-12 max-w-[860px] mx-auto w-full pt-16">
      <Link to="/projects" className="text-[#88929b] hover:text-white text-[13px] font-medium flex items-center gap-2 w-fit mb-8 group">
        <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" /> My Projects
      </Link>

      {loading ? (
        <div className="flex justify-center py-24"><Loader2 size={24} className="animate-spin text-[#0ea5e9]" /></div>
      ) : loadError ? (
        <p className="text-[#88929b] text-[15px]">{loadError}</p>
      ) : (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div className="mb-10">
            <div className="text-[#0ea5e9] font-mono text-[13px] uppercase tracking-wider font-semibold mb-3 flex items-center gap-2">
              <GraduationCap size={16} /> Turn this project into a curriculum
            </div>
            <h1 className="text-[32px] md:text-[36px] font-bold text-white tracking-tight leading-tight mb-3">{project.title}</h1>
            <p className="text-[16px] text-[#88929b] leading-relaxed">
              The AI reads every file of the project, then writes a course around it: run the app, take a tour,
              learn each part, rebuild real functions, fix bugs we add, and review how it was written.
            </p>
          </div>

          <div className="border border-[#2a3136] bg-[#0f1418]/60 backdrop-blur-md rounded-lg p-6 md:p-8">
            {view === 'form' && <BuildForm onStart={start} starting={starting} error={startError} />}
            {view === 'progress' && <BuildProgress build={latest} onRetry={retry} retrying={retrying} />}
            {view === 'done' && (
              <div className="flex flex-col gap-6">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-[#34d399]/10 border border-[#34d399]/40 flex items-center justify-center">
                    <Check size={20} className="text-[#34d399]" />
                  </span>
                  <div>
                    <div className="text-[18px] font-semibold text-white">Your curriculum is ready</div>
                    <div className="text-[14px] text-[#88929b]">{latest?.message}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  {latest?.journey && (
                    <button
                      onClick={() => navigate(`/curriculum/${latest.journey}`)}
                      className="bg-white text-black font-semibold text-[14px] px-6 py-2.5 rounded hover:bg-[#e2e8f0] transition-colors flex items-center gap-2"
                    >
                      Start learning <ArrowRight size={16} />
                    </button>
                  )}
                  <button
                    onClick={() => setShowForm(true)}
                    className="border border-[#2a3136] text-[#dee3e9] text-[14px] font-medium px-5 py-2.5 rounded hover:bg-white/5 flex items-center gap-2"
                  >
                    <Plus size={16} /> Build another level
                  </button>
                </div>
              </div>
            )}
          </div>

          {finished.length > 1 && (
            <div className="mt-8">
              <div className="text-[12px] font-bold uppercase tracking-widest text-[#6b7c8a] mb-3 flex items-center gap-2">
                <FileSearch size={14} /> Earlier curricula for this project
              </div>
              <div className="flex flex-col gap-2">
                {finished.slice(1).map((b) => (
                  <Link key={b.id} to={`/curriculum/${b.journey}`} className="flex items-center justify-between border border-[#2a3136] rounded-md px-4 py-3 hover:bg-white/[0.02]">
                    <span className="text-[14px] text-[#dee3e9]">{b.level.charAt(0) + b.level.slice(1).toLowerCase()} · {new Date(b.created_at).toLocaleDateString()}</span>
                    <ArrowRight size={14} className="text-[#88929b]" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
