/**
 * Ember Flight — 16-bit pixel-art Flappy Firebird arcade engine & offline canvas widget.
 * Zero inline HTML, deterministic pixel-snapped physics, Web Audio chiptune synth,
 * and shared rendering for both `about:neterror` and standalone `about:ember`.
 */

export const GAME_WIDTH = 440;
export const GAME_HEIGHT = 220;
export const GROUND_Y = 192;
export const BIRD_X = 98;
export const PIPE_WIDTH = 32;
export const PIPE_GAP = 66;
export const PIPE_SPACING = 152;
export const BIRD_HALF_W = 8;
export const BIRD_HALF_H = 6;

const PALETTE = Object.freeze({
  K: "#2d0b14",
  R: "#c23b4e",
  O: "#ea582a",
  Y: "#fbbf24",
  W: "#fffbeb",
  B: "#120e17",
});

// 16x13 handcrafted pixel sprite matrices for Phoenix wing animation
const PHOENIX_FRAMES = Object.freeze([
  // Frame 0: Wing Up
  [
    "....KKRKK.......",
    "...KROYYOK..KK..",
    "KK.KROOOOKKKWWK.",
    ".KRROYYYYOOWWBOK",
    ".KROOYYYYOOOOOKK",
    "..KKROOOYYOOKKK.",
    ".KROOYYYYYYOK...",
    "KRRROOYYOORK....",
    ".KK.KKRRKK......",
    "......KORK......",
    ".......KK.......",
  ],
  // Frame 1: Wing Level (Glide)
  [
    "............KK..",
    "...KKKK....KWWK.",
    "..KROYYOKKKWWBOK",
    "KKRROOOYYOOOOOKK",
    ".KRROYYYYYYOOKKK",
    "..KROOOOOOYOK...",
    ".KROOYYOORKK....",
    "KRRROORKK.......",
    ".KK.KK..........",
    "......KORK......",
    ".......KK.......",
  ],
  // Frame 2: Wing Down (Power Stroke)
  [
    "............KK..",
    "...........KWWK.",
    "..KKKKK...KWWBOK",
    "KKROYYOKKKOOOOOK",
    ".KROOOYYYYYOOOK.",
    "..KKROYYYYYYKK..",
    "...KROOYYOOK....",
    "..KROOOYYOK.....",
    "..KRRROORK......",
    "...KKRRKK.......",
    ".....KK.........",
  ],
]);

// 14x12 handcrafted perching Firebird sprite (resting talons at bottom edge)
const PERCH_FRAMES = Object.freeze([
  [
    "......KK......",
    "....KKWWK.....",
    "...KWWOYYKK...",
    "...KROWWBYOK..",
    "...KROOYYYYKK.",
    "..KKROOOYYOK..",
    ".KRROYYYYOOK..",
    "KRROOYYOOORK..",
    "KRRROOOYYRK...",
    ".KKKKRRRRK....",
    ".....K..K.....",
    "....KYKKYK....",
  ],
  [
    "......KK......",
    "....KKWWK.....",
    "...KWWOYYKK...",
    "...KROOOOYOK..",
    "...KROOYYYYKK.",
    "..KKROOOYYOK..",
    ".KRROYYYYOOK..",
    "KRROOYYOOORK..",
    "KRRROOOYYRK...",
    ".KKKKRRRRK....",
    ".....K..K.....",
    "....KYKKYK....",
  ],
]);

function paintPixelMatrix(ctx, matrix, palette, xOff = 0, yOff = 0, yTransform = null) {
  for (let r = 0; r < matrix.length; r++) {
    const yPos = yTransform ? yTransform(r) : r + yOff;
    const row = matrix[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === ".") continue;
      ctx.fillStyle = palette[ch] || "#ea582a";
      ctx.fillRect(c + xOff, yPos, 1, 1);
    }
  }
}

