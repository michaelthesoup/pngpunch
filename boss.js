const BOSS_EVERY = 10;
const BOSS_INTRO_TICKS = 180;
const BOSS_ENTRY_SPEED = 4;
const BOSS_RAGE_SPEED = 1.3;
const BOSS_LOOP_BOOST = 0.5;
const FALLING_SWORD_LENGTH = 240;
const SWORD_STAGGER = 8;

const BOSSES = [
  { fighter: "Cowboy", title: "THE COWBOY", coins: 300, damage: 0.8, stats: { health: 350, size: 115 } },
  { fighter: "Knight", title: "THE KNIGHT", coins: 500, damage: 0.8, stats: { health: 500, armor: 150, size: 125, speed: 3.5, cleaveChance: 0.5 } },
  { fighter: "Gorilla", title: "THE GORILLA", coins: 1000, damage: 0.65, stats: { health: 1200, dexterity: 10, size: 175, speed: 4 } },
];

const isBossRound = (n) => n % BOSS_EVERY === 0;
const bossFor = (n) => BOSSES[(n / BOSS_EVERY - 1) % BOSSES.length];

let bossFight = null;

function clearBoss() {
  bossFight = null;
}

function createBoss() {
  const info = bossFor(round);
  const boost = 1 + Math.floor((round / BOSS_EVERY - 1) / BOSSES.length) * BOSS_LOOP_BOOST;
  const fighter = { ...fighterNamed(info.fighter), ...info.stats, isBoss: true, coins: info.coins };
  fighter.health = Math.round(fighter.health * boost);
  for (const key of ["damage", "bulletDamage", "burstDamage", "swordDamage"]) {
    if (fighter[key]) fighter[key] = fighter[key] * info.damage * boost;
  }

  const ball = createBall(fighter, ARENA + 100, ARENA / 2, 1);
  ball.facing = -1;
  ball.vx = -BOSS_ENTRY_SPEED;
  ball.vy = 0;
  ball.delay = BOSS_INTRO_TICKS - 60;
  if (ball.gun) ball.reserve = 999;

  bossFight = {
    ball, info, boost,
    intro: BOSS_INTRO_TICKS,
    entered: false,
    raged: false,
    horseWait: 240,
    fallWait: 200,
    chargeWait: 300,
    chargeAim: null,
    slamWait: 260,
    slam: 0,
    horses: [],
    falling: [],
    weeds: info.fighter === "Cowboy" ? Array.from({ length: 6 }, makeWeed) : [],
  };
  sounds.shot("sound/boss.mp3");
  return ball;
}

function makeWeed() {
  return { x: random(0, ARENA), y: random(100, ARENA - 60), vx: random(2, 5), lift: 0, rise: random(3, 7), spin: 0, size: random(22, 40) };
}

function updateWeeds() {
  for (const weed of bossFight.weeds) {
    weed.x += weed.vx;
    weed.spin += weed.vx / weed.size;
    weed.rise -= 0.35;
    weed.lift += weed.rise;
    if (weed.lift <= 0) {
      weed.lift = 0;
      weed.rise = random(3, 7);
    }
    if (weed.x > ARENA + 60) Object.assign(weed, makeWeed(), { x: -60 });
  }
}

function hazardHit(target, damage, fromX, fromY, knock, kind) {
  const boss = bossFight.ball;
  if (!running || target.health <= 0) return;

  if (target.parryTicks) {
    sounds.parry(target, boss);
    onParry();
    return;
  }

  let dealt = damage * bossFight.boost;
  if (target.blocking) {
    dealt *= 0.3;
    sounds.block(target, boss);
  } else {
    sounds.hit(boss, target);
  }

  const angle = Math.atan2(target.y - fromY, target.x - fromX);
  target.vx = Math.cos(angle) * knock;
  target.vy = Math.sin(angle) * knock;
  target.flash = 12;
  shake = Math.max(shake, 14);
  hurt(target, Math.round(dealt), kind);
  checkWinner();
}

function updateHorses(player) {
  if (--bossFight.horseWait <= 0) {
    bossFight.horseWait = bossFight.raged ? 220 : 330;
    const side = Math.random() < 0.5 ? 1 : -1;
    const lanes = [player.y];
    if (bossFight.raged) lanes.push(random(100, ARENA - 100));
    for (const y of lanes) {
      bossFight.horses.push({ x: side > 0 ? -140 : ARENA + 140, y, vx: 17 * side, warn: 60, struck: false, age: 0 });
    }
  }

  for (const horse of bossFight.horses) {
    if (horse.warn > 0) {
      if (--horse.warn === 0) sounds.shot("sound/horse.mp3");
      continue;
    }
    horse.x += horse.vx;
    horse.age++;
    if (!horse.struck && Math.abs(horse.x - player.x) < 90 && Math.abs(horse.y - player.y) < 70) {
      horse.struck = true;
      hazardHit(player, 10, player.x - Math.sign(horse.vx) * 50, horse.y, 24, "blunt");
      if (!bossFight) return;
    }
  }
  bossFight.horses = bossFight.horses.filter((horse) => horse.x > -200 && horse.x < ARENA + 200);
}

