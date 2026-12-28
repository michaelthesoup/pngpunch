const floorBlood = document.createElement("canvas");
const floorCtx = floorBlood.getContext("2d");
const bloodImages = ["images/blood1.png", "images/blood2.png", "images/blood3.png"].map(loadImage);
let wounds = [];
let bloodDrops = [];

const BLOOD_GRAVITY = 0.45;
const MAX_DROPS = 1500;
const DRIP_BELOW = 0.35;
const FADE_EVERY = 180;
const FADE_AMOUNT = 0.08;
let fadeTimer = 0;

function clearBlood() {
  floorBlood.width = floorBlood.height = ARENA;
  wounds = [];
  bloodDrops = [];
}

function spill(ball, amount) {
  wounds.push({ ball, amount });
  emit("wounds", [balls.indexOf(ball), amount]);
}

function bloodColor() {
  return `rgba(${Math.round(random(70, 125))}, 0, ${Math.round(random(0, 8))}, ${random(0.7, 0.92).toFixed(2)})`;
}

function blob(x, y, radius, stretch, angle, color = bloodColor()) {
  const points = [];
  const count = 18;
  for (let i = 0; i < count; i++) {
    const turn = (i / count) * Math.PI * 2;
    const reach = radius * (Math.random() < 0.15 ? random(1.2, 1.6) : random(0.75, 1.1));
    points.push([Math.cos(turn) * reach * stretch, Math.sin(turn) * reach]);
  }
  floorCtx.save();
  floorCtx.translate(x, y);
  floorCtx.rotate(angle);
  floorCtx.fillStyle = color;
  if (radius < 4) {
    floorCtx.beginPath();
    floorCtx.ellipse(0, 0, radius * stretch, radius, 0, 0, Math.PI * 2);
    floorCtx.fill();
    floorCtx.restore();
    return;
  }
  floorCtx.beginPath();
  for (let i = 0; i < count; i++) {
    const [px, py] = points[i];
    const [nx, ny] = points[(i + 1) % count];
    if (!i) floorCtx.moveTo((px + points[count - 1][0]) / 2, (py + points[count - 1][1]) / 2);
    floorCtx.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
  }
  floorCtx.fill();
  floorCtx.restore();
}

function stampPhoto(x, y, width) {
  const loaded = bloodImages.filter(isLoaded);
  if (!loaded.length) return false;
  const img = loaded[Math.floor(Math.random() * loaded.length)];
  const height = (width * img.naturalHeight) / img.naturalWidth;
  floorCtx.save();
  floorCtx.translate(x, y);
  floorCtx.rotate(random(0, Math.PI * 2));
  floorCtx.globalAlpha = random(0.75, 0.95);
  floorCtx.drawImage(img, -width / 2, -height / 2, width, height);
  floorCtx.restore();
  return true;
}

function throwDrop(x, y, z, angle, speed, vz, size) {
  bloodDrops.push({ x, y, z, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, vz, size, color: bloodColor() });
}

function burstBlood(ball, amount) {
  const power = Math.min(60, amount);
  const moving = Math.hypot(ball.vx, ball.vy) > 1;
  const angle = moving ? Math.atan2(ball.vy, ball.vx) : random(0, Math.PI * 2);
  const height = hitbox(ball).h * 0.4;
  const x = ball.x;
  const y = ball.y + height;

  const count = Math.min(220, Math.round(4 + Math.pow(power, 1.35)));
  for (let i = 0; i < count; i++) {
    const wild = Math.random() < 0.2;
    const spread = angle + (wild ? random(-Math.PI, Math.PI) : random(-0.5, 0.5));
    const speed = Math.pow(Math.random(), 0.7) * (2 + power * 0.22);
    const size = random(1, 2.5) + (Math.random() < 0.12 ? random(2, 2 + power * 0.18) : 0);
    throwDrop(x + random(-10, 10), y + random(-10, 10), height + random(-15, 25), spread, speed, random(0, 3 + power * 0.08), size);
  }

  if (power >= 14) {
    if (!stampPhoto(x, y, 60 + power * 5)) {
      blob(x, y, power * 0.7, random(1.1, 1.5), angle);
      for (let i = 0; i < power / 3; i++) {
        blob(x + random(-1, 1) * power * 1.4, y + random(-1, 1) * power, random(3, power * 0.3), random(1, 1.6), angle);
      }
    }
  } else if (power >= 6) {
    stampPhoto(x, y, 30 + power * 5);
  }
}

function drip(ball) {
  if (ball.health <= 0) return;
  const left = ball.health / ball.maxHealth;
  const chance = Math.max(ball.bleeding * 0.12, left < DRIP_BELOW ? 0.04 + (DRIP_BELOW - left) * 0.4 : 0);
  if (Math.random() > chance) return;
  const box = hitbox(ball);
  throwDrop(ball.x + random(-box.w, box.w) * 0.5, ball.y + box.h * 0.4 + random(-6, 6), box.h * random(0.3, 0.9),
    random(0, Math.PI * 2), random(0, 0.3), 0, random(1.8, 4));
}

function land(drop) {
  const speed = Math.hypot(drop.vx, drop.vy);
  blob(drop.x, drop.y, drop.size, 1 + Math.min(2.5, speed * 0.25), Math.atan2(drop.vy, drop.vx), drop.color);
}

function fadeBlood() {
  if (++fadeTimer < FADE_EVERY) return;
  fadeTimer = 0;
  floorCtx.save();
  floorCtx.globalCompositeOperation = "destination-out";
  floorCtx.fillStyle = `rgba(0, 0, 0, ${FADE_AMOUNT})`;
  floorCtx.fillRect(0, 0, floorBlood.width, floorBlood.height);
  floorCtx.restore();
}

function updateBlood() {
  fadeBlood();
  for (const { ball, amount } of wounds) burstBlood(ball, amount);
  wounds = [];
  if (running && !freeze) balls.forEach(drip);

  for (const drop of bloodDrops) {
    drop.x += drop.vx;
    drop.y += drop.vy;
    drop.z += drop.vz;
    drop.vz -= BLOOD_GRAVITY;
    if (drop.z <= 0) land(drop);
  }
  bloodDrops = bloodDrops.filter((drop) => drop.z > 0).slice(-MAX_DROPS);
}

function drawBlood() {
  ctx.drawImage(floorBlood, 0, 0);
}

function drawFlyingBlood() {
  for (const drop of bloodDrops) {
    const vy = drop.vy - drop.vz;
    const stretch = 1 + Math.min(3, Math.hypot(drop.vx, vy) * 0.18);
    ctx.fillStyle = drop.color;
    ctx.beginPath();
    ctx.ellipse(drop.x, drop.y - drop.z, drop.size * stretch, drop.size * 0.9, Math.atan2(vy, drop.vx), 0, Math.PI * 2);
    ctx.fill();
  }
}
