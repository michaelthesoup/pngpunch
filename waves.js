const ROUND_ARENA = 1100;
const BREAK_TICKS = 600;
const ENTRY_SPEED = 7;
const ENTRY_MARGIN = 100;
const MAX_DROPS_LEFT = 8;

let incoming = [];
let breakTimer = 0;

const wavePending = () => breakTimer > 0 || incoming.length > 0;

function clearWaves() {
  incoming = [];
  breakTimer = 0;
}

function sendWave() {
  if (!lineup || lineup.round !== round) lineup = { round, names: enemiesForRound(round) };
  balls = balls.filter((ball) => ball.health > 0);
  drops = drops.slice(-MAX_DROPS_LEFT);

  incoming = lineup.names.map((name, i) => {
    const side = i % 2 ? -1 : 1;
    const x = side > 0 ? ARENA + 80 : -80;
    const ball = createBall(enemyFighter(name), x, (ARENA * (i + 1)) / (lineup.names.length + 1), 1);
    ball.facing = -side;
    ball.vx = -side * ENTRY_SPEED;
    ball.vy = 0;
    ball.delay = i * 25;
    return ball;
  });

  message.textContent = `Round ${round}: fight!`;
  sounds.start();
  refresh();
}

function finishWave() {
  progress.best = Math.max(progress.best, round);
  round++;
  breakTimer = BREAK_TICKS;
  bullets = [];
  footballs = [];
  grab = null;
  balls.forEach(endVolley);
  sounds.win();
  save();
  refresh();
}

function updateWaves() {
  if (breakTimer > 0) {
    const player = balls[0];
    player.health = Math.min(player.maxHealth, player.health + Math.ceil(player.maxHealth / 150));
    player.lastHealth = player.health;
    player.armor = player.maxArmor;
    clearStatus(player);
    message.textContent = `Round ${round - 1} cleared! Next wave in ${Math.ceil(breakTimer / 60)}...`;
    if (--breakTimer === 0) sendWave();
    return;
  }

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