export function createPerchedPhoenixButton(doc, onClick) {
  const elNS = "http://www.w3.org/1999/xhtml";
  const make = (tag) => (doc.createElementNS ? doc.createElementNS(elNS, tag) : doc.createElement(tag));

  const btn = make("button");
  btn.id = "homura-perched-bird-btn";
  btn.type = "button";
  btn.setAttribute("aria-label", "Secret Ember Flight bird");
  Object.assign(btn.style, {
    position: "absolute",
    left: "20px",
    top: "-26px",
    width: "32px",
    height: "28px",
    padding: "0",
    margin: "0",
    border: "0",
    background: "transparent",
    cursor: "pointer",
    zIndex: "8",
    transition: "transform 130ms ease",
  });

  const canvas = make("canvas");
  canvas.width = 16;
  canvas.height = 14;
  Object.assign(canvas.style, {
    display: "block",
    width: "32px",
    height: "28px",
    imageRendering: "pixelated",
  });
  btn.appendChild(canvas);

  btn.addEventListener("mouseenter", () => {
    btn.style.transform = "translateY(-2px)";
  });
  btn.addEventListener("mouseleave", () => {
    btn.style.transform = "translateY(0)";
  });
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    onClick?.();
  });

  const ctx = canvas.getContext("2d");
  let stopped = false;
  let rafId = 0;
  let tick = 0;

  const paint = () => {
    if (stopped || !ctx) return;
    tick += 1;
    ctx.clearRect(0, 0, 16, 14);
    const isBlink = tick % 150 > 142;
    const mat = PERCH_FRAMES[isBlink ? 1 : 0];
    const breatheY = tick % 72 > 36 ? 1 : 2;
    paintPixelMatrix(ctx, mat, PALETTE, 1, 0, (r) => (r < 10 ? r + breatheY : r + 2));
    // Subtle flickering 1px tail ember spark
    if (tick % 26 < 16) {
      ctx.fillStyle = tick % 12 < 6 ? "#fbbf24" : "#ea582a";
      ctx.fillRect(0, 7 + ((tick >> 2) % 2), 1, 1);
    }
    const hostWin = doc.defaultView || globalThis;
    rafId = hostWin.requestAnimationFrame(paint);
  };
  paint();

  return {
    element: btn,
    destroy() {
      stopped = true;
      const hostWin = doc.defaultView || globalThis;
      if (rafId && hostWin?.cancelAnimationFrame) hostWin.cancelAnimationFrame(rafId);
    },
  };
}

