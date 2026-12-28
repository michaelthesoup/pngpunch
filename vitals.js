const vitalsCanvas = document.getElementById("vitals");
const vitalsCtx = vitalsCanvas.getContext("2d");
const VITALS_W = 204;
const VITALS_H = 186;
const trace = new Array(VITALS_W).fill(0);
let beatPhase = 0;
let beatTime = performance.now();

vitalsCanvas.width = VITALS_W * (window.devicePixelRatio || 1);
vitalsCanvas.height = VITALS_H * (window.devicePixelRatio || 1);
vitalsCtx.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);

function heartRate(ball) {
  if (ball.health <= 0) return 0;
  const hurtShare = 1 - ball.health / ball.maxHealth;
  return Math.round(68 + hurtShare * 80 + ball.bleeding * 12 + (ball.dashing ? 20 : 0));
}

function beatShape(phase) {
  if (phase < 0.08) return 0.15;
  if (phase < 0.12) return -0.25;
  if (phase < 0.17) return 1;
  if (phase < 0.22) return -0.45;
  if (phase > 0.4 && phase < 0.52) return 0.28;
  return 0;
}

function advanceTrace(bpm) {
  const now = performance.now();
  const steps = Math.min(30, Math.floor((now - beatTime) / 16));
  if (!steps) return;
  beatTime = now;
  for (let i = 0; i < steps; i++) {
    beatPhase = (beatPhase + bpm / 3600) % 1;
    trace.push(bpm ? beatShape(beatPhase) : 0);
    trace.shift();
  }
}

function vitalsText(text, x, y, align = "left", color = "black") {
  vitalsCtx.fillStyle = color;
  vitalsCtx.textAlign = align;
  vitalsCtx.fillText(text, x, y);
}

function vitalsBar(y, height, share, color) {
  vitalsCtx.fillStyle = color;
  vitalsCtx.fillRect(1, y, (VITALS_W - 2) * Math.max(0, Math.min(1, share)), height);
  vitalsCtx.strokeStyle = "black";
  vitalsCtx.strokeRect(0.5, y - 0.5, VITALS_W - 1, height + 1);
}

function drawVitals(ball) {
  const bpm = heartRate(ball);
  advanceTrace(bpm);

  const c = vitalsCtx;
  c.clearRect(0, 0, VITALS_W, VITALS_H);
  c.lineWidth = 1;
  c.font = "13px 'Times New Roman', serif";

  c.strokeStyle = "#ddd";
  for (let x = 0.5; x < VITALS_W; x += 17) c.strokeRect(x, 0.5, 0, 40);
  c.strokeStyle = "black";
  c.strokeRect(0.5, 0.5, VITALS_W - 1, 40);
  c.strokeStyle = ball.health / ball.maxHealth < DRIP_BELOW ? "#8a0000" : "black";
  c.beginPath();
  trace.forEach((value, x) => c[x ? "lineTo" : "moveTo"](x, 24 - value * 17));
  c.stroke();

  const share = ball.health / ball.maxHealth;
  const condition = ball.health <= 0 ? "Dead" : share < DRIP_BELOW ? "Critical" : share < 0.7 ? "Hurt" : "Healthy";
  vitalsText(condition, 0, 54);
  vitalsText(bpm ? `${bpm} bpm` : "No pulse", VITALS_W, 54, "right");

  const coming = ball.bleeding
    ? Math.min(ball.health, ball.bleeding * BLEED_DAMAGE * Math.ceil(ball.bleedTime / 60))
    : 0;
  vitalsText(`Health ${ball.health} / ${ball.maxHealth}`, 0, 70);
  if (coming) vitalsText(`-${coming} bleeding`, VITALS_W, 70, "right", "#8a0000");
  vitalsBar(74, 12, share, "#1ca51c");
  if (coming) {
    const width = (VITALS_W - 2) / ball.maxHealth;
    c.fillStyle = "#b00000";
    c.fillRect(1 + (ball.health - coming) * width, 74, coming * width, 12);
  }

  vitalsText(ball.maxArmor ? `Shield ${ball.armor} / ${ball.maxArmor}` : "Shield: none", 0, 102);
  vitalsBar(106, 6, ball.maxArmor ? ball.armor / ball.maxArmor : 0, "#777");

  vitalsText(ball.bleeding ? `Bleeding x${ball.bleeding}, ${(ball.bleedTime / 60).toFixed(1)}s` : "Not bleeding",
    0, 128, "left", ball.bleeding ? "#8a0000" : "black");
  vitalsBar(132, 4, ball.bleedTime / BLEED_TICKS, "#b00000");

  vitalsText(ball.bludgeoned
    ? `Bludgeoned x${ball.bludgeoned}, ${(ball.bludgeonTime / 60).toFixed(1)}s, ${Math.round((1 - slowFactor(ball)) * 100)}% slower`
    : "Not bludgeoned", 0, 152);
  vitalsBar(156, 4, ball.bludgeonTime / BLUDGEON_TICKS, "black");

  vitalsText("Dashes", 0, 178);
  for (let i = 0; i < ball.dashes; i++) {
    const x = 48 + i * 18;
    c.fillStyle = "black";
    if (i < ball.charges) c.fillRect(x, 169, 12, 10);
    else if (i === ball.charges) c.fillRect(x, 179 - (10 * ball.recharge) / RECHARGE_TICKS, 12, (10 * ball.recharge) / RECHARGE_TICKS);
    c.strokeRect(x + 0.5, 169.5, 11, 9);
  }
}
