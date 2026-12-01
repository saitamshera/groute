export function formatDistance(km) {
  if (km === undefined || km === null || isNaN(km)) return '0 km';
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${Number(km).toFixed(1)} km`;
}

export function formatSpeed(kmh) {
  if (kmh === undefined || kmh === null || isNaN(kmh)) return '0 km/h';
  return `${Math.round(kmh)} km/h`;
}

export function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '0 min';
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min${totalMinutes === 1 ? '' : 's'}`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${mins}m`;
}

export function formatTime(isoStringOrTimestamp) {
  if (!isoStringOrTimestamp) return '';
  const date = new Date(isoStringOrTimestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(isoStringOrTimestamp) {
  if (!isoStringOrTimestamp) return '';
  const date = new Date(isoStringOrTimestamp);
  const now = new Date();
  const seconds = Math.floor((now - date) / 1000);

  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function formatEtaCountdown(etaAt, now = Date.now(), isEstimate = false) {
  if (!etaAt) {
    return {
      clockTime: null,
      remaining: null,
      display: 'ETA unavailable'
    };
  }

  const targetMs = new Date(etaAt).getTime();
  if (!Number.isFinite(targetMs)) {
    return {
      clockTime: null,
      remaining: null,
      display: 'ETA unavailable'
    };
  }

  const clockTime = new Date(targetMs).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit'
  });
  const prefix = isEstimate ? '~' : '';
  const diffMs = targetMs - now;

  if (diffMs <= 0) {
    return {
      clockTime,
      remaining: `${prefix}Arriving now`,
      display: `${prefix}Arriving now · ${clockTime}`
    };
  }

  const totalMinutes = Math.max(1, Math.round(diffMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const remainingText = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  return {
    clockTime,
    remaining: `${prefix}${remainingText}`,
    display: `${prefix}${remainingText} · ${clockTime}`
  };
}

export function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export async function copyText(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  } catch {}
  return false;
}
