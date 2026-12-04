import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useParams } from 'react-router-dom';
import MacroTimeline from '../layout/MacroTimeline';
import SnakePathTimeline from '../layout/SnakePathTimeline';
import StepScreen from '../curriculum/StepScreen';
import AIAssistant from '../curriculum/AIAssistant';
import api from '../../lib/axios';
import { depthVariants } from '../../lib/motion';
import ConfirmDialog from '../ui/ConfirmDialog';

function withStatus(nodes, currentIdx) {
  return nodes.map((n, idx) => ({
    ...n,
    status: idx + 1 < currentIdx ? 'completed' : (idx + 1 === currentIdx ? 'active' : 'locked'),
  }));
}

export default function CurriculumView() {
  const { id } = useParams();
  const [journey, setJourney] = useState(null);
  const [nodes, setNodes] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(1);
  const [nodeState, setNodeState] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeScreen, setActiveScreen] = useState(null);
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(null); // 'reset' | 'remove'
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    const fetchJourney = async () => {
      try {
        const response = await api.get(`/journeys/${id}/`);
        const data = response.data;
        const curriculumNodes = data.curriculum?.nodes || [];
        setJourney(data);
        setCurrentIdx(data.current_node_index || 1);
        setNodeState(data.node_state || {});
        setNodes(curriculumNodes.map((n) => {
          const payload = n.content_payload || {};
          return {
            ...n,
            type: (n.node_type || 'RESOURCES').toLowerCase(),
            fileContext: payload.target?.file || payload.file || payload.fileContext || undefined,
          };
        }));
      } catch (err) {
        console.error('Failed to fetch journey:', err);
        setLoadError(err?.response?.status === 404 ? 'This curriculum was not found.' : 'Could not load this curriculum.');
      } finally {
        setLoading(false);
      }
    };
    if (id) {
      fetchJourney();
    }
  }, [id]);

  const timelineNodes = withStatus(nodes, currentIdx);
  const depthDir = activeScreen ? 1 : -1; // 1: going into a step, -1: back to the map

  const handleNodeClick = (node) => {
    setActiveScreen(node);
  };

  // Save a block's interaction (checklist tick, quiz answer, hint opened) for the open step
  const handleBlockState = (nodeId, blockId, value) => {
    const key = `b:${blockId}`;
    const merged = { ...(nodeState[nodeId]?.[key] || {}), ...value };
    setNodeState((prev) => ({ ...prev, [nodeId]: { ...(prev[nodeId] || {}), [key]: merged } }));
    api.post(`/journeys/${id}/state/`, { node_id: nodeId, changes: { [key]: merged } })
      .catch((err) => console.error('Failed to save step progress:', err));
  };

  const handleServerState = useCallback((nodeId, state) => {
    if (state) setNodeState((prev) => ({ ...prev, [nodeId]: state }));
  }, []);

  const handleScreenComplete = async () => {
    try {
      const activeIdx = nodes.findIndex(n => n.id === activeScreen.id);
      // Finishing a step you already passed never moves progress backwards
      const next = Math.max(currentIdx, activeIdx + 2);
      if (next !== currentIdx) {
        await api.patch(`/journeys/${id}/`, { current_node_index: next });
        setCurrentIdx(next);
      }
      setActiveScreen(null);
    } catch (err) {
      console.error("Failed to update journey progress:", err);
    }
  };


  // Header menu actions
  const runConfirmed = async () => {
    setConfirmBusy(true);
    try {
      if (confirm === 'reset') {
        await api.patch(`/journeys/${id}/`, { current_node_index: 1 });
        setCurrentIdx(1);
        setConfirm(null);
      } else {
        await api.delete(`/journeys/${id}/`);
        navigate('/dashboard');
      }
    } catch (err) {
      console.error('Curriculum action failed:', err);
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const renderScreen = () => {
    if (!activeScreen) {
      return <SnakePathTimeline nodes={timelineNodes} onNodeClick={handleNodeClick} />;
    }

    const index = nodes.findIndex(n => n.id === activeScreen.id);

    return (
      <div id="scroll-container" className="flex-1 w-full h-full overflow-y-auto bg-[#0a0f13] relative">
        <div className="w-full min-h-full">
          <StepScreen
            node={activeScreen}
            journeyId={id}
            stepNumber={index + 1}
            totalSteps={nodes.length}
            isLast={index === nodes.length - 1}
            state={nodeState[activeScreen.id]}
            onBlockState={(blockId, value) => handleBlockState(activeScreen.id, blockId, value)}
            onServerState={handleServerState}
            onComplete={handleScreenComplete}
            onBack={() => setActiveScreen(null)}
          />
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex-1 w-full h-screen bg-[#0a0f13] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0ea5e9]"></div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex-1 w-full h-screen bg-[#0a0f13] flex items-center justify-center text-[#88929b] text-[15px]">
        {loadError}
      </div>
    );
  }

  return (
    <motion.div className="flex flex-col h-screen overflow-hidden bg-[#0a0f13] w-full"
    >
      {!activeScreen && (
        <MacroTimeline
          title={journey?.curriculum?.title || journey?.title}
          completed={Math.max(0, currentIdx - 1)}
          total={nodes.length}
          repo={journey?.curriculum?.meta?.repo}
          projectId={journey?.curriculum?.user_project}
          onReset={() => setConfirm('reset')}
          onRemove={() => setConfirm('remove')}
        />
      )}

      <div className="flex-1 flex min-h-0">
        {/* The guide docks on the left and pushes the page aside */}
        <AIAssistant journeyId={id} node={activeScreen || nodes[Math.min(currentIdx, nodes.length) - 1]} />

        <div className="flex-1 min-w-0 relative flex flex-col overflow-hidden">
          {/* Map <-> step: into a step and back out (shared axis Z) */}
          <AnimatePresence mode="wait" initial={false} custom={depthDir}>
            <motion.div
              key={activeScreen ? activeScreen.id : 'timeline'}
              custom={depthDir}
              variants={depthVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 w-full relative flex flex-col min-h-0"
              style={{ transformOrigin: '50% 30%' }}
            >
              {renderScreen()}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      <ConfirmDialog
        open={confirm !== null}
        busy={confirmBusy}
        title={confirm === 'remove' ? 'Remove this curriculum from your dashboard?' : 'Start again from step 1?'}
        message={confirm === 'remove'
          ? 'Your progress and chat with the guide for this curriculum are deleted, and any changes its steps made to your copy of the project are undone. The project itself stays, so you can build a new curriculum from it any time.'
          : 'Your progress goes back to the first step. Quiz answers and changes in your copy of the project are kept.'}
        confirmText={confirm === 'remove' ? 'Remove' : 'Start again'}
        danger={confirm === 'remove'}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
    </motion.div>
  );
}
