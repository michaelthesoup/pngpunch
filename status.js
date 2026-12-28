const BLEED_TICKS = 360;
const BLEED_DAMAGE = 1;
const BLUDGEON_TICKS = 240;
const BLUDGEON_SLOW = 0.12;
const MAX_STACKS = 3;

const slowFactor = (ball) => 1 - ball.bludgeoned * BLUDGEON_SLOW;

function hurt(target, damage, kind, blocked) {
  const absorbed = kind === "sharp" ? Math.min(target.armor, damage) : 0;
  target.armor -= absorbed;
  const taken = damage - absorbed;
  target.health = Math.max(0, target.health - taken);

  if (absorbed) {
    effects.push({ type: "number", text: `-${absorbed} armor`, x: target.x, y: target.y - 45, age: 0, life: 45, big: false });
  }
  if (!taken) return;
  addNumber(taken, target, !blocked);

  if (blocked || !kind) return;
  if (kind === "sharp") {
    target.bleeding = Math.min(MAX_STACKS, target.bleeding + 1);
    target.bleedTime = BLEED_TICKS;
  } else {
    target.bludgeoned = Math.min(MAX_STACKS, target.bludgeoned + 1);
    target.bludgeonTime = BLUDGEON_TICKS;
  }
}

function clearStatus(ball) {
  ball.bleeding = ball.bleedTime = ball.bludgeoned = ball.bludgeonTime = 0;
}

function updateStatus() {
  let died = false;
  for (const ball of balls) {
    if (ball.health <= 0) continue;
    if (ball.bludgeonTime > 0 && --ball.bludgeonTime === 0) ball.bludgeoned = 0;
    if (ball.bleedTime <= 0) continue;

    ball.bleedTime--;
    if (ball.bleedTime % 60 === 0) {
      const lost = Math.min(ball.health, ball.bleeding * BLEED_DAMAGE);
      ball.health -= lost;
      ball.lastHealth -= lost;
      died = died || ball.health === 0;
    }
    if (ball.bleedTime === 0) ball.bleeding = 0;
  }
  if (died) checkWinner();
}

function statusText(ball) {
  const parts = [];
  if (ball.bleeding) parts.push(`Bleeding ${ball.bleeding}x`);
  if (ball.bludgeoned) parts.push(`Bludgeoned ${ball.bludgeoned}x`);
  return parts.join(" / ");
}

function drawStatus(ball, left, top, width) {
  if (ball.maxArmor) {
    ctx.fillStyle = "#777";
    ctx.fillRect(left, top + 13, (width * ball.armor) / ball.maxArmor, 5);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "black";
    ctx.strokeRect(left + 0.5, top + 13.5, width - 1, 5);
  }
  const text = statusText(ball);
  if (!text) return;
  ctx.fillStyle = "#8a0000";
  ctx.font = "14px 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.fillText(text, left + width / 2, top - 40);
}
