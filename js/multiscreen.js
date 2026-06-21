/**
 * Multi-monitor / multi-screen window placement
 */

import { detectCapabilities } from './utils.js';

const VIEWER_WINDOW_NAME = 'church-viewer';

/**
 * Get detected screen capabilities
 */
export function getScreenCapabilities() {
  const caps = detectCapabilities();
  return {
    ...caps,
    popupAllowed: true
  };
}

/**
 * Get available screens via Window Management API
 */
export async function getAvailableScreens() {
  if (!('getScreenDetails' in window)) {
    return { supported: false, screens: [], error: 'Window Management API not supported.' };
  }

  try {
    const details = await window.getScreenDetails();
    const screens = [...details.screens].map((s, i) => ({
      index: i,
      label: s.label || `Screen ${i + 1}`,
      width: s.width,
      height: s.height,
      left: s.left,
      top: s.top,
      isPrimary: s.isPrimary,
      screen: s
    }));
    return { supported: true, screens };
  } catch (err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError') {
      return { supported: true, screens: [], error: 'Screen permission denied.' };
    }
    return { supported: false, screens: [], error: err.message || 'Could not enumerate screens.' };
  }
}

/**
 * Build window.open features string
 */
function buildWindowFeatures(width, height, left, top) {
  return [
    `width=${width}`,
    `height=${height}`,
    `left=${left}`,
    `top=${top}`,
    'menubar=no',
    'toolbar=no',
    'location=no',
    'status=no',
    'resizable=yes',
    'scrollbars=no'
  ].join(',');
}

/**
 * Estimate extended (second) monitor position when Window Management API is unavailable.
 * Works for typical Windows "Extend" setups (projector to the right of laptop).
 */
export function getExtendedDisplayFallback() {
  const s = window.screen;
  const left = s.availLeft + s.availWidth;
  return {
    left,
    top: s.availTop,
    width: s.availWidth,
    height: s.availHeight,
    label: 'Extended display'
  };
}

/**
 * Pick the best non-primary screen for presentation
 */
export function pickSecondaryScreen(screens) {
  if (!screens?.length) return null;
  const nonPrimary = screens.filter((s) => !s.isPrimary);
  if (nonPrimary.length) return nonPrimary[0];
  if (screens.length > 1) return screens[1];
  return null;
}

/**
 * Resolve target bounds for a screen index or bounds object
 */
async function resolveTargetBounds(screenIndex = null, bounds = null) {
  if (bounds) {
    return { ...bounds, method: 'placed' };
  }

  if (screenIndex !== null && 'getScreenDetails' in window) {
    const { screens } = await getAvailableScreens();
    const target = screens[screenIndex];
    if (target) {
      return {
        left: target.left,
        top: target.top,
        width: target.width,
        height: target.height,
        method: 'placed',
        label: target.label
      };
    }
  }

  const fallback = getExtendedDisplayFallback();
  return { ...fallback, method: 'extended-fallback' };
}

/**
 * Position an existing viewer window on target bounds
 */
export function positionViewerWindow(viewerWindow, bounds) {
  if (!viewerWindow || viewerWindow.closed) return false;
  try {
    viewerWindow.moveTo(bounds.left, bounds.top);
    viewerWindow.resizeTo(bounds.width, bounds.height);
    viewerWindow.focus();
    return true;
  } catch {
    return false;
  }
}

/**
 * Open viewer window with optional screen placement
 */
