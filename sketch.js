let audioPlayer;
let delayInput;
let loopCheckboxes = [];
let sections = [
  { name: 'Beginning', start: 0, end: 64 },
  { name: 'Main Part', start: 58, end: 95 },
  { name: 'Main Part 2', start: 88, end: 105 },
  { name: 'Rumba', start: 102, end: 145 },
  { name: 'End', start: 140, end: 190 },
  { name: 'End 2', start: 185, end: 199 },
];

let loopDelayMs = 4000; // delay before looping
let loopTimeoutId = null;
let currentSpeed = 100;
let lastMediaSessionTitle = null;
let lastMediaSessionState = null;

// helper: format seconds to MM:SS
function formatTime(s) {
  s = Math.max(0, Math.floor(s || 0));
  let m = Math.floor(s / 60);
  let sec = s % 60;
  return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

function getCurrentSection(time) {
  return sections.reduce((current, section) => {
    if (section.start <= time && time < section.end && (!current || section.start > current.start)) {
      return section;
    }
    return current;
  }, null);
}

function getLatestStartedSection(time) {
  return sections.reduce((latest, section) => {
    if (section.start <= time && (!latest || section.start > latest.start)) {
      return section;
    }
    return latest;
  }, null);
}

function updateMediaSession(time) {
  if (!('mediaSession' in navigator) || !navigator.mediaSession || !audioPlayer) return;

  const mediaSession = navigator.mediaSession;
  const section = getCurrentSection(time);
  const title = section ? section.name : 'Song 3';

  if (typeof MediaMetadata !== 'undefined' && title !== lastMediaSessionTitle) {
    try {
      mediaSession.metadata = new MediaMetadata({
        title,
        artist: 'AudioInterface',
        album: 'Song 3',
      });
      lastMediaSessionTitle = title;
    } catch (error) {}
  }

  const state = audioPlayer.elt.paused ? 'paused' : 'playing';
  if (state !== lastMediaSessionState) {
    try {
      mediaSession.playbackState = state;
      lastMediaSessionState = state;
    } catch (error) {}
  }
}

function setupMediaSession() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession) return;

  const mediaSession = navigator.mediaSession;
  const handlers = {
    play: () => {
      audioPlayer.play();
      setSpeedFromInput();
    },
    pause: () => audioPlayer.pause(),
    previoustrack: () => jumpToCurrentSectionStart(),
    nexttrack: () => jumpToNextSectionStart(),
  };

  if (typeof mediaSession.setActionHandler === 'function') {
    Object.entries(handlers).forEach(([action, handler]) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch (error) {}
    });
  }

  updateMediaSession(audioPlayer.time() || 0);
}