export function createRovingPhoenixEasterEgg(doc, onClick, options = {}) {
  const elNS = "http://www.w3.org/1999/xhtml";
  const svgNS = "http://www.w3.org/2000/svg";
  const make = (tag) => (doc.createElementNS ? doc.createElementNS(elNS, tag) : doc.createElement(tag));
  const makeSvg = (tag) => (doc.createElementNS ? doc.createElementNS(svgNS, tag) : doc.createElement(tag));
  const hostWin = doc.defaultView || globalThis;
  const rng = typeof options.random === "function" ? options.random : Math.random;

  const btn = make("button");
  btn.id = "homura-roving-bird-btn";
  btn.type = "button";
  btn.setAttribute("aria-label", "Secret Ember Flight bird — click to play");
  btn.title = "";
  Object.assign(btn.style, {
    position: "fixed",
    left: "-80px",
    top: "-80px",
    width: "44px",
    height: "33px",
    minWidth: "0px",
    minHeight: "0px",
    appearance: "none",
    padding: "0",
    margin: "0",
    border: "0",
    background: "transparent",
    cursor: "pointer",
    zIndex: "9999",
    opacity: "0",
    pointerEvents: "none",
    overflow: "visible",
    display: "block",
  });

  // Pre-build 3 crisp pixel-art wing frames as vector rects (zero per-frame canvas clear/redraw)
  const svg = makeSvg("svg");
  svg.setAttribute("viewBox", "0 0 20 15");
  svg.setAttribute("width", "44");
  svg.setAttribute("height", "33");
  svg.setAttribute("shape-rendering", "crispEdges");
  Object.assign(svg.style, {
    display: "block",
    width: "44px",
    height: "33px",
    pointerEvents: "none",
  });

  const frameGroups = PHOENIX_FRAMES.map((matrix, idx) => {
    const g = makeSvg("g");
    g.style.display = idx === 1 ? "block" : "none";
    for (let r = 0; r < matrix.length; r++) {
      const row = matrix[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === ".") continue;
        const rect = makeSvg("rect");
        rect.setAttribute("x", String(c + 3));
        rect.setAttribute("y", String(r + 2));
        rect.setAttribute("width", "1");
        rect.setAttribute("height", "1");
        rect.setAttribute("fill", PALETTE[ch] || "#ea582a");
        g.appendChild(rect);
      }
    }
    svg.appendChild(g);
    return g;
  });

  const sparkA = makeSvg("rect");
  sparkA.setAttribute("x", "1");
  sparkA.setAttribute("y", "8");
  sparkA.setAttribute("width", "1");
  sparkA.setAttribute("height", "1");
  sparkA.setAttribute("fill", "#fbbf24");

  const sparkB = makeSvg("rect");
  sparkB.setAttribute("x", "0");
  sparkB.setAttribute("y", "9");
  sparkB.setAttribute("width", "1");
  sparkB.setAttribute("height", "1");
  sparkB.setAttribute("fill", "#c23b4e");

  svg.appendChild(sparkA);
  svg.appendChild(sparkB);
  btn.appendChild(svg);

  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    pause();
    onClick?.();
  });

  const initialDelayMs = Number.isFinite(options.initialDelayMs) ? options.initialDelayMs : 1500;
  const restMinMs = Number.isFinite(options.restMinMs) ? options.restMinMs : 5500;
  const restMaxMs = Number.isFinite(options.restMaxMs) ? options.restMaxMs : 9500;
  const flightMinMs = Number.isFinite(options.flightMinMs) ? options.flightMinMs : 4200;
  const flightMaxMs = Number.isFinite(options.flightMaxMs) ? options.flightMaxMs : 5400;

  let destroyed = false;
  let paused = false;
  let phase = "resting";
  let timerId = 0;
  let rafId = 0;
  let hoverBoost = false;
  let flight = null;
  let activeFrame = 1;

  btn.addEventListener("mouseenter", () => {
    hoverBoost = true;
  });
  btn.addEventListener("mouseleave", () => {
    hoverBoost = false;
  });

  const clearTimers = () => {
    if (timerId && hostWin.clearTimeout) {
      hostWin.clearTimeout(timerId);
      timerId = 0;
    }
    if (rafId && hostWin.cancelAnimationFrame) {
      hostWin.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const hideBird = () => {
    btn.style.opacity = "0";
    btn.style.pointerEvents = "none";
    btn.style.left = "-80px";
    btn.style.top = "-80px";
    btn.style.transform = "none";
  };

  const paintFlightSprite = (elapsedMs, reducedMotion) => {
    const wingSeq = [0, 1, 2, 1];
    const frameIdx = reducedMotion ? 1 : wingSeq[Math.floor(elapsedMs / 115) % 4];
    if (frameIdx !== activeFrame) {
      frameGroups[activeFrame].style.display = "none";
      frameGroups[frameIdx].style.display = "block";
      activeFrame = frameIdx;
    }
    const emberTick = Math.floor(elapsedMs / 85);
    sparkA.setAttribute("y", String(7 + (emberTick % 3)));
    sparkA.setAttribute("fill", emberTick % 2 === 0 ? "#fbbf24" : "#ea582a");
    sparkB.setAttribute("y", String(8 + ((emberTick + 1) % 2)));
    sparkB.style.display = emberTick % 3 === 0 ? "none" : "block";
  };

  const scheduleNextFlight = (delayMs) => {
    if (destroyed || paused) return;
    clearTimers();
    phase = "resting";
    hideBird();
    timerId = hostWin.setTimeout(() => {
      startFlight();
    }, delayMs);
  };

  const startFlight = () => {
    if (destroyed || paused) return;
    clearTimers();
    phase = "flying";

    const vw = Math.max(480, hostWin.innerWidth || doc.documentElement?.clientWidth || 1280);
    const vh = Math.max(360, hostWin.innerHeight || doc.documentElement?.clientHeight || 720);
    const reducedMotion = Boolean(hostWin.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    const dir = rng() >= 0.5 ? 1 : -1;
    const useUpperLane = rng() >= 0.45;
    const baseRatio = useUpperLane ? 0.14 + rng() * 0.2 : 0.68 + rng() * 0.16;
    const baseY = Math.round(vh * baseRatio);
    const durationMs = Math.round(flightMinMs + rng() * Math.max(200, flightMaxMs - flightMinMs));
    const startX = dir > 0 ? -52 : vw + 12;
    const endX = dir > 0 ? vw + 12 : -52;
    const amplitudeY = reducedMotion ? 0 : 14 + rng() * 14;
    const cycles = 2.4 + rng() * 1.4;
    const startTime = hostWin.performance?.now?.() ?? Date.now();

    flight = { dir, baseY, durationMs, startX, endX, amplitudeY, cycles, startTime, reducedMotion };
    btn.style.pointerEvents = "auto";

    const step = (nowTs) => {
      if (destroyed || paused || phase !== "flying" || !flight) return;
      const now = typeof nowTs === "number" ? nowTs : (hostWin.performance?.now?.() ?? Date.now());
      const elapsed = Math.max(0, now - flight.startTime);
      const t = Math.min(1, elapsed / flight.durationMs);

      const x = flight.reducedMotion
        ? vw - 86
        : flight.startX + (flight.endX - flight.startX) * t;
      const y = flight.reducedMotion
        ? vh - 72
        : Math.max(16, Math.min(vh - 46, flight.baseY + Math.sin(t * Math.PI * flight.cycles) * flight.amplitudeY));
      const scale = hoverBoost ? 1.14 : 1;
      const fade = t < 0.08 ? t / 0.08 : t > 0.92 ? (1 - t) / 0.08 : 1;

      btn.style.opacity = String(Math.max(0, Math.min(1, fade * 0.98)).toFixed(3));
      btn.style.left = `${Math.round(x)}px`;
      btn.style.top = `${Math.round(y)}px`;
      btn.style.transform = `scaleX(${flight.dir * scale}) scaleY(${scale})`;
      paintFlightSprite(elapsed, flight.reducedMotion);

      if (t >= 1) {
        flight = null;
        const restDelay = Math.round(restMinMs + rng() * Math.max(500, restMaxMs - restMinMs));
        scheduleNextFlight(restDelay);
        return;
      }
      rafId = hostWin.requestAnimationFrame(step);
    };

    rafId = hostWin.requestAnimationFrame(step);
  };

  function pause() {
    paused = true;
    phase = "resting";
    clearTimers();
    hideBird();
  }

  function resume() {
    if (destroyed) return;
    paused = false;
    const restDelay = Math.round(restMinMs * 0.6 + rng() * Math.max(500, restMaxMs - restMinMs));
    scheduleNextFlight(restDelay);
  }

  scheduleNextFlight(initialDelayMs);

  return {
    element: btn,
    getState: () => ({ phase, paused }),
    pause,
    resume,
    destroy() {
      destroyed = true;
      paused = true;
      clearTimers();
      btn.remove();
    },
  };
}

const STARS = Object.freeze([
  [26, 22, 1],
  [58, 42, 2],
  [92, 18, 1],
  [136, 36, 1],
  [178, 15, 2],
  [224, 48, 1],
  [268, 24, 1],
  [314, 38, 2],
  [356, 16, 1],
  [398, 44, 1],
  [424, 26, 2],
]);

export function createInitialGameState(bestScore = 0) {
  return {
    phase: "idle",
    birdY: 94,
    birdVy: 0,
    frame: 0,
    score: 0,
    bestScore: Math.max(0, Number(bestScore) || 0),
    pipes: [],
    sparks: [],
    shake: 0,
    scrollX: 0,
    diedAtFrame: 0,
  };
}

function spawnFlapSparks(state, rng) {
  const colors = ["#fffbeb", "#fbbf24", "#ea582a", "#c23b4e"];
  for (let i = 0; i < 4; i++) {
    state.sparks.push({
      x: BIRD_X - 7 - i * 2,
      y: state.birdY + 1 + Math.round((rng() - 0.5) * 6),
      vx: -1.4 - rng() * 1.1,
      vy: 0.4 + rng() * 0.9,
      life: 14 + Math.floor(rng() * 8),
      maxLife: 22,
      color: colors[i % colors.length],
    });
  }
}

function spawnCrashBurst(state, rng) {
  const colors = ["#fffbeb", "#fbbf24", "#ea582a", "#c23b4e", "#9ca3af"];
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI * 2 * i) / 16 + rng() * 0.25;
    const speed = 1.1 + rng() * 2.5;
    state.sparks.push({
      x: BIRD_X,
      y: state.birdY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.7,
      life: 24 + Math.floor(rng() * 12),
      maxLife: 36,
      color: colors[i % colors.length],
    });
  }
}

