const DASH_PER_SPEED = 3.6;
const DASH_TICKS = 18;
const STEER_TICKS = 8;
const REFUND_PER_DEXTERITY = 0.03;
const MAX_REFUND_CHANCE = 0.4;
const RECHARGE_TICKS = 150;
const COMBO_TICKS = 150;
const COMBO_BONUS = 0.15;
const WALL_BONUS = 1.3;
const PARRY_TICKS = 12;
const PARRY_WAIT = 45;
const STUN_TICKS = 60;
const BLOCK_DAMAGE = 0.3;

const refundChance = (dexterity) => Math.min(MAX_REFUND_CHANCE, dexterity * REFUND_PER_DEXTERITY);

const heldKeys = new Set();
const DASH_KEYS = { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] };

const canAct = (ball) => !ball.stun && !ball.blocking;
const isGuarding = (ball) => ball.parryTicks > 0 || ball.blocking;

function startDash(ball) {
  if (ball.charges < 1 || ball.stun || ball.blocking || ball.thrownBounces || isGrabbing(ball)) return;
  const [x, y] = heldDirection();
  if (!x && !y) return;

  endVolley(ball);
  ball.charges--;
  ball.dashing = DASH_TICKS;
  ball.dashWindow = 60;
  ball.wallHit = false;
  ball.cooldown = 0;
  aimDash(ball, x, y);
}

function heldDirection() {
  let x = 0, y = 0;
  for (const code of heldKeys) {
    x += DASH_KEYS[code]?.[0] ?? 0;
    y += DASH_KEYS[code]?.[1] ?? 0;
  }
  return [x, y];
}

function aimDash(ball, x, y) {
  const length = Math.hypot(x, y);
  ball.vx = (x / length) * ball.speed * DASH_PER_SPEED;
  ball.vy = (y / length) * ball.speed * DASH_PER_SPEED;
}

function updateMoves() {
  for (const ball of balls) {
    ball.blocking = ball === controlled && heldKeys.has("KeyF") &&
      !ball.stun && !ball.dashing && !ball.thrownBounces && ball.health > 0;
    for (const timer of ["dashing", "dashWindow", "parryTicks", "parryWait", "stun", "comboTimer"]) {
      if (ball[timer] > 0) ball[timer]--;
    }
    if (ball.charges < ball.dashes && ++ball.recharge >= RECHARGE_TICKS) {
      ball.charges++;
      ball.recharge = 0;
    }
    if (ball.health < ball.lastHealth || !ball.comboTimer) ball.combo = 0;
    ball.lastHealth = ball.health;
  }
}

function comboBoost(ball) {
  if (!ball.dashWindow) return 1;
  ball.combo++;
  ball.comboTimer = COMBO_TICKS;
  const refunded = ball.charges < ball.dashes && Math.random() < refundChance(ball.dexterity);
  if (refunded) ball.charges++;
  const boost = (1 + (ball.combo - 1) * COMBO_BONUS) * (ball.wallHit ? WALL_BONUS : 1);
  if (ball.wallHit) addShout("WALL HIT!", ball);
  else if (ball.combo > 1) addShout(`COMBO x${ball.combo}!`, ball);
  else if (refunded) addShout("DASH BACK!", ball);
  ball.dashWindow = 0;
  ball.wallHit = false;
  return boost;
}

function parry(ball, attacker) {
  const dx = attacker.x - ball.x;
  const dy = attacker.y - ball.y;
  const distance = Math.hypot(dx, dy) || 1;

  endVolley(ball);
  endVolley(attacker);
  if (grab && (grab.holder === ball || grab.victim === ball)) grab = null;

  attacker.stun = STUN_TICKS;
  attacker.burst = attacker.swing = attacker.hitTimer = 0;
  attacker.dashing = 0;
  attacker.vx = (dx / distance) * 16;
  attacker.vy = (dy / distance) * 16;
  attacker.flash = STUN_TICKS;

  ball.parryTicks = ball.parryWait = 0;
  ball.charges = Math.min(ball.dashes, ball.charges + 1);
  ball.cooldown = attacker.cooldown = 20;

  freeze = 12;
  shake = 14;
  addShout("PARRY!", ball);
  effects.push({ type: "burst", x: ball.x + dx / 2, y: ball.y + dy / 2, age: 0, life: 18 });
  sounds.parry(ball, attacker);
  onHit(ball);
}

function blockHit(ball, attacker, damage) {
  const reduced = Math.max(1, Math.round(damage * BLOCK_DAMAGE));
  ball.health = Math.max(0, ball.health - reduced);
  endVolley(ball);
  ball.cooldown = attacker.cooldown = 20;
  shake = Math.max(shake, 4);
  addNumber(reduced, ball, false);
  sounds.block(ball, attacker);
  checkWinner();
}

function drawShield(ball) {
  if (ball.health <= 0 || !isGuarding(ball)) return;
  ctx.save();
  ctx.translate(ball.x + ball.facing * (hitbox(ball).w + 16), ball.y);
  ctx.beginPath();
  ctx.moveTo(-18, -22);
  ctx.lineTo(18, -22);
  ctx.lineTo(18, 2);
  ctx.quadraticCurveTo(16, 18, 0, 28);
  ctx.quadraticCurveTo(-16, 18, -18, 2);
  ctx.closePath();
  ctx.fillStyle = ball.parryTicks > 0 ? "black" : "white";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "black";
  ctx.stroke();
  ctx.restore();
}

function drawDashes(ball, left, top) {
  if (ball !== controlled) return;
  ctx.lineWidth = 1;
  ctx.strokeStyle = ctx.fillStyle = "black";
  for (let i = 0; i < ball.dashes; i++) {
    ctx.strokeRect(left + i * 12 + 0.5, top + 2.5, 8, 8);
    if (i < ball.charges) ctx.fillRect(left + i * 12, top + 2, 9, 9);
  }
  if (ball.combo > 1) {
    ctx.font = "bold 18px 'Times New Roman', serif";
    ctx.textAlign = "left";
    ctx.fillText(`x${ball.combo}`, left + ball.dashes * 12 + 4, top + 12);
  }
}

document.addEventListener("keydown", (event) => {
  if (isTyping(event.target) || event.repeat) return;
  if (!DASH_KEYS[event.code] && event.code !== "KeyF") return;
  heldKeys.add(event.code);
  if (!running || !controlled || controlled.health <= 0) return;

  if (event.code === "KeyF") {
    if (!controlled.parryWait && !controlled.stun) {
      controlled.parryTicks = PARRY_TICKS;
      controlled.parryWait = PARRY_WAIT;
    }
  } else {
    const [x, y] = heldDirection();
    if (x && y && controlled.dashing > DASH_TICKS - STEER_TICKS) aimDash(controlled, x, y);
    else startDash(controlled);
  }
});
document.addEventListener("keyup", (event) => heldKeys.delete(event.code));
window.addEventListener?.("blur", () => heldKeys.clear());
