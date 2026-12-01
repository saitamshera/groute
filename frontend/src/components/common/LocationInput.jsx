import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MapPin, Loader2, Navigation, LocateFixed, X, Compass } from 'lucide-react';
import api from '../../services/api.js';
import LocationPickerModal from '../map/LocationPickerModal.jsx';

export function hasConfirmedCoords(loc) {
  return (
    loc &&
    loc.lat !== null &&
    loc.lat !== undefined &&
    loc.lng !== null &&
    loc.lng !== undefined &&
    Number.isFinite(Number(loc.lat)) &&
    Number.isFinite(Number(loc.lng))
  );
}

export function formatReverseGeocodeAddress(data) {
  if (!data) return 'Current Location';
  const addr = data.address || {};
  const primary = addr.suburb || addr.neighbourhood || addr.road || addr.amenity || addr.village || addr.town || '';
  const city = addr.city || addr.town || addr.state_district || addr.county || '';
  const state = addr.state || '';

  const parts = [];
  for (const part of [primary, city, state]) {
    const clean = String(part || '').trim();
    if (!clean) continue;
    // Skip duplicate or purely numeric postcodes
    if (/^\d{5,6}$/.test(clean)) continue;
    if (parts.some((existing) => existing.toLowerCase() === clean.toLowerCase())) continue;
    parts.push(clean);
  }

  if (parts.length > 0) {
    return parts.slice(0, 3).join(', ');
  }

  if (data.display_name) {
    return String(data.display_name)
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !/^\d{5,6}$/.test(s))
      .slice(0, 3)
      .join(', ');
  }

  return 'Current Location';
}

function useDebounce(value, delay) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

function highlightMatch(text, query) {
  const str = String(text || '');
  const q = String(query || '').trim();
  if (!q || q.length < 2) return str;
  const idx = str.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return str;
  return (
    <>
      {str.slice(0, idx)}
      <span className="text-[#1A73E8] font-semibold">{str.slice(idx, idx + q.length)}</span>
      {str.slice(idx + q.length)}
    </>
  );
}