export function flapBird(state, rng = Math.random) {
  if (state.phase === "gameover") {
    if (state.frame - state.diedAtFrame < 16) return { event: "cooldown" };
    const prevBest = state.bestScore;
    Object.assign(state, createInitialGameState(prevBest));
  }
  state.phase = "playing";
  state.birdVy = -3.25;
  spawnFlapSparks(state, rng);
  return { event: "flap" };
}

export function stepGame(state, rng = Math.random) {
  state.frame += 1;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - 1);

  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const sp = state.sparks[i];
    sp.x += sp.vx;
    sp.y += sp.vy;
    sp.vy += 0.05;
    sp.life -= 1;
    if (sp.life <= 0) state.sparks.splice(i, 1);
  }

  if (state.phase === "idle") {
    state.scrollX = (state.scrollX + 1) % 320;
    state.birdY = 94 + Math.round(Math.sin(state.frame * 0.11) * 4);
    if (state.frame % 9 === 0) {
      state.sparks.push({
        x: BIRD_X - 9,
        y: state.birdY + 1,
        vx: -1.1,
        vy: (rng() - 0.5) * 0.4,
        life: 10,
        maxLife: 10,
        color: state.frame % 18 === 0 ? "#fbbf24" : "#ea582a",
      });
    }
    return { event: "tick", scoreUpdated: false };
  }

  if (state.phase === "gameover") {
    if (state.birdY < GROUND_Y - BIRD_HALF_H - 1) {
      state.birdVy = Math.min(4.6, state.birdVy + 0.24);
      state.birdY = Math.min(GROUND_Y - BIRD_HALF_H - 1, state.birdY + state.birdVy);
    }
    return { event: "tick", scoreUpdated: false };
  }

  // Playing physics
  state.scrollX = (state.scrollX + 2) % 320;
  state.birdVy = Math.min(4.4, state.birdVy + 0.18);
  state.birdY += state.birdVy;

  if (state.frame % 4 === 0) {
    state.sparks.push({
      x: BIRD_X - 8,
      y: state.birdY + 1,
      vx: -1.4,
      vy: (rng() - 0.5) * 0.35,
      life: 10,
      maxLife: 10,
      color: state.frame % 8 === 0 ? "#fbbf24" : "#ea582a",
    });
  }

  const lastPipe = state.pipes[state.pipes.length - 1];
  if (!lastPipe || GAME_WIDTH - lastPipe.x >= PIPE_SPACING) {
    const minTop = 30;
    const maxTop = GROUND_Y - PIPE_GAP - 32;
    const gapTop = Math.floor(minTop + rng() * Math.max(12, maxTop - minTop));
    state.pipes.push({
      x: GAME_WIDTH + 16,
      gapTop,
      gapBottom: gapTop + PIPE_GAP,
      scored: false,
    });
  }

  let scored = false;
  for (let i = state.pipes.length - 1; i >= 0; i--) {
    const p = state.pipes[i];
    p.x -= 2;
    if (!p.scored && p.x + PIPE_WIDTH < BIRD_X) {
      p.scored = true;
      state.score += 1;
      if (state.score > state.bestScore) state.bestScore = state.score;
      scored = true;
    }
    if (p.x + PIPE_WIDTH < -12) {
      state.pipes.splice(i, 1);
    }
  }

  const hitGround = state.birdY + BIRD_HALF_H >= GROUND_Y;
  const hitCeiling = state.birdY - BIRD_HALF_H <= 2;
  let hitPipe = false;
  const bxLeft = BIRD_X - BIRD_HALF_W + 2;
  const bxRight = BIRD_X + BIRD_HALF_W - 2;
  const byTop = state.birdY - BIRD_HALF_H + 1;
  const byBot = state.birdY + BIRD_HALF_H - 1;

  for (const p of state.pipes) {
    if (bxRight > p.x + 2 && bxLeft < p.x + PIPE_WIDTH - 2) {
      if (byTop < p.gapTop || byBot > p.gapBottom) {
        hitPipe = true;
        break;
      }
    }
  }

  if (hitGround || hitCeiling || hitPipe) {
    if (hitGround) state.birdY = GROUND_Y - BIRD_HALF_H - 1;
    state.phase = "gameover";
    state.shake = 8;
    state.diedAtFrame = state.frame;
    spawnCrashBurst(state, rng);
    return { event: "gameover", scoreUpdated: true };
  }

  return { event: scored ? "score" : "tick", scoreUpdated: scored };
}

