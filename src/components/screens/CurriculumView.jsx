import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useParams } from 'react-router-dom';
import MacroTimeline from '../layout/MacroTimeline';
import SnakePathTimeline from '../layout/SnakePathTimeline';
import SetupScreen from './SetupScreen';
import QuestScreen from './QuestScreen';
import CodingScreen from './CodingScreen';
import ResourcesScreen from './ResourcesScreen';
import FaultInjectionScreen from './FaultInjectionScreen';
import AIAssistant from './AIAssistant';
import api from '../../lib/axios';

export default function CurriculumView() {
  const { id } = useParams();
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeScreen, setActiveScreen] = useState(null);

  useEffect(() => {
    const fetchJourney = async () => {
      try {
        const response = await api.get(`/journeys/${id}/`);
        const journey = response.data;
        const currentIdx = journey.current_node_index || 1;
        
        // Safely map curriculum nodes
        const curriculumNodes = journey.curriculum?.nodes || [];
        const mappedNodes = curriculumNodes.map((n, idx) => ({
          id: n.id,
          title: n.title,
          type: (n.node_type || "RESOURCES").toLowerCase(),
          status: idx + 1 < currentIdx ? 'completed' : (idx + 1 === currentIdx ? 'active' : 'locked'),
          fileContext: n.content_payload?.fileContext || undefined
        }));
        setNodes(mappedNodes);
      } catch (err) {
        console.error("Failed to fetch journey:", err);
      } finally {
        setLoading(false);
      }
    };
    if (id) {
      fetchJourney();
    }
  }, [id]);

  const handleNodeClick = (node) => {
    setActiveScreen(node);
  };

  const handleScreenComplete = async () => {
    try {
      const activeIdx = nodes.findIndex(n => n.id === activeScreen.id);
      
      // Update backend
      await api.patch(`/journeys/${id}/`, {
        current_node_index: activeIdx + 2 // 1-indexed, moving to next node
      });
      
      // Update local state
      setNodes(prev => {
        const newNodes = [...prev];
        newNodes[activeIdx] = { ...newNodes[activeIdx], status: 'completed' };
        if (activeIdx + 1 < newNodes.length) {
          newNodes[activeIdx + 1] = { ...newNodes[activeIdx + 1], status: 'active' };
        }
        return newNodes;
      });
      setActiveScreen(null);
    } catch (err) {
      console.error("Failed to update journey progress:", err);
    }
  };

  const renderScreen = () => {
    if (!activeScreen) {
      return <SnakePathTimeline nodes={nodes} onNodeClick={handleNodeClick} />;
    }

    const ScreenProps = { node: activeScreen, onComplete: handleScreenComplete, onBack: () => setActiveScreen(null) };

    return (
      <div id="scroll-container" className="flex-1 w-full h-full overflow-y-auto bg-[#0a0f13] relative">
        <div className="w-full min-h-full">
          {activeScreen.type === 'setup' && <SetupScreen {...ScreenProps} />}
          {activeScreen.type === 'familiarization' && <QuestScreen {...ScreenProps} />}
          {activeScreen.type === 'coding' && <CodingScreen {...ScreenProps} />}
          {activeScreen.type === 'resources' && <ResourcesScreen {...ScreenProps} />}
          {activeScreen.type === 'fault_injection' && <FaultInjectionScreen {...ScreenProps} />}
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

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col h-screen overflow-hidden bg-[#0a0f13] w-full"
    >
      {!activeScreen && <MacroTimeline />}
      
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
