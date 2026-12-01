import React, { useState, useCallback, useMemo } from 'react';
import { Clock, AlertTriangle, MapPin, CheckCircle2, Navigation, Flag, UserCheck, OctagonAlert } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import useTripStore from '../../store/tripStore.js';
import { formatTime } from '../../utils/formatters.js';

function getEventVisuals(event) {
  switch (event.event_type) {
    case 'TRIP_STARTED':
      return {
        icon: <Navigation className="w-3.5 h-3.5 text-[#188038]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#E6F4EA] text-[#188038]',
        title: 'Trip Started',
        description: `${event.user_name} initiated convoy travel.`
      };
    case 'STOP_STARTED': {
      let stopDesc = `Stopped at ${event.location_name || event.metadata?.locationName || 'Highway Rest Point'}.`;
      if (event.metadata?.nearbyPetrol?.name) {
        stopDesc += ` (Near ${event.metadata.nearbyPetrol.name})`;
      } else if (event.metadata?.nearbyHotel?.name) {
        stopDesc += ` (Near ${event.metadata.nearbyHotel.name})`;
      }
      return {
        icon: <OctagonAlert className="w-3.5 h-3.5 text-[#D93025]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#FCE8E6] text-[#D93025]',
        title: `${event.user_name} stopped`,
        description: stopDesc
      };
    }
    case 'LONG_STOP':
    case 'TEN_MINUTE_STOP':
      return {
        icon: <OctagonAlert className="w-3.5 h-3.5 text-[#D93025]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#FCE8E6] text-[#D93025]',
        title: '10-Minute Stop Alert',
        description: `${event.user_name} has been stopped for 10+ minutes at ${event.location_name || 'Highway Corridor'}.`
      };
    case 'STOP_ENDED': {
      const durationText = event.metadata?.durationMinutes ? `${event.metadata.durationMinutes} min` : 'a short break';
      return {
        icon: <Navigation className="w-3.5 h-3.5 text-[#1A73E8]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#E8F0FE] text-[#1A73E8]',
        title: `${event.user_name} resumed driving`,
        description: `Resumed travel after ${durationText} at ${event.location_name || 'Rest Area'}`
      };
    }
    case 'SEPARATION_ALERT':
    case 'MEMBER_FELL_BEHIND':
    case 'GROUP_SPLIT': {
      const dist = event.metadata?.distanceKm || '5+';
      return {
        icon: <AlertTriangle className="w-3.5 h-3.5 text-[#E37400]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#FEF7E0] text-[#E37400]',
        title: 'Separation Alert',
        description: `${event.user_name} is ${dist} km behind the convoy.`
      };
    }
    case 'MEMBER_REJOINED':
      return {
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#188038]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#E6F4EA] text-[#188038]',
        title: 'Member Rejoined',
        description: `${event.user_name} rejoined the group convoy.`
      };
    case 'MEMBER_ARRIVED':
    case 'ARRIVED':
      return {
        icon: <Flag className="w-3.5 h-3.5 text-[#188038]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#E6F4EA] text-[#188038]',
        title: `${event.user_name} arrived`,
        description: `Reached destination safely at ${event.location_name || 'Destination Point'}.`
      };
    case 'SOS_ALERT':
      return {
        icon: <AlertTriangle className="w-3.5 h-3.5 text-[#D93025]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#FCE8E6] text-[#D93025]',
        title: `SOS · ${event.user_name || 'Traveler'}`,
        description: event.metadata?.message || 'Requested immediate assistance.'
      };
    case 'STATUS_PING':
      return {
        icon: <Navigation className="w-3.5 h-3.5 text-[#1A73E8]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#E8F0FE] text-[#1A73E8]',
        title: `${event.user_name || 'Traveler'} · ${event.metadata?.label || 'Status Ping'}`,
        description: event.metadata?.message || 'Shared a quick convoy status update.'
      };
    case 'ALL_MEMBERS_ARRIVED':
    case 'ALL_ARRIVED':
    case 'TRIP_COMPLETED':
      return {
        icon: <Flag className="w-3.5 h-3.5 text-[#188038]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#E6F4EA] text-[#188038]',
        title: 'Everyone Has Arrived',
        description: event.metadata?.message || 'All group travelers have reached the destination safely!'
      };
    default:
      return {
        icon: <UserCheck className="w-3.5 h-3.5 text-[#5F6368]" strokeWidth={1.75} />,
        badgeBg: 'bg-[#F1F3F4] text-[#5F6368]',
        title: event.event_type.replace(/_/g, ' '),
        description: event.metadata?.message || 'Activity recorded'
      };
  }
}

