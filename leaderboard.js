const BOARDS = {
  rounds: {
    title: "Highest round leaderboard",
    collection: "pngpong_rounds",
    order: "round",
    heads: ["Round"],
    values: (player) => [player.round],
  },
  online: {
    title: "Win streak leaderboard",
    collection: "players",
    order: "best",
    heads: ["Best", "Now"],
    values: (player) => [player.best, player.streak],
  },
};

let boardMode = null;

function tableRow(cells, tag = "td") {
  const line = document.createElement("tr");
  line.append(...cells.map((value) => {
    const cell = document.createElement(tag);
    cell.textContent = value;
    return cell;
  }));
  return line;
}

async function showLeaderboard() {
  const shown = boardMode = mode;
  const board = BOARDS[shown];
  $("leaderboard-box").hidden = !board;
  if (!board) return;

  const table = $("leaderboard");
  $("leaderboard-title").textContent = board.title;
  $("leaderboard-note").hidden = Boolean(account);
  if (table.dataset.board !== shown) table.replaceChildren();
  table.dataset.board = shown;

  try {
    connectFirebase();
    const found = await db.collection(board.collection).orderBy(board.order, "desc").limit(10).get();
    if (mode !== shown) return;
    const rows = found.docs.map((doc, i) => {
      const player = doc.data();
      return tableRow([i + 1, player.name + (doc.id === account?.uid ? " (you)" : ""), ...board.values(player)]);
    });
    table.replaceChildren(tableRow(["#", "Name", ...board.heads], "th"), ...rows);
  } catch (error) {
    console.warn(error);
    if (mode === shown) table.replaceChildren(tableRow([`Couldn't load: ${error.message}`]));
  }
}

async function submitRound() {
  if (!account || progress.cheated || !progress.best) return;
  const player = { name: account.name, round: progress.best };
  const { uid } = account;

  try {
    connectFirebase();
    const doc = db.collection("pngpong_rounds").doc(uid);
    const improved = await db.runTransaction(async (tx) => {
      const found = await tx.get(doc);
      if (found.exists && found.data().round >= player.round) return false;
      tx.set(doc, player);
      return true;
    });
    if (improved) showLeaderboard();
  } catch (error) {
    console.warn("Couldn't post your round", error);
  }
}
