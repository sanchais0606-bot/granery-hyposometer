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
  function drawSilo(x, tier, side) {
    const top = 117;
    const bottom = FLOOR_Y[tier] + 8;
    const width = 235;
    const left = side === "left" ? x : x - width;
    const metal = ctx.createLinearGradient(left, 0, left + width, 0);
    metal.addColorStop(0, "#263238"); metal.addColorStop(0.18, "#46565a");
    metal.addColorStop(0.52, "#29363a"); metal.addColorStop(0.88, "#526165");
    metal.addColorStop(1, "#283439");
    ctx.fillStyle = metal;
    ctx.fillRect(left, top, width, bottom - top);
    ctx.save();
    ctx.beginPath(); ctx.rect(left, top, width, bottom - top); ctx.clip();
    for (let y = top + 5; y < bottom; y += 14) {
      ctx.strokeStyle = "rgba(203, 212, 198, .13)";
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + width, y); ctx.stroke();
      ctx.strokeStyle = "rgba(0, 0, 0, .35)";
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, y + 3); ctx.lineTo(left + width, y + 3); ctx.stroke();
    }
    for (const rivetY of [top + 20, bottom - 20]) {
      for (let rivetX = left + 14; rivetX < left + width; rivetX += 25) {
        ctx.fillStyle = "#a19370"; ctx.beginPath(); ctx.arc(rivetX, rivetY, 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    ctx.strokeStyle = "#758589"; ctx.lineWidth = 3; ctx.strokeRect(left, top, width, bottom - top);
    ctx.fillStyle = "#c9be9e"; ctx.font = "9px 'DM Mono', monospace"; ctx.textAlign = "center";
    ctx.fillText(`SILO ${side === "left" ? "A" : "B"} · ${String(tier).padStart(2, "0")}`, left + width / 2, top + 18);
  }
  function drawArchitecture() {
    FLOOR_Y.forEach((y, tier) => {
      drawSilo(64, tier, "left");
      drawSilo(896, tier, "right");
      ctx.fillStyle = "#697679"; ctx.fillRect(66, y, 828, 11);
      ctx.fillStyle = "#344247"; ctx.fillRect(66, y + 11, 828, 4);
      ctx.fillStyle = "#b39b6c";
      for (let x = 72; x < 890; x += 30) {
        ctx.fillRect(x, y + 2, 13, 2);
        ctx.fillStyle = "#263237"; ctx.fillRect(x + 16, y + 4, 8, 1);
        ctx.fillStyle = "#b39b6c";
      }
      ctx.fillStyle = "#decea7"; ctx.font = "bold 11px 'DM Mono', monospace"; ctx.textAlign = "left";
      ctx.fillText(`${String(tier * 50).padStart(3, "0")} M`, 14, y + 5);
      ctx.strokeStyle = "rgba(208, 192, 154, .35)";
      ctx.beginPath(); ctx.moveTo(48, y + 4); ctx.lineTo(62, y + 4); ctx.stroke();
    });
    ctx.fillStyle = "#1c282d";
    ctx.fillRect(SHAFT.left, SHAFT.top, SHAFT.right - SHAFT.left, SHAFT.bottom - SHAFT.top);
    ctx.strokeStyle = "#78878a"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(SHAFT.left, SHAFT.top); ctx.lineTo(SHAFT.left, SHAFT.bottom); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(SHAFT.right, SHAFT.top); ctx.lineTo(SHAFT.right, SHAFT.bottom); ctx.stroke();
    for (let y = SHAFT.top + 10; y < SHAFT.bottom; y += 31) {
      ctx.strokeStyle = "rgba(147, 168, 161, .27)";
      ctx.beginPath(); ctx.moveTo(SHAFT.left + 4, y); ctx.lineTo(SHAFT.right - 4, y + 12); ctx.stroke();
    }
  }
  const isDown = (...keys) => keys.some((key) => input.down.has(key));
  const inShaft = (x = gameState.player.x) => x >= SHAFT.left + 5 && x <= SHAFT.right - 5;
  function updateHorizontalMovement(dt) {
    const player = gameState.player;
    if (player.stun <= 0) {
      const direction = (isDown("ArrowRight", "KeyD") ? 1 : 0) - (isDown("ArrowLeft", "KeyA") ? 1 : 0);
      player.vx += direction * 660 * dt;
    }
    player.vx *= Math.pow(player.stun > 0 ? 0.82 : 0.80, dt * 60);
    player.vx = clamp(player.vx, -230, 230);
    const previousX = player.x;
    player.x = clamp(player.x + player.vx * dt, 79, 881);
    updateBridgeGates(previousX);
    player.wheel += player.vx * dt / 11;
  }
  function updateElevator(dt) {
    const player = gameState.player;
    if (!inShaft()) {
      player.liftTimer = 0;
      return;
    }
    const direction = (isDown("ArrowUp", "KeyW") ? 1 : 0) - (isDown("ArrowDown", "KeyS") ? 1 : 0);
    const phaseName = gameState.phase.name;
    if (phaseName === "RED" && direction !== 0) {
      collideShaftGate(dt);
      return;
    }
    if (direction === 0) {
      player.liftTimer = 0;
      return;
    }
    const liftSpeed = phaseName === "AMBER" ? 0.6 : 1;
    if (player.liftDirection !== direction) {
      player.liftDirection = direction;
      player.liftTimer = 0.12;
    }
    player.liftTimer -= dt * liftSpeed;
    if (player.liftTimer <= 0) {
      const nextTier = clamp(player.tier + direction, 0, FLOOR_COUNT - 1);
      if (nextTier !== player.tier) {
        player.tier = nextTier;
        gameState.peakAltitude = Math.max(gameState.peakAltitude, nextTier * 50);
        tone(160, 0.12, "triangle", 0.08, 240);
      }
      player.liftTimer = 0.16;
    }
  }
  function updatePlayer(dt) {
    const player = gameState.player;
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    player.stun = Math.max(0, player.stun - dt);
    player.purgeCooldown = Math.max(0, player.purgeCooldown - dt);
    player.pressure = clamp(player.pressure + (player.isHeating ? -dt * 4 : dt * 2), 0, 100);
    updateHorizontalMovement(dt);
    updateElevator(dt);
    if (justPressed("KeyQ", "ShiftLeft", "ShiftRight")) purgeSteam();
    updateBoiling(dt);
    updateDock(dt);
    if (player.hull <= 0 || (player.fuel <= 0 && player.water <= 0)) gameState.status = "GAMEOVER";
  }
  function drawDock() {
    const y = FLOOR_Y[0];
    ctx.fillStyle = "#27343a"; ctx.fillRect(403, y - 4, 154, 25);
    ctx.strokeStyle = "#bca36e"; ctx.lineWidth = 2; ctx.strokeRect(403, y - 4, 154, 25);
    ctx.fillStyle = "#d4c396"; ctx.font = "8px 'DM Mono', monospace"; ctx.textAlign = "center";
    ctx.fillText("REFILL / CALIBRATION DOCK", 480, y + 10);
    ctx.fillStyle = "#5b7474"; ctx.fillRect(371, y - 48, 23, 45);
    ctx.fillStyle = "#9caa9c"; ctx.fillRect(375, y - 54, 15, 8);
    ctx.fillStyle = COLORS.cyan; ctx.fillRect(379, y - 45, 3, 32);
    ctx.fillStyle = "#788a84"; ctx.fillRect(570, y - 43, 13, 40);
    ctx.strokeStyle = "#a39779"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(576, y - 43); ctx.lineTo(576, y - 67); ctx.lineTo(593, y - 67); ctx.stroke();
    ctx.fillStyle = "#dccb9e"; ctx.font = "7px 'DM Mono', monospace";
    ctx.fillText("FUEL", 382, y - 59); ctx.fillText("DATA", 579, y - 52);
  }
  function updateDock(dt) {
    const player = gameState.player;
    if (player.tier !== 0 || player.x <= 398 || player.x >= 562) return;
    player.fuel = Math.min(100, player.fuel + dt * 18);
    player.water = Math.min(100, player.water + dt * 24);
    player.hull = Math.min(100, player.hull + dt * 6);
    player.pressure = Math.min(100, player.pressure + dt * 15);
    if (Math.random() < dt * 5 && (player.fuel < 99 || player.water < 99)) {
      burst(player.x + rand(-18, 18), FLOOR_Y[0] - 34, COLORS.cyan, 1, 26, 0.45, 2);
    }
    bankReadings();
  }
  function screenShake(power = 7) {
    gameState.shake = Math.max(gameState.shake, 0.24);
    gameState.shakePower = Math.max(gameState.shakePower, power);
  }
  function drawPlayer() {
    const player = gameState.player;
    const x = player.x;
    const y = FLOOR_Y[player.tier] - 18;
    const flicker = 0.7 + Math.sin(gameState.screenTime * 26) * 0.18 + Math.random() * 0.12;
    ctx.save();
    if (player.invulnerable > 0 && Math.floor(gameState.elapsed * 18) % 2 === 0) ctx.globalAlpha = 0.45;
    ctx.fillStyle = "#161d20"; ctx.fillRect(x - 24, y + 8, 48, 9);
    for (const wheelX of [-15, 15]) {
      ctx.fillStyle = "#182024"; ctx.strokeStyle = "#9d8e69"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x + wheelX, y + 14, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(x + wheelX, y + 14); ctx.rotate(player.wheel);
      ctx.strokeStyle = "#b2a57f"; ctx.lineWidth = 1;
      for (let spoke = 0; spoke < 4; spoke += 1) {
        ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.fillStyle = "#977e50"; ctx.fillRect(x - 11, y - 9, 22, 20);
    const boiler = ctx.createLinearGradient(x - 9, y - 14, x + 9, y - 3);
    boiler.addColorStop(0, "#e0c17a"); boiler.addColorStop(0.48, "#806d48"); boiler.addColorStop(1, "#c2a15f");
    ctx.fillStyle = boiler; ctx.beginPath(); ctx.ellipse(x, y - 5, 10, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#ddc88e"; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = "#dfd2a3"; ctx.fillRect(x - 6, y - 18, 12, 4);
    ctx.fillStyle = "#d7d1b3"; ctx.fillRect(x - 2, y - 25, 4, 8);
    ctx.fillStyle = `rgba(255, 111, 32, ${flicker})`;
    ctx.beginPath(); ctx.ellipse(x, y + 8, 4, 5 + flicker * 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f4d45a"; ctx.beginPath(); ctx.ellipse(x, y + 9, 2, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const justPressed = (...keys) => keys.some((key) => input.pressed.has(key));
  const justReleased = (...keys) => keys.some((key) => input.released.has(key));
  function stopHeating() {
    gameState.stations.forEach((station) => { station.isHeating = false; });
  }
  function startGame() {
    if (!["START", "WIN", "GAMEOVER"].includes(gameState.status)) return;
    resetGame();
    gameState.status = "PLAYING";
    say("SHIFT 1 — MORNING FOG");
  }
  function onKeyDown(event) {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "ShiftLeft", "ShiftRight"].includes(event.code)) event.preventDefault();
    if (!input.down.has(event.code)) input.pressed.add(event.code);
    input.down.add(event.code);
    startAudio();
    if (event.code === "Enter") startGame();
  }
  function onCanvasPointerDown() {
    canvas.focus();
    startAudio();
    startGame();
  }
  function onKeyUp(event) {
    input.down.delete(event.code);
    input.released.add(event.code);
  }
  const stationLayout = [
    { tier: 0, x: 254 }, { tier: 1, x: 695 }, { tier: 2, x: 262 },
    { tier: 3, x: 695 }, { tier: 4, x: 265 }
  ];
  function stationNearPlayer() {
    return gameState.stations.find((station) => station.tier === gameState.player.tier &&
      Math.abs(station.x - gameState.player.x) < 49 && !station.isCalibrated && !station.isBroken);
  }
  function drawStation(station) {
    const y = FLOOR_Y[station.tier];
    const color = station.isCalibrated ? COLORS.green : station.isBroken ? COLORS.red : COLORS.cyan;
    ctx.fillStyle = "#738184"; ctx.fillRect(station.x - 17, y - 6, 34, 7);
    ctx.fillStyle = "#344449"; ctx.fillRect(station.x - 10, y - 61, 20, 54);
    ctx.fillStyle = "rgba(141, 215, 218, .12)"; ctx.fillRect(station.x - 6, y - 57, 12, 46);
    const liquidHeight = clamp(station.liquid, 0, 1) * 42;
    const liquid = ctx.createLinearGradient(0, y - 12 - liquidHeight, 0, y - 12);
    liquid.addColorStop(0, "rgba(95, 234, 237, .9)"); liquid.addColorStop(1, "rgba(29, 122, 145, .72)");
    ctx.fillStyle = liquid; ctx.fillRect(station.x - 5, y - 12 - liquidHeight, 10, liquidHeight);
    ctx.strokeStyle = "#9bb6b4"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(station.x - 8, y - 61, 16, 54, 7); ctx.stroke();
    ctx.fillStyle = "#b3a274"; ctx.fillRect(station.x - 14, y - 68, 28, 5);
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(station.x, y - 73, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#d0d5c7"; ctx.font = "8px 'DM Mono', monospace"; ctx.textAlign = "center";
    ctx.fillText(`${station.altitude}M`, station.x, y - 82);
    const status = station.isCalibrated ? "LOCKED" : station.isBroken ? `REPAIR ${station.repairTimer.toFixed(1)}` : station.isHeating ? "HEATING" : "UNCAL";
    ctx.fillStyle = station.isBroken ? COLORS.red : station.isCalibrated ? COLORS.green : COLORS.muted;
    ctx.font = "7px 'DM Mono', monospace"; ctx.fillText(status, station.x, y - 93);
    if (station.isHeating && !station.isBroken) drawThermometer(station);
  }
  const stationTarget = (altitude) => 100 - altitude * 0.04;
  const actionHeld = () => isDown("Space", "KeyE");
  const actionReleased = () => justReleased("Space", "KeyE");
  function updateBoiling(dt) {
    const player = gameState.player;
    gameState.stations.forEach((item) => { item.isHeating = false; });
    const station = stationNearPlayer();
    player.isHeating = Boolean(actionHeld() && station && player.stun <= 0 && player.fuel > 0 && player.water > 0);
    if (player.isHeating) {
      gameState.lastStation = station;
      station.isHeating = true;
      station.currentTemp += dt * (14 + player.pressure * 0.045);
      station.liquid = clamp((station.currentTemp - 22) / 80, 0, 1);
      player.fuel = Math.max(0, player.fuel - dt * 4.3);
      player.water = Math.max(0, player.water - dt * 1.35);
      player.pressure = clamp(player.pressure + dt * 10, 0, 100);
      if (Math.random() < dt * 20) burst(station.x + rand(-7, 7), FLOOR_Y[station.tier] - 51, "#e9f5ef", 1, 25, 0.7, 3);
      if (Math.random() < dt * 2.4) tone(rand(180, 240), 0.09, "sine", 0.045, rand(230, 300));
      if (station.currentTemp > station.targetTemp + 2) {
        rupture(station);
        player.isHeating = false;
      }
    } else {
      if (gameState.lastStation) gameState.lastStation.isHeating = false;
      if (actionReleased() && gameState.lastStation && station === gameState.lastStation && !gameState.lastStation.isBroken) {
        const hotStation = gameState.lastStation;
        if (!hotStation.isCalibrated && Math.abs(hotStation.currentTemp - hotStation.targetTemp) <= 1.5) calibrate(hotStation);
        else if (!hotStation.isCalibrated) {
          hotStation.currentTemp = Math.max(22, hotStation.currentTemp - 3);
          say(hotStation.currentTemp < hotStation.targetTemp ? "TOO COLD — REHEAT AND RELEASE IN THE GREEN BAND" : "READING MISSED — STEADY THE BOILER");
          tone(140, 0.12, "square", 0.08, 90);
        }
      }
      gameState.stations.forEach((item) => {
        if (!item.isHeating && !item.isCalibrated && !item.isBroken) {
          item.currentTemp = Math.max(22, item.currentTemp - dt * 2);
          item.liquid = clamp(item.liquid - dt * 0.02, 0, 1);
        }
      });
    }
    updateStationRepairs(dt);
  }
  function drawThermometer(station) {
    const x = station.x + 22;
    const top = FLOOR_Y[station.tier] - 70;
    const bottom = FLOOR_Y[station.tier] - 11;
    const height = bottom - top;
    const yFor = (temp) => bottom - clamp((temp - 20) / 86, 0, 1) * height;
    ctx.fillStyle = "rgba(7, 13, 15, .92)"; ctx.fillRect(x, top, 37, height);
    const targetTop = yFor(station.targetTemp + 1.5);
    const targetBottom = yFor(station.targetTemp - 1.5);
    ctx.fillStyle = "rgba(90, 225, 133, .45)";
    ctx.fillRect(x + 3, targetTop, 31, targetBottom - targetTop);
    ctx.strokeStyle = "rgba(151, 221, 163, .9)"; ctx.strokeRect(x + 3, targetTop, 31, targetBottom - targetTop);
    ctx.fillStyle = "#c7d5cb"; ctx.font = "7px 'DM Mono', monospace"; ctx.textAlign = "left";
    for (let temp = 30; temp <= 100; temp += 20) {
      const markY = yFor(temp);
      ctx.fillStyle = "#52625f"; ctx.fillRect(x + 3, markY, 5, 1);
      ctx.fillStyle = "#bcc7bf"; ctx.fillText(`${temp}`, x + 9, markY + 2);
    }
    const currentY = yFor(station.currentTemp);
    ctx.strokeStyle = station.currentTemp > station.targetTemp + 2 ? COLORS.red : "#fff3c7";
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 2, currentY); ctx.lineTo(x + 34, currentY); ctx.stroke();
    ctx.fillStyle = "#e3e1d3"; ctx.textAlign = "center"; ctx.fillText(`${station.currentTemp.toFixed(1)} C`, x + 18, top - 4);
    ctx.fillStyle = COLORS.green; ctx.fillText(`${station.targetTemp.toFixed(0)} C TARGET`, x + 18, bottom + 10);
  }
  function calibrate(station) {
    station.isCalibrated = true;
    station.isHeating = false;
    station.currentTemp = station.targetTemp;
    station.liquid = 0.95;
    gameState.player.carriedReadings.push({ tier: station.tier, altitude: station.altitude, temp: station.currentTemp });
    gameState.calibrations += 1;
    gameState.score += 100 + station.altitude * 2;
    freezePhase();
    burst(station.x, FLOOR_Y[station.tier] - 50, "#e5ddc8", 24, 125, 1.2, 4);
    burst(station.x, FLOOR_Y[station.tier] - 50, COLORS.cyan, 12, 100, 1, 3);
    screenShake(2);
    tone(740, 0.36, "sine", 0.22, 1110);
    say(`${station.altitude} M READING CAPTURED — RETURN TO THE MANIFOLD`);
    gameState.lastStation = null;
  }
  function rupture(station) {
    station.isBroken = true;
    station.isHeating = false;
    station.repairTimer = 6;
    station.currentTemp = 22;
    station.liquid = 0;
    gameState.ruptured += 1;
    gameState.player.fuel = Math.max(0, gameState.player.fuel - 14);
    gameState.player.hull = Math.max(0, gameState.player.hull - 8);
    burst(station.x, FLOOR_Y[station.tier] - 53, "#b9e8e8", 34, 185, 0.9, 4);
    screenShake(12);
    tone(220, 0.5, "sawtooth", 0.16, 50);
    say("GLASS RUPTURE — AUTO-REPAIR IN 6 SECONDS", 2.8);
    gameState.lastStation = null;
  }
  function updateStationRepairs(dt) {
    gameState.stations.forEach((item) => {
      if (!item.isBroken) return;
      item.repairTimer = Math.max(0, item.repairTimer - dt);
      if (item.repairTimer === 0) {
        item.isBroken = false;
        item.currentTemp = 22;
        say("TUBE REPAIRED");
      }
    });
  }
  function bankReadings() {
    const player = gameState.player;
    if (player.tier !== 0 || player.x < 400 || player.x > 560 || player.carriedReadings.length === 0) return;
    const batch = player.carriedReadings.splice(0);
    const multiplier = Math.min(3, 1 + Math.floor((batch.length - 1) / 2));
    const fresh = batch.filter((reading) => !gameState.banked.has(reading.tier));
    fresh.forEach((reading) => gameState.banked.add(reading.tier));
    const payout = fresh.reduce((total, reading) => total + 250 + reading.altitude * 5, 0) * multiplier;
    gameState.score += payout;
    tone(560, 0.16, "triangle", 0.2, 840);
    tone(880, 0.28, "sine", 0.18, 1100);
    burst(480, FLOOR_Y[0] - 28, COLORS.green, 20, 85, 0.9, 3);
    say(`MANIFOLD BANKED ${fresh.length} READING${fresh.length === 1 ? "" : "S"} x${multiplier} — +${payout}`);
    advanceShiftIfReady();
    if (gameState.banked.size === FLOOR_COUNT) gameState.status = "WIN";
  }
  const phaseDurations = { CYAN: 5, AMBER: 2, RED: 4 };
  function updatePhase(dt) {
    const phase = gameState.phase;
    if (phase.frozen > 0) {
      phase.frozen = Math.max(0, phase.frozen - dt);
      phase.name = "CYAN";
      phase.elapsed = 0;
      phase.progress = 0;
      return;
    }
    phase.elapsed += dt * (1 + (gameState.shifts - 1) * 0.1);
    const sequence = ["CYAN", "AMBER", "RED"];
    let cycleTime = 0;
    sequence.forEach((name) => { cycleTime += { CYAN: 5, AMBER: 2, RED: 4 }[name]; });
    let time = phase.elapsed % cycleTime;
    for (const name of sequence) {
      const duration = { CYAN: 5, AMBER: 2, RED: 4 }[name];
      if (time < duration) {
        if (phase.name !== name) tone(name === "RED" ? 180 : name === "AMBER" ? 420 : 660, 0.16, "triangle", 0.09);
        phase.name = name;
        phase.progress = time / duration;
        break;
      }
      time -= duration;
    }
  }
  function drawShaftGates() {
    const gateName = gameState.phase.name;
    const gateColor = gateName === "CYAN" ? COLORS.cyan : gateName === "AMBER" ? COLORS.amber : COLORS.red;
    ctx.save(); ctx.shadowColor = gateColor; ctx.shadowBlur = gateName === "CYAN" ? 17 : 10; ctx.fillStyle = gateColor;
    for (let tier = 0; tier < FLOOR_COUNT - 1; tier += 1) {
      const y = (FLOOR_Y[tier] + FLOOR_Y[tier + 1]) / 2;
      ctx.globalAlpha = gateName === "AMBER" ? 0.58 + Math.sin(gameState.elapsed * 9) * 0.3 : 0.72;
      ctx.fillRect(SHAFT.left + 3, y - 2, SHAFT.right - SHAFT.left - 6, 4);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  function collideShaftGate(dt) {
    const player = gameState.player;
    player.vx += (player.x < 480 ? -1 : 1) * 35 * dt;
    player.pressure = Math.max(0, player.pressure - 10 * dt);
    player.hull = Math.max(0, player.hull - 5 * dt);
    if (Math.random() < dt * 6) {
      burst(player.x, FLOOR_Y[player.tier] - 35, COLORS.red, 2, 45, 0.4, 2);
      screenShake(3);
    }
  }
  function updateBridgeGates(previousX) {
    const player = gameState.player;
    const bridgePhase = ({ CYAN: "RED", RED: "CYAN", AMBER: "AMBER" })[gameState.phase.name];
    if (player.tier === 0 || bridgePhase !== "RED") return;
    const gates = [
      { min: SHAFT.left - 55, max: SHAFT.left - 27 },
      { min: SHAFT.right + 27, max: SHAFT.right + 55 }
    ];
    for (const gate of gates) {
      const crossing = previousX < gate.min && player.x + 16 >= gate.min ||
        previousX > gate.max && player.x - 16 <= gate.max;
      if (crossing) {
        player.x = previousX < gate.min ? gate.min - 16 : gate.max + 16;
        player.vx = -Math.sign(player.vx || 1) * 70;
        player.pressure = Math.max(0, player.pressure - 12);
        player.hull = Math.max(0, player.hull - 4);
        burst((gate.min + gate.max) / 2, FLOOR_Y[player.tier] - 25, COLORS.red, 8, 70, 0.45, 2);
        screenShake(5);
        break;
      }
    }
  }
  function drawBridgeGates() {
    const gateName = gameState.phase.name;
    const bridgePhase = ({ CYAN: "RED", RED: "CYAN", AMBER: "AMBER" })[gateName];
    const bridgeColor = bridgePhase === "CYAN" ? COLORS.cyan : bridgePhase === "AMBER" ? COLORS.amber : COLORS.red;
    ctx.save(); ctx.shadowColor = bridgeColor; ctx.shadowBlur = 7; ctx.fillStyle = bridgeColor;
    for (const tier of [1, 2, 3, 4]) {
      const y = FLOOR_Y[tier] - 8;
      ctx.fillRect(SHAFT.left - 55, y, 28, 2);
      ctx.fillRect(SHAFT.right + 27, y, 28, 2);
    }
    ctx.restore();
  }
  function freezePhase() {
    gameState.phase.frozen = 3.5;
    gameState.phase.name = "CYAN";
    gameState.phase.elapsed = 0;
  }
  function drawBackground() {
    const phaseColor = ({ CYAN: "0, 240, 255", AMBER: "255, 170, 0", RED: "255, 42, 85" })[gameState.phase.name];
    const gradient = ctx.createLinearGradient(0, 100, 0, H);
    gradient.addColorStop(0, "#19252b");
    gradient.addColorStop(1, "#10171b");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(${phaseColor}, ${gameState.phase.name === "RED" ? 0.11 : 0.045})`;
    ctx.fillRect(SHAFT.left, 110, SHAFT.right - SHAFT.left, 465);
    for (let x = 26; x < W; x += 48) {
      ctx.strokeStyle = "rgba(196, 211, 200, 0.028)";
      ctx.beginPath(); ctx.moveTo(x, 105); ctx.lineTo(x, H); ctx.stroke();
    }
    const vignette = ctx.createRadialGradient(W / 2, H / 2, 180, W / 2, H / 2, 570);
    vignette.addColorStop(0, "transparent"); vignette.addColorStop(1, "rgba(0,0,0,.4)");
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
  }
  function drawPhaseMetronome() {
    const gateName = gameState.phase.name;
    const gateColor = gateName === "CYAN" ? COLORS.cyan : gateName === "AMBER" ? COLORS.amber : COLORS.red;
    const metronomeY = lerp(SHAFT.top + 18, SHAFT.bottom - 20, gameState.phase.progress);
    ctx.fillStyle = gateColor; ctx.fillRect(SHAFT.left + 10, metronomeY, SHAFT.right - SHAFT.left - 20, 2);
    ctx.fillStyle = "rgba(20, 27, 30, .88)";
    ctx.fillRect(SHAFT.left + 7, SHAFT.top + 9, SHAFT.right - SHAFT.left - 14, 6);
    ctx.fillStyle = gateColor; ctx.fillRect(SHAFT.left + 7, SHAFT.top + 9, (SHAFT.right - SHAFT.left - 14) * (1 - gameState.phase.progress), 6);
    ctx.font = "8px 'DM Mono', monospace"; ctx.textAlign = "center"; ctx.fillStyle = gateColor;
    ctx.fillText(gameState.phase.frozen > 0 ? "PHASE HELD" : gameState.phase.name, 480, SHAFT.top + 4);
  }
  function drawHopper(hopper) {
    const y = FLOOR_Y[hopper.tier] - 15;
    const shake = hopper.clog > 0.8 ? Math.sin(gameState.elapsed * 36) * 2 : 0;
    ctx.save(); ctx.translate(hopper.x + shake, y);
    ctx.fillStyle = "#4e5e5e"; ctx.fillRect(-28, -8, 56, 13);
    ctx.fillStyle = "#172025"; ctx.fillRect(-24, -7, 48, 8);
    ctx.save(); ctx.beginPath(); ctx.rect(-24, -8, 48, 10); ctx.clip();
    ctx.translate(0, -3); ctx.rotate(hopper.rotation);
    ctx.strokeStyle = "#b5a06f"; ctx.lineWidth = 3; ctx.beginPath();
    for (let x = -26; x <= 27; x += 1) {
      const yy = Math.sin(x * 0.32) * 5;
      if (x === -26) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke(); ctx.restore();
    ctx.fillStyle = hopper.clog > 0.8 ? COLORS.amber : "#82928a";
    ctx.beginPath(); ctx.arc(0, -14, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(10, 16, 18, .8)"; ctx.fillRect(hopper.x - 24, y - 22, 48, 3);
    ctx.fillStyle = hopper.clog > 0.8 ? COLORS.amber : "#d4ac64";
    ctx.fillRect(hopper.x - 24, y - 22, 48 * clamp(hopper.clog, 0, 1), 3);
  }
  function makeDust(x, y) {
    gameState.dust.push({
      x, y, radius: rand(2, 5), life: rand(0.45, 1.1), maxLife: 1.1,
      vx: rand(-16, 16), vy: rand(-24, -4)
    });
  }
  function updateHoppers(dt) {
    const shiftMultiplier = 1 + (gameState.shifts - 1) * 0.42;
    for (const hopper of gameState.hoppers) {
      hopper.rotation += dt * (1.3 + hopper.clog * 0.4);
      hopper.clog += dt * (0.055 + hopper.tier * 0.007) * shiftMultiplier;
      if (hopper.clog >= 0.8 && Math.random() < dt * 2.3) {
        makeDust(hopper.x + rand(-10, 10), FLOOR_Y[hopper.tier] - 23);
      }
      if (hopper.clog >= 1) ejectClumps(hopper);
    }
  }
  function ejectClumps(hopper) {
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i += 1) {
      const direction = gameState.player.x < hopper.x ? -1 : 1;
      gameState.clumps.push({
        x: hopper.x, y: FLOOR_Y[hopper.tier] - 25,
        vx: direction * rand(95, 175), vy: rand(-210, -155), radius: rand(5, 8),
        tier: hopper.tier, life: 3.5
      });
    }
    burst(hopper.x, FLOOR_Y[hopper.tier] - 22, "#dcb771", 16, 70, 0.8, 4);
    screenShake(4);
    tone(100, 0.32, "triangle", 0.22, 48);
    hopper.clog = rand(0.03, 0.12);
  }
  function collideAabbCircle(circle, box) {
    const closestX = clamp(circle.x, box.x, box.x + box.w);
    const closestY = clamp(circle.y, box.y, box.y + box.h);
    const dx = circle.x - closestX;
    const dy = circle.y - closestY;
    return dx * dx + dy * dy < circle.radius * circle.radius;
  }
  function updateClumps(dt) {
    for (let i = gameState.clumps.length - 1; i >= 0; i -= 1) {
      const clump = gameState.clumps[i];
      clump.life -= dt;
      clump.vy += 420 * dt;
      clump.x += clump.vx * dt;
      clump.y += clump.vy * dt;
      const playerY = FLOOR_Y[gameState.player.tier] - 15;
      if (clump.tier === gameState.player.tier && collideAabbCircle(clump, { x: gameState.player.x - 16, y: playerY - 16, w: 32, h: 31 })) {
        if (gameState.player.invulnerable <= 0) {
          gameState.player.vx += Math.sign(gameState.player.x - clump.x || 1) * 150;
          gameState.player.water = Math.max(0, gameState.player.water - 12);
          gameState.player.stun = 1;
          gameState.player.invulnerable = 0.9;
          gameState.player.hull = Math.max(0, gameState.player.hull - 6);
          burst(clump.x, clump.y, "#e0bd79", 12, 70, 0.55, 3);
          screenShake(5);
          say("GRAIN IMPACT — IGNITION STUNNED", 1.4);
        }
        gameState.clumps.splice(i, 1);
      } else if (clump.life <= 0 || clump.x < 30 || clump.x > 930 || clump.y > H) {
        gameState.clumps.splice(i, 1);
      }
    }
  }
  function purgeSteam() {
    const player = gameState.player;
    if (player.purgeCooldown > 0 || player.water < 15) return;
    player.water -= 15;
    player.purgeCooldown = 1.1;
    gameState.purges += 1;
    const cx = player.x;
    const cy = FLOOR_Y[player.tier] - 17;
    for (let i = gameState.clumps.length - 1; i >= 0; i -= 1) {
      const clump = gameState.clumps[i];
      if (clump.tier === player.tier && Math.hypot(clump.x - cx, clump.y - cy) < 118) gameState.clumps.splice(i, 1);
    }
    gameState.dust = gameState.dust.filter((cloud) => Math.hypot(cloud.x - cx, cloud.y - cy) > 140);
    burst(cx, cy, "#d8f6f1", 34, 145, 0.8, 5);
    screenShake(2);
    tone(320, 0.2, "sawtooth", 0.12, 100);
  }
  function drawBar(x, y, width, value, color, label) {
    ctx.fillStyle = "rgba(7, 12, 14, .88)"; ctx.fillRect(x, y, width, 18);
    ctx.fillStyle = "#39464a"; ctx.fillRect(x + 1, y + 1, width - 2, 5);
    ctx.fillStyle = color; ctx.fillRect(x + 1, y + 1, (width - 2) * clamp(value / 100, 0, 1), 5);
    ctx.fillStyle = "#d8dbce"; ctx.font = "8px 'DM Mono', monospace"; ctx.textAlign = "left";
    ctx.fillText(`${label} ${Math.ceil(value)}%`, x + 4, y + 15);
  }
  function drawHud() {
    ctx.fillStyle = "rgba(10, 15, 18, .94)"; ctx.fillRect(0, 0, W, 101);
    ctx.strokeStyle = "#4a5656"; ctx.beginPath(); ctx.moveTo(0, 100); ctx.lineTo(W, 100); ctx.stroke();
    ctx.fillStyle = "#e5ddc8"; ctx.textAlign = "left"; ctx.font = "bold 12px 'DM Mono', monospace";
    ctx.fillText("G1175  /  GRANARY HYPSOMETER", 20, 21);
    ctx.fillStyle = "#85928b"; ctx.font = "8px 'DM Mono', monospace";
    ctx.fillText(`SHIFT ${gameState.shifts}  ·  ${["MORNING FOG", "HIGH PRESSURE", "GALE FORCE"][gameState.shifts - 1]}`, 20, 37);
    drawBar(20, 45, 154, gameState.player.fuel, "#d3ac69", "FUEL");
    drawBar(20, 68, 154, gameState.player.water, "#63bdc3", "WATER");
    ctx.fillStyle = "#d4d7ca"; ctx.font = "9px 'DM Mono', monospace";
    ctx.fillText(`TIERS ${gameState.banked.size} / ${FLOOR_COUNT}`, 374, 25);
    ctx.fillStyle = "#788781"; ctx.fillText("HULL", 374, 47);
    ctx.fillStyle = "#263236"; ctx.fillRect(412, 39, 104, 8);
    ctx.fillStyle = gameState.player.hull > 40 ? "#88bd8d" : "#ff596b";
    ctx.fillRect(413, 40, 102 * gameState.player.hull / 100, 6);
    ctx.fillStyle = "#87958e"; ctx.fillText("PRESS", 202, 83);
    ctx.fillStyle = "#263236"; ctx.fillRect(240, 76, 104, 7);
    ctx.fillStyle = gameState.player.pressure > 25 ? "#8abeb8" : "#ff9f59";
    ctx.fillRect(241, 77, 102 * gameState.player.pressure / 100, 5);
    ctx.fillStyle = "#87958e"; ctx.fillText("SCORE", 374, 70);
    ctx.fillStyle = "#e8d09a"; ctx.font = "bold 15px 'DM Mono', monospace";
    ctx.fillText(String(gameState.score).padStart(6, "0"), 374, 88);
    const phaseColor = gameState.phase.name === "CYAN" ? COLORS.cyan : gameState.phase.name === "AMBER" ? COLORS.amber : COLORS.red;
    const remaining = { CYAN: 5, AMBER: 2, RED: 4 }[gameState.phase.name] * (1 - gameState.phase.progress);
    ctx.fillStyle = phaseColor; ctx.textAlign = "right"; ctx.font = "bold 10px 'DM Mono', monospace";
    ctx.fillText(`${gameState.phase.frozen > 0 ? "PHASE HELD" : gameState.phase.name}  ${gameState.phase.frozen > 0 ? gameState.phase.frozen.toFixed(1) : remaining.toFixed(1)}s`, 938, 21);
    ctx.fillStyle = "#344044"; ctx.fillRect(759, 29, 179, 4);
    ctx.fillStyle = phaseColor; ctx.fillRect(759, 29, 179 * (gameState.phase.frozen > 0 ? gameState.phase.frozen / 3.5 : gameState.phase.progress), 4);
    const label = gameState.phase.name === "CYAN" ? "SAFE / LIFT OPEN" : gameState.phase.name === "AMBER" ? "WARNING / SLOW LIFT" : "LOCKED / IMPACT";
    ctx.fillStyle = "#9ba6a0"; ctx.font = "8px 'DM Mono', monospace"; ctx.fillText(label, 938, 45);
    ctx.fillStyle = "#62706b"; ctx.fillText(`ALT ${String(gameState.peakAltitude).padStart(3, "0")}M   ·   TUBES ${gameState.ruptured}`, 938, 67);
    ctx.fillStyle = "#87958e"; ctx.fillText(`CARRIED ${gameState.player.carriedReadings.length}`, 938, 84);
  }
  function advanceShiftIfReady() {
    const thresholds = [2, 4, 5];
    if (gameState.banked.size < thresholds[gameState.shifts - 1] || gameState.shifts >= 3) return;
    gameState.shifts += 1;
    say(`SHIFT ${gameState.shifts} — ${["", "HIGH PRESSURE", "GALE FORCE"][gameState.shifts - 1]}`);
    tone(320, 0.45, "sawtooth", 0.12, 100);
  }
  const audio = { context: null, master: null };
  function startAudio() {
    if (audio.context) {
      if (audio.context.state === "suspended") audio.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    audio.context = new AudioContext();
    audio.master = audio.context.createGain();
    audio.master.gain.value = 0.16;
    audio.master.connect(audio.context.destination);
  }
  function tone(frequency, duration, type = "sine", volume = 0.25, endFrequency = frequency) {
    if (!audio.context) return;
    const oscillator = audio.context.createOscillator();
    const gain = audio.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audio.context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), audio.context.currentTime + duration);
    gain.gain.setValueAtTime(volume, audio.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.master);
    oscillator.start();
    oscillator.stop(audio.context.currentTime + duration);
  }
  function burst(x, y, color, count = 12, speed = 80, life = 0.8, size = 3) {
    for (let i = 0; i < count; i += 1) {
      const angle = rand(-Math.PI, Math.PI);
      const velocity = rand(speed * 0.25, speed);
      gameState.particles.push({
        x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
        color, life: rand(life * 0.55, life), maxLife: life, size: rand(size * 0.45, size)
      });
    }
  }
  function updateEffects(dt) {
    for (let i = gameState.particles.length - 1; i >= 0; i -= 1) {
      const particle = gameState.particles[i];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.pow(0.88, dt * 60);
      particle.vy = particle.vy * Math.pow(0.97, dt * 60) + 35 * dt;
      if (particle.life <= 0) gameState.particles.splice(i, 1);
    }
    for (let i = gameState.dust.length - 1; i >= 0; i -= 1) {
      const cloud = gameState.dust[i];
      cloud.life -= dt;
      cloud.x += cloud.vx * dt;
      cloud.y += cloud.vy * dt;
      cloud.radius += dt * 4;
      if (cloud.life <= 0) gameState.dust.splice(i, 1);
    }
    gameState.shake = Math.max(0, gameState.shake - dt);
    gameState.messageTimer = Math.max(0, gameState.messageTimer - dt);
  }
  function drawEffects() {
    for (const cloud of gameState.dust) {
      ctx.globalAlpha = clamp(cloud.life / cloud.maxLife, 0, 1) * 0.4;
      ctx.fillStyle = "#d5ad6b"; ctx.beginPath(); ctx.arc(cloud.x, cloud.y, cloud.radius, 0, Math.PI * 2); ctx.fill();
    }
    for (const clump of gameState.clumps) {
      ctx.fillStyle = "#c59b56"; ctx.strokeStyle = "#e1c27b"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(clump.x, clump.y, clump.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(80, 55, 25, .6)";
      ctx.fillRect(clump.x - 2, clump.y - 2, 2, 2); ctx.fillRect(clump.x + 2, clump.y + 1, 2, 2);
    }
    for (const particle of gameState.particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color; ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function drawPrompt() {
    const station = stationNearPlayer();
    if (station && !station.isBroken) {
      ctx.fillStyle = "rgba(8, 14, 16, .82)"; ctx.fillRect(337, 109, 286, 21);
      ctx.fillStyle = COLORS.pale; ctx.textAlign = "center"; ctx.font = "9px 'DM Mono', monospace";
      ctx.fillText(`${station.altitude}M STATION  ·  HOLD SPACE / E TO HEAT`, W / 2, 123);
    }
    if (gameState.player.tier === 0 && gameState.player.x > 396 && gameState.player.x < 564) {
      ctx.fillStyle = "rgba(8, 14, 16, .74)"; ctx.fillRect(358, 520, 244, 18);
      ctx.fillStyle = "#a5ddbd"; ctx.textAlign = "center"; ctx.font = "8px 'DM Mono', monospace";
      ctx.fillText(gameState.player.carriedReadings.length ? "DOCKING — BANKING READINGS & REFILLING" : "DOCKED — FUEL / WATER / HULL REFILL", W / 2, 532);
    }
    if (gameState.messageTimer > 0) {
      ctx.fillStyle = "rgba(6, 11, 13, .78)"; ctx.fillRect(252, 586, 456, 25);
      ctx.fillStyle = COLORS.pale; ctx.textAlign = "center"; ctx.font = "9px 'DM Mono', monospace";
      ctx.fillText(gameState.message, W / 2, 602, 438);
    }
  }
  function panel(title, lines, prompt, accent = COLORS.brass) {
    ctx.fillStyle = "rgba(5, 9, 11, .8)"; ctx.fillRect(0, 101, W, H - 101);
    ctx.fillStyle = "rgba(14, 21, 24, .97)"; ctx.fillRect(193, 157, 574, 360);
    ctx.strokeStyle = "#697773"; ctx.lineWidth = 1; ctx.strokeRect(193.5, 157.5, 573, 359);
    ctx.fillStyle = accent; ctx.fillRect(193, 157, 574, 3);
    ctx.textAlign = "center";
    ctx.fillStyle = "#e7dec9"; ctx.font = "bold 25px 'Space Grotesk', sans-serif";
    ctx.fillText(title, W / 2, 205);
    ctx.fillStyle = "#9ba6a0"; ctx.font = "10px 'DM Mono', monospace";
    lines.forEach((line, index) => ctx.fillText(line, W / 2, 247 + index * 23));
    ctx.fillStyle = accent; ctx.font = "bold 11px 'DM Mono', monospace";
    ctx.fillText(prompt, W / 2, 472);
  }
  function drawStart() {
    panel("GRANARY HYPSOMETER", [
      "G1175 FIELD CALIBRATION UNIT  /  TERMINAL 04",
      "Climb the silos. Boil each barometer to its true elevation.",
      "Release inside the green band, then return to the manifold.",
      "CYAN  OPEN     AMBER  SLOW     RED  LOCKED",
      "AUGERS CLOG. STEAM PURGE (Q / SHIFT) CLEARS THE WAY."
    ], "PRESS ENTER OR CLICK TO IGNITE");
    ctx.fillStyle = COLORS.cyan; ctx.fillRect(357, 387, 52, 4);
    ctx.fillStyle = COLORS.amber; ctx.fillRect(454, 387, 52, 4);
    ctx.fillStyle = COLORS.red; ctx.fillRect(551, 387, 52, 4);
    ctx.fillStyle = "#8b9992"; ctx.font = "8px 'DM Mono', monospace";
    ctx.fillText("MOVE  A / D  OR  LEFT / RIGHT     LIFT  W / S  OR  UP / DOWN", W / 2, 429);
  }
  function drawEnd() {
    const won = gameState.status === "WIN";
    const accuracy = gameState.calibrations === 0 ? 0 : Math.round(100 * gameState.banked.size / gameState.calibrations);
    panel(won ? "SHIFT COMPLETE" : "BOILER FAILURE", [
      won ? "All five elevation readings are sealed in the manifold." : "The survey cart can no longer maintain boiler pressure.",
      `TIERS CALIBRATED  ${gameState.banked.size} / ${FLOOR_COUNT}`,
      `PEAK ALTITUDE  ${String(gameState.peakAltitude).padStart(3, "0")} M`,
      `RUPTURED TUBES  ${gameState.ruptured}     ACCURACY  ${accuracy}%`,
      `FINAL SCORE  ${gameState.score}     SURVIVAL  ${Math.floor(gameState.elapsed)} SEC`
    ], "PRESS ENTER OR CLICK TO RUN ANOTHER SHIFT", won ? COLORS.green : COLORS.red);
  }
  function render() {
    ctx.save();
    if (gameState.shake > 0) {
      const intensity = gameState.shakePower * (gameState.shake / 0.24);
      ctx.translate(rand(-intensity, intensity), rand(-intensity, intensity));
    }
    drawBackground();
    drawArchitecture();
    drawDock();
    gameState.hoppers.forEach(drawHopper);
    gameState.stations.forEach(drawStation);
    drawShaftGates();
    drawBridgeGates();
    drawPhaseMetronome();
    drawEffects();
    drawPlayer();
    ctx.restore();
    drawHud();
    drawPrompt();
    if (gameState.status === "START") drawStart();
    if (gameState.status === "WIN" || gameState.status === "GAMEOVER") drawEnd();
  }

  let previousTime = 0;
  let accumulator = 0;
  const fixedStep = 1 / 60;

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => { input.down.clear(); stopHeating(); gameState.lastStation = null; });
  canvas.tabIndex = 0;
  canvas.addEventListener("pointerdown", onCanvasPointerDown);

  resetGame();

  resetGame();
  window.requestAnimationFrame(frame);
  window.G1175 = { gameState, resetGame, screenShake };
})();