function setup() {
  noCanvas();

  const main = select('main');

  // Speed controls container
  let controlsWrapper = createDiv().addClass('controls');
  controlsWrapper.parent(main);

  createButton('-5').mousePressed(() => changeSpeed(-5)).parent(controlsWrapper);
  createButton('-1').mousePressed(() => changeSpeed(-1)).parent(controlsWrapper);

  // Speed input field (free typing, clamp on blur or enter)
  let speedInput = createInput(currentSpeed.toString(), 'number');
  speedInput.size(50, 20);
  speedInput.style('text-align', 'center');
  speedInput.parent(controlsWrapper);

  speedInput.input(() => {
    // Update currentSpeed only if input is a valid number (no constraint here)
    let val = parseInt(speedInput.value());
    if (!isNaN(val)) {
      currentSpeed = val; // don't clamp here, allow typing intermediate values
      setSpeedFromInput();
    }
  });

  speedInput.elt.addEventListener('blur', () => {
    // Clamp and update input field on blur
    currentSpeed = constrain(currentSpeed, 50, 120);
    speedInput.value(currentSpeed);
    setSpeedFromInput();
  });

  speedInput.elt.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      speedInput.elt.blur(); // trigger blur to clamp value
    }
  });

  createButton('+1').mousePressed(() => changeSpeed(1)).parent(controlsWrapper);
  createButton('+5').mousePressed(() => changeSpeed(5)).parent(controlsWrapper);

  // Delay input
  let delayWrapper = createDiv().addClass('controls');
  delayWrapper.parent(main);
  let delayLabel = createDiv('Loop Delay (seconds):');
  delayLabel.style('display', 'block');
  delayLabel.parent(delayWrapper);
  delayInput = createInput((loopDelayMs / 1000).toString(), 'number');
  delayInput.size(60, 20);
  delayInput.parent(delayWrapper);
  delayInput.input(() => updateLoopDelay());

  // Jump buttons
  let jumpButtons = createDiv().addClass('controls');
  jumpButtons.parent(main);

  // Loop toggles
  let loopSection = createDiv().addClass('controls');
  loopSection.parent(main);

  sections.forEach((section, index) => {
    createButton(`${section.name}`).mousePressed(() => jumpTo(section.start)).parent(jumpButtons);
    loopCheckboxes[index] = createCheckbox(`Loop ${section.name}`);
    loopCheckboxes[index].parent(loopSection);
  });

  // Audio
  audioPlayer = createAudio("song3.mp3");
  audioPlayer.parent(main);
  // hide default browser controls and build custom UI
  audioPlayer.elt.controls = false;
  setupMediaSession();

  // Custom player container
  let playerDiv = createDiv().addClass('player');
  playerDiv.parent(main);

  // Player controls row (play/pause + time)
  let controlsRow = createDiv().addClass('player-controls');
  controlsRow.parent(playerDiv);

  let playBtn = createButton('Play').addClass('play-toggle');
  playBtn.parent(controlsRow);

  let timeDisplay = createDiv('00:00 / 00:00').addClass('time-display');
  timeDisplay.parent(controlsRow);

  // play/pause behavior
  playBtn.mousePressed(() => {
    if (audioPlayer.elt.paused) {
      audioPlayer.play();
      playBtn.html('Pause');
      playBtn.removeClass('paused');
      setSpeedFromInput();
    } else {
      audioPlayer.pause();
      playBtn.html('Play');
      playBtn.addClass('paused');
    }
  });

  // Timeline
  let timeline = createDiv().addClass('timeline');
  timeline.parent(playerDiv);
  let track = createDiv().addClass('timeline-track');
  track.parent(timeline);
  let progress = createDiv().addClass('timeline-progress');
  progress.parent(timeline);
  let handle = createDiv().addClass('timeline-handle');
  handle.parent(timeline);

  // Zoom overlay for long-press precision seeking
  let zoomOverlay = createDiv().addClass('timeline-zoom');
  zoomOverlay.parent(document.body);
  let zoomBigTime = createDiv('00:00').addClass('big-time');
  zoomBigTime.parent(zoomOverlay);
  let zoomTrack = createDiv().addClass('track');
  zoomTrack.parent(zoomOverlay);
  let zoomProgress = createDiv().addClass('progress');
  zoomProgress.parent(zoomTrack);
  let zoomCenterLine = createDiv().addClass('zoom-center');
  zoomCenterLine.parent(zoomTrack);
  let zoomHandle = createDiv().addClass('zoom-handle');
  zoomHandle.parent(zoomTrack);

  // timeline interaction state
  let isPointerDown = false;
  let pointerId = null;
  let longPressTimer = null;
  let zoomVisible = false;
  let zoomBaseTime = 0; // center time when zoom opened
  let zoomRangeSeconds = 30; // max left/right seconds from center

  function positionZoomOverlay() {
    const timelineRect = timeline.elt.getBoundingClientRect();
    const overlayRect = zoomOverlay.elt.getBoundingClientRect();
    const gap = 10;
    const minTop = 8;
    const maxTop = Math.max(minTop, window.innerHeight - overlayRect.height - 8);
    let top = timelineRect.top - overlayRect.height - gap;

    if (top < minTop) {
      top = Math.min(maxTop, timelineRect.bottom + gap);
    }

    zoomOverlay.style('top', `${top}px`);
    zoomOverlay.style('bottom', 'auto');
  }

  function updateUIFromTime() {
    let dur = audioPlayer.duration() || 1;
    let t = audioPlayer.time() || 0;
    let percent = Math.max(0, Math.min(1, t / dur)) * 100;
    progress.style('width', percent + '%');
    // handle position must consider left offset (6px) from CSS; approximate by percent
    handle.style('left', percent + '%');
    // also update zoom overlay when visible
    if (zoomVisible) {
      // compute left/right bounds around base
      let base = zoomBaseTime || t;
      let left = Math.max(0, base - zoomRangeSeconds);
      let right = Math.min(dur, base + zoomRangeSeconds);
      // if clipped at either edge, map the full width linearly to left..right
      let zoomFrac = (t - left) / Math.max(0.0001, (right - left));
      zoomProgress.style('width', (Math.max(0, Math.min(1, zoomFrac)) * 100) + '%');

      let handleLeftPct = 0;
      if (left === 0 || right === dur) {
        // clipped: linear mapping
        handleLeftPct = Math.max(0, Math.min(1, (t - left) / Math.max(0.0001, (right - left)))) * 100;
        zoomCenterLine.style('display', 'none');
      } else {
        // symmetric: keep base visually centered; map t within [base-zoomRange, base+zoomRange]
        let offsetFrac = (t - base) / (zoomRangeSeconds * 2) + 0.5; // map to 0..1
        handleLeftPct = Math.max(0, Math.min(1, offsetFrac)) * 100;
        zoomCenterLine.style('display', 'block');
      }
      zoomHandle.style('left', handleLeftPct + '%');
      zoomBigTime.html(formatTime(t));
    }

    // update play button state if playback changed externally
    if (audioPlayer.elt.paused) {
      playBtn.html('Play');
      playBtn.addClass('paused');
    } else {
      playBtn.html('Pause');
      playBtn.removeClass('paused');
    }

    // update time display in mm:ss
    function fmt(s) {
      s = Math.max(0, Math.floor(s || 0));
      let m = Math.floor(s / 60);
      let sec = s % 60;
      return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
    }
    timeDisplay.html(`${fmt(t)} / ${fmt(dur)}`);
    updateMediaSession(t);
  }

  // pointer helpers
  function seekFromElement(el, clientX) {
    let rect = el.elt.getBoundingClientRect();
    let x = clientX - rect.left; // relative to element
    let w = rect.width;
    let dur = audioPlayer.duration() || 1;

    if (!zoomVisible) {
      // normal timeline: full-range seek
      let leftPad = 6; let rightPad = 6; let innerW = Math.max(1, w - leftPad - rightPad);
      let frac = Math.max(0, Math.min(1, (x - leftPad) / innerW));
      let newTime = frac * dur;
      jumpTo(newTime);
      updateUIFromTime();
      return;
    }

    // Zoom mode: center is zoomBaseTime; map x relative to center to +/- zoomRangeSeconds
    // center point is at rect.left + w/2
    let centerX = rect.left + w / 2;
    let dx = clientX - centerX;
    // map dx to -zoomRangeSeconds .. +zoomRangeSeconds based on half-width
    let half = w / 2;
    let pct = Math.max(-1, Math.min(1, dx / half));
    // compute potential left/right bounds
    let left = Math.max(0, zoomBaseTime - zoomRangeSeconds);
    let right = Math.min(dur, zoomBaseTime + zoomRangeSeconds);

    let newTime;
    if (left === 0 || right === dur) {
      // clipped: map full width linearly to left..right
      let localX = clientX - rect.left;
      let localFrac = Math.max(0, Math.min(1, localX / w));
      newTime = left + localFrac * (right - left);
    } else {
      // centered mapping: pct -> offsetSeconds
      let offsetSeconds = pct * zoomRangeSeconds;
      newTime = Math.max(0, Math.min(dur, zoomBaseTime + offsetSeconds));
    }
    jumpTo(newTime);
    updateUIFromTime();
  }

  // pointer event handlers
  timeline.elt.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    isPointerDown = true;
    pointerId = e.pointerId;
    timeline.elt.setPointerCapture(pointerId);

    // start long-press timer (350ms)
    longPressTimer = setTimeout(() => {
      // open zoom overlay and lock center time
      zoomBaseTime = audioPlayer.time() || 0;
      zoomOverlay.addClass('visible');
      zoomVisible = true;
      positionZoomOverlay();
      updateUIFromTime();
    }, 350);

    // immediate seek so users can tap to jump
    seekFromElement(timeline, e.clientX);
  });

  timeline.elt.addEventListener('pointermove', (e) => {
    if (!isPointerDown) return;
    // if zoom visible, seek using zoom track (wider)
    if (zoomVisible) {
      seekFromElement(zoomTrack, e.clientX);
    } else {
      seekFromElement(timeline, e.clientX);
    }
  });

  timeline.elt.addEventListener('pointerup', (e) => {
    if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
    if (isPointerDown) {
      isPointerDown = false;
      try { timeline.elt.releasePointerCapture(pointerId); } catch (err) {}
      pointerId = null;
    }
    if (zoomVisible) {
      // keep the chosen time but close zoom; further large jumps require a new press
      zoomOverlay.removeClass('visible');
      zoomVisible = false;
    }
  });

  // Also allow pointer interactions on the zoom overlay itself while visible
  zoomTrack.elt.addEventListener('pointermove', (e) => {
  if (!zoomVisible) return;
  seekFromElement(zoomTrack, e.clientX);
  });

  zoomTrack.elt.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // when interacting directly with zoom, keep it visible
    if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
    // set baseTime to current center when user starts interacting directly
    zoomBaseTime = audioPlayer.time() || 0;
    zoomOverlay.addClass('visible');
    zoomVisible = true;
    positionZoomOverlay();
    seekFromElement(zoomTrack, e.clientX);
  });

  zoomTrack.elt.addEventListener('pointerup', (e) => {
    // hide overlay when user lifts pointer
    if (zoomVisible) {
      zoomOverlay.removeClass('visible');
      zoomVisible = false;
    }
  });

  // update UI periodically and when audio plays
  setInterval(updateUIFromTime, 120);
  audioPlayer.elt.addEventListener('timeupdate', updateUIFromTime);
  setSpeedFromInput();
}

