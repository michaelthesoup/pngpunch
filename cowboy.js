const CLIP = 6;
const RELOAD_TICKS = 90;
const FANFIRE_GAP = 7;
const FANFIRE_NEEDS = 4;
const FANFIRE_PER_DEXTERITY = 0.1;
const FANFIRE_MAX_CHANCE = 0.8;
const FANFIRE_KICK = 7;
const FANFIRE_TOP_SPEED = 24;
const LASSO_SPEED = 20;
const LASSO_LIFE = 40;
const LASSO_HOMING = 0.25;
const LASSO_PULL = 15;
const LASSO_STUN = 50;
const PICKUP_WAIT = 240;
const LASSO_BACK_WAIT = 150;
const LASSO_BACK_LIFE = 90;
const DEADSHOT_AIM = 90;
const DEADSHOT_WARN = 30;
const DEADSHOT_BOOST = 5;

let lassos = [];
let marks = [];

function clearMoves() {
  lassos = [];
  marks = [];
}

function refillGun(ball) {
  if (!ball.gun) return;
  ball.ammo = CLIP;
  ball.reserve = fighterNamed(ball.gunFrom).reserve;
  ball.reloading = 0;
}

function startReload(ball) {
  if (!ball.gun || ball.reloading || ball.ammo > 0 || ball.reserve <= 0) return;
  ball.reloading = RELOAD_TICKS;
  sounds.reload(ball.reloadSound);
}

function updateReload(ball) {
  if (!ball.reloading || --ball.reloading > 0) return;
  ball.ammo = Math.min(CLIP, ball.reserve);
  ball.reserve -= ball.ammo;
}

function fanShot(ball) {
  shoot(ball, 0.14, ball.bulletDamage);
  ball.vx -= Math.cos(ball.aim) * FANFIRE_KICK;
  ball.vy -= Math.sin(ball.aim) * FANFIRE_KICK;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > FANFIRE_TOP_SPEED) {
    ball.vx *= FANFIRE_TOP_SPEED / speed;
    ball.vy *= FANFIRE_TOP_SPEED / speed;
  }
}

const isAiming = (ball) => marks.some((mark) => mark.owner === ball);
const isBusy = (ball) => ball.fanfire || ball.burst || isAiming(ball) || lassos.some((rope) => rope.owner === ball) ||
  ball.launched || ball.thrownBounces || isGrabbing(ball) || !canAct(ball);

function useAbility(ball, target) {
  const choices = ["lasso"];
  if (ball.gun && ball.ammo > 0 && !ball.reloading) choices.push("deadshot");
  if (ball.isBoss && ball.gun && ball.ammo >= FANFIRE_NEEDS && !ball.reloading) choices.push("fanfire");
  const move = pick(choices);

  if (move === "fanfire") {
    ball.fanfire = ball.ammo;
    ball.burstWait = 12;
    addShout("FANFIRE!", ball);
  } else if (move === "deadshot") {
    marks.push({ owner: ball, target, ticks: DEADSHOT_AIM });
    addShout("DEADSHOT!", ball);
  } else {
    const angle = Math.atan2(target.y - ball.y, target.x - ball.x);
    lassos.push({ owner: ball, target, x: ball.x, y: ball.y, vx: Math.cos(angle) * LASSO_SPEED, vy: Math.sin(angle) * LASSO_SPEED, caught: false, ticks: LASSO_LIFE });
    addShout("LASSO!", ball);
  }
}

const fanfireChance = (ball) => Math.min(FANFIRE_MAX_CHANCE, ball.dexterity * FANFIRE_PER_DEXTERITY);

function tryFanfire(ball) {
  if (!ball.abilities || !ball.gun || ball.reloading || ball.ammo < FANFIRE_NEEDS || Math.random() >= fanfireChance(ball)) return;
  ball.fanfire = ball.ammo;
  ball.burstWait = 12;
  addShout("FANFIRE!", ball);
}

function lassoBack(ball) {
  const drop = !ball.gun && !ball.bat && !ball.lostWait && ownDrop(ball);
  if (!drop || isBusy(ball)) return;
  const angle = Math.atan2(drop.y - ball.y, drop.x - ball.x);
  lassos.push({ owner: ball, target: drop, fetch: true, x: ball.x, y: ball.y, vx: Math.cos(angle) * LASSO_SPEED, vy: Math.sin(angle) * LASSO_SPEED, caught: false, ticks: LASSO_BACK_LIFE });
  addShout("LASSO!", ball);
}

function updateFetch(rope) {
  const { owner, target: drop } = rope;
  if (owner.health <= 0 || owner.stun || owner.gun || owner.bat || !drops.includes(drop)) {
    rope.ticks = 0;
    return;
  }

  const end = rope.caught ? owner : drop;
  const thing = rope.caught ? drop : rope;
  const dx = end.x - thing.x;
  const dy = end.y - thing.y;
  const distance = Math.hypot(dx, dy) || 1;
  const step = Math.min(distance, rope.caught ? LASSO_PULL : LASSO_SPEED);
  thing.x += (dx / distance) * step;
  thing.y += (dy / distance) * step;

  if (rope.caught) {
    rope.x = drop.x;
    rope.y = drop.y;
    if (distance > hitbox(owner).w + 20) return;
    drops.splice(drops.indexOf(drop), 1);
    equip(owner, drop.type, drop);
    rope.ticks = 0;
  } else if (distance <= LASSO_SPEED) {
    rope.caught = true;
    rope.ticks = LASSO_BACK_LIFE;
  }
}

