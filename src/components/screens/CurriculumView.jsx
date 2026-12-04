import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useParams } from 'react-router-dom';
import MacroTimeline from '../layout/MacroTimeline';
import SnakePathTimeline from '../layout/SnakePathTimeline';
import StepScreen from '../curriculum/StepScreen';
import AIAssistant from './AIAssistant';
import api from '../../lib/axios';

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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col h-screen overflow-hidden bg-[#0a0f13] w-full"
    >
      {!activeScreen && (
        <MacroTimeline
          title={journey?.curriculum?.title || journey?.title}
          completed={Math.max(0, currentIdx - 1)}
          total={nodes.length}
        />
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeScreen ? activeScreen.id : 'timeline'}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3 }}
          className="flex-1 w-full relative flex flex-col min-h-0"
        >
          {renderScreen()}
        </motion.div>
      </AnimatePresence>

      <AIAssistant />
    </motion.div>
  );
}