function createSynthPlayer() {
  let ctx = null;
  const playTone = (freqStart, freqEnd, durationSec, type = "square", gainPeak = 0.05) => {
    try {
      const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctor) return;
      if (!ctx) ctx = new Ctor();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
      gain.gain.setValueAtTime(gainPeak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.01);
    } catch {
      // AudioContext unavailable in headless/restricted context
    }
  };
  return {
    flap: () => playTone(320, 560, 0.075, "square", 0.035),
    score: () => {
      playTone(660, 990, 0.09, "triangle", 0.045);
    },
    crash: () => playTone(180, 52, 0.22, "sawtooth", 0.055),
  };
}

function drawPixelPhoenix(ctx, x, y, vy, frameIndex, isKo) {
  const mat = PHOENIX_FRAMES[frameIndex % PHOENIX_FRAMES.length];
  const tilt = isKo ? 0.65 : Math.max(-0.34, Math.min(0.68, vy * 0.14));
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(tilt);
  const ox = -8;
  const oy = -6;
  for (let r = 0; r < mat.length; r++) {
    const row = mat[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === ".") continue;
      ctx.fillStyle = PALETTE[ch] || "#ea582a";
      ctx.fillRect(ox + c, oy + r, 1, 1);
    }
  }
  ctx.restore();
}