function dropFrom(type, x, y, delay = 0) {
  const clamp = (value) => Math.max(60, Math.min(ARENA - 60, value));
  bossFight.falling.push({ type, x: clamp(x), y: clamp(y), ticks: 70 + delay, stuck: 40 });
}

function updateFalling(player) {
  for (const item of bossFight.falling) {
    if (item.ticks > 0) {
      if (--item.ticks > 0) continue;
      if (item.type === "sword") sounds.shot("sound/sword_drop.mp3");
      shake = Math.max(shake, 8);
      if (Math.hypot(player.x - item.x, player.y - item.y) < 80) {
        hazardHit(player, item.type === "sword" ? 14 : 18, item.x, item.y - 10, 14, item.type === "sword" ? "sharp" : "blunt");
        if (!bossFight) return;
      }
    } else {
      item.stuck--;
    }
  }
  bossFight.falling = bossFight.falling.filter((item) => item.ticks > 0 || item.stuck > 0);
}

function rainDown(type, player) {
  dropFrom(type, player.x, player.y);
  for (let i = 0; i < (bossFight.raged ? 5 : 3); i++) dropFrom(type, random(0, ARENA), random(0, ARENA), (i + 1) * SWORD_STAGGER);
}

function updateCharge(boss, player) {
  if (bossFight.chargeAim) {
    boss.vx = boss.vy = 0;
    if (--bossFight.chargeAim.ticks > 0) return;
    const { angle } = bossFight.chargeAim;
    boss.vx = Math.cos(angle) * 20;
    boss.vy = Math.sin(angle) * 20;
    boss.dashing = 30;
    bossFight.chargeAim = null;
  } else if (--bossFight.chargeWait <= 0 && canAct(boss)) {
    bossFight.chargeWait = bossFight.raged ? 240 : 380;
    bossFight.chargeAim = { ticks: 45, angle: Math.atan2(player.y - boss.y, player.x - boss.x) };
    addShout("CHARGE!", boss);
  }
}

const slamRadius = () => (bossFight.raged ? 340 : 280);

function updateSlam(boss, player) {
  if (bossFight.slam > 0) {
    boss.vx = boss.vy = 0;
    if (--bossFight.slam > 0) return;
    sounds.shot("sound/slam.mp3");
    shake = 40;
    freeze = 8;
    effects.push({ type: "burst", x: boss.x, y: boss.y + boss.size / 2, age: 0, life: 24 });
    if (Math.hypot(player.x - boss.x, player.y - boss.y) < slamRadius()) hazardHit(player, 24, boss.x, boss.y, 30, "blunt");
  } else if (--bossFight.slamWait <= 0 && canAct(boss)) {
    bossFight.slamWait = bossFight.raged ? 240 : 360;
    bossFight.slam = 70;
    addShout("SLAM!", boss);
  }
}

function enrage(boss) {
  bossFight.raged = true;
  boss.speed *= BOSS_RAGE_SPEED;
  if (boss.maxArmor) boss.armor = boss.maxArmor;
  shake = 30;
  addShout("ENRAGED!", boss);
}

function updateBoss() {
  if (!bossFight || resting) return;
  if (bossFight.intro > 0) bossFight.intro--;
  updateWeeds();

  const boss = bossFight.ball;
  const player = balls[0];
  if (!balls.includes(boss) || boss.health <= 0 || player.health <= 0) return;

  if (!bossFight.entered) {
    bossFight.entered = true;
    shake = 30;
    addShout("!", boss);
  }
  if (!bossFight.raged && boss.health <= boss.maxHealth / 2) enrage(boss);

  const kind = bossFight.info.fighter;
  if (kind === "Cowboy") {
    updateHorses(player);
  } else if (kind === "Knight") {
    updateCharge(boss, player);
    if (--bossFight.fallWait <= 0) {
      bossFight.fallWait = bossFight.raged ? 140 : 220;
      rainDown("sword", player);
    }
  } else {
    updateSlam(boss, player);
    if (bossFight?.raged && --bossFight.fallWait <= 0) {
      bossFight.fallWait = 150;
      rainDown("rock", player);
    }
  }
  if (bossFight) updateFalling(player);
}

