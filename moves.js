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
  const [x, y] = heldDirection(ball);
  if (!x && !y) return;

  endVolley(ball);
  ball.charges--;
  ball.dashing = DASH_TICKS;
  ball.dashWindow = 60;
  ball.wallHit = false;
  ball.cooldown = 0;
  aimDash(ball, x, y);
  if (ball === controlled) onDash();
}

const heldBy = (ball) => (ball.remote ? ball.remote.held : heldKeys);

function heldDirection(ball) {
  let x = 0, y = 0;
  for (const code of heldBy(ball)) {
    x += DASH_KEYS[code]?.[0] ?? 0;
    y += DASH_KEYS[code]?.[1] ?? 0;
  }
  return [x, y];
}

function aimDash(ball, x, y) {
  const length = Math.hypot(x, y);
  ball.vx = (x / length) * ball.speed * slowFactor(ball) * DASH_PER_SPEED;
  ball.vy = (y / length) * ball.speed * slowFactor(ball) * DASH_PER_SPEED;
}

function updateMoves() {
  for (const ball of balls) {
    ball.blocking = Boolean(ball === controlled || ball.remote) && heldBy(ball).has("Space") &&
      !ball.stun && !ball.dashing && !ball.thrownBounces && ball.health > 0;
    for (const timer of ["dashing", "dashWindow", "parryTicks", "parryWait", "stun", "comboTimer", "lostWait"]) {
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

const disarmChance = (parrier, holder) => parrier.dexterity / (parrier.dexterity + holder.dexterity);

function disarm(holder, parrier) {
  const type = holder.gun ? "gun" : holder.sword ? "sword" : holder.bat ? "bat" : null;
  if (!type || Math.random() >= disarmChance(parrier, holder)) return;

  const away = Math.atan2(holder.y - parrier.y, holder.x - parrier.x) + random(-0.8, 0.8);
  const toss = (value) => Math.max(40, Math.min(ARENA - 40, value));
  const drop = weaponDrop(holder, type, toss(holder.x + Math.cos(away) * 140), toss(holder.y + Math.sin(away) * 140));
  drops.push({ ...drop, lostBy: holder.uid });
  holder.lostWait = holder.abilities ? LASSO_BACK_WAIT : PICKUP_WAIT;
  holder.holding = holder.gun = holder.bat = holder.sword = null;
  holder.swing = holder.burst = holder.fanfire = holder.reloading = 0;
  holder.cleave = false;
  addShout("DISARMED!", holder);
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
  if (ball === controlled) onParry();
  disarm(attacker, ball);
  tryFanfire(ball);
  onHit(ball);
}

function blockHit(ball, attacker, damage, kind) {
  const reduced = Math.max(1, Math.round(damage * BLOCK_DAMAGE));
  endVolley(ball);
  ball.cooldown = attacker.cooldown = 20;
  shake = Math.max(shake, 4);
  hurt(ball, reduced, kind, true);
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

function pressKey(ball, code) {
  if (!running || !ball || ball.health <= 0) return;

  if (code === "Space") {
    if (!ball.parryWait && !ball.stun) {
      ball.parryTicks = PARRY_TICKS;
      ball.parryWait = PARRY_WAIT;
    }
  } else {
    const [x, y] = heldDirection(ball);
    if (x && y && ball.dashing > DASH_TICKS - STEER_TICKS) aimDash(ball, x, y);
    else startDash(ball);
  }
}

document.addEventListener("keydown", (event) => {
  if (isTyping(event.target) || event.repeat) return;
  if (!DASH_KEYS[event.code] && event.code !== "Space") return;
  heldKeys.add(event.code);
  if (isGuest()) sendToHost({ press: event.code, held: [...heldKeys] });
  else pressKey(controlled, event.code);
});
document.addEventListener("keyup", (event) => heldKeys.delete(event.code));
window.addEventListener?.("blur", () => heldKeys.clear());