function draw() {
  let activeLoops = sections
    .map((s, i) => ({ ...s, checked: loopCheckboxes[i].checked() }))
    .filter(s => s.checked);

  if (activeLoops.length > 0) {
    let latestEnd = Math.max(...activeLoops.map(s => s.end));
    let earliestStart = Math.min(...activeLoops.map(s => s.start));

    if (audioPlayer.time() > latestEnd) {
      if (!loopTimeoutId) {
        audioPlayer.pause();
        loopTimeoutId = setTimeout(() => {
          audioPlayer.play();
          jumpTo(earliestStart);
          setSpeedFromInput();
          loopTimeoutId = null;
        }, loopDelayMs);
      }
    }
  } else {
    if (loopTimeoutId) {
      clearTimeout(loopTimeoutId);
      loopTimeoutId = null;
      if (audioPlayer.paused) {
        audioPlayer.play();
        setSpeedFromInput();
      }
    }
  }
}

function changeSpeed(delta) {
  currentSpeed = constrain(currentSpeed + delta, 50, 120);
  setSpeedFromInput();

  // Update input field as well
  let speedInput = select('input[type=number]');
  if (speedInput) speedInput.value(currentSpeed);
}

function setSpeedFromInput() {
  audioPlayer.speed(currentSpeed / 100);
}

function updateLoopDelay() {
  loopDelayMs = int(delayInput.value()) * 1000;
}

function jumpTo(time) {
  audioPlayer.time(time);
}

function jumpToCurrentSectionStart() {
  if (!audioPlayer) return;

  const time = audioPlayer.time() || 0;
  const section = getCurrentSection(time) || getLatestStartedSection(time);
  if (!section) return;

  const jumpToPrevious = time - section.start <= 2;
  if (jumpToPrevious) {
    const previousSection = sections.reduce((previous, candidate) => {
      if (candidate.start < section.start && (!previous || candidate.start > previous.start)) {
        return candidate;
      }
      return previous;
    }, null);

    if (previousSection) {
      jumpTo(previousSection.start);
      return;
    }
  }

  jumpTo(section.start);
}

function jumpToNextSectionStart() {
  if (!audioPlayer) return;

  const time = audioPlayer.time() || 0;
  const nextSection = sections.reduce((next, section) => {
    if (section.start > time && (!next || section.start < next.start)) {
      return section;
    }
    return next;
  }, null);

  if (nextSection) jumpTo(nextSection.start);
}
