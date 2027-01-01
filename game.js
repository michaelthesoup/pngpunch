const canvas = document.getElementById("arena");
const ctx = canvas.getContext("2d");
let ARENA = 700;
let view = 700;
const camera = { x: 350, y: 350, zoom: 1 };
const followBox = document.getElementById("follow");

function resizeArena(size) {
  ARENA = size;
  resizeView();
}

function resizeView() {
  view = followBox.checked ? 700 : Math.min(ARENA, 1100);
  const sharpness = window.devicePixelRatio || 1;
  canvas.width = view * sharpness;
  canvas.height = view * sharpness;
  canvas.style.setProperty("--arena", `${view}px`);
  ctx.scale(sharpness, sharpness);
  ctx.imageSmoothingQuality = "high";
}

function updateCamera(instantly) {
  let x = ARENA / 2, y = ARENA / 2, zoom = view / ARENA;
  const alive = [...balls, ...incoming].filter((ball) => ball.health > 0);
  if (followBox.checked && alive.length && !resting) {
    const xs = alive.map((ball) => ball.x), ys = alive.map((ball) => ball.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const spread = Math.max(maxX - minX, maxY - minY) + 360;
    zoom = Math.max(view / ARENA, Math.min(1.2, view / spread));
    const half = view / zoom / 2;
    x = Math.max(half, Math.min(ARENA - half, (minX + maxX) / 2));
    y = Math.max(half, Math.min(ARENA - half, (minY + maxY) / 2));
  }
  const ease = instantly ? 1 : 0.08;
  camera.x += (x - camera.x) * ease;
  camera.y += (y - camera.y) * ease;
  camera.zoom += (zoom - camera.zoom) * ease;
}

const $ = (id) => document.getElementById(id);
const message = $("message");
const HIT_COOLDOWN = 12;
const HIT_POSE_TICKS = 22;
const HEADROOM = 40;
const TICK_MS = 1000 / 60;

let balls = [];
let running = false;
let freeze = 0;
let shake = 0;
let effects = [];
let grab = null;
let bullets = [];
let drops = [];
let thrown = [];
let pointer = null;
let clicked = false;
let controlled = null;

const images = {};

function loadImage(path) {
  if (!path) return null;
  if (images[path]) return images[path];
  const img = images[path] = new Image();
  img.onerror = () => console.warn("Couldn't load " + path);
  img.src = path;
  return img;
}

function isLoaded(img) {
  return img && img.complete && img.naturalWidth > 0;
}

let nextBallId = 0;

function createBall(fighter, x, y, team) {
  const angle = Math.random() * Math.PI * 2;
  return {
    ...fighter,
    img: loadImage(fighter.image),
    hitImg: loadImage(fighter.hitImage),
    cleaveImg: loadImage(fighter.cleaveImage),
    hitTimer: 0,
    throwImg: loadImage(fighter.throwImage),
    grabImg: loadImage(fighter.grabImage),
    pose: null,
    thrownBounces: 0,
    spin: 0,
    gunImg: loadImage(fighter.gun),
    uid: ++nextBallId,
    lostWait: 0,
    gunFrom: fighter.gun ? fighter.name : null,
    ammo: fighter.gun ? CLIP : 0,
    reserve: fighter.reserve ?? 0,
    reloading: 0,
    fanfire: 0,
    abilityWait: 240,
    aim: 0,
    reload: 60,
    fireWait: 0,
    recoil: 0,
    batImg: loadImage(fighter.bat),
    swing: 0,
    swingWait: 30,
    cleave: false,
    cleaved: [],
    ...(fighter.sword && { bat: fighter.sword, batImg: loadImage(fighter.sword), batDamage: fighter.swordDamage }),
    burst: 0,
    burstWait: 0,
    launched: null,
    volley: 0,
    flash: 0,
    facing: x < ARENA / 2 ? 1 : -1,
    pace: fighter.speed,
    paceTimer: 0,
    maxHealth: fighter.health,
    level: fighter.level ?? 1,
    armor: fighter.armor ?? 0,
    maxArmor: fighter.armor ?? 0,
    bleeding: 0,
    bleedTime: 0,
    bludgeoned: 0,
    bludgeonTime: 0,
    x,
    y,
    team,
    cooldown: 0,
    dead: false,
    dashes: fighter.dashes ?? 1,
    charges: fighter.dashes ?? 1,
    recharge: 0,
    dashing: 0,
    dashWindow: 0,
    wallHit: false,
    combo: 0,
    comboTimer: 0,
    lastHealth: fighter.health,
    blocking: false,
    parryTicks: 0,
    parryWait: 0,
    stun: 0,
    kickWait: 60,
    deadTicks: 0,
    vx: Math.cos(angle) * fighter.speed,
    vy: Math.sin(angle) * fighter.speed,
  };
}

function setupFight(entries) {
  balls = entries.map((e) => createBall(e.fighter, e.x, e.y, e.team));
  freeze = 0;
  shake = 0;
  effects = [];
  clearBlood();
  grab = null;
  bullets = [];
  footballs = [];
  clearMoves();
  drops = [];
  thrown = [];
  clicked = false;
  clearWaves();
  controlled = balls[0];
  updateCamera(true);
}

const random = (min, max) => min + Math.random() * (max - min);

function hitbox(ball) {
  if (!isLoaded(ball.img)) return { w: ball.size, h: ball.size };
  return {
    w: ball.size * (ball.img.naturalWidth / ball.img.naturalHeight) * 0.85,
    h: ball.size * 0.92,
  };
}

function nearestFoe(ball) {
  let best = null, bestDistance = Infinity;
  for (const other of balls) {
    if (other.team === ball.team || other.health <= 0) continue;
    const distance = Math.hypot(other.x - ball.x, other.y - ball.y);
    if (distance < bestDistance) { best = other; bestDistance = distance; }
  }
  return best;
}

const isGrabbing = (ball) => grab && (grab.holder === ball || grab.victim === ball);
const canCollide = (ball) => ball.health > 0 && !ball.thrownBounces && !isGrabbing(ball);

function update() {
  if (freeze > 0) { freeze--; return; }

  for (const ball of balls) {
    if (ball.cooldown > 0) ball.cooldown--;
    if (ball.hitTimer > 0 && --ball.hitTimer === 0) ball.pose = null;
  }

  if (mode === "rounds") updateWaves();
  updateMoves();
  updateStatus();
  if (!running) return;
  if (grab) updateGrab();

  for (const ball of balls) {
    if (!running) return;
    if (ball.health <= 0 || isGrabbing(ball)) continue;
    if (ball.thrownBounces > 0) {
      updateThrown(ball);
    } else {
      move(ball, nearestFoe(ball) || ball);
      bounceOffWalls(ball);
    }
  }

  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      if (!running) return;
      if (canCollide(balls[i]) && canCollide(balls[j])) handleCollision(balls[i], balls[j]);
    }
  }

  if (!running) return;
  updatePickups();
  updateBoss();
  if (!running) return;
  updateAbilities();
  if (!running) return;
  updateGuns();
  updateBats();
  updateBullets();
  updateThrownWeapons();
  updateFootballs();
  clicked = false;
  for (const ball of balls) if (ball.remote) ball.remote.clicked = false;

  for (const ball of balls) {
    let look = nearestFoe(ball);
    if (playerAim(ball) !== null) look = ball.gun ? cursorFor(ball) : cursorFoe(ball) || cursorFor(ball);
    if (ball.health > 0 && look && Math.abs(look.x - ball.x) > 10) ball.facing = Math.sign(look.x - ball.x);
  }
}