function drawGothicBackdrop(ctx, state) {
  const bands = [
    [0, 56, "#0d0b14"],
    [56, 48, "#161021"],
    [104, 48, "#231225"],
    [152, 40, "#381827"],
  ];
  for (const [y, h, fill] of bands) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, y, GAME_WIDTH, h);
  }

  // Pixel dither line between lower bands + stars
  ctx.fillStyle = "#521d2b";
  for (let x = 0; x < GAME_WIDTH; x += 4) {
    ctx.fillRect(x, 190, 2, 2);
  }

  ctx.fillStyle = "#f3f1f6";
  for (const [sx, sy, sz] of STARS) {
    if ((state.frame >> 4) % 7 === sx % 7) continue;
    ctx.fillRect(sx, sy, sz, sz);
  }

  // Pixel crescent moon
  ctx.fillStyle = "#fde68a";
  ctx.fillRect(382, 20, 10, 10);
  ctx.fillStyle = "#0d0b14";
  ctx.fillRect(385, 19, 8, 8);

  // Parallax Gothic Spire skyline
  const spireOffset = Math.floor(state.scrollX * 0.25) % 88;
  const spireWidths = [22, 14, 28, 12, 24, 16];
  const spireHeights = [38, 54, 30, 62, 44, 34];
  for (let tile = -1; tile < 7; tile++) {
    let curX = tile * 88 - spireOffset;
    for (let i = 0; i < spireWidths.length; i++) {
      const w = spireWidths[i];
      const h = spireHeights[i];
      const topY = GROUND_Y - h;
      ctx.fillStyle = "#171120";
      ctx.fillRect(curX, topY, w, h);
      ctx.fillRect(curX + Math.floor(w / 2) - 1, topY - 6, 2, 6);
      if (i % 2 === 1) {
        ctx.fillStyle = "#ea582a";
        ctx.fillRect(curX + Math.floor(w / 2) - 1, topY + 8, 2, 4);
      }
      curX += w + 2;
    }
  }
}

function drawObsidianPipe(ctx, pipe) {
  const x = Math.round(pipe.x);
  const drawColumn = (topY, height, capAtBottom) => {
    if (height <= 0) return;
    ctx.fillStyle = "#1c1828";
    ctx.fillRect(x + 2, topY, PIPE_WIDTH - 4, height);
    ctx.fillStyle = "#312945";
    ctx.fillRect(x + 4, topY, 4, height);
    ctx.fillStyle = "#0e0c14";
    ctx.fillRect(x + 2, topY, 2, height);
    ctx.fillRect(x + PIPE_WIDTH - 4, topY, 2, height);

    // Subtle ember cracks in pillar
    ctx.fillStyle = "#ea582a";
    for (let gy = topY + 10; gy < topY + height - 10; gy += 22) {
      ctx.fillRect(x + 12, gy, 8, 2);
    }

    // Ornate pixel pillar cap
    const capY = capAtBottom ? topY + height - 10 : topY;
    ctx.fillStyle = "#292238";
    ctx.fillRect(x, capY, PIPE_WIDTH, 10);
    ctx.fillStyle = "#ea582a";
    ctx.fillRect(x + 2, capAtBottom ? capY + 2 : capY + 6, PIPE_WIDTH - 4, 2);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(x + 6, capAtBottom ? capY + 2 : capY + 6, 4, 2);
  };

  drawColumn(0, pipe.gapTop, true);
  drawColumn(pipe.gapBottom, GROUND_Y - pipe.gapBottom, false);
}

function drawGround(ctx, scrollX) {
  ctx.fillStyle = "#ea582a";
  ctx.fillRect(0, GROUND_Y, GAME_WIDTH, 2);
  ctx.fillStyle = "#fbbf24";
  for (let x = -(scrollX % 24); x < GAME_WIDTH; x += 24) {
    ctx.fillRect(x, GROUND_Y, 8, 2);
  }
  ctx.fillStyle = "#16121d";
  ctx.fillRect(0, GROUND_Y + 2, GAME_WIDTH, GAME_HEIGHT - GROUND_Y - 2);
  ctx.fillStyle = "#261f33";
  for (let x = -(scrollX % 16); x < GAME_WIDTH; x += 16) {
    ctx.fillRect(x, GROUND_Y + 5, 12, 6);
    ctx.fillRect(x + 6, GROUND_Y + 15, 12, 6);
  }
}