export default function LocationInput({
  label,
  placeholder,
  value, // { address, lat, lng } | null
  onChange,
  icon: Icon = MapPin,
  iconColor = 'text-[#1a73e8]',
  allowCurrentLocation = false,
  showRecommendations = false,
  biasCoords = null,
  recentDestinations = []
}) {
  const [query, setQuery] = useState(value?.address || '');
  const debouncedQuery = useDebounce(query, 250);

  const [suggestions, setSuggestions] = useState([]);
  const [recommendations, setRecommendations] = useState({ nearby: [], roadTrips: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isMapPickerOpen, setIsMapPickerOpen] = useState(false);

  const wrapperRef = useRef(null);
  const inputRef = useRef(null);
  const suppressSearchRef = useRef(false);

  const biasLat = hasConfirmedCoords(biasCoords) ? Number(biasCoords.lat) : null;
  const biasLng = hasConfirmedCoords(biasCoords) ? Number(biasCoords.lng) : null;

  // Sync external value changes (presets, map picker, swap, initial GPS) without skipping later manual typing
  useEffect(() => {
    if (!value || !value.address) {
      suppressSearchRef.current = false;
      setQuery('');
      return;
    }

    if (hasConfirmedCoords(value) && value.address !== query) {
      suppressSearchRef.current = true;
      setIsLoading(false);
      setIsDropdownOpen(false);
      setQuery(value.address);
    } else if (!hasConfirmedCoords(value) && value.address !== query) {
      setQuery(value.address);
    }
  }, [value]);

  // Fetch smart "Where to go" recommendations when enabled
  useEffect(() => {
    if (!showRecommendations) return;
    let cancelled = false;
    api
      .getRecommendedDestinations(
        biasLat !== null && biasLng !== null ? { lat: biasLat, lng: biasLng } : null
      )
      .then((res) => {
        if (!cancelled && res) {
          setRecommendations({
            nearby: Array.isArray(res.nearby) ? res.nearby : [],
            roadTrips: Array.isArray(res.roadTrips) ? res.roadTrips : []
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showRecommendations, biasLat, biasLng]);

  // Click outside closes dropdown
  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
        setHighlightedIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Live typo-tolerant search via backend /api/routes/suggest (2+ chars, 250ms debounce)
  useEffect(() => {
    const clean = debouncedQuery.trim();
    if (suppressSearchRef.current) {
      setIsLoading(false);
      return;
    }

    if (clean.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    // Only skip searching if input matches a confirmed coordinate selection
    if (hasConfirmedCoords(value) && clean === String(value?.address || '').trim()) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    let isMounted = true;
    setIsLoading(true);

    api
      .suggestLocations(
        clean,
        biasLat !== null && biasLng !== null ? { lat: biasLat, lng: biasLng } : null,
        controller.signal
      )
      .then((res) => {
        if (isMounted) {
          setSuggestions(Array.isArray(res?.suggestions) ? res.suggestions : []);
          setHighlightedIndex(-1);
          setIsDropdownOpen(true);
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          console.error('Autocomplete suggest failed:', err);
        }
      })
      .finally(() => {
        clearTimeout(timeoutId);
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
      controller.abort();
      setIsLoading(false);
    };
  }, [debouncedQuery, biasLat, biasLng, value]);

  const isTypingMode = query.trim().length >= 2;

  const recommendationItems = useMemo(() => {
    if (!showRecommendations) return [];
    const recentList = (recentDestinations || []).slice(0, 3).map((r, idx) => ({
      id: `recent-${r.id || idx}`,
      name: r.destination?.split(',')[0]?.trim() || r.destination || r.name,
      subtitle: 'Recent trip destination',
      address: r.destination,
      lat: Number(r.destination_lat),
      lng: Number(r.destination_lng),
      distanceKm: null,
      group: 'Recent'
    })).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));

    const nearbyList = (recommendations.nearby || []).map((item) => ({ ...item, group: 'Nearby & Popular' }));
    const getawayList = (recommendations.roadTrips || []).map((item) => ({ ...item, group: 'Road Trip Getaways' }));
    return [...recentList, ...nearbyList, ...getawayList];
  }, [showRecommendations, recentDestinations, recommendations]);

  const flatSelectableItems = isTypingMode ? suggestions : recommendationItems;

  const handleInputChange = (e) => {
    suppressSearchRef.current = false;
    setLocError('');
    const nextValue = e.target.value;
    setQuery(nextValue);

    if (nextValue.trim() === '') {
      setSuggestions([]);
      onChange(null);
      if (showRecommendations) {
        setIsDropdownOpen(true);
      }
      return;
    }

    setIsDropdownOpen(true);
    onChange({
      address: nextValue,
      lat: null,
      lng: null
    });
  };

  const handleClearInput = () => {
    suppressSearchRef.current = false;
    setLocError('');
    setQuery('');
    setSuggestions([]);
    setHighlightedIndex(-1);
    onChange(null);
    if (showRecommendations) {
      setIsDropdownOpen(true);
    } else {
      setIsDropdownOpen(false);
    }
    inputRef.current?.focus();
  };

  const handleUseCurrentLocation = () => {
    setLocError('');
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setLocError('GPS requires HTTPS on mobile browsers.');
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocError('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude);
        const lng = Number(pos.coords.longitude);
        let address = 'Current Location';
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 4500);
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
            { signal: controller.signal }
          );
          clearTimeout(t);
          if (res.ok) {
            const data = await res.json();
            address = formatReverseGeocodeAddress(data);
          }
        } catch {
          // Keep "Current Location" fallback
        } finally {
          suppressSearchRef.current = true;
          setIsLoading(false);
          setIsDropdownOpen(false);
          setQuery(address);
          onChange({ address, lat, lng });
          setIsLocating(false);
        }
      },
      (err) => {
        setIsLocating(false);
        if (err?.code === 1) {
          setLocError('Location permission denied.');
        } else {
          setLocError('Could not detect current location.');
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSelectItem = (item) => {
    suppressSearchRef.current = true;
    setIsLoading(false);
    const chosenAddress = String(item.address || item.name || '').trim();
    const newLoc = {
      address: chosenAddress,
      lat: Number(item.lat),
      lng: Number(item.lng)
    };
    setQuery(newLoc.address);
    onChange(newLoc);
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const handleMapPickerConfirm = (loc) => {
    suppressSearchRef.current = true;
    setIsLoading(false);
    const normalizedLoc = {
      address: String(loc?.address || '').trim(),
      lat: Number(loc?.lat),
      lng: Number(loc?.lng)
    };
    setQuery(normalizedLoc.address);
    onChange(normalizedLoc);
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e) => {
    if (!isDropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      if (flatSelectableItems.length > 0) {
        setIsDropdownOpen(true);
      }
      return;
    }
    if (!isDropdownOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsDropdownOpen(false);
      setHighlightedIndex(-1);
      return;
    }

    if (flatSelectableItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % flatSelectableItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? flatSelectableItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && highlightedIndex >= 0 && flatSelectableItems[highlightedIndex]) {
      e.preventDefault();
      handleSelectItem(flatSelectableItems[highlightedIndex]);
    }
  };

  // Group recommendation items while retaining flat index for keyboard highlight
  const groupedSections = useMemo(() => {
    const groups = [];
    const byName = new Map();
    recommendationItems.forEach((item, flatIdx) => {
      if (!byName.has(item.group)) {
        const entry = { title: item.group, items: [] };
        byName.set(item.group, entry);
        groups.push(entry);
      }
      byName.get(item.group).items.push({ ...item, flatIdx });
    });
    return groups;
  }, [recommendationItems]);

  const showSuggestionsDropdown =
    isDropdownOpen &&
    (isTypingMode
      ? suggestions.length > 0 || !isLoading
      : showRecommendations && recommendationItems.length > 0);

  return (
    <div className="relative" ref={wrapperRef}>
      <label className="block text-xs font-medium text-[#5F6368] mb-1.5">{label}</label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Icon className={`w-4 h-4 ${iconColor} absolute left-3.5 top-1/2 -translate-y-1/2`} strokeWidth={1.75} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              if (isTypingMode && suggestions.length > 0) {
                setIsDropdownOpen(true);
              } else if (!isTypingMode && showRecommendations && recommendationItems.length > 0) {
                setIsDropdownOpen(true);
              }
            }}
            placeholder={placeholder}
            className="w-full pl-10 pr-14 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] placeholder-[#80868B] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8] transition-colors"
          />

          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {isLoading && <Loader2 className="w-4 h-4 text-[#5F6368] animate-spin" />}
            {query.length > 0 && (
              <button
                type="button"
                onClick={handleClearInput}
                aria-label="Clear location"
                title="Clear"
                className="w-6 h-6 rounded-full flex items-center justify-center text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            )}
          </div>
        </div>

        {/* Use Current Location Button (when enabled) */}
        {allowCurrentLocation && (
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            title="Use current location"
            aria-label="Use current location"
            className="shrink-0 w-11 h-11 rounded-xl border border-[#E8EAED] bg-white flex items-center justify-center text-[#1A73E8] hover:bg-[#E8F0FE] hover:border-[#D2E3FC] disabled:opacity-60 transition-colors"
          >
            {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" strokeWidth={1.75} />}
          </button>
        )}

        {/* Map Picker Button */}
        <button
          type="button"
          onClick={() => setIsMapPickerOpen(true)}
          title="Pick on map"
          aria-label="Pick on map"
          className="shrink-0 w-11 h-11 rounded-xl border border-[#E8EAED] bg-white flex items-center justify-center text-[#5F6368] hover:text-[#1A73E8] hover:bg-[#E8F0FE] hover:border-[#D2E3FC] transition-colors"
        >
          <Navigation className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>
      {locError && <p className="mt-1.5 text-xs text-[#D93025]">{locError}</p>}

      {/* Autocomplete / Where-to-go Recommendations Dropdown */}
      {showSuggestionsDropdown && (
        <div className="absolute left-0 right-0 z-[200] mt-1.5 bg-white border border-[#E8EAED] rounded-2xl shadow-gmap max-h-72 overflow-y-auto overflow-x-hidden">
          {isTypingMode ? (
            <>
              {suggestions.length === 0 && !isLoading ? (
                <div className="px-4 py-3 text-xs text-[#5F6368]">
                  No matching places found for "{query.trim()}".
                </div>
              ) : (
                <ul className="divide-y divide-[#F1F3F4]">
                  {suggestions.map((s, idx) => {
                    const isActive = idx === highlightedIndex;
                    return (
                      <li key={s.id || idx}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectItem(s)}
                          className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                            isActive ? 'bg-[#E8F0FE]' : 'hover:bg-[#F8F9FA]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <MapPin className="w-4 h-4 text-[#5F6368] shrink-0 mt-0.5" strokeWidth={1.75} />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#202124] truncate">
                                {highlightMatch(s.name, query)}
                              </p>
                              {s.subtitle && (
                                <p className="text-xs text-[#5F6368] truncate">{s.subtitle}</p>
                              )}
                            </div>
                          </div>
                          {s.distanceKm !== null && s.distanceKm !== undefined && (
                            <span className="text-[11px] font-medium text-[#5F6368] bg-[#F1F3F4] px-2 py-0.5 rounded-full tabular-nums shrink-0">
                              ~{s.distanceKm < 10 ? s.distanceKm : Math.round(s.distanceKm)} km
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setIsDropdownOpen(false);
                  setIsMapPickerOpen(true);
                }}
                className="w-full px-4 py-2.5 border-t border-[#E8EAED] bg-[#F8F9FA] hover:bg-[#E8F0FE] text-left flex items-center gap-2 text-xs font-medium text-[#1A73E8] transition-colors"
              >
                <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Use Map Pin to select location</span>
              </button>
            </>
          ) : (
            <div className="divide-y divide-[#E8EAED]">
              {groupedSections.map((section) => (
                <div key={section.title} className="py-1.5">
                  <div className="px-4 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#5F6368]">
                    {section.title}
                  </div>
                  <ul>
                    {section.items.map((item) => {
                      const isActive = item.flatIdx === highlightedIndex;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleSelectItem(item)}
                            className={`w-full text-left px-4 py-2 flex items-center justify-between gap-3 transition-colors ${
                              isActive ? 'bg-[#E8F0FE]' : 'hover:bg-[#F8F9FA]'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <Compass className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" strokeWidth={1.75} />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#202124] truncate">{item.name}</p>
                                {item.subtitle && (
                                  <p className="text-xs text-[#5F6368] truncate">{item.subtitle}</p>
                                )}
                              </div>
                            </div>
                            {item.distanceKm !== null && item.distanceKm !== undefined && (
                              <span className="text-[11px] font-medium text-[#1A73E8] bg-[#E8F0FE] px-2 py-0.5 rounded-full tabular-nums shrink-0">
                                {item.distanceKm < 10 ? item.distanceKm : Math.round(item.distanceKm)} km
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Picker Modal */}
      <LocationPickerModal
        isOpen={isMapPickerOpen}
        onClose={() => setIsMapPickerOpen(false)}
        onLocationSelected={handleMapPickerConfirm}
        defaultLocation={value}
      />
    </div>
  );
}