function move(ball, other) {
  if (ball.launched) return fly(ball);

  if (ball.dashing || ball.stun || ball.blocking) {
    let slow = 1;
    if (ball.stun) slow = 0.93;
    if (ball.blocking) {
      const speed = Math.hypot(ball.vx, ball.vy) || 1;
      slow = (speed + (ball.speed * 0.35 - speed) * 0.2) / speed;
    }
    ball.vx *= slow;
    ball.vy *= slow;
    ball.x += ball.vx;
    ball.y += ball.vy;
    return;
  }

  if (--ball.paceTimer <= 0) {
    ball.pace = ball.speed * random(0.5, 1.7);
    ball.paceTimer = random(30, 90);
  }

  const dx = other.x - ball.x;
  const dy = other.y - ball.y;
  const distance = Math.hypot(dx, dy) || 1;
  const pull = ball.noPunch ? -0.08 : 0.08;
  ball.vx += (dx / distance) * pull;
  ball.vy += (dy / distance) * pull;

  const loot = wantedDrop(ball);
  if (loot) {
    const far = Math.hypot(loot.x - ball.x, loot.y - ball.y) || 1;
    ball.vx += ((loot.x - ball.x) / far) * 0.3;
    ball.vy += ((loot.y - ball.y) / far) * 0.3;
  }

  const speed = Math.hypot(ball.vx, ball.vy) || 1;
  const eased = speed + (ball.pace * slowFactor(ball) - speed) * 0.04;
  ball.vx *= eased / speed;
  ball.vy *= eased / speed;

  ball.x += ball.vx;
  ball.y += ball.vy;
}

function bounceOffWalls(ball) {
  const { w, h } = hitbox(ball);
  const left = w, right = ARENA - w, top = h + HEADROOM, bottom = ARENA - h;
  const fast = Math.hypot(ball.vx, ball.vy) > 9;
  let bounced = false;

  if (ball.x < left) { ball.x = left; ball.vx = Math.abs(ball.vx); bounced = true; }
  if (ball.x > right) { ball.x = right; ball.vx = -Math.abs(ball.vx); bounced = true; }
  if (ball.y < top) { ball.y = top; ball.vy = Math.abs(ball.vy); bounced = true; }
  if (ball.y > bottom) { ball.y = bottom; ball.vy = -Math.abs(ball.vy); bounced = true; }

  if (bounced) {
    if (fast) shake = Math.max(shake, 5);
    if (ball.dashWindow) ball.wallHit = true;
    if (ball.launched) tryReturn(ball);
  }
  return bounced;
}

function handleCollision(a, b) {
  const boxA = hitbox(a);
  const boxB = hitbox(b);
  const dx = b.x - a.x;
  const dy = b.y - a.y;

  const gap = Math.hypot(dx / (boxA.w + boxB.w), dy / (boxA.h + boxB.h));
  if (gap > 1) return;

  const distance = Math.hypot(dx, dy) || 1;
  const nx = dx / distance;
  const ny = dy / distance;

  const push = (distance / Math.max(gap, 0.2) - distance) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;

  if (a.team === b.team) return;

  for (const [ball, other] of [[a, b], [b, a]]) {
    if (ball.launched && ball.launched.returning && ball.launched.by === other) {
      volleyHit(other, ball);
      return;
    }
  }

  if (a.cooldown > 0 || b.cooldown > 0) return;
  a.cooldown = b.cooldown = HIT_COOLDOWN;
  exchangeBlows(a, b, nx, ny);
}

