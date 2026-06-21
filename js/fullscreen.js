/**
 * Fullscreen API wrapper
 */

export function isFullscreenSupported() {
  return !!(
    document.documentElement.requestFullscreen ||
    document.documentElement.webkitRequestFullscreen
  );
}

export function isFullscreen() {
  return !!(
    document.fullscreenElement ||
    document.webkitFullscreenElement
  );
}

/**
 * Request fullscreen on target element
 */
export async function requestFullscreen(targetEl = document.documentElement) {
  if (!isFullscreenSupported()) {
    return { success: false, error: 'Fullscreen API is not available in this browser.' };
  }

  try {
    if (targetEl.requestFullscreen) {
      await targetEl.requestFullscreen();
    } else if (targetEl.webkitRequestFullscreen) {
      await targetEl.webkitRequestFullscreen();
    }
    return { success: true };
  } catch (err) {
    const name = err.name || '';
    if (name === 'NotAllowedError') {
      return { success: false, error: 'Fullscreen permission denied.' };
    }
    return { success: false, error: err.message || 'Failed to enter fullscreen.' };
  }
}

/**
 * Exit fullscreen
 */
export async function exitFullscreen() {
  if (!isFullscreen()) {
    return { success: true };
  }

  try {
    if (document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitExitFullscreen) {
      await document.webkitExitFullscreen();
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message || 'Failed to exit fullscreen.' };
  }
}

/**
 * Register fullscreen change listener
 */
export function onFullscreenChange(callback) {
  const handler = () => callback(isFullscreen());
  document.addEventListener('fullscreenchange', handler);
  document.addEventListener('webkitfullscreenchange', handler);
  return () => {
    document.removeEventListener('fullscreenchange', handler);
    document.removeEventListener('webkitfullscreenchange', handler);
  };
}
