(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const liveStatus = document.getElementById("game-status");
  const W = canvas.width;
  const H = canvas.height;
  const FLOOR_Y = [554, 456, 358, 260, 162];
  const FLOOR_COUNT = FLOOR_Y.length;
  const SHAFT = { left: 444, right: 516, top: 118, bottom: 570 };
  const COLORS = {
    ink: "#11191e", slate: "#253136", steel: "#687a7b", pale: "#e5ddc8",
    brass: "#c5a366", muted: "#92a29c", cyan: "#00f0ff",
    amber: "#ffaa00", red: "#ff2a55", green: "#8ee5a8"
  };
  const TIERS = FLOOR_Y.map((y, index) => ({
    index, altitude: index * 50, y, label: `${String(index * 50).padStart(3, "0")} M`,
    left: 64, right: 896
  }));
  const gameState = {
    status: "START",
    score: 0,
    deltaTime: 0,
    elapsed: 0,
    tick: 0,
    shake: 0,
    shakePower: 0,
    phase: { name: "CYAN", elapsed: 0, progress: 0, frozen: 0 },
    player: null,
    stations: [],
    hoppers: [],
    clumps: [],
    particles: [],
    dust: [],
    banked: new Set(),
    shifts: 1,
    peakAltitude: 0,
    ruptured: 0,
    calibrations: 0,
    purges: 0,
    message: "",
    messageTimer: 0,
    screenTime: 0,
    lastStation: null
  };

  const playerTemplate = () => ({
    x: 477, tier: 0, vx: 0, fuel: 100, water: 100,
    hull: 100, pressure: 100, carriedReadings: [], wheel: 0,
    purgeCooldown: 0, invulnerable: 0, stun: 0, liftTimer: 0, liftDirection: 0
  });
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => min + Math.random() * (max - min);

  const input = { down: new Set(), pressed: new Set(), released: new Set() };
  function say(text, duration = 2.4) {
    gameState.message = text;
    gameState.messageTimer = duration;
    liveStatus.textContent = text;
  }
  function resetGame() {
    Object.assign(gameState, {
      status: "START", score: 0, elapsed: 0, tick: 0, shake: 0, shakePower: 0,
      phase: { name: "CYAN", elapsed: 0, progress: 0, frozen: 0 },
      player: playerTemplate(),
      stations: stationLayout.map(({ tier, x }) => ({
        tier, altitude: tier * 50, x, targetTemp: stationTarget(tier * 50),
        currentTemp: 22, isCalibrated: false, isBroken: false, repairTimer: 0,
        isHeating: false, liquid: 0
      })),
      hoppers: [
        { x: 174, tier: 1, clog: 0, rotation: 0 },
        { x: 790, tier: 2, clog: 0, rotation: 0 },
        { x: 168, tier: 3, clog: 0, rotation: 0 },
        { x: 786, tier: 4, clog: 0, rotation: 0 }
      ],
      clumps: [], particles: [], dust: [], banked: new Set(),
      shifts: 1, peakAltitude: 0, ruptured: 0, calibrations: 0, purges: 0,
      message: "", messageTimer: 0, screenTime: 0, lastStation: null
    });
    input.down.clear();
    input.pressed.clear();
    input.released.clear();
  }
  function update(dt) {
    gameState.deltaTime = dt;
    gameState.elapsed += dt;
    gameState.screenTime += dt;
    gameState.tick += 1;
    updatePhase(dt);
    updatePlayer(dt);
    updateHoppers(dt);
    updateClumps(dt);
    updateEffects(dt);
  }
  function frame(timestamp) {
    if (previousTime === 0) previousTime = timestamp;
    accumulator += Math.min(0.1, (timestamp - previousTime) / 1000);
    previousTime = timestamp;
    while (accumulator >= fixedStep) {
      if (gameState.status === "PLAYING") update(fixedStep);
      else {
        gameState.screenTime += fixedStep;
        gameState.hoppers.forEach((hopper) => { hopper.rotation += fixedStep * 1.3; });
      }
      accumulator -= fixedStep;
    }
    render();
    input.pressed.clear();
    input.released.clear();
    window.requestAnimationFrame(frame);
  }

  function render() { ctx.fillStyle = "#111a20"; ctx.fillRect(0, 0, W, H); }

  let previousTime = 0;
  let accumulator = 0;
  const fixedStep = 1 / 60;

  window.requestAnimationFrame(frame);
})();