function exchangeBlows(a, b, nx, ny) {
  const guard = [a, b].find(isGuarding);
  if (guard) {
    const attacker = guard === a ? b : a;
    if (attacker.noPunch) return;
    if (guard.parryTicks) return parry(guard, attacker);
    return blockHit(guard, attacker, attacker.stun ? 0 : attacker.damage * random(1, 1.6));
  }

  if (a.noPunch && b.noPunch) return sounds.hit(a, b);

  let chance = a.dexterity / (a.dexterity + b.dexterity);
  if (Boolean(a.dashing) !== Boolean(b.dashing)) chance = a.dashing ? 1 : 0;
  if (Boolean(a.stun) !== Boolean(b.stun)) chance = a.stun ? 0 : 1;
  if (a.noPunch || b.noPunch) chance = a.noPunch ? 0 : 1;
  const aWins = Math.random() < chance;
  const winner = aWins ? a : b;
  const loser = aWins ? b : a;
  const away = aWins ? 1 : -1;

  const clean = winner.dashWindow > 0 || loser.stun > 0;
  const bigHit = Math.round(winner.damage * random(1, 1.6) * comboBoost(winner));
  const smallHit = clean || loser.noPunch ? 0 : Math.round(loser.damage * random(0.3, 0.7));

  loser.health = Math.max(0, loser.health - bigHit);
  winner.health = Math.max(0, winner.health - smallHit);
  if (loser.health === 0 && winner.health === 0) winner.health = 1;

  endVolley(a);
  endVolley(b);

  let move = null;
  if (loser.health > 0 && winner.health > 0 && winner.specials && Math.random() < winner.specialChance) {
    move = winner.specials[Math.floor(Math.random() * winner.specials.length)];
  }

  if (move === "grab" && grab) move = null;

  if (move === "throw" || move === "grab") {
    if (move === "throw") startThrow(winner, loser);
    if (move === "grab") startGrab(winner, loser);
    if (smallHit) addNumber(smallHit, winner, false);
    landHit(winner, loser);
    checkWinner();
    return;
  }

  loser.vx = nx * away * winner.knockback * 1.6;
  loser.vy = ny * away * winner.knockback * 1.6;
  winner.vx = -nx * away * loser.knockback * 0.3;
  winner.vy = -ny * away * loser.knockback * 0.3;

  winner.hitTimer = HIT_POSE_TICKS;
  loser.hitTimer = 0;
  loser.flash = 14;
  freeze = 7;
  shake = Math.min(18, bigHit + winner.knockback / 2);

  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  effects.push({ type: "burst", x, y, age: 0, life: 14 });
  effects.push({ type: "number", text: `-${bigHit}`, x: loser.x, y: loser.y - 20, age: 0, life: 55, big: true });
  if (smallHit) effects.push({ type: "number", text: `-${smallHit}`, x: winner.x, y: winner.y + 20, age: 0, life: 45, big: false });

  spill(loser, bigHit);
  if (smallHit) spill(winner, smallHit);
  landHit(winner, loser);

  if (move === "burst") startBurst(winner);
  if (move === "critical") startCritical(winner, loser, nx * away, ny * away);
  checkWinner();
}

function landHit(attacker, victim) {
  sounds.hit(attacker, victim);
  onHit(attacker);
}

function addNumber(amount, ball, big) {
  spill(ball, amount);
  effects.push({ type: "number", text: `-${amount}`, x: ball.x, y: ball.y + (big ? -20 : 20), age: 0, life: big ? 55 : 45, big });
}

function addShout(text, ball) {
  effects.push({ type: "number", text, x: ball.x, y: ball.y - 50, age: 0, life: 60, big: true });
}

function launch(victim, puncher, nx, ny, speed) {
  victim.vx = nx * speed;
  victim.vy = ny * speed;
  victim.launched = { by: puncher, returning: false, rolled: false };
  victim.burst = 0;
}

function startCritical(puncher, victim, nx, ny) {
  const extra = Math.round(puncher.damage * random(0.6, 1));
  victim.health = Math.max(0, victim.health - extra);
  addNumber(extra, victim, true);
  addShout("CRITICAL!", puncher);
  launch(victim, puncher, nx, ny, 30);
  puncher.hitTimer = 30;
  puncher.cooldown = victim.cooldown = 6;
  freeze = 14;
  shake = 22;
}

function fly(ball) {
  const flight = ball.launched;
  let speed = Math.hypot(ball.vx, ball.vy) * 0.985;

  let dx = ball.vx, dy = ball.vy;
  if (flight.returning) {
    dx = flight.by.x - ball.x;
    dy = flight.by.y - ball.y;
  }
  const length = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / length) * speed;
  ball.vy = (dy / length) * speed;
  ball.x += ball.vx;
  ball.y += ball.vy;

  if (speed < flight.by.volleySpeed) endVolley(ball);
}

function tryReturn(ball) {
  const flight = ball.launched;
  if (flight.rolled) return;
  flight.rolled = true;
  if (Math.random() < flight.by.volleyChance) flight.returning = true;
}

function volleyHit(puncher, victim) {
  if (victim.parryTicks) return parry(victim, puncher);
  if (victim.blocking) return blockHit(victim, puncher, puncher.damage * 1.2);
  puncher.volley++;
  const damage = Math.round(puncher.damage * (1.2 + puncher.volley * 0.3));
  victim.health = Math.max(0, victim.health - damage);

  const dx = victim.x - puncher.x;
  const dy = victim.y - puncher.y;
  const distance = Math.hypot(dx, dy) || 1;
  launch(victim, puncher, dx / distance, dy / distance, Math.min(45, 30 + puncher.volley * 3));

  puncher.hitTimer = 30;
  victim.hitTimer = 0;
  victim.flash = 14;
  puncher.cooldown = victim.cooldown = 6;
  freeze = 10 + Math.min(10, puncher.volley * 2);
  shake = Math.min(35, 18 + puncher.volley * 4);
  addNumber(damage, victim, true);
  addShout(`VOLLEY x${puncher.volley}!`, puncher);
  effects.push({ type: "burst", x: victim.x, y: victim.y, age: 0, life: 18 });
  landHit(puncher, victim);
  checkWinner();
}

function endVolley(ball) {
  if (!ball.launched) return;
  ball.launched.by.volley = 0;
  ball.launched = null;
}

const SWING_TICKS = 18;
const BAT_LENGTH = 100;
const SWORD_LENGTH = 125;
const CLEAVE_LENGTH = 240;
const CLEAVE_TICKS = 34;
const CLEAVE_ARC = 2.4;

const weaponLength = (ball) => (ball.cleave && ball.swing > 0 ? CLEAVE_LENGTH : ball.sword ? SWORD_LENGTH : BAT_LENGTH);

function cleaveAngle(ball) {
  const progress = 1 - ball.swing / CLEAVE_TICKS;
  const sweep = Math.min(1, Math.max(0, (progress - 0.35) / 0.4));
  return -CLEAVE_ARC + CLEAVE_ARC * 2 * sweep * sweep * (3 - 2 * sweep);
}

function updateCleave(ball) {
  const side = Math.cos(ball.aim) < 0 ? -1 : 1;
  const blade = cleaveAngle(ball);
  if (blade === -CLEAVE_ARC) return;
  const reach = hitbox(ball).w * 0.6 + CLEAVE_LENGTH;
  for (const target of balls) {
    if (!running || !ball.swing) return;
    if (target.team === ball.team || target.health <= 0 || ball.cleaved.includes(target)) continue;
    const dx = target.x - ball.x;
    const dy = target.y - ball.y;
    const turn = Math.atan2(dy, dx) - ball.aim;
    const offset = Math.atan2(Math.sin(turn), Math.cos(turn)) * side;
    if (Math.hypot(dx, dy) > reach + hitbox(target).w || offset < -CLEAVE_ARC || offset > blade) continue;
    ball.cleaved.push(target);
    batHit(ball, target);
  }
}

