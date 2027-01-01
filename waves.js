const ROUND_ARENA = 1100;
const BREAK_TICKS = 600;
const ENTRY_SPEED = 7;
const ENTRY_MARGIN = 100;
const MAX_DROPS_LEFT = 8;
const BREAK_HEAL = 0.25;

let incoming = [];
let breakTimer = 0;
let resting = false;
let healTicks = 0;
let tutorialDone = false;

const wavePending = () => resting || incoming.length > 0;

function clearWaves() {
  incoming = [];
  breakTimer = healTicks = 0;
  resting = false;
  clearBoss();
}

function sendWave() {
  clearWaves();
  tutorialDone = false;
  clearMoves();
  refillGun(balls[0]);
  const boss = isBossRound(round);
  if (!lineup || lineup.round !== round) lineup = { round, names: enemiesForRound(round) };
  balls = balls.filter((ball) => ball.health > 0);
  drops = drops.slice(-MAX_DROPS_LEFT);

  incoming = boss ? [createBoss()] : lineup.names.map((name, i) => {
    const side = i % 2 ? -1 : 1;
    const x = side > 0 ? ARENA + 80 : -80;
    const ball = createBall(enemyFighter(name), x, (ARENA * (i + 1)) / (lineup.names.length + 1), 1);
    ball.facing = -side;
    ball.vx = -side * ENTRY_SPEED;
    ball.vy = 0;
    ball.delay = i * 25;
    return ball;
  });

  message.textContent = boss ? `Round ${round}: boss round!` : `Round ${round}: fight!`;
  progress.best = Math.max(progress.best, round);
  save();
  submitRound();
  sounds.start();
  refresh();
}

function rememberHealth() {
  progress.health = balls[0].health / balls[0].maxHealth;
  save();
}

function finishWave() {
  round++;
  resting = true;
  healTicks = BREAK_TICKS;
  breakTimer = autoBox.checked ? BREAK_TICKS : 0;
  bullets = [];
  footballs = [];
  clearMoves();
  clearBoss();
  refillGun(balls[0]);
  grab = null;
  balls.forEach(endVolley);
  sounds.win();
  rememberHealth();
  refresh();
}

function healAmount(player) {
  const total = player.maxHealth * BREAK_HEAL;
  const done = BREAK_TICKS - healTicks;
  return Math.round((total * (done + 1)) / BREAK_TICKS) - Math.round((total * done) / BREAK_TICKS);
}

function rest() {
  const player = balls[0];
  player.armor = player.maxArmor;
  clearStatus(player);

  if (healTicks > 0) {
    const health = Math.min(player.maxHealth, player.health + healAmount(player));
    healTicks--;
    if (health !== player.health) {
      player.health = player.lastHealth = health;
      rememberHealth();
    }
  }

  const cleared = `Round ${round - 1} cleared!`;
  message.textContent = breakTimer
    ? `${cleared} Next wave in ${Math.ceil(breakTimer / 60)}...`
    : `${cleared} Press Start round ${round} when you're ready.`;
  if (breakTimer && --breakTimer === 0) sendWave();
}

function swapPlayer() {
  const old = balls[0];
  const player = createBall(levelledFighter(progress.selected), old.x, old.y, 0);
  player.isYou = true;
  player.vx = old.vx;
  player.vy = old.vy;
  player.health = player.lastHealth = Math.max(1, Math.round((player.maxHealth * old.health) / old.maxHealth));
  balls[0] = controlled = player;
  rememberHealth();
}

function updateWaves() {
  if (resting) return rest();

  for (const ball of incoming) {
    if (ball.delay > 0) {
      ball.delay--;
      continue;
    }
    ball.x += ball.vx;
    if (ball.x >= ENTRY_MARGIN && ball.x <= ARENA - ENTRY_MARGIN) {
      ball.arrived = true;
      ball.vy = random(-ball.speed, ball.speed);
      balls.push(ball);
    }
  }
  incoming = incoming.filter((ball) => !ball.arrived);
}