const TimelineRow = React.memo(function TimelineRow({ event, onEventClick }) {
  const visuals = getEventVisuals(event);

  return (
    <button
      type="button"
      onClick={() => onEventClick(event)}
      className="w-full text-left px-4 py-3 hover:bg-[#F8F9FA] active:scale-[0.99] transition-all touch-manipulation flex items-start gap-3"
    >
      <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${visuals.badgeBg}`}>
        {visuals.icon}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-semibold text-[#202124] truncate">
            {visuals.title}
          </span>
          <span className="text-[11px] text-[#80868B] tabular-nums shrink-0">
            {formatTime(event.created_at)}
          </span>
        </div>
        <p className="text-xs text-[#5F6368] mt-0.5 leading-snug">
          {visuals.description}
        </p>
        {event.location_name && (
          <div className="mt-1 flex items-center gap-1 text-[11px] text-[#80868B]">
            <MapPin className="w-3 h-3 text-[#5F6368] shrink-0" strokeWidth={1.75} />
            <span className="truncate">{event.location_name}</span>
          </div>
        )}
      </div>
    </button>
  );
});

export function TripTimeline() {
  const { events, focusMember, focusStop, stops } = useTripStore(
    useShallow((s) => ({
      events: s.events,
      focusMember: s.focusMember,
      focusStop: s.focusStop,
      stops: s.stops
    }))
  );
  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'STOPS' | 'ALERTS'

  const filteredEvents = useMemo(
    () =>
      events.filter((e) => {
        if (filter === 'STOPS') return e.event_type === 'STOP_STARTED' || e.event_type === 'STOP_ENDED';
        if (filter === 'ALERTS') return e.event_type === 'MEMBER_FELL_BEHIND' || e.event_type === 'GROUP_SPLIT';
        return true;
      }),
    [events, filter]
  );

  const handleEventClick = useCallback(
    (event) => {
      if (event.event_type === 'STOP_STARTED' || event.event_type === 'STOP_ENDED') {
        const matchedStop = stops.find((s) => s.user_id === event.user_id || s.id === event.metadata?.stopId);
        if (matchedStop) {
          focusStop(matchedStop);
          return;
        }
      }
      if (event.user_id) {
        focusMember(event.user_id);
      }
    },
    [stops, focusStop, focusMember]
  );

  const [visibleLimit, setVisibleLimit] = useState(80);
  const visibleEvents = useMemo(
    () => filteredEvents.slice(0, visibleLimit),
    [filteredEvents, visibleLimit]
  );

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white">
      {/* Filter Header */}
      <div className="px-4 py-2.5 border-b border-[#E8EAED] flex items-center justify-between bg-[#F8F9FA]">
        <span className="text-xs font-medium text-[#5F6368]">Activity</span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors touch-manipulation ${
              filter === 'ALL'
                ? 'bg-[#E8F0FE] text-[#1A73E8]'
                : 'text-[#5F6368] hover:bg-[#F1F3F4]'
            }`}
          >
            All ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('STOPS')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors touch-manipulation ${
              filter === 'STOPS'
                ? 'bg-[#E8F0FE] text-[#1A73E8]'
                : 'text-[#5F6368] hover:bg-[#F1F3F4]'
            }`}
          >
            Stops
          </button>
          <button
            type="button"
            onClick={() => setFilter('ALERTS')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors touch-manipulation ${
              filter === 'ALERTS'
                ? 'bg-[#E8F0FE] text-[#1A73E8]'
                : 'text-[#5F6368] hover:bg-[#F1F3F4]'
            }`}
          >
            Alerts
          </button>
        </div>
      </div>

      {/* Timeline List */}
      <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-[#E8EAED]">
        {filteredEvents.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center p-4 text-[#80868B]">
            <Clock className="w-7 h-7 mb-2 opacity-40" strokeWidth={1.75} />
            <p className="text-xs font-medium text-[#5F6368]">No activity recorded yet</p>
            <p className="text-[11px] text-[#80868B] mt-1 max-w-xs">
              Trip milestones, stops, and convoy separation alerts will appear here.
            </p>
          </div>
        ) : (
          <>
            {visibleEvents.map((event, idx) => (
              <TimelineRow
                key={event.id || idx}
                event={event}
                onEventClick={handleEventClick}
              />
            ))}
            {filteredEvents.length > visibleLimit && (
              <div className="p-3 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 80)}
                  className="px-4 py-1.5 rounded-full text-xs font-medium text-[#1A73E8] hover:bg-[#E8F0FE] transition-colors"
                >
                  Show earlier events ({filteredEvents.length - visibleLimit} more)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default TripTimeline;