function inBatRange(ball, target) {
  const box = hitbox(target);
  const start = hitbox(ball).w * 0.6;
  return [0.4, 0.7, 1].some((part) => {
    const reach = start + (ball.sword ? SWORD_LENGTH : BAT_LENGTH) * part;
    const x = ball.x + Math.cos(ball.aim) * reach;
    const y = ball.y + Math.sin(ball.aim) * reach;
    return Math.hypot((x - target.x) / box.w, (y - target.y) / box.h) <= 1.1;
  });
}

function updateBats() {
  for (const ball of balls) {
    if (!running) return;
    if (!ball.bat || ball.health <= 0 || !canAct(ball)) continue;
    const other = nearestFoe(ball);
    const manual = playerAim(ball) !== null;
    if (!other && !manual && !ball.swing) continue;
    const facing = (manual && (cursorFoe(ball) || cursorFor(ball))) || other;
    if (facing && !(ball.cleave && ball.swing > 0)) ball.aim = Math.atan2(facing.y - ball.y, facing.x - ball.x);

    if (isGrabbing(ball) || ball.thrownBounces > 0 || ball.launched) { ball.swing = 0; continue; }

    if (ball.swing > 0) {
      ball.swing--;
      if (ball.cleave) updateCleave(ball);
      else if (ball.swing === SWING_TICKS / 2) {
        const target = balls.find((b) => b.team !== ball.team && b.health > 0 && inBatRange(ball, b));
        if (target) batHit(ball, target);
      }
      continue;
    }

    ball.swingWait--;
    const wantsToSwing = manual ? attacking(ball) : Boolean(other) && inBatRange(ball, other);
    if (ball.swingWait <= 0 && wantsToSwing) {
      ball.cleave = Boolean(ball.sword) && Math.random() < ball.cleaveChance;
      ball.cleaved = [];
      ball.swing = ball.cleave ? CLEAVE_TICKS : SWING_TICKS;
      ball.swingWait = manual ? 25 : Math.floor(random(40, 80));
      ball.hitTimer = ball.swing + (ball.cleave ? 0 : 6);
      if (ball.cleave) addShout("CLEAVE!", ball);
      if (ball.sword) sounds.shot(ball.cleave ? ball.cleaveSound : ball.swingSound);
    }
  }
}

function batHit(ball, target) {
  if (target.parryTicks) return parry(target, ball);
  const damage = Math.round(ball.batDamage * (ball.cleave ? ball.cleaveBoost : 1) * random(0.7, 1.3));
  if (target.blocking) return blockHit(target, ball, damage, ball.sword ? "sharp" : "blunt");
  target.vx += Math.cos(ball.aim) * ball.knockback;
  target.vy += Math.sin(ball.aim) * ball.knockback;
  target.flash = 12;
  freeze = ball.cleave ? 9 : 6;
  shake = Math.max(shake, ball.cleave ? 18 : 12);
  hurt(target, damage, ball.sword ? "sharp" : "blunt");
  effects.push({ type: "burst", x: target.x, y: target.y, age: 0, life: 12 });
  if (ball.sword) {
    sounds.strike(ball, target);
    onHit(ball);
  } else {
    landHit(ball, target);
  }
  checkWinner();
}

function drawTrail(ball, side, grip, blade) {
  const inner = grip + CLEAVE_LENGTH * 0.3;
  const outer = grip + CLEAVE_LENGTH;
  const slices = 24;
  const span = blade + CLEAVE_ARC;
  for (let i = 0; i < slices; i++) {
    const from = ball.aim + side * (-CLEAVE_ARC + (span * i) / slices);
    const to = ball.aim + side * (-CLEAVE_ARC + (span * (i + 1)) / slices);
    const strength = (i + 1) / slices;
    ctx.fillStyle = `rgba(0, 0, 0, ${0.35 * strength * strength})`;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, outer, from, to, side < 0);
    ctx.arc(ball.x, ball.y, inner, to, from, side > 0);
    ctx.fill();
  }
}

function drawBat(ball) {
  if (!ball.bat || ball.health === 0) return;
  const side = Math.cos(ball.aim) < 0 ? -1 : 1;
  const grip = hitbox(ball).w * 0.6;
  const cleaving = ball.cleave && ball.swing > 0;

  let lift = -1.1;
  if (ball.swing > 0) lift = -1.8 + 2.8 * (1 - ball.swing / SWING_TICKS);
  if (cleaving) {
    lift = cleaveAngle(ball);
    if (lift > -CLEAVE_ARC) drawTrail(ball, side, grip, lift);
  }

  ctx.save();
  ctx.translate(ball.x + Math.cos(ball.aim) * grip, ball.y + Math.sin(ball.aim) * grip);
  if (cleaving) ctx.translate(-Math.cos(ball.aim) * grip, -Math.sin(ball.aim) * grip);
  ctx.rotate(ball.aim + lift * side);
  if (cleaving) ctx.translate(grip, 0);
  if (side < 0) ctx.scale(1, -1);

  drawWeaponShape(ball.sword ? "sword" : "bat", ball.batImg, weaponLength(ball));
  ctx.restore();
}

function cursorPosition() {
  return {
    x: (pointer.x - view / 2) / camera.zoom + camera.x,
    y: (pointer.y - view / 2) / camera.zoom + camera.y,
  };
}

function cursorFor(ball) {
  if (ball.remote) return ball.remote.cursor;
  return pointer && ball === controlled ? cursorPosition() : null;
}

const attacking = (ball) => (ball.remote ? ball.remote.clicked : clicked);

function playerAim(ball) {
  const cursor = ball.health > 0 && cursorFor(ball);
  if (!cursor) return null;
  return Math.atan2(cursor.y - ball.y, cursor.x - ball.x);
}

