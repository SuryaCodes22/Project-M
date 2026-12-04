import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LayoutDashboard, Settings, Compass, Activity, FolderGit2, Mail, Calendar, X, Check, Edit3, Target, Code2, Trophy, Upload, User, LogOut } from 'lucide-react';
import { useLocation, useNavigate, Link, useOutlet } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { GlowCard } from '../ui/GlowCard';
import { ImageCropperModal } from '../ui/ImageCropperModal';
import { InfiniteCarousel } from '../ui/InfiniteCarousel';
import { useAuth } from '../../context/AuthContext';
import { pageVariants, useRouteTransitionContext } from '../../lib/motion';

// Reusable Tooltip Wrapper Component
const DockItem = ({ icon: Icon, label, to, href, isActive, isBrand, onClick }) => {
  const content = (
    <div className="relative group flex items-center justify-center w-full py-2">
      
      {/* Active Indicator Line (Discord/Linear Style) */}
      {isActive && (
        <motion.div 
          layoutId="active-nav-indicator"
          className="absolute left-0 w-1 h-8 bg-[#0ea5e9] rounded-r-full shadow-[0_0_12px_rgba(14,165,233,0.8)] z-20"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
        />
      )}

      {/* App Icon Shape Container */}
      <motion.div
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        transition={{ type: "spring", stiffness: 400, damping: 17 }}
        className={clsx(
          "w-11 h-11 flex items-center justify-center rounded-[12px] transition-all duration-300 relative z-10 overflow-hidden shadow-sm",
          isBrand 
            ? "bg-gradient-to-br from-[#0ea5e9] to-[#3b82f6]" 
            : isActive 
              ? "bg-[#0ea5e9] border border-[#0ea5e9] shadow-[0_4px_15px_rgba(14,165,233,0.4)]"
              : "bg-[#1b2024] border border-[#2a3136] group-hover:bg-[#162531] group-hover:border-[#274052]"
        )}
      >
        {isBrand ? (
          <span className="font-h3 text-[16px] font-black text-white tracking-tighter relative z-10">M</span>
        ) : (
          <Icon 
            size={20} 
            strokeWidth={isActive ? 2.5 : 2} 
            className={clsx(
              "relative z-10 transition-colors duration-300",
              isActive ? "text-white" : "text-[#88929b] group-hover:text-[#38bdf8]"
            )} 
          />
        )}
      </motion.div>

      {/* Sleek Glassmorphic Floating Tooltip */}
      <div className="absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2 px-3 py-1.5 bg-[#171c20]/70 backdrop-blur-xl border border-white/10 rounded-lg text-[13px] font-medium text-white shadow-[0_8px_32px_rgba(0,0,0,0.5)] opacity-0 pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] z-50 whitespace-nowrap scale-95 -translate-x-2 group-hover:opacity-100 group-hover:scale-100 group-hover:translate-x-0 origin-left">
        {label}
      </div>
    </div>
  );

  if (to) {
    return <Link to={to} className="w-full flex justify-center outline-none">{content}</Link>;
  }
  if (href) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className="w-full flex justify-center outline-none">{content}</a>;
  }
  return <div onClick={onClick} className="w-full flex justify-center cursor-pointer outline-none">{content}</div>;
};

