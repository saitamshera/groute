import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, ChevronsUp, X, Eye, EyeOff, GripVertical, GripHorizontal } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import useTripStore, { selectTravelers } from '../../store/tripStore.js';
import useAuthStore from '../../store/authStore.js';
import MemberList from '../members/MemberList.jsx';
import TripTimeline from '../timeline/TripTimeline.jsx';
import ChatPanel from './ChatPanel.jsx';

const DRAWER_STORAGE_KEY = 'groute_drawer_size';

function getDefaultDrawerSize() {
  const defaultWidth = typeof window !== 'undefined' && window.innerWidth < 1280 ? 340 : 380;
  return { width: defaultWidth, height: null };
}

function clampDrawerSize(size) {
  if (typeof window === 'undefined') return size;
  const maxW = Math.max(300, Math.min(640, Math.floor(window.innerWidth * 0.5)));
  const maxH = Math.max(260, window.innerHeight - 96);
  return {
    width: Math.min(maxW, Math.max(300, size.width || 380)),
    height: size.height ? Math.min(maxH, Math.max(260, size.height)) : null
  };
}

export function GroupDrawer() {
  const {
    isDrawerOpen,
    setDrawerOpen,
    activeDrawerTab,
    setActiveDrawerTab,
    setBottomSheetHeight,
    isSharingLocation,
    toggleLocationSharing,
    members,
    events,
    liveLocations,
    onlineUserIds,
    connectionStatus,
    trip
  } = useTripStore(
    useShallow((s) => ({
      isDrawerOpen: s.isDrawerOpen,
      setDrawerOpen: s.setDrawerOpen,
      activeDrawerTab: s.activeDrawerTab,
      setActiveDrawerTab: s.setActiveDrawerTab,
      setBottomSheetHeight: s.setBottomSheetHeight,
      isSharingLocation: s.isSharingLocation,
      toggleLocationSharing: s.toggleLocationSharing,
      members: s.members,
      events: s.events,
      liveLocations: s.liveLocations,
      onlineUserIds: s.onlineUserIds,
      connectionStatus: s.connectionStatus,
      trip: s.trip
    }))
  );

  const user = useAuthStore((s) => s.user);
  const [mobileSheetState, setMobileSheetState] = useState('COLLAPSED');
  const [drawerSize, setDrawerSize] = useState(() => {
    try {
      const saved = localStorage.getItem(DRAWER_STORAGE_KEY);
      if (saved) return clampDrawerSize(JSON.parse(saved));
    } catch {}
    return getDefaultDrawerSize();
  });

  const resizeStart = useRef(null);
  const resizeRafRef = useRef(null);
  const mobileSheetRef = useRef(null);
  const touchStartY = useRef(null);
  const dragOffsetRef = useRef(0);
  const dragRafRef = useRef(null);

  const isSolo = trip?.tripType === 'solo' || trip?.trip_type === 'solo' || !trip?.group_id;

  // Ensure solo trips don't stay on hidden CHAT tab
  useEffect(() => {
    if (isSolo && activeDrawerTab === 'CHAT') {
      setActiveDrawerTab('MEMBERS');
    }
  }, [isSolo, activeDrawerTab, setActiveDrawerTab]);

  // Sync desktop --sheet-w CSS var and clamp on window resize
  useEffect(() => {
    document.documentElement.style.setProperty('--sheet-w', `${Math.round(drawerSize.width)}px`);
  }, [drawerSize.width]);

  useEffect(() => {
    const handleResize = () => {
      setDrawerSize((prev) => clampDrawerSize(prev));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Auto-collapse bottom sheet on short mobile landscape viewports
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-height: 500px)');
    const handleLandscape = (e) => {
      if (e.matches) setMobileSheetState('COLLAPSED');
    };
    if (mq.matches) setMobileSheetState('COLLAPSED');
    mq.addEventListener?.('change', handleLandscape);
    return () => mq.removeEventListener?.('change', handleLandscape);
  }, []);

  useEffect(() => {
    const el = mobileSheetRef.current;
    if (!el) return;

    const updateHeight = () => {
      const h = el.getBoundingClientRect().height || 56;
      setBottomSheetHeight(h);
      document.documentElement.style.setProperty('--sheet-h', `${Math.round(h)}px`);
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mobileSheetState, setBottomSheetHeight]);

  const handleTouchStart = (e) => {
    touchStartY.current = e.touches[0].clientY;
    dragOffsetRef.current = 0;
    if (mobileSheetRef.current) {
      mobileSheetRef.current.style.transition = 'none';
    }
  };

  const handleTouchMove = (e) => {
    if (touchStartY.current === null || !mobileSheetRef.current) return;
    const rawDelta = e.touches[0].clientY - touchStartY.current;
    const clamped = Math.max(-140, Math.min(180, rawDelta));
    dragOffsetRef.current = clamped;

    if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
    dragRafRef.current = requestAnimationFrame(() => {
      if (mobileSheetRef.current) {
        mobileSheetRef.current.style.transform = `translate3d(0, ${clamped}px, 0)`;
      }
    });
  };

  const handleTouchEnd = () => {
    if (dragRafRef.current) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (mobileSheetRef.current) {
      mobileSheetRef.current.style.transition = 'transform 260ms cubic-bezier(0.2, 0, 0, 1), height 260ms cubic-bezier(0.2, 0, 0, 1)';
      mobileSheetRef.current.style.transform = 'translate3d(0, 0, 0)';
    }

    if (touchStartY.current === null) return;
    const deltaY = -dragOffsetRef.current;
    touchStartY.current = null;
    dragOffsetRef.current = 0;

    if (deltaY > 40) {
      if (mobileSheetState === 'COLLAPSED') setMobileSheetState('PARTIAL');
      else if (mobileSheetState === 'PARTIAL') setMobileSheetState('FULL');
    } else if (deltaY < -40) {
      if (mobileSheetState === 'FULL') setMobileSheetState('PARTIAL');
      else if (mobileSheetState === 'PARTIAL') setMobileSheetState('COLLAPSED');
    }
  };

  const travelers = selectTravelers(
    members,
    liveLocations,
    user?.id,
    trip?.destination,
    onlineUserIds,
    connectionStatus === 'connected'
  );
  const movingCount = travelers.filter(t => t.status === 'MOVING' || t.status === 'REJOINED').length;
  const stoppedCount = travelers.filter(t => t.status === 'STOPPED' || t.status === 'POSSIBLE_STOP').length;
  const onlineCount = travelers.filter(t => t.isOnline).length;

  const cycleMobileSheet = () => {
    if (mobileSheetState === 'COLLAPSED') setMobileSheetState('PARTIAL');
    else if (mobileSheetState === 'PARTIAL') setMobileSheetState('FULL');
    else setMobileSheetState('COLLAPSED');
  };

  // Supports 'width', 'height', 'corner-bl', 'corner-br', 'corner-tl'
  const startResize = (event, direction) => {
    event.preventDefault();
    event.stopPropagation();
    resizeStart.current = {
      direction,
      x: event.clientX,
      y: event.clientY,
      width: drawerSize.width,
      height: drawerSize.height || Math.max(260, window.innerHeight - 96)
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const resizeDrawer = (event) => {
    const start = resizeStart.current;
    if (!start) return;
    event.stopPropagation();
    const clientX = event.clientX;
    const clientY = event.clientY;

    if (resizeRafRef.current) cancelAnimationFrame(resizeRafRef.current);
    resizeRafRef.current = requestAnimationFrame(() => {
      const next = { width: start.width, height: start.height };
      const dx = start.x - clientX; // dragging left increases width of right-anchored panel
      const dy = clientY - start.y;

      if (start.direction === 'width' || start.direction === 'corner-bl') {
        next.width = start.width + dx;
      }
      if (start.direction === 'corner-tl') {
        next.width = start.width + dx;
        next.height = start.height - dy;
      }
      if (start.direction === 'height' || start.direction === 'corner-bl' || start.direction === 'corner-br') {
        next.height = start.height + dy;
      }

      setDrawerSize(clampDrawerSize(next));
    });
  };

  const stopResize = (event) => {
    if (!resizeStart.current) return;
    event?.stopPropagation();
    if (resizeRafRef.current) {
      cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = null;
    }
    resizeStart.current = null;
    try {
      localStorage.setItem(DRAWER_STORAGE_KEY, JSON.stringify(drawerSize));
    } catch {}
  };

  const resetDrawerSize = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const def = getDefaultDrawerSize();
    setDrawerSize(def);
    try {
      localStorage.removeItem(DRAWER_STORAGE_KEY);
    } catch {}
  };

  const renderContent = () => {
    if (activeDrawerTab === 'TIMELINE') return <TripTimeline />;
    if (activeDrawerTab === 'CHAT' && !isSolo) return <ChatPanel />;
    return <MemberList />;
  };

  const tabs = isSolo
    ? [
        { key: 'MEMBERS', label: 'Overview' },
        { key: 'TIMELINE', label: `Timeline (${events.length})` }
      ]
    : [
        { key: 'MEMBERS', label: `Travelers (${travelers.length})` },
        { key: 'CHAT', label: 'Chat' },
        { key: 'TIMELINE', label: `Timeline (${events.length})` }
      ];

  return (
    <>
      {/* 1. DESKTOP CORNER-RESIZABLE FLOATING PANEL */}
      {isDrawerOpen && (
        <div
          style={{
            width: `${drawerSize.width}px`,
            ...(drawerSize.height ? { height: `${drawerSize.height}px`, bottom: 'auto' } : {})
          }}
          className="hidden md:flex absolute top-[76px] right-4 bottom-4 z-40 max-w-[calc(100vw-2rem)] min-w-[300px] min-h-[260px] flex-col bg-white rounded-2xl shadow-gmap overflow-visible pointer-events-auto select-none"
        >
          {/* Left Edge Width Handle */}
          <button
            type="button"
            onPointerDown={(e) => startResize(e, 'width')}
            onPointerMove={resizeDrawer}
            onPointerUp={stopResize}
            onDoubleClick={resetDrawerSize}
            className="hidden md:flex absolute top-1/2 -left-3 z-10 w-6 h-12 -translate-y-1/2 rounded-full bg-white border border-[#E8EAED] shadow-gmap-sm text-[#80868B] hover:text-[#1A73E8] items-center justify-center cursor-ew-resize"
            title="Drag to resize width (double-click to reset)"
            aria-label="Resize panel width"
          >
            <GripVertical className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          {/* Top Edge Height Handle */}
          <button
            type="button"
            onPointerDown={(e) => startResize(e, 'height')}
            onPointerMove={resizeDrawer}
            onPointerUp={stopResize}
            onDoubleClick={resetDrawerSize}
            className="hidden md:flex absolute -top-3 left-1/2 z-10 w-12 h-6 -translate-x-1/2 rounded-full bg-white border border-[#E8EAED] shadow-gmap-sm text-[#80868B] hover:text-[#1A73E8] items-center justify-center cursor-ns-resize"
            title="Drag to resize height (double-click to reset)"
            aria-label="Resize panel height"
          >
            <GripHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          {/* Bottom-Left Diagonal Corner Grip (Primary intuitive corner) */}
          <div
            onPointerDown={(e) => startResize(e, 'corner-bl')}
            onPointerMove={resizeDrawer}
            onPointerUp={stopResize}
            onDoubleClick={resetDrawerSize}
            title="Drag corner to resize (double-click to reset)"
            className="hidden md:flex absolute -bottom-1 -left-1 z-20 w-5 h-5 items-end justify-start p-1 cursor-nesw-resize text-[#80868B] hover:text-[#1A73E8]"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M1 3V9H7" />
            </svg>
          </div>

          {/* Bottom-Right Diagonal Corner Hit Zone */}
          <div
            onPointerDown={(e) => startResize(e, 'corner-br')}
            onPointerMove={resizeDrawer}
            onPointerUp={stopResize}
            onDoubleClick={resetDrawerSize}
            title="Drag corner to resize height (double-click to reset)"
            className="hidden md:block absolute -bottom-1 -right-1 z-20 w-4 h-4 cursor-nwse-resize"
          />

          {/* Top-Left Diagonal Corner Hit Zone */}
          <div
            onPointerDown={(e) => startResize(e, 'corner-tl')}
            onPointerMove={resizeDrawer}
            onPointerUp={stopResize}
            onDoubleClick={resetDrawerSize}
            title="Drag corner to resize (double-click to reset)"
            className="hidden md:block absolute -top-1 -left-1 z-20 w-4 h-4 cursor-nwse-resize"
          />

          {/* Header with Google Maps bottom-bar tabs */}
          <div className="bg-white rounded-t-2xl border-b border-[#E8EAED] shrink-0">
            <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#5F6368] tabular-nums">
                {isSolo
                  ? 'Solo Trip'
                  : (movingCount > 0 ? `${movingCount} moving` : `${onlineCount} online`) +
                    (stoppedCount > 0 ? ` · ${stoppedCount} stopped` : '')}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleLocationSharing}
                  title={isSharingLocation ? 'Location sharing is ON' : 'Location sharing is OFF'}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                    isSharingLocation
                      ? 'bg-[#E6F4EA] text-[#188038] hover:bg-[#CEEAD6]'
                      : 'bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E8EAED]'
                  }`}
                >
                  {isSharingLocation ? (
                    <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  <span>{isSharingLocation ? 'Sharing on' : 'Sharing off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-full text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors"
                  title="Close Panel"
                  aria-label="Close Panel"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <div className="flex items-center px-2">
              {tabs.map((tab) => {
                const active = activeDrawerTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveDrawerTab(tab.key)}
                    className={`flex-1 py-2.5 text-xs font-medium text-center border-b-2 transition-colors ${
                      active
                        ? 'border-[#1A73E8] text-[#1A73E8]'
                        : 'border-transparent text-[#5F6368] hover:text-[#202124]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-hidden relative rounded-b-2xl">
            {renderContent()}
          </div>
        </div>
      )}

      {/* 2. MOBILE 3-STATE EXPANDABLE BOTTOM SHEET */}
      <div
        ref={mobileSheetRef}
        style={{ willChange: 'transform', transition: 'transform 260ms cubic-bezier(0.2, 0, 0, 1), height 260ms cubic-bezier(0.2, 0, 0, 1)' }}
        className={`md:hidden fixed inset-x-0 bottom-0 z-40 bg-white border-t border-[#E8EAED] rounded-t-2xl shadow-gmap pointer-events-auto flex flex-col pb-[env(safe-area-inset-bottom,0px)] ${
          mobileSheetState === 'FULL'
            ? 'h-[65dvh]'
            : mobileSheetState === 'PARTIAL'
            ? 'h-[40dvh]'
            : 'h-14'
        }`}
      >
        <div
          onClick={cycleMobileSheet}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="min-h-[56px] px-4 pt-3 pb-2 flex items-center justify-between cursor-pointer shrink-0 bg-white rounded-t-2xl relative touch-none"
        >
          <div className="w-8 h-1 bg-[#DADCE0] rounded-full absolute top-2 left-1/2 -translate-x-1/2" />

          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display font-semibold text-sm text-[#202124] truncate tabular-nums">
              {isSolo ? 'Solo Trip' : `${travelers.length} Travelers`}
            </span>
            {!isSolo && (
              <span className="text-xs text-[#5F6368] tabular-nums">
                {movingCount > 0 ? `· ${movingCount} moving` : `· ${onlineCount} online`}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              cycleMobileSheet();
            }}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[#5F6368] hover:bg-[#F1F3F4]"
            title={mobileSheetState === 'FULL' ? 'Collapse' : 'Expand'}
            aria-label={mobileSheetState === 'FULL' ? 'Collapse' : 'Expand'}
          >
            {mobileSheetState === 'FULL' ? (
              <ChevronDown className="w-[18px] h-[18px]" strokeWidth={1.75} />
            ) : mobileSheetState === 'PARTIAL' ? (
              <ChevronsUp className="w-[18px] h-[18px] text-[#1A73E8]" strokeWidth={1.75} />
            ) : (
              <ChevronUp className="w-[18px] h-[18px]" strokeWidth={1.75} />
            )}
          </button>
        </div>

        {mobileSheetState !== 'COLLAPSED' && (
          <div className="flex items-center px-2 border-b border-[#E8EAED] shrink-0">
            {tabs.map((tab) => {
              const active = activeDrawerTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveDrawerTab(tab.key)}
                  className={`flex-1 min-h-[40px] py-2 text-xs font-medium text-center border-b-2 transition-colors ${
                    active
                      ? 'border-[#1A73E8] text-[#1A73E8]'
                      : 'border-transparent text-[#5F6368]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {mobileSheetState !== 'COLLAPSED' && (
          <div className="flex-1 overflow-y-auto overscroll-contain">
            {renderContent()}
          </div>
        )}
      </div>
    </>
  );
}

export default GroupDrawer;
