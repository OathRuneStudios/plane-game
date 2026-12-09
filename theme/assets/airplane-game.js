const WIDTH = 1200;
const HEIGHT = 675;
const MAX_PITCH = Math.PI / 4;
const BASE_SCROLL_SPEED = 150;
const GROUND_HEIGHT = 82;
const GROUND_Y = HEIGHT - GROUND_HEIGHT;
const GROUND_PATTERN_WIDTH = 182;
const GROUND_BLADE_SPACING = 26;
const BASE_FUEL_CAPACITY = 100;
const FUEL_USE_PER_SECOND = 5;
const GAME_UNITS_PER_KM = 1000;
const REFUEL_COST = 1;
const ENGINE_EFFICIENCY_COST = 3;
const HIGH_LIFT_WINGS_COST = 4;
const EXTENDED_TANK_COST = 5;
const PROGRESS_STORAGE_KEY = "skyward-run-progress-v1";
const DIVE_ANGLE = 0.34;
const STEER_SPEED = 260;
const LANDED_REFUEL_PER_SECOND = 6;
const GEAR_ANIMATION_SECONDS = 0.42;
const ROLLOUT_DECELERATION = 60;
const ROLLOUT_STOP_SPEED = 1;
const MAX_SAFE_LANDING_SPEED = 32;
const MAX_SAFE_LANDING_ANGLE = 0.12;
const randomBetween = (min, max) => min + Math.random() * (max - min);

function loadProgress() {
  const storedProgress = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
  if (storedProgress === null) {
    return { coins: 0, efficiencyPurchased: false, wingsPurchased: false, tankPurchased: false };
  }

  let progress;
  try {
    progress = JSON.parse(storedProgress);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { coins: 0, efficiencyPurchased: false, wingsPurchased: false, tankPurchased: false };
    }
    throw error;
  }

  if (!progress || typeof progress !== "object" || Array.isArray(progress)) {
    return { coins: 0, efficiencyPurchased: false, wingsPurchased: false, tankPurchased: false };
  }

  return {
    coins: Number.isSafeInteger(progress.coins) && progress.coins >= 0 ? progress.coins : 0,
    efficiencyPurchased: progress.efficiencyPurchased === true,
    wingsPurchased: progress.wingsPurchased === true,
    tankPurchased: progress.tankPurchased === true,
  };
}

// Local-space convex hull of the visible pixels in plane.png at its drawn size.
const PLANE_VISIBLE_HULL = [
  [-86, 21.5], [-56, -39.5], [-55, -41.5], [-51, -42.5], [-50, -42.5],
  [59, 1.5], [66, 4.5], [73, 8.5], [76, 10.5], [77, 11.5], [84, 19.5],
  [86, 22.5], [87, 25.5], [87, 26.5], [75, 38.5], [56, 43.5],
  [-15, 43.5], [-84, 27.5], [-86, 26.5],
];

function planeVerticalBounds(angle) {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  let top = Infinity;
  let bottom = -Infinity;
  for (const [x, y] of PLANE_VISIBLE_HULL) {
    const projectedY = x * sin + y * cos;
    top = Math.min(top, projectedY);
    bottom = Math.max(bottom, projectedY);
  }
  return { topClearance: -top, bottomOffset: bottom };
}

function createCloudLayer(count, minScale, maxScale, speedFactor, alpha) {
  return Array.from({ length: count }, (_, index) => {
    const scale = randomBetween(minScale, maxScale);
    return {
      x: (index / count) * WIDTH + randomBetween(-70, 70),
      y: randomBetween(55, HEIGHT - 55),
      scale,
      speedFactor,
      alpha: alpha * randomBetween(0.82, 1),
    };
  });
}