function drawBossGround() {
  if (!bossFight) return;
  const { weeds, horses, falling, slam, chargeAim, ball } = bossFight;

  ctx.strokeStyle = "#8a6a3b";
  ctx.lineWidth = 2;
  for (const weed of weeds) {
    ctx.save();
    ctx.translate(weed.x, weed.y - weed.lift);
    ctx.rotate(weed.spin);
    const image = loadImage("images/tumbleweed.png");
    if (isLoaded(image)) {
      const height = (weed.size * 2 * image.naturalHeight) / image.naturalWidth;
      ctx.drawImage(image, -weed.size, -height / 2, weed.size * 2, height);
      ctx.restore();
      continue;
    }
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.ellipse(weed.size * 0.12, 0, weed.size * 0.9, weed.size * 0.5, i, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.fillStyle = "rgba(192, 0, 0, 0.14)";
  ctx.strokeStyle = "#c00000";
  ctx.lineWidth = 3;
  for (const horse of horses) {
    if (horse.warn <= 0) continue;
    ctx.fillRect(0, horse.y - 60, ARENA, 120);
  }
  for (const item of falling) {
    if (item.ticks <= 0) continue;
    ctx.beginPath();
    ctx.arc(item.x, item.y, 80, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (slam > 0) {
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, slamRadius(), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (chargeAim) {
    ctx.lineWidth = 40;
    ctx.strokeStyle = "rgba(192, 0, 0, 0.2)";
    ctx.beginPath();
    ctx.moveTo(ball.x, ball.y);
    ctx.lineTo(ball.x + Math.cos(chargeAim.angle) * ARENA, ball.y + Math.sin(chargeAim.angle) * ARENA);
    ctx.stroke();
  }
}

function drawHorse(horse) {
  const image = loadImage("images/horse.png");
  const step = Math.sin(horse.age * 0.7) * 14;
  ctx.save();
  ctx.translate(horse.x, horse.y - Math.abs(step) * 0.5);
  ctx.scale(Math.sign(horse.vx), 1);
  if (isLoaded(image)) {
    const height = 140;
    const width = (height * image.naturalWidth) / image.naturalHeight;
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
  } else {
    ctx.fillStyle = ctx.strokeStyle = "#4a2f17";
    ctx.lineWidth = 10;
    ctx.beginPath();
    for (const [hip, swing] of [[-45, step], [-25, -step], [25, step], [45, -step]]) {
      ctx.moveTo(hip, 10);
      ctx.lineTo(hip + swing, 60);
    }
    ctx.moveTo(45, -10);
    ctx.lineTo(75, -55);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, 60, 30, 0, 0, Math.PI * 2);
    ctx.ellipse(85, -57, 24, 13, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBossHazards() {
  if (!bossFight) return;
  for (const horse of bossFight.horses) if (horse.warn <= 0) drawHorse(horse);

  for (const item of bossFight.falling) {
    const y = item.y - item.ticks * 14;
    if (item.type === "sword") {
      ctx.save();
      ctx.translate(item.x, y - FALLING_SWORD_LENGTH + 12);
      ctx.rotate(Math.PI / 2);
      drawWeaponShape("sword", loadImage("images/sword.png"), FALLING_SWORD_LENGTH);
      ctx.restore();
    } else {
      ctx.fillStyle = "#666";
      ctx.strokeStyle = "black";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(item.x, y - 20, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}

function drawBossScreen() {
  if (!bossFight || resting) return;
  const { ball, info, intro } = bossFight;
  ctx.fillStyle = "black";
  ctx.textAlign = "center";

  if (intro > 0) {
    ctx.font = "bold 72px 'Times New Roman', serif";
    ctx.fillText("BOSS ROUND", view / 2, view * 0.2);
    ctx.font = "bold 34px 'Times New Roman', serif";
    ctx.fillText(info.title, view / 2, view * 0.2 + 44);
  }

  const width = view * 0.7;
  const left = (view - width) / 2;
  ctx.font = "bold 20px 'Times New Roman', serif";
  ctx.fillText(info.title, view / 2, 24);
  ctx.strokeStyle = "black";
  ctx.lineWidth = 2;
  ctx.fillStyle = "white";
  ctx.fillRect(left, 30, width, 14);
  ctx.fillStyle = "#b00000";
  ctx.fillRect(left, 30, width * Math.max(0, ball.health / ball.maxHealth), 14);
  ctx.strokeRect(left, 30, width, 14);
  if (ball.maxArmor) {
    ctx.fillStyle = "#777";
    ctx.fillRect(left, 44, width * (ball.armor / ball.maxArmor), 6);
    ctx.strokeRect(left, 44, width, 6);
  }
}
