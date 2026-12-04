import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug, Check, Clock, Code2, FileCode2, GitCompare, Hammer, Loader2, Lock, RotateCcw, ShieldCheck, Syringe, Wand2,
} from 'lucide-react';
import NodeLayout from '../layout/NodeLayout';
import BlockList from './blocks';
import { STEP_LABELS, blockHeading, langFromFile, stepBlocks } from './utils';
import CodeView from './CodeView';
import CodeEditor from './CodeEditor';
import Markdown from './Markdown';
import api from '../../lib/axios';

const SUBTITLE_COLORS = {
  build: 'text-[#34d399]', break: 'text-[#f87171]', review: 'text-[#a78bfa]', setup: 'text-[#0ea5e9]',
};

function errorText(err) {
  return err?.response?.data?.detail || 'Something went wrong. Try again.';
}

function ActionButton({ icon: Icon, children, onClick, busy, tone = 'default', disabled }) {
  const tones = {
    default: 'border-[#2a3136] text-[#dee3e9] hover:border-[#3e4850] hover:bg-white/[0.03]',
    primary: 'border-[#0ea5e9]/50 bg-[#0ea5e9]/10 text-white hover:bg-[#0ea5e9]/20',
    danger: 'border-[#f87171]/40 bg-[#f87171]/10 text-white hover:bg-[#f87171]/20',
    good: 'border-[#34d399]/40 bg-[#34d399]/10 text-white hover:bg-[#34d399]/20',
  };
  return (
    <button
      onClick={onClick}
      disabled={busy || disabled}
      className={`flex items-center gap-2 border rounded-md px-4 py-2 text-[14px] font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${tones[tone]}`}
    >
      {busy ? <Loader2 size={15} className="animate-spin" /> : Icon && <Icon size={15} />}
      {children}
    </button>
  );
}

function useWorkspace(journeyId, node, onServerState) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const run = async (action) => {
    setBusy(action);
    setError('');
    try {
      const { data } = await api.post(`/journeys/${journeyId}/workspace/`, { node_id: node.id, action });
      onServerState?.(node.id, data.state);
      return data.result;
    } catch (err) {
      setError(errorText(err));
      return null;
    } finally {
      setBusy(null);
    }
  };
  return { run, busy, error };
}