function updateAbilities() {
  for (const ball of balls) {
    if (!running) return;
    if (!ball.abilities || ball.health <= 0) continue;
    lassoBack(ball);
    const manual = playerAim(ball) !== null;
    const target = (manual && cursorFoe(ball)) || nearestFoe(ball);
    if (!target || isBusy(ball)) continue;
    if (--ball.abilityWait > 0) continue;
    ball.abilityWait = Math.floor(ball.isBoss ? random(150, 240) : random(300, 480));
    useAbility(ball, target);
  }
  updateLassos();
  updateMarks();
}

function updateLassos() {
  for (const rope of lassos) {
    const { owner, target } = rope;
    rope.ticks--;
    if (rope.fetch) {
      updateFetch(rope);
      continue;
    }
    if (owner.health <= 0 || owner.stun || target.health <= 0 || isGrabbing(target) || target.thrownBounces || target.launched) {
      rope.ticks = 0;
      continue;
    }

    if (rope.caught) {
      const dx = owner.x - target.x;
      const dy = owner.y - target.y;
      const distance = Math.hypot(dx, dy) || 1;
      target.vx = (dx / distance) * LASSO_PULL;
      target.vy = (dy / distance) * LASSO_PULL;
      rope.x = target.x;
      rope.y = target.y;
      if (distance < hitbox(owner).w + hitbox(target).w + 10) rope.ticks = 0;
      continue;
    }

    const reach = Math.hypot(target.x - rope.x, target.y - rope.y) || 1;
    rope.vx += (((target.x - rope.x) / reach) * LASSO_SPEED - rope.vx) * LASSO_HOMING;
    rope.vy += (((target.y - rope.y) / reach) * LASSO_SPEED - rope.vy) * LASSO_HOMING;
    rope.x += rope.vx;
    rope.y += rope.vy;
    const box = hitbox(target);
    if (Math.hypot((rope.x - target.x) / box.w, (rope.y - target.y) / box.h) > 1) continue;

    if (target.parryTicks) {
      rope.ticks = 0;
      parry(target, owner);
    } else if (target.blocking) {
      rope.ticks = 0;
      sounds.block(target, owner);
    } else {
      rope.caught = true;
      rope.ticks = 40;
      target.stun = LASSO_STUN;
      target.dashing = target.swing = target.burst = target.fanfire = 0;
      owner.cooldown = target.cooldown = 0;
      sounds.hit(owner, target);
    }
  }
  lassos = lassos.filter((rope) => rope.ticks > 0);
}

function updateMarks() {
  for (const mark of marks) {
    const { owner, target } = mark;
    if (owner.health <= 0 || owner.stun || !owner.gun || target.health <= 0) {
      mark.ticks = 0;
      continue;
    }
    mark.ticks--;
    if (mark.ticks === DEADSHOT_WARN) sounds.warn();
    if (mark.ticks === 0 && owner.ammo > 0) deadshot(owner, target);
    if (!running) return;
  }
  marks = marks.filter((mark) => mark.ticks > 0);
}

function deadshot(owner, target) {
  owner.aim = Math.atan2(target.y - owner.y, target.x - owner.x);
  owner.recoil = 24;
  owner.ammo--;
  const gun = gunPosition(owner);
  effects.push({ type: "tracer", x: gun.x, y: gun.y, toX: target.x, toY: target.y, age: 0, life: 12 });
  sounds.shot(owner.shotSound);
  startReload(owner);

  if (target.parryTicks) return parry(target, owner);
  const damage = Math.round(owner.bulletDamage * DEADSHOT_BOOST);
  if (target.blocking) return blockHit(target, owner, damage, "sharp");
  target.vx += Math.cos(owner.aim) * 16;
  target.vy += Math.sin(owner.aim) * 16;
  target.flash = 16;
  freeze = 12;
  shake = 22;
  hurt(target, damage, "sharp");
  effects.push({ type: "burst", x: target.x, y: target.y, age: 0, life: 18 });
  landHit(owner, target);
  checkWinner();
}

function drawLassos() {
  ctx.strokeStyle = "#6b4a1f";
  ctx.lineWidth = 4;
  for (const rope of lassos) {
    ctx.beginPath();
    ctx.moveTo(rope.owner.x, rope.owner.y);
    ctx.quadraticCurveTo((rope.owner.x + rope.x) / 2, (rope.owner.y + rope.y) / 2 + 30, rope.x, rope.y);
    ctx.stroke();
    const width = rope.caught && !rope.fetch ? hitbox(rope.target).w + 8 : 28;
    ctx.beginPath();
    ctx.ellipse(rope.x, rope.y, width, width * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawMarks() {
  for (const { target, ticks } of marks) {
    const radius = 26 + Math.max(0, ticks - DEADSHOT_WARN) * 0.6;
    ctx.strokeStyle = "#c00000";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(target.x, target.y, radius, 0, Math.PI * 2);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(target.x + x * radius * 0.4, target.y + y * radius * 0.4);
      ctx.lineTo(target.x + x * radius * 1.4, target.y + y * radius * 1.4);
    }
    ctx.stroke();
  }
}
