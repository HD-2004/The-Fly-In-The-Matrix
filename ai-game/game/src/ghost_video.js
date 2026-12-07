// Ghost_Jumpscare_Video (design 21.10, Req 29.21–29.26).
// Pure part: no DOM access at import time, so Node can import and test it.
// DOM part: createGhostVideo() only touches the DOM when main.js calls it.

export const GHOST_VIDEO_LEN = 4;
export const GHOST_VIDEO_TOL = 0.1; // Req 29.22: max drift 0.1 s

// Target playback position: clamp t into [0, len - 1/48] so the last frame
// stays visible when t >= len (Req 29.22).
export function ghostVideoTime(t, len = GHOST_VIDEO_LEN) {
  const x = Number.isFinite(t) ? t : 0;
  return Math.min(Math.max(x, 0), len - 1 / 48);
}

// Seek needed when the drift exceeds the tolerance.
export function needsSeek(current, target, tol = GHOST_VIDEO_TOL) {
  return !Number.isFinite(current) || Math.abs(current - target) > tol;
}

const HAVE_FUTURE_DATA = 3;

export function createGhostVideo(src, parent) {
  const video = document.createElement('video');
  video.id = 'ghostVideo';
  video.className = 'hidden';
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('preload', 'auto');
  video.muted = true; // Req 29.23: attribute alone is not enough in some browsers
  video.playsInline = true;
  video.preload = 'auto';

  // Insert right after #gl and before #endCanvas (if present).
  const host = parent || document.getElementById('stage') || document.body;
  const gl = host.querySelector(':scope > #gl');
  const end = host.querySelector(':scope > #endCanvas');
  if (gl) host.insertBefore(video, gl.nextSibling);
  else if (end) host.insertBefore(video, end);
  else host.appendChild(video);

  let state = 'loading'; // 'loading' | 'ready' | 'failed'
  let active = false;    // shown for the current Ghost_Jumpscare
  let playing = false;   // a play() promise is pending
  let gen = 0;           // bumps on pause/stop so aborted play() promises are ignored
  let stallSince = -1;   // ms timestamp when a mid-round stall started

  const hide = () => {
    video.classList.add('hidden');
  };

  const fail = () => {
    if (state === 'failed') return;
    state = 'failed';
    gen++;
    playing = false;
    active = false;
    try { video.pause(); } catch { /* ignore */ }
    hide();
  };

  const markReady = () => {
    if (state === 'loading') state = 'ready';
  };

  video.addEventListener('canplaythrough', markReady);
  video.addEventListener('loadeddata', markReady);
  video.addEventListener('error', fail);
  video.addEventListener('stalled', () => {
    // A network stall while the video is on screen is already past tolerance.
    if (active) fail();
  });

  const doPause = () => {
    gen++;
    playing = false;
    if (!video.paused) {
      try { video.pause(); } catch { /* ignore */ }
    }
  };

  const doPlay = () => {
    if (state === 'failed' || !video.paused || playing) return;
    playing = true;
    const myGen = gen;
    let p;
    try {
      p = video.play();
    } catch {
      fail();
      return;
    }
    if (p && typeof p.then === 'function') {
      p.then(
        () => { if (gen === myGen) playing = false; },
        () => { if (gen === myGen) fail(); }, // one rejection per round at most
      );
    } else {
      playing = false;
    }
  };

  video.src = src;
  video.load();

  return {
    get state() {
      return state;
    },

    start() {
      if (state !== 'ready' || video.readyState < HAVE_FUTURE_DATA) return false;
      gen++;
      playing = false;
      stallSince = -1;
      try { video.currentTime = 0; } catch { /* ignore */ }
      video.classList.remove('hidden');
      active = true;
      doPlay();
      return state !== 'failed';
    },

    sync(t, running, dim) {
      if (!active || state === 'failed') return;
      const target = ghostVideoTime(t);
      if (needsSeek(video.currentTime, target)) {
        try { video.currentTime = target; } catch { /* ignore */ }
      }
      // play() on an ended video would restart it from 0; hold the last frame instead.
      if (running && !video.ended) doPlay();
      else if (!running) doPause();
      video.classList.toggle('dim', !!dim);

      // Stall longer than the tolerance mid-round => failed (Req 29.25).
      if (running && !video.seeking && video.readyState < HAVE_FUTURE_DATA) {
        const now = performance.now();
        if (stallSince < 0) stallSince = now;
        else if (now - stallSince > GHOST_VIDEO_TOL * 1000) fail();
      } else {
        stallSince = -1;
      }
    },

    stop() {
      active = false;
      stallSince = -1;
      doPause();
      try { video.currentTime = 0; } catch { /* ignore */ }
      hide();
    },
  };
}