export default function AppLayout() {
  const { user, logout, updateProfile } = useAuth();
  const location = useLocation();
  const pageTransition = useRouteTransitionContext();
  const mainRef = useRef(null);
  const outlet = useOutlet(); // kept by the leaving page so it doesn't show the next one's content
  const navigate = useNavigate();

  // Profile details editing (name + bio), saved when "Done Editing" is clicked
  const [nameDraft, setNameDraft] = useState('');
  const [bioDraft, setBioDraft] = useState('');
  const [profileError, setProfileError] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const handleEditToggle = async () => {
    if (!isEditingProfile) {
      setNameDraft(user?.display_name || user?.username || '');
      setBioDraft(user?.bio || '');
      setProfileError('');
      setIsEditingProfile(true);
      return;
    }
    const name = nameDraft.trim();
    if (!name) {
      setProfileError('Please enter your name.');
      return;
    }
    const changes = {};
    if (name !== (user?.display_name || '')) changes.display_name = name;
    if (bioDraft !== (user?.bio || '')) changes.bio = bioDraft;
    if (Object.keys(changes).length) {
      setIsSavingProfile(true);
      try {
        await updateProfile(changes);
      } catch (err) {
        const data = err?.response?.data;
        const msg = data?.display_name?.[0] || data?.bio?.[0] || "Couldn't save your profile. Try again.";
        setProfileError(msg);
        return;
      } finally {
        setIsSavingProfile(false);
      }
    }
    setProfileError('');
    setIsEditingProfile(false);
  };

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };

  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : '—';
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  
  // Custom Images State
  const [profileImage, setProfileImage] = useState(null);
  const [bannerImage, setBannerImage] = useState(null);
  const fileInputRef = useRef(null);
  const bannerInputRef = useRef(null);

  // Cropper State
  const [cropperState, setCropperState] = useState({ isOpen: false, imageSrc: null, type: null, aspect: 1 });

  const handleFileUpload = (e, type) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setCropperState({
        isOpen: true,
        imageSrc: url,
        type,
        aspect: type === 'avatar' ? 1 : 3/1
      });
      e.target.value = null; // reset
    }
  };

  const BANNER_PRESETS = [
    { id: 'b1', type: 'css', value: "bg-gradient-to-br from-[#0ea5e9]/40 via-[#0a0f13] to-[#0a0f13]" },
    { id: 'b2', type: 'image', value: "https://images.unsplash.com/photo-1550684848-fac1c5b4e853?q=80&w=1200&auto=format&fit=crop" },
    { id: 'b3', type: 'image', value: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1200&auto=format&fit=crop" },
    { id: 'b4', type: 'css', value: "bg-gradient-to-r from-[#10b981]/30 via-[#3b82f6]/20 to-[#8b5cf6]/20" },
    { id: 'b5', type: 'image', value: "https://images.unsplash.com/photo-1534972195531-d756b9bfa9f2?q=80&w=1200&auto=format&fit=crop" },
    { id: 'b6', type: 'css', value: "bg-gradient-to-bl from-[#f59e0b]/30 via-[#ef4444]/20 to-[#0a0f13]" },
  ];

  const AVATAR_PRESETS = [
    { id: 'a1', type: 'css', value: "from-[#1b2024] to-[#13171a]" },
    { id: 'a2', type: 'css', value: "from-[#0ea5e9] to-[#0284c7]" },
    { id: 'a3', type: 'image', value: "https://images.unsplash.com/photo-1614729939124-032f0b56c9ce?q=80&w=200&auto=format&fit=crop" },
    { id: 'a4', type: 'css', value: "from-[#8b5cf6] to-[#6d28d9]" },
    { id: 'a5', type: 'image', value: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=200&auto=format&fit=crop" },
    { id: 'a6', type: 'css', value: "from-[#10b981] to-[#059669]" }
  ];

  const [activeBanner, setActiveBanner] = useState(BANNER_PRESETS[0]);
  const [activeAvatar, setActiveAvatar] = useState(AVATAR_PRESETS[0]);

  // Reset editing mode when modal closes
  useEffect(() => {
    if (!isProfileOpen) {
      setIsEditingProfile(false);
    }
  }, [isProfileOpen]);

  const navItems = [
    { name: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
    { name: "Discover", icon: Compass, path: "/discover" },
    { name: "Analytics", icon: Activity, path: "/analytics" },
  ];

  return (
    <div className="flex h-screen overflow-hidden font-body-md text-body-md bg-background text-on-background selection:bg-primary-container selection:text-on-primary-container">
      {/* Static Icon Dock */}
      <aside className="w-[72px] flex flex-col h-screen bg-[#13171a] z-40 overflow-visible flex-shrink-0 border-r border-[#2a3136]/60 py-6 items-center shadow-[4px_0_24px_rgba(0,0,0,0.4)]">
        
        {/* Brand Anchor */}
        <div className="mb-6 w-full flex justify-center">
          <DockItem isBrand={true} label="Home" to="/dashboard" />
        </div>

        {/* Main Navigation Links */}
        <div className="flex flex-col gap-1 w-full items-center">
          {navItems.map((item) => (
            <DockItem 
              key={item.name}
              icon={item.icon}
              label={item.name}
              to={item.path}
              isActive={location.pathname === item.path}
            />
          ))}
        </div>

        {/* Divider */}
        <div className="w-6 h-[2px] bg-[#2a3136] my-4 rounded-full flex-shrink-0 opacity-50"></div>

        {/* Your Projects Button */}
        <div className="flex flex-col gap-1 w-full items-center flex-1">
          <DockItem 
            icon={FolderGit2}
            label="My Projects"
            to="/projects"
            isActive={location.pathname === '/projects'}
          />
        </div>

        {/* Bottom Section */}
        <div className="flex flex-col gap-3 w-full items-center mt-auto pt-4 flex-shrink-0 relative">
          
          <DockItem 
            icon={Settings}
            label="Settings"
            to="/settings"
            isActive={location.pathname === '/settings'}
          />
          
          {/* Interactive User Profile Bubble & Card */}
          <div className="relative flex items-center justify-center w-full mt-1">
            <motion.button
              onClick={() => setIsProfileOpen(true)}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: "spring", stiffness: 400, damping: 17 }}
              className={clsx(
                "w-11 h-11 flex items-center justify-center rounded-[12px] transition-all duration-300 relative z-40 overflow-hidden shadow-sm outline-none cursor-pointer",
                isProfileOpen 
                  ? "bg-[#0ea5e9] border border-[#0ea5e9] shadow-[0_4px_15px_rgba(14,165,233,0.4)]" 
                  : "bg-[#1b2024] border border-[#2a3136] hover:bg-[#162531] hover:border-[#274052]"
              )}
            >
              {profileImage ? (
                <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <User size={20} strokeWidth={2.5} className={clsx(
                  "transition-colors",
                  isProfileOpen ? "text-white" : "text-[#dee3e9]"
                )} />
              )}
            </motion.button>

            {/* Global Profile Modal via Portal */}
            {createPortal(
              <AnimatePresence>
                {isProfileOpen && (
                  <div className="fixed inset-0 z-[100] flex items-start justify-center p-4 overflow-y-auto">
                    {/* Backdrop */}
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      onClick={() => setIsProfileOpen(false)}
                      className="fixed inset-0 bg-[#0a0f13]/80 backdrop-blur-sm"
                    />
                    
                    {/* Modal Container */}
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 20 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 20 }}
                      transition={{ type: "spring", stiffness: 300, damping: 25 }}
                      className="relative w-full max-w-[600px] z-10 my-auto"
                    >
                      <GlowCard customSize={true} glowColor="primary" interactive={false} className="w-full min-h-[540px] flex flex-col p-0 shadow-[0_20px_80px_rgba(0,0,0,0.8)]">
                        
                        {/* Header / Banner */}
                        <div className="relative h-[160px] w-full bg-[#13171a] overflow-hidden rounded-t-[32px]">
                          {bannerImage ? (
                            <img src={bannerImage} alt="Banner" className="w-full h-full object-cover" />
                          ) : activeBanner?.type === 'image' ? (
                            <img src={activeBanner.value} alt="Banner" className="w-full h-full object-cover" />
                          ) : (
                            <div className={clsx("absolute inset-0", activeBanner?.value)}></div>
                          )}
                          
                          {/* Decorative Element */}
                          {!bannerImage && <div className="absolute top-0 right-0 w-48 h-48 bg-[#0ea5e9]/20 blur-[60px] rounded-full translate-x-10 -translate-y-10"></div>}
                          <div className="absolute bottom-0 left-0 w-full h-[1px] bg-gradient-to-r from-[#1b2024] via-[#2a3136] to-[#1b2024]"></div>

                          {/* Close Button */}
                          <button 
                            onClick={() => setIsProfileOpen(false)}
                            className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-[#0a0f13]/50 backdrop-blur-md text-[#88929b] hover:text-white hover:bg-[#1b2024] transition-all z-20 border border-white/5 cursor-pointer"
                          >
                            <X size={18} />
                          </button>

                        </div>

                        {/* Body */}
                        <div className="px-8 pb-8 relative pt-4 flex flex-col flex-1">
                          
                          {/* Floating Avatar */}
                          <div className="absolute -top-16 left-8 w-[120px] h-[120px] rounded-[24px] shadow-[0_8px_32px_rgba(0,0,0,0.5)] z-20 group">
                            <div className={clsx(
                              "w-full h-full rounded-[24px] flex items-center justify-center relative overflow-hidden bg-gradient-to-br",
                              (!profileImage && activeAvatar?.type === 'css') ? activeAvatar.value : ""
                            )}>
                              {profileImage ? (
                                <img src={profileImage} alt="Avatar" className="w-full h-full object-cover" />
                              ) : activeAvatar?.type === 'image' ? (
                                <img src={activeAvatar.value} alt="Avatar" className="w-full h-full object-cover" />
                              ) : (
                                <>
                                  <div className="absolute top-0 right-0 w-12 h-12 bg-[#0ea5e9]/30 blur-xl"></div>
                                  <span className="text-[36px] font-black text-white tracking-tighter relative z-10">ST</span>
                                </>
                              )}

                              {/* Inner Glassmorphic Frame */}
                              <div 
                                className="absolute inset-0 backdrop-blur-2xl bg-[#13171a]/30 rounded-[24px] pointer-events-none p-[6px]" 
                                style={{ 
                                  WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)', 
                                  WebkitMaskComposite: 'xor', 
                                  maskComposite: 'exclude' 
                                }}
                              ></div>
                              <div className="absolute inset-[6px] border border-white/10 rounded-[18px] pointer-events-none"></div>
                              <div className="absolute inset-0 border border-white/20 rounded-[24px] pointer-events-none"></div>
                            </div>
                          </div>

                          {/* Header Actions */}
                          <div className="w-full flex justify-end items-start gap-2 mb-6">
                            {!isEditingProfile && (
                              <button
                                onClick={handleLogout}
                                className="px-4 py-2 flex items-center gap-2 rounded-xl text-sm font-semibold transition-all border outline-none bg-[#1b2024] text-[#dee3e9] border-[#2a3136] hover:bg-[#2a3136]"
                              >
                                <LogOut size={16} />
                                Log out
                              </button>
                            )}
                            <button
                              onClick={handleEditToggle}
                              disabled={isSavingProfile}
                              className={clsx(
                                "px-4 py-2 flex items-center gap-2 rounded-xl text-sm font-semibold transition-all border outline-none",
                                isEditingProfile 
                                  ? "bg-[#0ea5e9] text-white border-[#0ea5e9] shadow-[0_0_15px_rgba(14,165,233,0.3)]" 
                                  : "bg-[#1b2024] text-[#dee3e9] border-[#2a3136] hover:bg-[#2a3136]"
                              )}
                            >
                              {isEditingProfile ? <Check size={16} /> : <Edit3 size={16} />}
                              {isEditingProfile ? (isSavingProfile ? "Saving..." : "Done Editing") : "Edit Profile"}
                            </button>
                          </div>

                          {/* Info Section */}
                          {!isEditingProfile ? (
                            <>
                              {/* Name and Bio */}
                              <div className="flex flex-col gap-1 mb-8">
                                <h2 className="text-3xl font-bold text-white tracking-tight">{user?.display_name || user?.username || 'Guest'}</h2>
                                <div className="flex items-center gap-2 text-[#88929b] mb-4">
                                  <Mail size={14} className="text-[#6b7c8a]" />
                                  <span className="text-[15px] font-medium">{user?.email || ''}</span>
                                </div>
                                <p className="text-[#88929b] text-[15px] leading-relaxed">
                                  {user?.bio || 'No bio provided.'}
                                </p>
                              </div>

                              {/* Divider */}
                              <div className="w-full h-[1px] bg-gradient-to-r from-[#1b2024] via-[#2a3136] to-[#1b2024] mb-8"></div>

                              {/* Custom Stats Grid - Premium Horizontal Cards */}
                              <div className="grid grid-cols-2 gap-3 mt-auto">
                                <div className="bg-[#13171a] border border-[#1b2024] p-3 rounded-xl flex items-center gap-3 hover:border-[#2a3136] transition-colors">
                                  <div className="w-10 h-10 rounded-lg bg-[#0ea5e9]/10 flex items-center justify-center shrink-0">
                                    <Target size={18} className="text-[#0ea5e9]" />
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="text-[10px] font-bold text-[#88929b] uppercase tracking-wider">Current Focus</span>
                                    <span className="text-[14px] font-semibold text-white">Next.js Apps</span>
                                  </div>
                                </div>
                                <div className="bg-[#13171a] border border-[#1b2024] p-3 rounded-xl flex items-center gap-3 hover:border-[#2a3136] transition-colors">
                                  <div className="w-10 h-10 rounded-lg bg-[#22c55e]/10 flex items-center justify-center shrink-0">
                                    <Code2 size={18} className="text-[#22c55e]" />
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="text-[10px] font-bold text-[#88929b] uppercase tracking-wider">Projects Built</span>
                                    <span className="text-[14px] font-semibold text-white">{user?.projects_built || 0} Completed</span>
                                  </div>
                                </div>
                                <div className="bg-[#13171a] border border-[#1b2024] p-3 rounded-xl flex items-center gap-3 hover:border-[#2a3136] transition-colors">
                                  <div className="w-10 h-10 rounded-lg bg-[#f59e0b]/10 flex items-center justify-center shrink-0">
                                    <Trophy size={18} className="text-[#f59e0b]" />
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="text-[10px] font-bold text-[#88929b] uppercase tracking-wider">Global Rank</span>
                                    <span className="text-[14px] font-semibold text-white">Top 5%</span>
                                  </div>
                                </div>
                                <div className="bg-[#13171a] border border-[#1b2024] p-3 rounded-xl flex items-center gap-3 hover:border-[#2a3136] transition-colors">
                                  <div className="w-10 h-10 rounded-lg bg-[#8b5cf6]/10 flex items-center justify-center shrink-0">
                                    <Calendar size={18} className="text-[#8b5cf6]" />
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="text-[10px] font-bold text-[#88929b] uppercase tracking-wider">Member Since</span>
                                    <span className="text-[14px] font-semibold text-white">{memberSince}</span>
                                  </div>
                                </div>
                              </div>
                            </>
                          ) : (
                            // Edit Mode UI
                            <div className="flex flex-col gap-8 animate-fade-up mt-4" style={{ animationDuration: '0.2s' }}>
                              <div className="flex flex-col gap-3">
                                <span className="text-[13px] font-bold text-[#88929b] uppercase tracking-wider">Name</span>
                                <input
                                  type="text"
                                  value={nameDraft}
                                  onChange={(e) => { setNameDraft(e.target.value); setProfileError(''); }}
                                  maxLength={100}
                                  placeholder="Your name"
                                  className="w-full bg-[#13171a] border border-[#1b2024] focus:border-[#0ea5e9] rounded-xl px-4 py-3 text-[15px] text-white placeholder:text-[#6b7c8a] outline-none transition-colors"
                                />
                                <span className="text-[13px] font-bold text-[#88929b] uppercase tracking-wider mt-2">Bio</span>
                                <textarea
                                  value={bioDraft}
                                  onChange={(e) => setBioDraft(e.target.value)}
                                  rows={3}
                                  placeholder="A few words about you"
                                  className="w-full bg-[#13171a] border border-[#1b2024] focus:border-[#0ea5e9] rounded-xl px-4 py-3 text-[15px] text-white placeholder:text-[#6b7c8a] outline-none transition-colors resize-none"
                                />
                                {profileError && (
                                  <p className="text-error text-sm font-medium">{profileError}</p>
                                )}
                              </div>

                              <h3 className="text-xl font-semibold text-white mb-2">Design Gallery</h3>
                              
                              <div>
                                <div className="flex items-center justify-between mb-3">
                                  <span className="text-[13px] font-bold text-[#88929b] uppercase tracking-wider">Avatar Style</span>
                                  <span className="text-[11px] text-[#6b7c8a] font-medium">{AVATAR_PRESETS.length} available</span>
                                </div>
                                <div className="flex gap-4 items-center">
                                  {/* Static Upload Button */}
                                  <button 
                                    onClick={() => fileInputRef.current?.click()}
                                    className="w-[60px] h-[60px] shrink-0 rounded-xl mr-2 bg-gradient-to-br from-[#1b2024] to-[#13171a] border border-[#2a3136] hover:border-[#0ea5e9] flex flex-col items-center justify-center text-[#88929b] hover:text-[#0ea5e9] transition-all group shadow-inner cursor-pointer relative overflow-hidden"
                                  >
                                    <div className="absolute inset-0 bg-[#0ea5e9]/5 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    <Upload size={18} className="group-hover:scale-110 transition-transform duration-300" />
                                  </button>

                                  {/* Infinite Swiping Gallery */}
                                  <div className="flex-1 relative z-10 min-w-0">
                                    <InfiniteCarousel 
                                      items={AVATAR_PRESETS}
                                      itemWidth={60}
                                      renderItem={(preset) => (
                                        <button
                                          onClick={() => { setActiveAvatar(preset); setProfileImage(null); }}
                                          className={clsx(
                                            "w-[60px] h-[60px] rounded-xl border-2 transition-all cursor-pointer overflow-hidden relative",
                                            preset.type === 'css' ? `bg-gradient-to-br ${preset.value}` : "bg-[#1b2024]",
                                            activeAvatar?.id === preset.id && !profileImage ? "border-[#0ea5e9] shadow-[0_0_20px_rgba(14,165,233,0.6)] scale-[1.05] z-10" : "border-[#1b2024] hover:border-[#3e4850]"
                                          )}
                                        >
                                          {preset.type === 'image' && (
                                            <img src={preset.value} draggable="false" alt="Avatar Preset" className="w-full h-full object-cover pointer-events-none select-none" />
                                          )}
                                        </button>
                                      )}
                                    />
                                  </div>
                                </div>
                              </div>

                              <div>
                                <div className="flex items-center justify-between mb-3">
                                  <span className="text-[13px] font-bold text-[#88929b] uppercase tracking-wider">Banner Style</span>
                                  <span className="text-[11px] text-[#6b7c8a] font-medium">{BANNER_PRESETS.length} available</span>
                                </div>
                                <div className="flex gap-4 items-center">
                                  {/* Static Upload Button */}
                                  <button 
                                    onClick={() => bannerInputRef.current?.click()}
                                    className="w-32 aspect-[3/1] shrink-0 rounded-lg mr-2 bg-gradient-to-br from-[#1b2024] to-[#13171a] border border-[#2a3136] hover:border-[#0ea5e9] flex flex-col items-center justify-center text-[#88929b] hover:text-[#0ea5e9] transition-all group shadow-inner cursor-pointer relative overflow-hidden"
                                  >
                                    <div className="absolute inset-0 bg-[#0ea5e9]/5 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    <div className="flex items-center gap-2 group-hover:scale-105 transition-transform duration-300">
                                      <Upload size={16} />
                                      <span className="text-[10px] uppercase font-bold tracking-wider">Cover</span>
                                    </div>
                                  </button>

                                  {/* Infinite Swiping Gallery */}
                                  <div className="flex-1 relative z-10 min-w-0">
                                    <InfiniteCarousel 
                                      items={BANNER_PRESETS}
                                      itemWidth={128} // w-32 is 128px
                                      renderItem={(preset) => (
                                        <button
                                          onClick={() => { setActiveBanner(preset); setBannerImage(null); }}
                                          className={clsx(
                                            "w-32 aspect-[3/1] rounded-lg border-2 transition-all cursor-pointer overflow-hidden relative",
                                            preset.type === 'css' ? preset.value : "bg-[#1b2024]",
                                            activeBanner?.id === preset.id && !bannerImage ? "border-[#0ea5e9] shadow-[0_0_20px_rgba(14,165,233,0.6)] scale-[1.05] z-10" : "border-[#1b2024] hover:border-[#3e4850]"
                                          )}
                                        >
                                          {preset.type === 'image' && (
                                            <img src={preset.value} draggable="false" alt="Banner Preset" className="w-full h-full object-cover pointer-events-none select-none" />
                                          )}
                                        </button>
                                      )}
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Hidden File Inputs */}
                          <input 
                            type="file" 
                            ref={fileInputRef} 
                            onChange={(e) => handleFileUpload(e, 'avatar')} 
                            accept="image/*" 
                            className="hidden" 
                          />
                          <input 
                            type="file" 
                            ref={bannerInputRef} 
                            onChange={(e) => handleFileUpload(e, 'banner')} 
                            accept="image/*" 
                            className="hidden" 
                          />
                        </div>
                      </GlowCard>
                    </motion.div>
                    
                    {/* Custom Image Cropper moved OUTSIDE GlowCard to fix z-index layering */}
                    <AnimatePresence>
                      {cropperState.isOpen && (
                        <ImageCropperModal
                          isOpen={cropperState.isOpen}
                          imageSrc={cropperState.imageSrc}
                          aspect={cropperState.aspect}
                          onCancel={() => setCropperState({ ...cropperState, isOpen: false })}
                          onCropDone={(croppedUrl) => {
                            if (cropperState.type === 'avatar') {
                              setProfileImage(croppedUrl);
                              setActiveAvatar(null);
                            } else {
                              setBannerImage(croppedUrl);
                              setActiveBanner(null);
                            }
                            setCropperState({ ...cropperState, isOpen: false });
                          }}
                        />
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </AnimatePresence>,
              document.body
            )}
          </div>
        </div>

      </aside>

      {/* Main Content Area (Instant Rendering) */}
      <main ref={mainRef} className="flex-1 flex flex-col h-screen overflow-y-auto relative bg-[#0f1418]">
        <AnimatePresence
          mode="wait"
          initial={false}
          custom={pageTransition}
          onExitComplete={() => mainRef.current?.scrollTo({ top: 0 })}
        >
          <motion.div
            key={location.pathname}
            custom={pageTransition}
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="flex-1 flex flex-col min-h-full"
            style={{ transformOrigin: '50% 30%' }}
          >
            {outlet}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