function cursorFoe(ball) {
  const cursor = cursorFor(ball);
  const distance = (other) => Math.hypot(other.x - cursor.x, other.y - cursor.y);
  return balls
    .filter((other) => other.team !== ball.team && other.health > 0)
    .sort((a, b) => distance(a) - distance(b))[0];
}

function trackPointer(event) {
  const box = canvas.getBoundingClientRect();
  pointer = {
    x: ((event.clientX - box.left) / box.width) * view,
    y: ((event.clientY - box.top) / box.height) * view,
  };
}

canvas.addEventListener("pointermove", trackPointer);
canvas.addEventListener("pointerdown", (event) => {
  trackPointer(event);
  if (isGuest()) sendToHost({ click: true, cursor: localCursor() });
  else if (running && controlled && canAct(controlled)) clicked = true;
});
canvas.addEventListener("pointerleave", () => { pointer = null; });

const isTyping = (element) => element.tagName === "INPUT" && ["text", "number", "email", "password"].includes(element.type);

document.addEventListener("keydown", (event) => {
  if (isTyping(event.target)) return;
  if (event.code === "Space") event.preventDefault();
  if (event.key.toLowerCase() === "e" && !event.repeat) {
    if (isGuest()) sendToHost({ use: true });
    else pressE();
  }
});
document.addEventListener("keyup", (event) => {
  if (event.code === "Space" && !isTyping(event.target)) event.preventDefault();
});

const PICKUP_RANGE = 170;
const GRAB_RANGE = 90;

function dropWeapon(ball) {
  const type = ball.gun ? "gun" : ball.sword ? "sword" : ball.bat ? "bat" : null;
  if (type) drops.push(weaponDrop(ball, type, ball.x, ball.y + ball.size * 0.7));
}

function weaponDrop(ball, type, x, y) {
  const drop = { type, x, y };
  if (type === "gun") Object.assign(drop, { from: ball.gunFrom, image: ball.gun, ammo: ball.ammo, reserve: ball.reserve });
  return drop;
}

function nearestDrop(ball) {
  const distance = (drop) => Math.hypot(drop.x - ball.x, drop.y - ball.y);
  return [...drops].sort((a, b) => distance(a) - distance(b))[0];
}

const isHuman = (ball) => ball === controlled || Boolean(ball.remote);
const ownDrop = (ball) => drops.find((drop) => drop.lostBy === ball.uid);

function wantedDrop(ball) {
  if (ball.gun || ball.bat || ball.lostWait) return null;
  if (ball.canPickUp) return nearestDrop(ball);
  return ball.abilities || isHuman(ball) ? null : ownDrop(ball);
}

function updatePickups() {
  for (const ball of balls) {
    if (isHuman(ball) || ball.health <= 0 || !canAct(ball)) continue;
    const drop = wantedDrop(ball);
    if (!drop || Math.hypot(drop.x - ball.x, drop.y - ball.y) > GRAB_RANGE) continue;
    drops.splice(drops.indexOf(drop), 1);
    equip(ball, drop.type, drop);
  }
}

function pressE(player = controlled || balls[0]) {
  if (!running || !player || !player.canPickUp || player.health <= 0 || isGrabbing(player)) return;

  if (player.holding) return throwWeapon(player);

  const drop = nearestDrop(player);
  if (!drop || Math.hypot(drop.x - player.x, drop.y - player.y) > PICKUP_RANGE) return;
  drops.splice(drops.indexOf(drop), 1);
  equip(player, drop.type, drop);
}

function equip(ball, type, drop) {
  const from = type === "gun" && (drop?.from ?? ball.gunFrom);
  const owner = (from && fighterNamed(from)) || FIGHTERS.find((fighter) => fighter[type]);
  ball.holding = type;
  if (type === "gun") {
    ball.gun = owner.gun;
    ball.gunImg = loadImage(owner.gun);
    ball.bulletDamage = owner.bulletDamage * (ball.attackBoost || 1);
    ball.shotSound = owner.shotSound;
    ball.reloadSound = owner.reloadSound;
    ball.reload = 40;
    ball.gunFrom = owner.name;
    if (drop) {
      ball.ammo = drop.ammo ?? CLIP;
      ball.reserve = drop.reserve ?? owner.reserve;
      ball.reloading = 0;
      startReload(ball);
    }
  } else {
    ball.bat = owner[type];
    ball.batImg = loadImage(owner[type]);
    ball.batDamage = owner[`${type}Damage`] * (ball.attackBoost || 1);
    ball.swingWait = 20;
    if (type === "sword") {
      const { sword, swingSound, cleaveSound, strikeSound, cleaveChance, cleaveBoost } = owner;
      Object.assign(ball, { sword, swingSound, cleaveSound, strikeSound, cleaveChance, cleaveBoost });
    }
  }
}

function throwWeapon(ball) {
  const foe = nearestFoe(ball);
  if (!foe) return;
  const angle = playerAim(ball) ?? Math.atan2(foe.y - ball.y, foe.x - ball.x);
  const type = ball.holding;
  thrown.push({
    type,
    owner: ball,
    img: type === "gun" ? ball.gunImg : ball.batImg,
    image: type === "gun" ? ball.gun : ball.bat,
    damage: (type === "gun" ? 14 : 18) * (ball.attackBoost || 1),
    x: ball.x,
    y: ball.y,
    vx: Math.cos(angle) * 16,
    vy: Math.sin(angle) * 16,
    spin: 0,
  });
  ball.holding = ball.gun = ball.bat = ball.sword = null;
  ball.swing = ball.burst = ball.fanfire = ball.reloading = 0;
}

function updateThrownWeapons() {
  for (const item of thrown) {
    if (!running) return;
    item.x += item.vx;
    item.y += item.vy;
    item.spin += 0.4;

    const target = balls.find((ball) => {
      if (ball.team === item.owner.team || ball.health <= 0) return false;
      const box = hitbox(ball);
      return Math.hypot((item.x - ball.x) / box.w, (item.y - ball.y) / box.h) <= 1;
    });
    if (target) {
      const damage = Math.round(item.damage * random(0.8, 1.2));
      target.vx += item.vx * 0.6;
      target.vy += item.vy * 0.6;
      target.flash = 12;
      shake = Math.max(shake, 12);
      item.done = true;
      hurt(target, damage, item.type === "sword" ? "sharp" : "blunt");
      effects.push({ type: "burst", x: item.x, y: item.y, age: 0, life: 12 });
      landHit(item.owner, target);
      checkWinner();
    }
    if (item.x < 0 || item.x > ARENA || item.y < 0 || item.y > ARENA) item.done = true;
  }
  thrown = thrown.filter((item) => !item.done);
}

