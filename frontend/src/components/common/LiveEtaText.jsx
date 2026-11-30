import React from 'react';
import useNow from '../../hooks/useNow.js';
import { formatEtaCountdown } from '../../utils/formatters.js';

export const LiveEtaText = React.memo(function LiveEtaText({
  etaAt,
  isEstimate = false,
  fallback = 'ETA unavailable',
  mode = 'display',
  className = ''
}) {
  const now = useNow(1000);

  if (!etaAt) {
    return fallback ? <span className={className}>{fallback}</span> : null;
  }

  const formatted = formatEtaCountdown(etaAt, now, isEstimate);
  let text = formatted.display;
  if (mode === 'remaining') text = formatted.remaining || fallback;
  else if (mode === 'clock') text = formatted.clockTime || '';

  return text ? <span className={className}>{text}</span> : null;
});

export default LiveEtaText;