export async function openViewerWindow(screenIndex = null, bounds = null) {
  const viewerPath = new URL('viewer.html', window.location.href).href;
  let error = null;

  const defaultWidth = 1280;
  const defaultHeight = 720;
  let target = await resolveTargetBounds(screenIndex, bounds);

  if (!bounds && screenIndex === null) {
    target = {
      left: window.screen.width
        ? Math.round((window.screen.width - defaultWidth) / 2)
        : 100,
      top: 50,
      width: defaultWidth,
      height: defaultHeight,
      method: 'manual'
    };
  }

  const { left, top, width, height, method } = target;
  const features = buildWindowFeatures(width, height, left, top);
  const viewerWindow = window.open(viewerPath, VIEWER_WINDOW_NAME, features);

  if (!viewerWindow) {
    return {
      success: false,
      method: 'manual',
      windowRef: null,
      error: 'Popup blocked. Allow popups for this site.'
    };
  }

  positionViewerWindow(viewerWindow, { left, top, width, height });

  if (method === 'manual') {
    return {
      success: true,
      method: 'manual',
      windowRef: viewerWindow,
      error,
      instruction: 'Drag this window to the projector and click Fullscreen.'
    };
  }

  return {
    success: true,
    method,
    windowRef: viewerWindow,
    error: null,
    label: target.label
  };
}

/**
 * One-click: open (or move) viewer on the second / extended monitor
 */
export async function openViewerOnSecondMonitor(existingWindow = null) {
  let bounds = null;
  let method = 'extended-fallback';
  let label = 'Extended display';

  if ('getScreenDetails' in window) {
    const { screens, error } = await getAvailableScreens();
    if (screens.length) {
      const secondary = pickSecondaryScreen(screens);
      if (secondary) {
        bounds = {
          left: secondary.left,
          top: secondary.top,
          width: secondary.width,
          height: secondary.height
        };
        method = 'placed';
        label = secondary.label;
      } else if (screens.length === 1) {
        return {
          success: false,
          windowRef: null,
          error: 'Only one monitor detected. Connect a projector or extended display.'
        };
      }
    } else if (error) {
      // Permission denied or API issue — fall through to heuristic
    }
  }

  if (!bounds) {
    const fallback = getExtendedDisplayFallback();
    bounds = {
      left: fallback.left,
      top: fallback.top,
      width: fallback.width,
      height: fallback.height
    };
    label = fallback.label;
  }

  if (existingWindow && !existingWindow.closed) {
    const moved = positionViewerWindow(existingWindow, bounds);
    if (moved) {
      return {
        success: true,
        method,
        windowRef: existingWindow,
        label,
        instruction: null
      };
    }
  }

  const result = await openViewerWindow(null, bounds);
  return { ...result, label };
}

/**
 * Check if viewer window is still open
 */
export function isViewerOpen(viewerWindow) {
  return viewerWindow && !viewerWindow.closed;
}

/**
 * Show monitor selection dialog (returns promise with selected index or null)
 */
export function showMonitorDialog(screens) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'monitor-dialog-overlay';
    overlay.innerHTML = `
      <div class="monitor-dialog card" role="dialog" aria-labelledby="monitor-dialog-title">
        <h2 id="monitor-dialog-title">Select Monitor</h2>
        <p class="monitor-dialog-desc">Choose which display should show the presentation.</p>
        <ul class="monitor-list" id="monitor-list"></ul>
        <div class="monitor-dialog-actions">
          <button type="button" class="btn" data-action="cancel">Cancel</button>
          <button type="button" class="btn btn--primary" data-action="secondary">Use Second Monitor</button>
        </div>
      </div>
    `;

    const list = overlay.querySelector('#monitor-list');
    screens.forEach((s) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <button type="button" class="monitor-option" data-index="${s.index}">
          <strong>${s.label}</strong>
          <span>${s.width} × ${s.height}${s.isPrimary ? ' (Primary)' : ''}</span>
        </button>
      `;
      list.appendChild(li);
    });

    overlay.addEventListener('click', (e) => {
      const option = e.target.closest('.monitor-option');
      if (option) {
        resolve(parseInt(option.dataset.index, 10));
        overlay.remove();
        return;
      }
      const action = e.target.closest('[data-action]');
      if (!action) return;
      if (action.dataset.action === 'cancel') {
        resolve(null);
      } else if (action.dataset.action === 'secondary') {
        const secondary = pickSecondaryScreen(screens);
        resolve(secondary ? secondary.index : (screens[1]?.index ?? 0));
      }
      overlay.remove();
    });

    document.body.appendChild(overlay);
  });
}