function drawItem(type, img, x, y, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (type !== "gun") ctx.translate(-(type === "sword" ? SWORD_LENGTH : BAT_LENGTH) / 2, 0);
  drawWeaponShape(type, img);
  ctx.restore();
}

function drawLoose() {
  for (const drop of drops) {
    const owner = FIGHTERS.find((fighter) => fighter[drop.type]);
    drawItem(drop.type, loadImage(drop.image ?? owner[drop.type]), drop.x, drop.y, 0);
  }
  for (const item of thrown) drawItem(item.type, item.img, item.x, item.y, item.spin);
}

function drawPrompt() {
  const player = controlled || balls[0];
  if (!running || !player || !player.canPickUp || player.holding) return;
  const drop = nearestDrop(player);
  if (!drop || Math.hypot(drop.x - player.x, drop.y - player.y) > PICKUP_RANGE) return;
  ctx.fillStyle = "black";
  ctx.font = "bold 22px 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.fillText("Press E", drop.x, drop.y + 34);
}

function drawWeaponShape(type, img, length = type === "sword" ? SWORD_LENGTH : BAT_LENGTH) {
  if (type === "gun") {
    if (isLoaded(img)) {
      const w = gunWidth(img);
      const h = w * (img.naturalHeight / img.naturalWidth);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = "black";
      ctx.fillRect(-20, -8, 46, 11);
      ctx.fillRect(-18, 0, 12, 20);
    }
  } else if (isLoaded(img)) {
    const h = length * (img.naturalHeight / img.naturalWidth);
    ctx.drawImage(img, 0, -h / 2, length, h);
  } else if (type === "sword") {
    ctx.fillStyle = "black";
    ctx.fillRect(0, -3, length * 0.2, 6);
    ctx.fillRect(length * 0.2, -14, 6, 28);
    ctx.fillRect(length * 0.2, -5, length * 0.8, 10);
  } else {
    ctx.fillStyle = "black";
    ctx.fillRect(0, -4, BAT_LENGTH * 0.4, 8);
    ctx.fillRect(BAT_LENGTH * 0.4, -8, BAT_LENGTH * 0.6, 16);
  }
}

function startBurst(shooter) {
  shooter.burst = 3;
  shooter.burstWait = 8;
  addShout("RAPID FIRE!", shooter);
}

const GUN_WIDTH = 64;
const GUN_WIDTHS = { "images/flintlock.png": 130 };
const gunWidth = (img) => GUN_WIDTHS[img?.getAttribute("src")] || GUN_WIDTH;

function gunPosition(ball) {
  const extra = ((gunWidth(ball.gunImg) - GUN_WIDTH) * ball.size) / 180;
  const reach = hitbox(ball).w + 26 + extra - ball.recoil;
  return { x: ball.x + Math.cos(ball.aim) * reach, y: ball.y + Math.sin(ball.aim) * reach };
}

function updateGuns() {
  for (const ball of balls) {
    if (!ball.gun || ball.health <= 0) continue;
    const other = nearestFoe(ball);
    const manual = playerAim(ball);
    updateReload(ball);
    if (!other && manual === null && !ball.burst && !ball.fanfire) continue;
    ball.aim = manual ?? (other ? Math.atan2(other.y - ball.y, other.x - ball.x) : ball.aim);
    ball.recoil *= 0.85;
    ball.fireWait--;

    if (isGrabbing(ball) || ball.thrownBounces > 0 || !canAct(ball)) continue;

    if (ball.reloading || isAiming(ball)) continue;
    startReload(ball);
    if (ball.ammo <= 0) {
      ball.burst = ball.fanfire = 0;
      continue;
    }

    if (ball.fanfire > 0) {
      if (--ball.burstWait > 0) continue;
      fanShot(ball);
      ball.fanfire--;
      ball.burstWait = FANFIRE_GAP;
      ball.hitTimer = 12;
    } else if (ball.burst > 0) {
      if (--ball.burstWait > 0) continue;
      shoot(ball, 0.07, ball.burstDamage);
      ball.burst--;
      ball.burstWait = 10;
      if (ball.burst === 0) ball.hitTimer = 12;
    } else if (manual !== null) {
      if (attacking(ball) && ball.fireWait <= 0) {
        ball.fireWait = 45;
        shoot(ball, 0.03, ball.bulletDamage);
      }
    } else if (other && --ball.reload <= 0) {
      ball.reload = Math.floor(random(90, 200));
      shoot(ball, 0.16, ball.bulletDamage);
    }
  }
}

function shoot(ball, spread, damage) {
  if (ball.ammo <= 0) return;
  ball.ammo--;
  ball.recoil = 14;
  const gun = gunPosition(ball);
  const angle = ball.aim + random(-spread, spread);
  bullets.push({
    owner: ball,
    damage,
    x: gun.x + Math.cos(angle) * 30,
    y: gun.y + Math.sin(angle) * 30,
    vx: Math.cos(angle) * 18,
    vy: Math.sin(angle) * 18,
  });
  sounds.shot(ball.shotSound);
  startReload(ball);
}

function updateBullets() {
  for (const bullet of bullets) {
    bullet.x += bullet.vx;
    bullet.y += bullet.vy;

    const target = balls.find((ball) => {
      if (ball.team === bullet.owner.team || ball.health <= 0) return false;
      const box = hitbox(ball);
      return Math.hypot((bullet.x - ball.x) / box.w, (bullet.y - ball.y) / box.h) <= 1;
    });
    if (target && target.parryTicks) {
      parry(target, bullet.owner);
      bullet.owner = target;
      bullet.vx *= -1;
      bullet.vy *= -1;
      continue;
    }
    if (target && target.blocking) {
      bullet.done = true;
      blockHit(target, bullet.owner, bullet.damage, "sharp");
      if (!running) return;
    } else if (target) {
      const damage = Math.round(bullet.damage * random(0.8, 1.3));
      target.vx += bullet.vx * 0.3;
      target.vy += bullet.vy * 0.3;
      target.flash = 10;
      shake = Math.max(shake, 9);
      bullet.done = true;
      hurt(target, damage, "sharp");
      effects.push({ type: "burst", x: bullet.x, y: bullet.y, age: 0, life: 10 });
      landHit(bullet.owner, target);
      checkWinner();
      if (!running) return;
    }
    if (bullet.x < 0 || bullet.x > ARENA || bullet.y < 0 || bullet.y > ARENA) bullet.done = true;
  }
  bullets = bullets.filter((bullet) => !bullet.done);
}

