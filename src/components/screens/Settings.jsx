import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Code2, GraduationCap, KeyRound, LogOut, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/axios';
import Button from '../ui/Button';

const LEVELS = [
  { id: 'BEGINNER', label: 'Beginner' },
  { id: 'INTERMEDIATE', label: 'Intermediate' },
  { id: 'ADVANCED', label: 'Advanced' },
];

const INPUT = 'w-full h-11 bg-[#0f1418]/60 backdrop-blur-md border border-[#2a3136]/80 hover:border-[#3e4850] focus:border-[#0ea5e9]/50 focus:bg-[#13171a] focus:shadow-[0_0_15px_rgba(14,165,233,0.1)] rounded-[14px] px-4 text-[14px] text-white placeholder:text-[#6b7c8a] outline-none transition-all duration-300';

function firstError(err, fallback) {
  const data = err?.response?.data;
  if (!data) return "Couldn't reach the server. Try again.";
  const value = data.detail || Object.values(data)[0];
  return (Array.isArray(value) ? value[0] : value) || fallback;
}

function Section({ icon: Icon, title, description, children }) {
  return (
    <section className="border border-[#1b2024] bg-[#0f1418]/40 rounded-2xl p-6 md:p-8">
      <div className="flex items-start gap-3 mb-6">
        <div className="w-9 h-9 flex-shrink-0 rounded-[12px] bg-[#0ea5e9]/10 border border-[#0ea5e9]/20 flex items-center justify-center text-[#0ea5e9]">
          <Icon size={17} />
        </div>
        <div>
          <h2 className="text-[16px] font-semibold text-white tracking-tight">{title}</h2>
          {description && <p className="text-[13px] text-[#6b7c8a] mt-0.5">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Row({ label, hint, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 border-t border-[#1b2024] first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <div className="text-[14px] font-medium text-[#dee3e9]">{label}</div>
        {hint && <div className="text-[12px] text-[#6b7c8a] mt-0.5">{hint}</div>}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full border transition-colors duration-300 outline-none focus-visible:ring-2 focus-visible:ring-[#0ea5e9]/60 ${
        checked ? 'bg-[#0ea5e9]/25 border-[#0ea5e9]/60' : 'bg-[#13171a] border-[#2a3136]'
      }`}
    >
      <span className={`absolute top-[3px] w-4 h-4 rounded-full transition-all duration-300 ${
        checked ? 'left-[23px] bg-[#0ea5e9] shadow-[0_0_8px_rgba(14,165,233,0.6)]' : 'left-[3px] bg-[#5b6670]'
      }`} />
    </button>
  );
}

function Saved({ show }) {
  return (
    <span className={`text-[12px] text-[#22c55e] flex items-center gap-1 transition-opacity duration-300 ${show ? 'opacity-100' : 'opacity-0'}`}>
      <Check size={13} /> Saved
    </span>
  );
}

export default function Settings() {
  const { user, updateProfile, logout } = useAuth();
  const navigate = useNavigate();
  const prefs = user?.preferences || {};

  // Preferences save on change
  const [prefSaved, setPrefSaved] = useState('');
  const [prefError, setPrefError] = useState('');
  const [toolInput, setToolInput] = useState('');

  // Password
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwState, setPwState] = useState({ busy: false, done: false, error: '' });

  const [widthReset, setWidthReset] = useState(false);

  const savePrefs = async (changes, key) => {
    setPrefError('');
    try {
      await updateProfile({ preferences: changes });
      setPrefSaved(key);
      setTimeout(() => setPrefSaved((k) => (k === key ? '' : k)), 1600);
    } catch (err) {
      setPrefError(firstError(err, "Couldn't save this setting."));
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) {
      setPwState({ busy: false, done: false, error: "The new passwords don't match." });
      return;
    }
    setPwState({ busy: true, done: false, error: '' });
    try {
      await api.post('/users/change_password/', { current_password: pw.current, new_password: pw.next });
      setPw({ current: '', next: '', confirm: '' });
      setPwState({ busy: false, done: true, error: '' });
    } catch (err) {
      setPwState({ busy: false, done: false, error: firstError(err, "Couldn't change your password.") });
    }
  };

  const tools = prefs.known_tools || [];
  const addTool = () => {
    const t = toolInput.trim();
    if (!t || tools.some((x) => x.toLowerCase() === t.toLowerCase()) || tools.length >= 20) return;
    setToolInput('');
    savePrefs({ known_tools: [...tools, t] }, 'tools');
  };

  const fontSize = prefs.editor_font_size || 14;

  return (
    <div className="flex-1 p-8 md:p-12 lg:px-xl max-w-container-max mx-auto w-full pt-16">
      <div className="max-w-[880px]">
      <header className="mb-10 animate-fade-up">
        <h1 className="text-[32px] md:text-[42px] font-bold text-white tracking-tight leading-tight mb-3">Settings</h1>
        <p className="text-[#88929b] text-[15px] md:text-[16px] font-medium">How curricula are built for you, the code editor, and your account.</p>
      </header>

      <div className="flex flex-col gap-6 animate-fade-up" style={{ animationDelay: '80ms' }}>
        <Section icon={GraduationCap} title="Learning" description="Filled in for you when you build a new curriculum.">
          <Row label="Default level" hint="How deep new curricula go">
            <div className="flex items-center gap-3">
              <Saved show={prefSaved === 'level'} />
              <div className="flex bg-[#0f1418] border border-[#2a3136] rounded-full p-1">
                {LEVELS.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => l.id !== prefs.default_level && savePrefs({ default_level: l.id }, 'level')}
                    className={`px-3.5 h-8 rounded-full text-[13px] font-semibold transition-colors duration-300 ${
                      prefs.default_level === l.id ? 'bg-[#0ea5e9]/15 text-[#0ea5e9]' : 'text-[#88929b] hover:text-white'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </Row>
          <div className="pt-4 border-t border-[#1b2024]">
            <div className="flex items-center justify-between mb-1">
              <div className="text-[14px] font-medium text-[#dee3e9]">Tools I already know</div>
              <Saved show={prefSaved === 'tools'} />
            </div>
            <div className="text-[12px] text-[#6b7c8a] mb-3">Lessons skip what you already know. Up to 20.</div>
            <div className="flex flex-wrap items-center gap-2 bg-[#0f1418]/60 border border-[#2a3136]/80 focus-within:border-[#0ea5e9]/50 rounded-[14px] p-2 transition-colors duration-300">
              {tools.map((t) => (
                <span key={t} className="flex items-center gap-1.5 bg-[#13171a] border border-[#2a3136] rounded-full pl-3 pr-1.5 h-8 text-[13px] text-[#dee3e9]">
                  {t}
                  <button
                    onClick={() => savePrefs({ known_tools: tools.filter((x) => x !== t) }, 'tools')}
                    aria-label={`Remove ${t}`}
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[#6b7c8a] hover:text-white hover:bg-white/10"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
              <input
                value={toolInput}
                onChange={(e) => setToolInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTool(); } }}
                onBlur={addTool}
                maxLength={60}
                placeholder={tools.length ? 'Add more...' : 'e.g. Git, SQL, React'}
                className="flex-1 min-w-[140px] h-8 bg-transparent px-2 text-[14px] text-white placeholder:text-[#6b7c8a] outline-none"
              />
            </div>
          </div>
        </Section>

        <Section icon={Code2} title="Code editor" description="The editor on Build and Break steps.">
          <Row label="Font size" hint={`${fontSize}px`}>
            <div className="flex items-center gap-3">
              <Saved show={prefSaved === 'font'} />
              <div className="flex items-center bg-[#0f1418] border border-[#2a3136] rounded-full">
                <button
                  onClick={() => fontSize > 11 && savePrefs({ editor_font_size: fontSize - 1 }, 'font')}
                  disabled={fontSize <= 11}
                  aria-label="Smaller"
                  className="w-9 h-9 flex items-center justify-center text-[#88929b] hover:text-white disabled:opacity-30"
                >
                  <Minus size={15} />
                </button>
                <span className="w-8 text-center text-[14px] font-semibold text-white tabular-nums">{fontSize}</span>
                <button
                  onClick={() => fontSize < 22 && savePrefs({ editor_font_size: fontSize + 1 }, 'font')}
                  disabled={fontSize >= 22}
                  aria-label="Bigger"
                  className="w-9 h-9 flex items-center justify-center text-[#88929b] hover:text-white disabled:opacity-30"
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>
          </Row>
          <div className="mb-4 rounded-[12px] bg-[#0a0f13] border border-[#1b2024] px-4 py-3 font-mono text-[#c4ccd4] overflow-hidden whitespace-nowrap" style={{ fontSize }}>
            <span className="text-[#c792ea]">def</span> <span className="text-[#82aaff]">greet</span>(name):{' '}
            <span className="text-[#c792ea]">return</span> <span className="text-[#c3e88d]">f&quot;Hello, {'{name}'}!&quot;</span>
          </div>
          <Row label="Wrap long lines" hint="Fit long lines to the editor's width instead of scrolling sideways">
            <div className="flex items-center gap-3">
              <Saved show={prefSaved === 'wrap'} />
              <Toggle label="Wrap long lines" checked={Boolean(prefs.editor_word_wrap)} onChange={(v) => savePrefs({ editor_word_wrap: v }, 'wrap')} />
            </div>
          </Row>
          <Row label="Minimap" hint="A small overview of the whole file on the right">
            <div className="flex items-center gap-3">
              <Saved show={prefSaved === 'minimap'} />
              <Toggle label="Minimap" checked={Boolean(prefs.editor_minimap)} onChange={(v) => savePrefs({ editor_minimap: v }, 'minimap')} />
            </div>
          </Row>
          {prefError && <p className="text-[13px] text-[#f87171] mt-2">{prefError}</p>}
        </Section>

        <Section icon={KeyRound} title="Password">
          <form onSubmit={changePassword} className="flex flex-col gap-4">
            <input
              type="password" autoComplete="current-password" placeholder="Current password" className={INPUT}
              value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })}
            />
            <div className="grid sm:grid-cols-2 gap-4">
              <input
                type="password" autoComplete="new-password" placeholder="New password" className={INPUT}
                value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })}
              />
              <input
                type="password" autoComplete="new-password" placeholder="New password again" className={INPUT}
                value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
              />
            </div>
            {pwState.error && <p className="text-[13px] text-[#f87171]">{pwState.error}</p>}
            {pwState.done && <p className="text-[13px] text-[#22c55e] flex items-center gap-1.5"><Check size={14} /> Your password was changed.</p>}
            <div>
              <Button type="submit" size="sm" icon={KeyRound} busy={pwState.busy} disabled={!pw.current || !pw.next || !pw.confirm}>
                Change password
              </Button>
            </div>
          </form>
        </Section>

        <Section icon={LogOut} title="Account">
          <Row label="Guide panel width" hint="Put the assistant panel back to its normal width">
            <Button
              variant="secondary" size="sm" icon={widthReset ? Check : RotateCcw}
              onClick={() => { localStorage.removeItem('projectm_assistant_width'); setWidthReset(true); }}
            >
              {widthReset ? 'Done' : 'Reset'}
            </Button>
          </Row>
          <Row label="Sign out" hint="You can sign back in at any time">
            <Button variant="danger" size="sm" icon={LogOut} onClick={() => { logout(); navigate('/auth'); }}>
              Sign out
            </Button>
          </Row>
        </Section>
      </div>
      <div className="h-16" />
      </div>
    </div>
  );
}