function drawCloud(ctx, cloud) {
  const { x, y, scale, alpha } = cloud;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = "rgba(69, 137, 164, 0.14)";
  ctx.shadowBlur = 7 * scale;
  ctx.shadowOffsetY = 3 * scale;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(x - 34 * scale, y + 7 * scale, 31 * scale, 17 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x - 10 * scale, y - 3 * scale, 32 * scale, 23 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 19 * scale, y - 8 * scale, 36 * scale, 29 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 49 * scale, y + 5 * scale, 29 * scale, 18 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlane(ctx, plane, sprite, gearPosition) {
  if (!sprite.complete || sprite.naturalWidth === 0) return;
  ctx.save();
  ctx.translate(plane.x, plane.y);
  ctx.rotate(plane.angle);
  ctx.drawImage(sprite, -127, -117.5, 260, 280);
  if (gearPosition > 0) {
    const gearLegs = [
      { pivotX: -15, pivotY: 24, deltaX: -3, deltaY: 16, wheelDrop: 3, stowedAngle: -0.4 },
      { pivotX: 45, pivotY: 20, deltaX: 4, deltaY: 18, wheelDrop: 5, stowedAngle: 0.1 },
    ];
    ctx.save();
    ctx.globalAlpha = gearPosition;
    ctx.strokeStyle = "#59636a";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.fillStyle = "#263640";
    for (const leg of gearLegs) {
      const length = Math.hypot(leg.deltaX, leg.deltaY);
      const deployedAngle = Math.atan2(leg.deltaY, leg.deltaX);
      const angle = leg.stowedAngle + (deployedAngle - leg.stowedAngle) * gearPosition;
      const wheelX = leg.pivotX + Math.cos(angle) * length;
      const wheelY = leg.pivotY + Math.sin(angle) * length + leg.wheelDrop;
      ctx.beginPath();
      ctx.moveTo(leg.pivotX, leg.pivotY);
      ctx.lineTo(wheelX, wheelY - leg.wheelDrop);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(wheelX, wheelY, 5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawGround(ctx, offset) {
  const ground = ctx.createLinearGradient(0, GROUND_Y, 0, HEIGHT);
  ground.addColorStop(0, "#75c957");
  ground.addColorStop(0.16, "#4d9848");
  ground.addColorStop(0.18, "#89633d");
  ground.addColorStop(1, "#60452f");
  ctx.fillStyle = ground;
  ctx.fillRect(0, GROUND_Y, WIDTH, GROUND_HEIGHT);

  ctx.fillStyle = "#a2df68";
  ctx.fillRect(0, GROUND_Y, WIDTH, 5);
  ctx.strokeStyle = "rgba(225, 255, 172, 0.78)";
  ctx.lineWidth = 2;
  const firstBlade = Math.floor(offset / GROUND_BLADE_SPACING);
  for (let blade = firstBlade; ; blade += 1) {
    const x = blade * GROUND_BLADE_SPACING - offset;
    if (x > WIDTH) break;
    const bladeHeight = 3 + (blade * 5) % 7;
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y + 7);
    ctx.lineTo(x + 2, GROUND_Y + 7 - bladeHeight);
    ctx.lineTo(x + 5, GROUND_Y + 7);
    ctx.stroke();
  }

  const soilOffset = offset % 91;
  ctx.fillStyle = "rgba(49, 39, 28, 0.28)";
  for (let x = -soilOffset; x < WIDTH + 91; x += 91) {
    ctx.fillRect(x + 20, GROUND_Y + 38, 24, 2);
    ctx.fillRect(x + 58, GROUND_Y + 57, 13, 2);
  }
}

function drawHud(ctx, enginesOn, fuel, fuelCapacity, coins, stalling, diving, landingGearDown, landed, takingOff) {
  ctx.save();
  ctx.fillStyle = "rgba(17, 51, 73, 0.72)";
  ctx.fillRect(22, 20, 208, 58);
  ctx.fillRect(WIDTH / 2 - 145, 20, 290, 58);
  ctx.fillRect(WIDTH - 250, 20, 228, 58);

  ctx.fillStyle = landed ? "#8fe388" : landingGearDown ? "#ffe29a" : enginesOn ? "#fff2a8" : "#bceeff";
  ctx.font = "700 14px ui-sans-serif, system-ui, sans-serif";
  const flightLabel = takingOff
    ? "TAKEOFF · CLIMBING"
    : landed
      ? enginesOn ? "ENGINES ON · READY" : fuel >= fuelCapacity ? "LANDED · READY" : "LANDED · REFUELING"
      : landingGearDown ? "LANDING GEAR DOWN" : enginesOn ? "ENGINES ON" : "GLIDING · ENGINES OFF";
  ctx.fillText(flightLabel, 36, 44);

  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    landed ? enginesOn ? "W/↑: TAKE OFF" : "E: START ENGINES" : "E: engines · G: landing gear",
    36,
    65,
  );
  ctx.fillStyle = "#ffe29a";
  ctx.font = "700 13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`COINS: ${coins}`, WIDTH - 230, 43);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("W/S · ↑/↓ PITCH   A/D STEER", WIDTH - 230, 65);

  const fuelRatio = fuel / fuelCapacity;
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.textAlign = "left";
  ctx.fillText("FUEL", WIDTH / 2 - 128, 42);
  ctx.textAlign = "right";
  ctx.fillText(`${Math.ceil(fuelRatio * 100)}%`, WIDTH / 2 + 128, 42);
  ctx.fillStyle = "rgba(4, 28, 42, 0.62)";
  ctx.fillRect(WIDTH / 2 - 128, 50, 256, 10);
  ctx.fillStyle = fuelRatio > 0.5 ? "#8fe388" : fuelRatio > 0.2 ? "#ffd166" : "#ff786b";
  ctx.fillRect(WIDTH / 2 - 128, 50, 256 * fuelRatio, 10);

  if (takingOff || (!landed && (stalling || diving || landingGearDown))) {
    ctx.textAlign = "center";
    ctx.fillStyle = stalling ? "#ff786b" : "#ffe29a";
    ctx.font = "800 16px ui-sans-serif, system-ui, sans-serif";
    const flightWarning = takingOff
      ? "TAKEOFF · CLIMBING"
      : stalling ? "STALL · LOWER THE NOSE TO RECOVER"
        : diving ? "DIVE · PULL UP TO RECOVER" : "GEAR DOWN · LAND GENTLY TO REFUEL";
    ctx.fillText(flightWarning, WIDTH / 2, 106);
  }
  ctx.restore();
}

function drawExplosion(ctx, particles, elapsed) {
  if (elapsed < 0.3) {
    const progress = elapsed / 0.3;
    const radius = 12 + progress * 68;
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.fillStyle = "#fff5bc";
    ctx.beginPath();
    ctx.arc(particles.centerX, particles.centerY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const particle of particles.items) {
    if (particle.life <= 0) continue;
    ctx.save();
    ctx.globalAlpha = particle.life / particle.maxLife;
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCrashMessage(ctx) {
  ctx.save();
  ctx.fillStyle = "rgba(13, 38, 55, 0.84)";
  ctx.fillRect(340, 255, 520, 154);
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff5bc";
  ctx.font = "800 38px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("CRASH!", WIDTH / 2, 310);
  ctx.fillStyle = "#ffffff";
  ctx.font = "17px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Press Space or Enter to fly again", WIDTH / 2, 354);
  ctx.restore();
}

function drawFlightMenu(ctx, crashed, fuel, fuelCapacity, coins) {
  ctx.save();
  ctx.fillStyle = "rgba(8, 29, 43, 0.62)";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "rgba(13, 38, 55, 0.96)";
  ctx.fillRect(210, 32, 780, 610);
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff5bc";
  ctx.font = "800 34px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("FLIGHT MENU", WIDTH / 2, 92);
  ctx.fillStyle = "#ffffff";
  ctx.font = "17px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("↑ / ↓ Pitch    ·    E Engines    ·    M / Esc Resume", WIDTH / 2, 137);
  ctx.font = "700 18px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Coins: ${coins}    ·    Fuel: ${Math.ceil((fuel / fuelCapacity) * 100)}%`, WIDTH / 2, 178);
  ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
  ctx.font = "15px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Efficiency uses 25% less fuel    ·    Wings improve gliding    ·    Tank adds 50% capacity", WIDTH / 2, 215);
  if (crashed) ctx.fillText("Space / Enter    Restart after a crash", WIDTH / 2, 548);
  ctx.fillStyle = "#9de2f4";
  ctx.font = "700 16px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("M or Esc    Resume flight", WIDTH / 2, 590);
  ctx.restore();
}

export function mount(canvas, refuelButton, efficiencyButton, wingsButton, tankButton) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not available in this browser.");

  const savedProgress = loadProgress();
  const planeSprite = new Image();
  planeSprite.src = new URL("./plane.png", import.meta.url).href;

  const keys = new Set();
  const plane = { x: 262, y: HEIGHT * 0.49, angle: 0 };
  const distantClouds = createCloudLayer(8, 0.58, 0.9, 0.22, 0.62);
  const nearerClouds = createCloudLayer(5, 0.9, 1.28, 0.48, 0.86);
  let enginesOn = true;
  let fuelCapacity = BASE_FUEL_CAPACITY + (savedProgress.tankPurchased ? 50 : 0);
  let fuel = fuelCapacity;
  let distanceTravelled = 0;
  let awardedKilometers = 0;
  let coins = savedProgress.coins;
  let efficiencyPurchased = savedProgress.efficiencyPurchased;
  let wingsPurchased = savedProgress.wingsPurchased;
  let tankPurchased = savedProgress.tankPurchased;
  let crashed = false;
  let stalling = false;
  let stallElapsed = 0;
  let landingGearDown = false;
  let gearPosition = 0;
  let landed = false;
  let rollingOut = false;
  let rolloutSpeed = 0;
  let takingOff = false;
  let takeoffElapsed = 0;
  let menuOpen = false;
  let groundOffset = 0;
  let explosionElapsed = 0;
  let explosionParticles = { centerX: 0, centerY: 0, items: [] };
  let previousTimestamp = 0;
  let animationFrame = 0;
  let destroyed = false;
  const menuButtons = [refuelButton, efficiencyButton, wingsButton, tankButton];

  function saveProgress() {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({
      coins,
      efficiencyPurchased,
      wingsPurchased,
      tankPurchased,
    }));
  }

  function updateMenuButtons() {
    refuelButton.textContent = `REFUEL · ${REFUEL_COST} COIN`;
    refuelButton.disabled = coins < REFUEL_COST || fuel >= fuelCapacity;
    efficiencyButton.textContent = efficiencyPurchased
      ? "ENGINE EFFICIENCY · OWNED"
      : `ENGINE EFFICIENCY · ${ENGINE_EFFICIENCY_COST} COINS`;
    efficiencyButton.disabled = efficiencyPurchased || coins < ENGINE_EFFICIENCY_COST;
    wingsButton.textContent = wingsPurchased
      ? "HIGH-LIFT WINGS · OWNED"
      : `HIGH-LIFT WINGS · ${HIGH_LIFT_WINGS_COST} COINS`;
    wingsButton.disabled = wingsPurchased || coins < HIGH_LIFT_WINGS_COST;
    tankButton.textContent = tankPurchased
      ? "EXTENDED TANK · OWNED"
      : `EXTENDED TANK · ${EXTENDED_TANK_COST} COINS`;
    tankButton.disabled = tankPurchased || coins < EXTENDED_TANK_COST;
  }

  function setMenuOpen(open) {
    menuOpen = open;
    for (const button of menuButtons) button.hidden = !open;
    if (open) updateMenuButtons();
  }

  for (const button of menuButtons) button.hidden = true;
  updateMenuButtons();

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#64c8ef");
    sky.addColorStop(1, "#c8f0fb");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    for (const cloud of distantClouds) drawCloud(ctx, cloud);
    for (const cloud of nearerClouds) drawCloud(ctx, cloud);
    if (crashed) {
      drawExplosion(ctx, explosionParticles, explosionElapsed);
    } else {
      drawPlane(ctx, plane, planeSprite, gearPosition);
    }
    drawGround(ctx, groundOffset);
    if (crashed) drawCrashMessage(ctx);
    drawHud(
      ctx,
      enginesOn,
      fuel,
      fuelCapacity,
      coins,
      stalling,
      plane.angle > DIVE_ANGLE && !stalling,
      landingGearDown,
      landed,
      takingOff,
    );
    if (menuOpen) drawFlightMenu(ctx, crashed, fuel, fuelCapacity, coins);
  }

  function crash() {
    crashed = true;
    explosionElapsed = 0;
    explosionParticles.centerX = plane.x;
    explosionParticles.centerY = GROUND_Y - 25;
    explosionParticles.items = Array.from({ length: 42 }, () => {
      const angle = randomBetween(0, Math.PI * 2);
      const speed = randomBetween(70, 300);
      const maxLife = randomBetween(0.55, 1.35);
      return {
        x: explosionParticles.centerX,
        y: explosionParticles.centerY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: randomBetween(3, 8),
        life: maxLife,
        maxLife,
        color: ["#fff5bc", "#ffd04d", "#ff873d", "#f04d3f"][Math.floor(randomBetween(0, 4))],
      };
    });
  }

  function restart() {
    plane.y = HEIGHT * 0.49;
    plane.angle = 0;
    enginesOn = true;
    stalling = false;
    stallElapsed = 0;
    landingGearDown = false;
    gearPosition = 0;
    landed = false;
    rollingOut = false;
    rolloutSpeed = 0;
    takingOff = false;
    takeoffElapsed = 0;
    fuel = fuelCapacity;
    crashed = false;
    explosionElapsed = 0;
    explosionParticles.items = [];
    keys.clear();
    setMenuOpen(false);
    previousTimestamp = 0;
  }

  function frame(timestamp) {
    if (destroyed) return;
    const dt = previousTimestamp === 0 ? 0 : Math.min((timestamp - previousTimestamp) / 1000, 0.04);
    previousTimestamp = timestamp;

    if (!menuOpen) {
      const targetGearPosition = landingGearDown ? 1 : 0;
      const gearStep = dt / GEAR_ANIMATION_SECONDS;
      gearPosition += Math.sign(targetGearPosition - gearPosition)
        * Math.min(Math.abs(targetGearPosition - gearPosition), gearStep);
    }

    if (!crashed && rollingOut && !menuOpen) {
      rolloutSpeed = Math.max(0, rolloutSpeed - ROLLOUT_DECELERATION * dt);
      groundOffset = (groundOffset + rolloutSpeed * dt) % GROUND_PATTERN_WIDTH;
      if (rolloutSpeed <= ROLLOUT_STOP_SPEED) {
        rolloutSpeed = 0;
        rollingOut = false;
        landed = true;
        updateMenuButtons();
      }
    }

    if (!crashed && landed) {
      const takeoffRequested = keys.has("ArrowUp") || keys.has("w");
      if (!menuOpen && enginesOn && fuel > 0 && takeoffRequested) {
        landed = false;
        landingGearDown = false;
        takingOff = true;
        takeoffElapsed = 0;
      } else {
        const previousFuel = fuel;
        fuel = Math.min(fuelCapacity, fuel + LANDED_REFUEL_PER_SECOND * dt);
        if (fuel !== previousFuel) updateMenuButtons();
      }
    }

    if (!crashed && !menuOpen && !landed && !rollingOut) {
      if (keys.has("ArrowUp") || keys.has("w")) {
        plane.angle = Math.max(-MAX_PITCH, plane.angle - 1.15 * dt);
      }
      if (keys.has("ArrowDown") || keys.has("s")) {
        plane.angle = Math.min(MAX_PITCH, plane.angle + 1.15 * dt);
      }
      if (keys.has("a")) plane.x -= STEER_SPEED * dt;
      if (keys.has("d")) plane.x += STEER_SPEED * dt;
      plane.x = Math.max(90, Math.min(WIDTH - 90, plane.x));

      const stallAngle = enginesOn ? -0.64 : wingsPurchased ? -0.54 : -0.4;
      if (!stalling && plane.angle < stallAngle) {
        stalling = true;
        stallElapsed = 0;
      }
      if (stalling) {
        stallElapsed += dt;
        plane.angle = Math.min(MAX_PITCH, plane.angle + 1.6 * dt);
        if (stallElapsed >= 0.65 && plane.angle > -0.18) stalling = false;
      }

      if (enginesOn) {
        const fuelUse = FUEL_USE_PER_SECOND * (efficiencyPurchased ? 0.75 : 1);
        fuel = Math.max(0, fuel - fuelUse * dt);
        if (fuel === 0) enginesOn = false;
      }

      const diving = plane.angle > DIVE_ANGLE && !stalling;
      const scrollSpeed = BASE_SCROLL_SPEED
        * (enginesOn ? 1 : 0.62)
        * (diving ? 1.3 : 1)
        * (landingGearDown ? 0.78 : 1);
      distanceTravelled += scrollSpeed * dt;
      const kilometersFlown = Math.floor(distanceTravelled / GAME_UNITS_PER_KM);
      if (kilometersFlown > awardedKilometers) {
        coins += kilometersFlown - awardedKilometers;
        awardedKilometers = kilometersFlown;
        saveProgress();
        updateMenuButtons();
      }
      groundOffset = (groundOffset + scrollSpeed * dt) % GROUND_PATTERN_WIDTH;
      const glideSink = enginesOn ? 0 : wingsPurchased ? 33 : 37;
      const pitchLift = stalling ? 0 : enginesOn ? 230 : wingsPurchased ? 68 : 56;
      const diveForce = diving ? 65 : 0;
      const stallForce = stalling ? 155 : 0;
      const takeoffForce = takingOff ? 150 * Math.max(0, 1 - takeoffElapsed / 0.8) : 0;
      const verticalSpeed = Math.sin(plane.angle) * pitchLift + glideSink + diveForce + stallForce - takeoffForce;
      const nextY = plane.y + verticalSpeed * dt;
      const verticalBounds = planeVerticalBounds(plane.angle);
      plane.y = Math.max(verticalBounds.topClearance, nextY);
      if (takingOff) {
        takeoffElapsed += dt;
        if (plane.y + verticalBounds.bottomOffset <= GROUND_Y - 35 || takeoffElapsed >= 1.2) {
          takingOff = false;
          takeoffElapsed = 0;
        }
      }

      const groundContactOffset = verticalBounds.bottomOffset + (landingGearDown ? 10 : 0);
      if (plane.y + groundContactOffset >= GROUND_Y) {
        const safeTouchdown = landingGearDown
          && gearPosition >= 0.95
          && !stalling
          && !diving
          && Math.abs(plane.angle) <= MAX_SAFE_LANDING_ANGLE
          && verticalSpeed >= 5
          && verticalSpeed <= MAX_SAFE_LANDING_SPEED;
        if (safeTouchdown) {
          rollingOut = true;
          rolloutSpeed = scrollSpeed;
          takingOff = false;
          takeoffElapsed = 0;
          enginesOn = false;
          stalling = false;
          plane.angle = 0;
          plane.y = GROUND_Y - planeVerticalBounds(plane.angle).bottomOffset - 10;
          keys.clear();
          updateMenuButtons();
        } else {
          plane.y = GROUND_Y - verticalBounds.bottomOffset;
          crash();
        }
      }

      if (!crashed) {
        for (const cloud of [...distantClouds, ...nearerClouds]) {
          cloud.x -= scrollSpeed * cloud.speedFactor * dt;
          if (cloud.x < -110 * cloud.scale) {
            cloud.x = WIDTH + randomBetween(90, 300);
            cloud.y = randomBetween(55, HEIGHT - 55);
          }
        }
      }
    }

    if (crashed && !menuOpen) {
      explosionElapsed += dt;
      for (const particle of explosionParticles.items) {
        if (particle.life <= 0) continue;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += 150 * dt;
        particle.life -= dt;
      }
    }

    draw();
    animationFrame = window.requestAnimationFrame(frame);
  }

  function keyDown(event) {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "m" && !event.repeat) {
      event.preventDefault();
      setMenuOpen(!menuOpen);
      keys.clear();
      return;
    }
    if (menuOpen) {
      if (key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
      } else if (crashed && (key === " " || key === "enter")) {
        event.preventDefault();
        restart();
      }
      return;
    }
    if (crashed) {
      if (key === " " || key === "enter") {
        event.preventDefault();
        restart();
      }
      return;
    }

    if (key === "e") {
      event.preventDefault();
      if (!keys.has(key)) enginesOn = !enginesOn && fuel > 0;
      keys.add(key);
      return;
    }

    if (key === "g" && !event.repeat) {
      event.preventDefault();
      if (!landed && !rollingOut) landingGearDown = !landingGearDown;
      return;
    }

    if (key !== "ArrowUp" && key !== "ArrowDown" && key !== "w" && key !== "a" && key !== "s" && key !== "d") return;
    event.preventDefault();
    keys.add(key);
  }

  function keyUp(event) {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    keys.delete(key);
  }

  function clearKeys() {
    keys.clear();
  }

  window.addEventListener("keydown", keyDown, { passive: false });
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", clearKeys);
  draw();
  animationFrame = window.requestAnimationFrame(frame);

  function refuel() {
    if (!menuOpen || coins < REFUEL_COST || fuel >= fuelCapacity) return;
    coins -= REFUEL_COST;
    fuel = fuelCapacity;
    saveProgress();
    updateMenuButtons();
    draw();
  }

  function buyEfficiency() {
    if (!menuOpen || efficiencyPurchased || coins < ENGINE_EFFICIENCY_COST) return;
    coins -= ENGINE_EFFICIENCY_COST;
    efficiencyPurchased = true;
    saveProgress();
    updateMenuButtons();
    draw();
  }

  function buyWings() {
    if (!menuOpen || wingsPurchased || coins < HIGH_LIFT_WINGS_COST) return;
    coins -= HIGH_LIFT_WINGS_COST;
    wingsPurchased = true;
    saveProgress();
    updateMenuButtons();
    draw();
  }

  function buyTank() {
    if (!menuOpen || tankPurchased || coins < EXTENDED_TANK_COST) return;
    coins -= EXTENDED_TANK_COST;
    tankPurchased = true;
    fuelCapacity += 50;
    fuel += 50;
    saveProgress();
    updateMenuButtons();
    draw();
  }

  return {
    refuel,
    buyEfficiency,
    buyWings,
    buyTank,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", clearKeys);
      for (const button of menuButtons) button.hidden = true;
      keys.clear();
    },
  };
}