function drawGun(ball) {
  if (!ball.gun || ball.health === 0) return;
  const gun = gunPosition(ball);
  ctx.save();
  ctx.translate(gun.x, gun.y);
  ctx.rotate(ball.aim);
  if (Math.cos(ball.aim) < 0) ctx.scale(1, -1);
  ctx.scale(ball.size / 90, ball.size / 90);

  drawWeaponShape("gun", ball.gunImg);
  ctx.restore();
}

function drawBullets() {
  ctx.strokeStyle = "black";
  ctx.lineWidth = 6;
  for (const bullet of bullets) {
    ctx.beginPath();
    ctx.moveTo(bullet.x - bullet.vx, bullet.y - bullet.vy);
    ctx.lineTo(bullet.x, bullet.y);
    ctx.stroke();
  }
}

function startThrow(thrower, victim) {
  victim.burst = 0;
  const angle = (random(20, 70) + 90 * Math.floor(random(0, 4))) * (Math.PI / 180);
  victim.vx = Math.cos(angle) * 24;
  victim.vy = Math.sin(angle) * 24;
  victim.thrownBounces = 5;
  victim.hitTimer = 0;
  victim.pose = null;
  thrower.pose = "throw";
  thrower.hitTimer = 40;
  thrower.thrownBy = null;
  victim.thrownBy = thrower;
  freeze = 14;
  shake = 14;
  addShout("THROW!", thrower);
}

function updateThrown(victim) {
  victim.x += victim.vx;
  victim.y += victim.vy;
  victim.spin += 0.35;
  if (!bounceOffWalls(victim)) return;

  const damage = Math.round(random(2, 5));
  victim.health = Math.max(0, victim.health - damage);
  victim.thrownBounces--;
  victim.flash = 8;
  shake = 12;
  addNumber(damage, victim, true);
  landHit(victim.thrownBy, victim);
  effects.push({ type: "burst", x: victim.x, y: victim.y, age: 0, life: 14 });

  if (victim.thrownBounces === 0 || victim.health === 0) {
    victim.thrownBounces = 0;
    victim.spin = 0;
    victim.cooldown = HIT_COOLDOWN;
  }
  checkWinner();
}

function startGrab(holder, victim) {
  victim.burst = 0;
  grab = { holder, victim, timer: 0, hitsLeft: Math.floor(random(3, 7)) };
  holder.pose = victim.pose = null;
  victim.hitTimer = 0;
  freeze = 10;
  addShout("GRAB!", holder);
}

function updateGrab() {
  const { holder, victim } = grab;

  const side = holder.x < victim.x ? -1 : 1;
  const targetX = victim.x + side * hitbox(victim).w;
  holder.x += (targetX - holder.x) * 0.25;
  holder.y += (victim.y - holder.y) * 0.25;
  bounceOffWalls(holder);
  holder.pose = "grab";
  holder.hitTimer = 2;

  if (++grab.timer % 22 !== 0) return;

  if (victim.parryTicks) return parry(victim, holder);
  const damage = Math.round(holder.damage * random(0.4, 0.9) * (victim.blocking ? BLOCK_DAMAGE : 1));
  victim.health = Math.max(0, victim.health - damage);
  victim.flash = 8;
  shake = 9;
  addNumber(damage, victim, true);
  landHit(holder, victim);
  effects.push({ type: "burst", x: (holder.x + victim.x) / 2, y: victim.y, age: 0, life: 12 });
  grab.hitsLeft--;

  if (grab.hitsLeft === 0) {
    victim.vx = -side * holder.knockback * 1.4;
    victim.vy = random(-6, 6);
    holder.vx = side * 4;
    holder.vy = 0;
    holder.cooldown = victim.cooldown = HIT_COOLDOWN;
    grab = null;
  }
  checkWinner();
}

function checkWinner() {
  for (const ball of balls) {
    if (ball.health > 0 || ball.dead) continue;
    ball.dead = true;
    sounds.scream(ball);
    ball.thrownBounces = ball.spin = ball.burst = ball.swing = 0;
    if (grab && (grab.holder === ball || grab.victim === ball)) grab = null;
    endVolley(ball);
    for (const other of balls) {
      if (other.launched && other.launched.by === ball) endVolley(other);
    }
    dropWeapon(ball);
    onKill(ball);
  }

  const standing = [0, 1].filter((team) => balls.some((b) => b.team === team && b.health > 0));
  if (standing.length === 2) return;
  if (mode === "rounds" && standing[0] === 0) {
    if (!wavePending()) finishWave();
    return;
  }

  running = false;
  freeze = 0;
  grab = null;
  bullets = [];
  footballs = [];
  clearMoves();
  for (const ball of balls) ball.thrownBounces = ball.spin = 0;
  shake = 24;
  if (mode === "online") return onlineResult(standing[0]);
  if (standing[0] === 0) sounds.win();
  else sounds.lose();
  onFightEnd(standing[0]);
}

function drawHealthBar(ball) {
  const width = 104;
  const left = Math.max(0, Math.min(ARENA - width, ball.x - width / 2));
  const lift = grab && grab.victim === ball ? 36 : 0;
  const top = Math.max(56, ball.y - hitbox(ball).h - 16 - lift);
  const blocks = Math.ceil((ball.health / ball.maxHealth) * 10);

  ctx.fillStyle = "black";
  ctx.font = `${ball.isYou ? "bold 18px" : "16px"} 'Times New Roman', serif`;
  ctx.textAlign = "center";
  ctx.fillText(displayName(ball), left + width / 2, top - 22);
  ctx.font = "14px 'Times New Roman', serif";
  ctx.fillText(`Lv ${ball.level} \u00B7 ${ball.health} HP`, left + width / 2, top - 6);

  ctx.fillStyle = "#1ca51c";
  for (let i = 0; i < blocks; i++) ctx.fillRect(left + 3 + i * 10, top + 3, 8, 6);

  ctx.lineWidth = 1;
  ctx.strokeStyle = "black";
  ctx.strokeRect(left + 0.5, top + 0.5, width - 1, 11);
  drawDashes(ball, left + width + 6, top);
  drawStatus(ball, left, top, width);
}