// Where the editor will be, before the step's button opens it
function EditorLocked({ text, action, busy, onClick, tone }) {
  return (
    <div className="border border-dashed border-[#2a3136] rounded-md bg-[#111518] px-5 py-8 flex flex-col items-center text-center gap-3">
      <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-wider text-[#88929b]">
        <Lock size={14} /> Code editor
      </div>
      <p className="text-[14px] text-[#88929b] max-w-[460px]">{text}</p>
      {action && (
        <ActionButton icon={Code2} tone={tone} busy={busy} onClick={onClick}>{action}</ActionButton>
      )}
    </div>
  );
}

function BuildPanel({ node, journeyId, state, onServerState }) {
  const payload = node.content_payload || {};
  const target = payload.target || {};
  const contract = payload.contract || {};
  const ws = state?.workspace || {};
  const { run, busy, error } = useWorkspace(journeyId, node, onServerState);
  const [comparison, setComparison] = useState(null);

  const compare = async () => {
    const result = await run('compare');
    if (result) setComparison(result);
  };

  return (
    <div className="border border-[#34d399]/25 rounded-md bg-[#34d399]/[0.03] p-5 md:p-6 flex flex-col gap-5">
      <div>
        <div className="flex items-center gap-2 mb-2 font-mono text-[11px] uppercase tracking-wider font-bold text-[#34d399]">
          <Hammer size={14} /> Your task
        </div>
        <p className="text-[16px] text-white">
          Rebuild <code className="font-mono text-[#34d399]">{target.symbol}</code> in{' '}
          <code className="font-mono text-[#38bdf8] break-all">{target.file}</code>
        </p>
      </div>

      {contract.signature && <CodeView code={contract.signature} language={target.language} file="Signature" maxHeight={200} />}

      {(contract.inputs || contract.returns) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {contract.inputs && (
            <div className="border border-[#2a3136] bg-[#111518] rounded-md p-4">
              <div className="text-[12px] font-bold uppercase tracking-wider text-[#88929b] mb-1">Takes</div>
              <div className="text-[15px]"><Markdown>{contract.inputs}</Markdown></div>
            </div>
          )}
          {contract.returns && (
            <div className="border border-[#2a3136] bg-[#111518] rounded-md p-4">
              <div className="text-[12px] font-bold uppercase tracking-wider text-[#88929b] mb-1">Gives back</div>
              <div className="text-[15px]"><Markdown>{contract.returns}</Markdown></div>
            </div>
          )}
        </div>
      )}

      {contract.rules?.length > 0 && (
        <div>
          <div className="text-[12px] font-bold uppercase tracking-wider text-[#88929b] mb-2">It must</div>
          <ul className="space-y-1.5">
            {contract.rules.map((r, i) => (
              <li key={i} className="flex gap-2 text-[15px] text-[#dee3e9]">
                <Check size={16} className="flex-shrink-0 mt-1 text-[#34d399]" />
                <Markdown>{r}</Markdown>
              </li>
            ))}
          </ul>
        </div>
      )}

      {contract.called_by?.length > 0 && (
        <div className="text-[14px] text-[#88929b]">
          <span className="font-semibold text-[#b4bcc4]">Used by: </span>
          {contract.called_by.join(' · ')}
        </div>
      )}

      <div className="border-t border-[#2a3136] pt-5">
        <p className="text-[14px] text-[#88929b] mb-3">
          {ws.status === 'started'
            ? 'The function body was removed from your copy. Write it again in the editor below (or in your own editor), save, then run the app to test it.'
            : target.stub
              ? 'We remove the function body from your copy of the project (the rest stays). You write it again.'
              : 'Delete the body of this function in your copy, then write it again.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {target.stub && ws.status !== 'started' && (
            <ActionButton icon={Wand2} tone="primary" busy={busy === 'start'} onClick={() => run('start')}>
              Remove the code for me
            </ActionButton>
          )}
          <ActionButton icon={GitCompare} tone="good" busy={busy === 'compare'} onClick={compare}>
            Compare with the original
          </ActionButton>
          {ws.status === 'started' && (
            <ActionButton icon={RotateCcw} busy={busy === 'restore'} onClick={() => { setComparison(null); run('restore'); }}>
              Restore original
            </ActionButton>
          )}
        </div>
        {error && <p className="mt-3 text-[14px] text-[#f87171]">{error}</p>}
      </div>

      {/* Until the code is removed the file still holds the answer, so the editor waits for "start" */}
      {(ws.status === 'started' || !target.stub) ? (
        <CodeEditor
          journeyId={journeyId}
          nodeId={node.id}
          firstFile={target.file}
          focusText={ws.status === 'started' ? 'TODO(Project-M)' : undefined}
          reloadKey={ws.status}
        />
      ) : (
        <EditorLocked
          text={`Write ${target.symbol} right here in the browser. The editor opens when the old code is removed: until then the file still holds the answer.`}
          action="Remove the code and open the editor"
          tone="primary"
          busy={busy === 'start'}
          onClick={() => run('start')}
        />
      )}

      {comparison && (
        <div>
          {comparison.still_stub && (
            <p className="text-[14px] text-[#facc15] mb-3">You haven&apos;t written this function yet. Here is the original anyway.</p>
          )}
          <div className="flex flex-col gap-4">
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-[#38bdf8] mb-1.5">Your version</div>
              {comparison.yours
                ? <CodeView code={comparison.yours} language={comparison.language} file={comparison.file} maxHeight={420} />
                : <p className="text-[14px] text-[#88929b]">We couldn&apos;t find this function in your file. Did you rename it?</p>}
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-[#34d399] mb-1.5">The author&apos;s version</div>
              <CodeView code={comparison.author} language={comparison.language} file={comparison.file} tone="good" maxHeight={420} />
            </div>
          </div>
          <p className="text-[14px] text-[#88929b] mt-3">Different is fine if it does the same job. Look at what the author handled that you didn&apos;t.</p>
        </div>
      )}
    </div>
  );
}

function BreakPanel({ node, journeyId, state, onServerState, reveal, setReveal }) {
  const payload = node.content_payload || {};
  const ws = state?.workspace || {};
  const { run, busy, error } = useWorkspace(journeyId, node, onServerState);
  const [check, setCheck] = useState(null);
  const broken = ws.status === 'broken';
  const fixed = ws.status === 'fixed';

  const doCheck = async () => setCheck(await run('check'));

  return (
    <div className="border border-[#f87171]/25 rounded-md bg-[#f87171]/[0.03] p-5 md:p-6 flex flex-col gap-5">
      <div>
        <div className="flex items-center gap-2 mb-2 font-mono text-[11px] uppercase tracking-wider font-bold text-[#f87171]">
          <Bug size={14} /> Break it, then fix it
        </div>
        <p className="text-[15px] text-[#b4bcc4]">
          We add a small bug to <code className="font-mono text-[#38bdf8] break-all">{payload.file}</code> in your copy. Run the app,
          find out what went wrong, and fix it.
        </p>
      </div>

      {(broken || fixed) && payload.symptom && (
        <div className="border border-[#2a3136] bg-[#111518] rounded-md p-4">
          <div className="text-[12px] font-bold uppercase tracking-wider text-[#88929b] mb-1">What you&apos;ll notice</div>
          <div className="text-[15px]"><Markdown>{payload.symptom}</Markdown></div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {!broken && !fixed && (
          <ActionButton icon={Syringe} tone="danger" busy={busy === 'inject'} onClick={() => run('inject')}>
            Add the bug
          </ActionButton>
        )}
        {broken && (
          <ActionButton icon={ShieldCheck} tone="good" busy={busy === 'check'} onClick={doCheck}>
            I fixed it, check
          </ActionButton>
        )}
        {(broken || fixed) && (
          <ActionButton icon={FileCode2} onClick={() => setReveal((v) => !v)}>
            {reveal ? 'Hide the answer' : 'Show the answer'}
          </ActionButton>
        )}
        {(broken || fixed) && (
          <ActionButton icon={RotateCcw} busy={busy === 'restore'} onClick={() => { setCheck(null); run('restore'); }}>
            Restore original
          </ActionButton>
        )}
      </div>

      {fixed && !check && <p className="text-[14px] text-[#34d399]">Fixed. Nice work.</p>}
      {check && <p className={`text-[14px] ${check.fixed ? 'text-[#34d399]' : 'text-[#facc15]'}`}>{check.message}</p>}
      {error && <p className="text-[14px] text-[#f87171]">{error}</p>}

      {(broken || fixed) ? (
        <CodeEditor journeyId={journeyId} nodeId={node.id} firstFile={payload.file} reloadKey={ws.status} />
      ) : (
        <EditorLocked
          text="Fix the bug right here in the browser. The editor opens once the bug is in your copy."
          action="Add the bug and open the editor"
          tone="danger"
          busy={busy === 'inject'}
          onClick={() => run('inject')}
        />
      )}

      {reveal && (
        <div className="flex flex-col gap-4">
          <div className="min-w-0">
            <div className="text-[12px] font-semibold text-[#f87171] mb-1.5">With the bug</div>
            <CodeView code={payload.broken} language={langFromFile(payload.file)} file={payload.file} tone="bad" maxHeight={300} />
          </div>
          <div className="min-w-0">
            <div className="text-[12px] font-semibold text-[#34d399] mb-1.5">Original</div>
            <CodeView code={payload.original} language={langFromFile(payload.file)} file={payload.file} tone="good" maxHeight={300} />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Renders any curriculum step from its data: header, the step's own panel (Build / Break),
 * then its content blocks. Works for every step type, including older demo content.
 */
export default function StepScreen({
  node, journeyId, stepNumber, totalSteps, state, onBlockState, onServerState, onComplete, onBack, isLast,
}) {
  const payload = useMemo(() => node.content_payload || {}, [node.content_payload]);
  const type = node.type;
  const [reveal, setReveal] = useState(false);
  // Break steps: the "why it broke" explanation waits until the bug is fixed or the answer is shown
  const solved = state?.workspace?.status === 'fixed' || reveal;
  const allBlocks = useMemo(() => stepBlocks(payload), [payload]);
  const blocks = useMemo(() => (solved ? allBlocks : allBlocks.filter((b) => !b.after_fix)), [allBlocks, solved]);
  const [activeSection, setActiveSection] = useState(null);

  const toc = useMemo(() => {
    const items = [];
    if (type === 'build') items.push({ id: 'panel', label: 'Your task' });
    if (type === 'break') items.push({ id: 'panel', label: 'Break it' });
    blocks.forEach((b, i) => {
      const label = blockHeading(b);
      if (label && !items.some((it) => it.label.toLowerCase() === label.toLowerCase())) {
        items.push({ id: `block-${b.id || `b${i}`}`, label });
      }
    });
    return items.length > 1 ? items : [];
  }, [blocks, type]);

  // Follow the reading position: the section under a line 30% down the view is the current one
  const jumping = useRef(null);
  const jumpTimer = useRef(0);
  useEffect(() => {
    const box = document.getElementById('scroll-container');
    if (!box || toc.length === 0) return undefined;
    const sectionOf = (id) => document.getElementById(id === 'panel' ? 'step-panel' : id);
    let frame = 0;
    const update = () => {
      frame = 0;
      if (jumping.current) return; // a click is scrolling to its section: don't flicker on the way
      const line = box.getBoundingClientRect().top + box.clientHeight * 0.3;
      let current = toc[0].id;
      for (const item of toc) {
        const el = sectionOf(item.id);
        if (el && el.getBoundingClientRect().top <= line) current = item.id;
      }
      if (box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 4) current = toc[toc.length - 1].id;
      setActiveSection(current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const onScrollEnd = () => { jumping.current = null; };
    box.addEventListener('scroll', onScroll, { passive: true });
    box.addEventListener('scrollend', onScrollEnd);
    return () => {
      box.removeEventListener('scroll', onScroll);
      box.removeEventListener('scrollend', onScrollEnd);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [toc]);

  const jump = (id) => {
    setActiveSection(id);
    jumping.current = id;
    clearTimeout(jumpTimer.current);
    jumpTimer.current = setTimeout(() => { jumping.current = null; }, 1000); // browsers without 'scrollend'
    document.getElementById(id === 'panel' ? 'step-panel' : id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const subtitle = [
    `Step ${stepNumber}${totalSteps ? ` of ${totalSteps}` : ''}`,
    node.module_title,
    STEP_LABELS[type] || type,
  ].filter(Boolean).join(' • ');

  const panel = type === 'build'
    ? <BuildPanel node={node} journeyId={journeyId} state={state} onServerState={onServerState} />
    : type === 'break'
      ? <BreakPanel node={node} journeyId={journeyId} state={state} onServerState={onServerState} reveal={reveal} setReveal={setReveal} />
      : null;

  return (
    <NodeLayout
      onBack={onBack}
      subtitle={subtitle}
      subtitleClassName={SUBTITLE_COLORS[type] || 'text-[#0ea5e9]'}
      title={node.title}
      description={payload.summary && payload.blocks ? payload.summary : undefined}
      tocItems={toc}
      activeSection={activeSection}
      onSectionClick={jump}
      onComplete={onComplete}
      completeText={isLast ? 'Finish curriculum' : 'Mark Complete & Continue'}
      completeIcon={Check}
    >
      {payload.minutes && (
        <div className="flex items-center gap-1.5 text-[13px] text-[#5b6670] -mt-6 mb-8">
          <Clock size={14} /> About {payload.minutes} min
        </div>
      )}
      <div className="flex flex-col gap-10">
        {panel && <div id="step-panel" className="scroll-mt-8">{panel}</div>}
        {blocks.length > 0
          ? <BlockList blocks={blocks} state={state || {}} onBlockState={onBlockState} />
          : !panel && <p className="text-[16px] text-[#88929b]">This step has no content yet.</p>}
      </div>
    </NodeLayout>
  );
}
