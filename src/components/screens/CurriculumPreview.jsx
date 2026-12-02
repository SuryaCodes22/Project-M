import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, PlayCircle, Layout, Rocket } from 'lucide-react';
import SnakePathTimeline from '../layout/SnakePathTimeline';
import api from '../../lib/axios';

const getPreviewNodes = (template) => {
  if (!template || !template.nodes) return [];
  return template.nodes.map(node => ({
    id: node.id,
    title: node.title,
    type: (node.node_type || "RESOURCES").toLowerCase(),
    status: "completed"
  }));
};

export default function CurriculumPreview() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [template, setTemplate] = useState(location.state?.template || null);

  useEffect(() => {
    if (!template) {
      const fetchTemplate = async () => {
        try {
          const response = await api.get(`/curriculums/${id}/`);
          setTemplate(response.data);
        } catch (error) {
          console.error("Failed to fetch curriculum preview", error);
          navigate('/discover');
        }
      };
      fetchTemplate();
    }
  }, [id, template, navigate]);

  if (!template) return null;

  const handleStartJourney = async () => {
    try {
      const response = await api.post('/journeys/', { curriculum: template.id });
      navigate(`/curriculum/${response.data.id}`);
    } catch (err) {
      console.error("Failed to start journey:", err);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col h-screen overflow-hidden bg-[#0a0f13] w-full relative"
    >
      {/* Top Gradient for text contrast */}
      <div className="absolute top-0 left-0 right-0 h-40 bg-gradient-to-b from-[#0a0f13] to-transparent z-20 pointer-events-none" />

      {/* Floating Back Button & Title */}
      <div className="absolute top-6 left-6 md:top-8 md:left-8 z-30 flex flex-col md:flex-row md:items-center gap-4 md:gap-5 pointer-events-auto">
        <button 
          onClick={() => navigate(-1)}
          className="group relative inline-flex items-center justify-center w-10 h-10 overflow-hidden rounded-full bg-[#0f1418] border border-[#2a3136] hover:border-[#88929b] transition-all duration-300 shadow-xl hover:shadow-[0_0_20px_rgba(255,255,255,0.1)] hover:scale-105"
        >
          {/* Sweeping light beam effect */}
          <div className="absolute inset-0 flex h-full w-full justify-center [transform:skew(-12deg)_translateX(-100%)] group-hover:duration-700 group-hover:[transform:skew(-12deg)_translateX(100%)]">
            <div className="relative h-full w-8 bg-white/10" />
          </div>
          <ArrowLeft size={18} className="text-[#88929b] group-hover:text-white transition-colors relative z-10" />
        </button>
        <div className="animate-fade-right flex flex-col justify-center">
          <h2 className="text-[20px] md:text-[24px] font-bold text-white tracking-tight drop-shadow-md leading-none">{template.title}</h2>
          <div className="flex items-center gap-2 mt-2">
            <span className="text-[#0ea5e9] font-bold text-[11px] md:text-[12px] uppercase tracking-wider">{template.learning_target}</span>
            <span className="w-1 h-1 rounded-full bg-[#3e4850]"></span>
            <span className="text-[#88929b] font-medium text-[11px] md:text-[12px] uppercase tracking-wider">{template.difficulty}</span>
          </div>
        </div>
      </div>

      {/* Top Right Floating Start Button */}
      <div className="absolute top-6 right-6 md:top-8 md:right-8 z-40 pointer-events-auto">
        <button 
          onClick={handleStartJourney}
          className="group relative inline-flex h-10 md:h-11 items-center justify-center overflow-hidden rounded-full bg-[#0f1418] px-6 md:px-8 font-medium text-white border border-[#2a3136] hover:border-[#0ea5e9] transition-all duration-300 hover:shadow-[0_0_20px_rgba(14,165,233,0.3)] hover:scale-105"
        >
          {/* Sweeping light beam effect */}
          <div className="absolute inset-0 flex h-full w-full justify-center [transform:skew(-12deg)_translateX(-100%)] group-hover:duration-700 group-hover:[transform:skew(-12deg)_translateX(100%)]">
            <div className="relative h-full w-12 bg-white/10" />
          </div>
          
          <Rocket size={18} className="mr-2 text-[#0ea5e9] group-hover:text-[#38bdf8] transition-colors relative z-10" />
          <span className="text-[14px] md:text-[15px] font-bold tracking-wide relative z-10">Start Journey</span>
        </button>
      </div>

      {/* Timeline Wrapper */}
      <div className="flex-1 w-full relative flex flex-col min-h-0 pt-0">
        <SnakePathTimeline 
          nodes={getPreviewNodes(template)} 
          onNodeClick={() => {}} 
        />
      </div>



    </motion.div>
  );
}
