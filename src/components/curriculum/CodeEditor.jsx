import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Code2, Loader2, RefreshCw, Save } from 'lucide-react';
import api from '../../lib/axios';

const MonacoEditor = lazy(() => import('./MonacoEditor'));

function errorText(err) {
  if (!err?.response) return "Couldn't reach the server. Your changes are still here; try again.";
  return err.response.data?.detail || 'Something went wrong. Try again.';
}

function shortName(path) {
  return path.split('/').pop();
}

/**
 * Edit the step's files in the learner's own copy of the project, in the browser.
 * `firstFile` opens first; `focusText` puts the cursor on the first line containing it;
 * `reloadKey` changes when a Build/Break button changed the files on disk.
 */
export default function CodeEditor({ journeyId, nodeId, firstFile, focusText, reloadKey }) {
  const [files, setFiles] = useState([]);
  const [active, setActive] = useState(firstFile || null);
  // path -> { content (as saved), draft, version, key (the reloadKey it was loaded under) }
  const [docs, setDocs] = useState({});
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const inFlight = useRef(new Set());

  // A file loaded before a Build/Break button changed the files is out of date, unless it has
  // unsaved work (kept; saving it will ask first, because the file on disk is now different)
  const isCurrent = (d) => Boolean(d) && (d.key === reloadKey || d.draft !== d.content);
  const doc = active && isCurrent(docs[active]) ? docs[active] : null;
  const dirty = Boolean(doc && doc.draft !== doc.content);
  const anyDirty = Object.values(docs).some((d) => d.draft !== d.content);

  // The step's files, target first
  useEffect(() => {
    let cancelled = false;
    api.get(`/journeys/${journeyId}/files/`, { params: { node_id: nodeId } })
      .then(({ data }) => {
        if (cancelled) return;
        const list = data.files || [];
        const ordered = firstFile ? [firstFile, ...list.filter((f) => f !== firstFile)] : list;
        setFiles(ordered);
        setActive((cur) => cur || ordered[0] || null);
      })
      .catch((err) => { if (!cancelled) setError(errorText(err)); });
    return () => { cancelled = true; };
  }, [journeyId, nodeId, firstFile]);

  const load = useCallback(async (path) => {
    if (inFlight.current.has(path)) return;
    inFlight.current.add(path);
    try {
      const { data } = await api.get(`/journeys/${journeyId}/files/`, { params: { node_id: nodeId, path } });
      setDocs((prev) => ({
        ...prev, [path]: { content: data.content, draft: data.content, version: data.version, key: reloadKey },
      }));
      setConflict(false);
      setError('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      inFlight.current.delete(path);
    }
  }, [journeyId, nodeId, reloadKey]);

  // Open the active file when it's shown (first time, or after the files changed on disk)
  const needsLoad = Boolean(active) && !doc && !error;
  useEffect(() => {
    // load() only sets state after the request finishes (a normal fetch-on-show), not synchronously
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (needsLoad) load(active);
  }, [needsLoad, active, load]);

  // Don't lose unsaved work by closing the tab
  useEffect(() => {
    if (!anyDirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  const save = useCallback(async () => {
    if (!active || !doc || saving) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post(`/journeys/${journeyId}/files/`, {
        node_id: nodeId, path: active, content: doc.draft, version: doc.version,
      });
      setDocs((prev) => ({ ...prev, [active]: { ...prev[active], content: doc.draft, version: data.version } }));
      setSavedAt(Date.now());
      setConflict(false);
    } catch (err) {
      if (err?.response?.data?.code === 'changed') setConflict(true);
      else setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }, [active, doc, saving, journeyId, nodeId]);

  // The file changed on disk: keep my version (save over it) or take the one on disk
  const keepMine = async () => {
    if (!doc) return;
    setSaving(true);
    try {
      const { data: disk } = await api.get(`/journeys/${journeyId}/files/`, { params: { node_id: nodeId, path: active } });
      const { data } = await api.post(`/journeys/${journeyId}/files/`, {
        node_id: nodeId, path: active, content: doc.draft, version: disk.version,
      });
      setDocs((prev) => ({ ...prev, [active]: { ...prev[active], content: doc.draft, version: data.version } }));
      setSavedAt(Date.now());
      setConflict(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const setDraft = (value) => {
    setSavedAt(null);
    setDocs((prev) => ({ ...prev, [active]: { ...prev[active], draft: value } }));
  };

  return (
    <div className="border border-[#2a3136] rounded-md overflow-hidden bg-[#111518]">
      {/* File tabs + actions */}
      <div className="flex items-center justify-between gap-3 bg-[#1b2024] border-b border-[#2a3136] pr-2">
        <div className="flex items-center min-w-0 overflow-x-auto">
          <div className="flex items-center gap-1.5 px-3 text-[#88929b] flex-shrink-0">
            <Code2 size={14} />
          </div>
          {files.map((f) => {
            const d = docs[f];
            const changed = d && d.draft !== d.content;
            return (
              <button
                key={f}
                onClick={() => { setActive(f); setError(''); }}
                title={f}
                className={`flex items-center gap-1.5 px-3 py-2.5 font-mono text-[12px] border-r border-[#2a3136] whitespace-nowrap transition-colors ${
                  f === active ? 'bg-[#111518] text-white' : 'text-[#88929b] hover:text-[#dee3e9]'
                }`}
              >
                {shortName(f)}
                {changed && <span className="w-1.5 h-1.5 rounded-full bg-[#facc15]" title="Not saved" />}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          {savedAt && !dirty && (
            <span className="flex items-center gap-1 text-[12px] text-[#34d399]"><Check size={13} /> Saved</span>
          )}
          <button
            onClick={save}
            disabled={!dirty || saving}
            title="Save (Ctrl+S)"
            className="flex items-center gap-1.5 border border-[#0ea5e9]/50 bg-[#0ea5e9]/10 text-white rounded px-3 py-1 text-[12px] font-medium hover:bg-[#0ea5e9]/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save
          </button>
        </div>
      </div>

      {active && (
        <div className="px-4 py-1.5 font-mono text-[11px] text-[#5b6670] border-b border-[#2a3136] truncate">{active}</div>
      )}

      {conflict && (
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-[#facc15]/10 border-b border-[#facc15]/30 text-[13px] text-[#facc15]">
          <AlertTriangle size={15} />
          <span className="flex-1 min-w-[200px]">This file changed outside the editor since you opened it.</span>
          <button onClick={() => load(active)} className="flex items-center gap-1 underline hover:text-white">
            <RefreshCw size={13} /> Load the file (lose my changes)
          </button>
          <button onClick={keepMine} className="underline hover:text-white">Save mine over it</button>
        </div>
      )}
      {error && <div className="px-4 py-2 text-[13px] text-[#f87171] border-b border-[#2a3136]">{error}</div>}

      {doc ? (
        <Suspense fallback={<div className="h-[480px] flex items-center justify-center text-[#88929b]"><Loader2 size={18} className="animate-spin" /></div>}>
          <MonacoEditor path={active} value={doc.draft} onChange={setDraft} onSave={save} focusText={focusText} />
        </Suspense>
      ) : (
        <div className="h-[480px] flex items-center justify-center text-[#88929b]">
          {needsLoad ? <Loader2 size={18} className="animate-spin" /> : files.length === 0 && !error ? 'No files for this step.' : null}
        </div>
      )}
    </div>
  );
}
