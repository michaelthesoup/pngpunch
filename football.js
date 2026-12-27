const FOOTBALL_RADIUS = 18;
const FOOTBALL_SPEED = 15;
const FOOTBALL_LIFE = 420;
const FOOTBALL_MAX = 3;

let footballs = [];

function kickFootball(ball, angle) {
  const reach = hitbox(ball).w + FOOTBALL_RADIUS;
  footballs.push({
    owner: ball,
    team: ball.team,
    damage: ball.ballDamage,
    img: loadImage(ball.football),
    x: ball.x + Math.cos(angle) * reach,
    y: ball.y + Math.sin(angle) * reach,
    vx: Math.cos(angle) * FOOTBALL_SPEED,
    vy: Math.sin(angle) * FOOTBALL_SPEED,
    spin: 0,
    age: 0,
    waits: new Map(),
  });
  ball.hitTimer = HIT_POSE_TICKS;
  sounds.shot(ball.kickSound);
}

function updateKickers() {
  for (const ball of balls) {
    if (!ball.football || ball.health <= 0) continue;
    const foe = nearestFoe(ball);
    if (!foe || !canAct(ball) || isGrabbing(ball) || ball.thrownBounces || ball.launched) continue;
    ball.kickWait--;
    const manual = playerAim(ball);
    const wantsToKick = manual === null || clicked;
    const active = footballs.filter((item) => item.owner === ball).length;
    if (ball.kickWait > 0 || !wantsToKick || active >= FOOTBALL_MAX) continue;

    const angle = manual ?? Math.atan2(foe.y - ball.y, foe.x - ball.x) + random(-0.3, 0.3);
    ball.kickWait = manual === null ? Math.floor(random(60, 110)) : 50;
    kickFootball(ball, angle);
  }
}

function bounceFootball(item) {
  const low = FOOTBALL_RADIUS, high = ARENA - FOOTBALL_RADIUS;
  if (item.x < low) { item.x = low; item.vx = Math.abs(item.vx); }
  if (item.x > high) { item.x = high; item.vx = -Math.abs(item.vx); }
  if (item.y < low) { item.y = low; item.vy = Math.abs(item.vy); }
  if (item.y > high) { item.y = high; item.vy = -Math.abs(item.vy); }
}

function updateFootballs() {
  updateKickers();
  for (const item of footballs) {
    item.x += item.vx;
    item.y += item.vy;
    item.spin += 0.25;
    item.age++;
    bounceFootball(item);

    const target = balls.find((ball) => {
      if (ball.team === item.team || ball.health <= 0 || item.waits.get(ball) > item.age) return false;
      const box = hitbox(ball);
      return Math.hypot((item.x - ball.x) / (box.w + FOOTBALL_RADIUS), (item.y - ball.y) / (box.h + FOOTBALL_RADIUS)) <= 1;
    });
    if (target) hitWithFootball(item, target);
    if (!running) return;
  }
  footballs = footballs.filter((item) => item.age < FOOTBALL_LIFE);
}

function hitWithFootball(item, target) {
  const dx = target.x - item.x;
  const dy = target.y - item.y;
  const distance = Math.hypot(dx, dy) || 1;
  item.waits.set(target, item.age + 30);
  item.vx = (-dx / distance) * FOOTBALL_SPEED;
  item.vy = (-dy / distance) * FOOTBALL_SPEED;

  if (target.parryTicks) {
    parry(target, item.owner);
    item.owner = target;
    item.team = target.team;
    return;
  }
  if (target.blocking) return blockHit(target, item.owner, item.damage);

  const damage = Math.round(item.damage * random(0.8, 1.2));
  target.health = Math.max(0, target.health - damage);
  target.vx += (dx / distance) * item.owner.knockback;
  target.vy += (dy / distance) * item.owner.knockback;
  target.flash = 10;
  shake = Math.max(shake, 9);
  addNumber(damage, target, true);
  effects.push({ type: "burst", x: item.x, y: item.y, age: 0, life: 10 });
  landHit(item.owner, target);
  checkWinner();
}

function drawFootballs() {
  for (const item of footballs) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.spin);
    if (isLoaded(item.img)) {
      const size = FOOTBALL_RADIUS * 2;
      const height = size * (item.img.naturalHeight / item.img.naturalWidth);
      ctx.drawImage(item.img, -size / 2, -height / 2, size, height);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, FOOTBALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = "white";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "black";
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        ctx.lineTo(Math.cos(angle) * 7, Math.sin(angle) * 7);
      }
      ctx.fillStyle = "black";
      ctx.fill();
    }
    ctx.restore();
  }
}