function draw() {
  ctx.clearRect(0, 0, view, view);

  ctx.save();
  ctx.translate(random(-shake, shake) / 2, random(-shake, shake) / 2);
  ctx.translate(view / 2, view / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  ctx.strokeStyle = "#ddd";
  ctx.lineWidth = 2;
  for (let line = 200; line < ARENA; line += 200) {
    ctx.strokeRect(line, 0, 0, ARENA);
    ctx.strokeRect(0, line, ARENA, 0);
  }
  drawBlood();
  drawBossGround();
  ctx.strokeStyle = "black";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, ARENA, ARENA);

  for (const ball of balls) drawFighter(ball);
  incoming.forEach(drawFighter);
  drawLassos();
  drawLoose();
  for (const ball of balls) drawShield(ball);
  for (const ball of balls) drawGun(ball);
  for (const ball of balls) drawBat(ball);
  drawBullets();
  drawFootballs();
  drawFlyingBlood();
  drawBossHazards();
  drawEffects("burst");
  for (const ball of balls) if (ball.health > 0 && !ball.isBoss) drawHealthBar(ball);
  drawMarks();
  drawEffects("tracer");
  drawEffects("number");
  drawPrompt();
  ctx.restore();
  drawBossScreen();
  drawVolleyCounter();
  drawTutorial();
}

const TUTORIALS = { 1: "Use WASD to dash", 2: "Hold Space to block. Tap it just before a hit to parry." };

function drawTutorial() {
  if (mode !== "rounds" || !running || resting || tutorialDone || !TUTORIALS[round]) return;
  ctx.fillStyle = "black";
  ctx.font = "bold 28px 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.fillText(TUTORIALS[round], view / 2, balls.some((ball) => ball.volley > 0) ? 74 : 40);
}

function drawVolleyCounter() {
  const puncher = balls.find((ball) => ball.volley > 0);
  if (!puncher) return;
  ctx.fillStyle = "black";
  ctx.font = "bold 30px 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.fillText(`${displayName(puncher)} volley: ${puncher.volley}`, view / 2, bossFight ? 90 : 36);
}

function drawFighter(ball) {
  let img = ball.img;
  if (ball.cleave && ball.swing > 0 && isLoaded(ball.cleaveImg)) {
    img = ball.cleaveImg;
  } else if (ball.burst > 0 && isLoaded(ball.hitImg)) {
    img = ball.hitImg;
  } else if (ball.hitTimer > 0) {
    const special = ball.pose === "throw" ? ball.throwImg : ball.pose === "grab" ? ball.grabImg : null;
    if (isLoaded(special)) img = special;
    else if (isLoaded(ball.hitImg)) img = ball.hitImg;
  }

  ctx.save();
  ctx.translate(ball.x, ball.y);
  if (isGrabbing(ball)) ctx.translate(random(-3, 3), random(-3, 3));
  ctx.rotate(ball.spin);
  if (ball.flash % 6 > 2) ctx.globalAlpha = 0.25;
  if (ball.health === 0) ctx.rotate((-ball.facing * Math.PI) / 2);

  if (isLoaded(img)) {
    const drawnFacing = ball.facesRight === false ? -1 : 1;
    ctx.scale(ball.facing * drawnFacing, 1);
    const h = ball.size * 2;
    const w = h * (img.naturalWidth / img.naturalHeight);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, ball.size, 0, Math.PI * 2);
    ctx.fillStyle = ball.color;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "black";
    ctx.stroke();
  }
  ctx.restore();
}

function drawEffects(type) {
  for (const effect of effects) {
    if (effect.type !== type) continue;
    ctx.save();
    ctx.translate(effect.x, effect.y);

    if (type === "tracer") {
      ctx.globalAlpha = 1 - effect.age / effect.life;
      ctx.strokeStyle = "black";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(effect.toX - effect.x, effect.toY - effect.y);
      ctx.stroke();
    } else if (type === "burst") {
      const radius = 25 + effect.age * 4;
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const r = i % 2 ? radius * 0.45 : radius;
        const angle = (i / 20) * Math.PI * 2;
        ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      ctx.closePath();
      ctx.globalAlpha = 1 - effect.age / effect.life;
      ctx.fillStyle = "white";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "black";
      ctx.stroke();
    } else {
      ctx.globalAlpha = Math.min(1, (effect.life - effect.age) / 20);
      ctx.font = `bold ${effect.big ? 34 : 20}px 'Times New Roman', serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "white";
      ctx.strokeText(effect.text, 0, -effect.age);
      ctx.fillStyle = effect.big ? "#d00000" : "black";
      ctx.fillText(effect.text, 0, -effect.age);
    }
    ctx.restore();
  }
}

function updateEffects() {
  shake = shake > 0.5 ? shake * 0.85 : 0;
  for (const ball of balls) {
    if (ball.flash > 0) ball.flash--;
    if (ball.dead) ball.deadTicks++;
  }
  if (mode === "rounds") balls = balls.filter((ball) => ball.team === 0 || ball.deadTicks < 90);
  for (const effect of effects) effect.age++;
  effects = effects.filter((effect) => effect.age < effect.life);
}

let lastTime = 0;
let waiting = 0;

function tick() {
  updateEffects();
  updateBlood();
  updateCamera();
  if (running && !isGuest()) update();
  netTick();
}

function loop(time) {
  waiting += Math.min(time - lastTime, 100);
  lastTime = time;

  while (waiting >= TICK_MS) {
    tick();
    waiting -= TICK_MS;
  }

  draw();
  updateStats();
  requestAnimationFrame(loop);
}

followBox.addEventListener("change", () => {
  resizeView();
  updateCamera(true);
});