export function mountEmberFlightWidget(container, options = {}) {
  if (!container) return null;
  const doc = container.ownerDocument;
  const elNS = "http://www.w3.org/1999/xhtml";
  const make = (tag, className) => {
    const node = doc.createElementNS ? doc.createElementNS(elNS, tag) : doc.createElement(tag);
    if (className) node.className = className;
    return node;
  };

  let bestScore = Math.max(0, Number(options.bestScore) || 0);
  let sfxEnabled = options.sfxEnabled !== false;
  const state = createInitialGameState(bestScore);
  const synth = createSynthPlayer();

  const isFullscreen = Boolean(options.fullscreen);
  const shell = make("div", "homura-arcade-shell");
  shell.setAttribute("tabindex", "0");
  Object.assign(shell.style, {
    marginTop: isFullscreen ? "0" : "18px",
    padding: isFullscreen ? "16px 18px" : "14px",
    borderRadius: "14px",
    background: "linear-gradient(160deg, #171320 0%, #0f0d15 100%)",
    border: "1px solid rgba(234, 88, 42, 0.45)",
    boxShadow: "0 20px 56px rgba(0, 0, 0, 0.72)",
    color: "#f3f1f6",
    fontFamily: '"Consolas", "Courier New", monospace',
    userSelect: "none",
    outline: "none",
    width: "100%",
    maxWidth: isFullscreen ? "min(94vw, calc(80vh * 2))" : "700px",
  });

  const bar = make("div", "homura-arcade-hud");
  Object.assign(bar.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    marginBottom: "10px",
    fontSize: "12px",
  });

  const titleWrap = make("div");
  const titleEl = make("strong");
  titleEl.textContent = "EMBER FLIGHT 16-BIT";
  titleEl.style.color = "#fbbf24";
  titleEl.style.letterSpacing = "0.06em";
  const hintEl = make("span");
  hintEl.textContent = "  [Space / Click to Flap]";
  hintEl.style.color = "#9b96a6";
  titleWrap.append(titleEl, hintEl);

  const rightHud = make("div");
  Object.assign(rightHud.style, { display: "flex", alignItems: "center", gap: "10px" });
  const scoreLabel = make("span");
  scoreLabel.textContent = `SCORE 0 · BEST ${bestScore}`;
  scoreLabel.style.color = "#fdba74";
  scoreLabel.style.fontWeight = "700";

  const sfxBtn = make("button");
  sfxBtn.type = "button";
  sfxBtn.textContent = sfxEnabled ? "SFX On" : "Muted";
  Object.assign(sfxBtn.style, {
    padding: "3px 8px",
    borderRadius: "6px",
    border: "1px solid rgba(255,255,255,0.16)",
    background: "#211d2b",
    color: "#e2e8f0",
    font: "inherit",
    fontSize: "11px",
    cursor: "pointer",
  });
  sfxBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    sfxEnabled = !sfxEnabled;
    sfxBtn.textContent = sfxEnabled ? "SFX On" : "Muted";
    options.onSfxToggle?.(sfxEnabled);
  });
  rightHud.append(scoreLabel, sfxBtn);
  if (typeof options.onExit === "function") {
    const exitBtn = make("button");
    exitBtn.type = "button";
    exitBtn.textContent = "Exit [Esc]";
    Object.assign(exitBtn.style, {
      padding: "3px 9px",
      borderRadius: "6px",
      border: "1px solid rgba(234, 88, 42, 0.45)",
      background: "rgba(234, 88, 42, 0.16)",
      color: "#fdba74",
      font: "inherit",
      fontSize: "11px",
      cursor: "pointer",
    });
    exitBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      options.onExit?.();
    });
    rightHud.appendChild(exitBtn);
  }
  bar.append(titleWrap, rightHud);

  const canvas = make("canvas", "homura-arcade-canvas");
  canvas.width = GAME_WIDTH;
  canvas.height = GAME_HEIGHT;
  Object.assign(canvas.style, {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: `${GAME_WIDTH} / ${GAME_HEIGHT}`,
    borderRadius: "8px",
    border: "1px solid rgba(255,255,255,0.12)",
    background: "#0d0b14",
    imageRendering: "pixelated",
    cursor: "pointer",
  });

  shell.append(bar, canvas);
  container.replaceChildren(shell);

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;

  const triggerFlap = () => {
    const res = flapBird(state);
    if (res.event === "flap" && sfxEnabled) synth.flap();
  };

  canvas.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    shell.focus();
    triggerFlap();
  });

  const onKeyDown = (ev) => {
    const tag = ev.target?.tagName?.toLowerCase() || "";
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (ev.code === "Escape" && typeof options.onExit === "function") {
      ev.preventDefault();
      options.onExit();
      return;
    }
    if (ev.code === "Space" || ev.code === "ArrowUp" || ev.code === "KeyW") {
      ev.preventDefault();
      triggerFlap();
    }
  };
  doc.addEventListener("keydown", onKeyDown);

  let rafId = 0;
  let stopped = false;

  const render = () => {
    if (stopped) return;
    const stepRes = stepGame(state);
    if (stepRes.event === "score") {
      if (sfxEnabled) synth.score();
      scoreLabel.textContent = `SCORE ${state.score} · BEST ${state.bestScore}`;
      if (state.bestScore > bestScore) {
        bestScore = state.bestScore;
        options.onBestScore?.(bestScore);
      }
    } else if (stepRes.event === "gameover") {
      if (sfxEnabled) synth.crash();
      scoreLabel.textContent = `SCORE ${state.score} · BEST ${state.bestScore}`;
      if (state.bestScore > bestScore) {
        bestScore = state.bestScore;
        options.onBestScore?.(bestScore);
      }
    }

    ctx.save();
    if (state.shake > 0) {
      ctx.translate(
        Math.round((Math.random() - 0.5) * state.shake),
        Math.round((Math.random() - 0.5) * state.shake)
      );
    }

    drawGothicBackdrop(ctx, state);
    for (const pipe of state.pipes) drawObsidianPipe(ctx, pipe);

    for (const sp of state.sparks) {
      ctx.fillStyle = sp.color;
      ctx.fillRect(Math.round(sp.x), Math.round(sp.y), sp.life > 10 ? 2 : 1, sp.life > 10 ? 2 : 1);
    }

    const wingFrame = state.phase === "gameover" ? 1 : Math.floor(state.frame / 6) % 3;
    drawPixelPhoenix(ctx, BIRD_X, state.birdY, state.birdVy, wingFrame, state.phase === "gameover");
    drawGround(ctx, state.scrollX);

    ctx.font = "bold 11px Consolas, monospace";
    ctx.textAlign = "center";
    if (state.phase === "idle") {
      ctx.fillStyle = "rgba(13, 11, 20, 0.72)";
      ctx.fillRect(108, 128, 224, 24);
      ctx.strokeStyle = "#ea582a";
      ctx.strokeRect(108.5, 128.5, 223, 23);
      ctx.fillStyle = "#fffbeb";
      ctx.fillText("PRESS SPACE OR CLICK TO IGNITE", GAME_WIDTH / 2, 144);
    } else if (state.phase === "gameover") {
      ctx.fillStyle = "rgba(13, 11, 20, 0.86)";
      ctx.fillRect(114, 68, 212, 54);
      ctx.strokeStyle = "#c23b4e";
      ctx.strokeRect(114.5, 68.5, 211, 53);
      ctx.fillStyle = "#fbbf24";
      ctx.fillText("FLAME EXTINGUISHED!", GAME_WIDTH / 2, 87);
      ctx.fillStyle = "#f3f1f6";
      ctx.fillText(`SCORE ${state.score}   BEST ${state.bestScore}`, GAME_WIDTH / 2, 102);
      ctx.fillStyle = "#fb923c";
      ctx.fillText("SPACE / CLICK TO FLY AGAIN", GAME_WIDTH / 2, 116);
    } else {
      ctx.fillStyle = "#fffbeb";
      ctx.fillText(String(state.score), GAME_WIDTH / 2, 24);
    }
    ctx.restore();

    const hostWin = doc.defaultView || globalThis;
    rafId = hostWin.requestAnimationFrame(render);
  };

  render();

  return {
    syncPrefs(next = {}) {
      if ("bestScore" in next) {
        const nb = Math.max(0, Number(next.bestScore) || 0);
        if (nb > bestScore) {
          bestScore = nb;
          state.bestScore = Math.max(state.bestScore, nb);
          scoreLabel.textContent = `SCORE ${state.score} · BEST ${state.bestScore}`;
        }
      }
      if ("sfxEnabled" in next) {
        sfxEnabled = Boolean(next.sfxEnabled);
        sfxBtn.textContent = sfxEnabled ? "SFX On" : "Muted";
      }
    },
    destroy() {
      stopped = true;
      doc.removeEventListener("keydown", onKeyDown);
      const hostWin = doc.defaultView || globalThis;
      if (rafId && hostWin?.cancelAnimationFrame) hostWin.cancelAnimationFrame(rafId);
    },
  };
}
