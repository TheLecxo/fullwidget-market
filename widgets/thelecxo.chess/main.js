import { Chess, BLACK, WHITE } from "./chess.js";

const boardElement = document.getElementById("board");
const statusElement = document.getElementById("status");
const turnLabel = document.getElementById("turnLabel");
const newGameButton = document.getElementById("newGame");
const setupElement = document.getElementById("setup");

const pieces = {
  w: { k: "\u2654", q: "\u2655", r: "\u2656", b: "\u2657", n: "\u2658", p: "\u2659" },
  b: { k: "\u265A", q: "\u265B", r: "\u265C", b: "\u265D", n: "\u265E", p: "\u265F" },
};

let game = new Chess();
let selectedSquare = null;
let legalTargets = [];
let botThinking = false;
let lastMove = null;
let playerColor = widget.settings.get("playerColor") || "white";
let difficulty = "medium";
let hasGame = false;

function text(en, zhTW, zhCN) {
  return widget.t({ en, "zh-TW": zhTW, "zh-CN": zhCN });
}

function saveGame() {
  widget.storage.set("fen", game.fen());
  widget.storage.set("lastMove", lastMove);
  widget.storage.set("difficulty", difficulty);
  widget.storage.set("playerColor", playerColor);
}

function isPlayerTurn() {
  return game.turn() === (playerColor === "white" ? WHITE : BLACK);
}

function statusText() {
  if (game.isCheckmate()) {
    const winner = game.turn() === WHITE
      ? text("Black wins", "黑方獲勝", "黑方获胜")
      : text("White wins", "白方獲勝", "白方获胜");
    return `${text("Checkmate", "將死", "将死")} - ${winner}`;
  }
  if (game.isStalemate()) return text("Stalemate", "逼和", "逼和");
  if (game.isDraw()) return text("Draw", "和棋", "和棋");
  if (game.isCheck()) return text("Check", "將軍", "将军");
  if (botThinking) return text("Computer is thinking...", "電腦正在思考...", "电脑正在思考...");
  return game.turn() === WHITE
    ? text("White to move", "輪到白方", "轮到白方")
    : text("Black to move", "輪到黑方", "轮到黑方");
}

function renderSetup() {
  document.getElementById("setupLabel").textContent = text("New game", "新遊戲", "新游戏");
  document.getElementById("setupTitle").textContent = text("Choose difficulty", "選擇難度", "选择难度");
  const labels = {
    easy: text("Easy", "簡單", "简单"),
    medium: text("Medium", "中等", "中等"),
    hard: text("Hard", "困難", "困难"),
  };
  const descriptions = {
    easy: text("Relaxed play", "輕鬆對局", "轻松对局"),
    medium: text("Balanced play", "均衡對局", "均衡对局"),
    hard: text("Strong play", "高強度對局", "高强度对局"),
  };
  document.getElementById("setupBack").textContent = text("Back", "返回", "返回");
  document.querySelectorAll("[data-level]").forEach(element => {
    element.textContent = labels[element.dataset.level];
  });
  document.querySelectorAll("[data-description]").forEach(element => {
    element.textContent = descriptions[element.dataset.description];
  });
}

function openSetup() {
  renderSetup();
  document.getElementById("setupBack").hidden = !hasGame;
  setupElement.classList.add("open");
  document.body.classList.add("setup-open");
}

function closeSetup() {
  setupElement.classList.remove("open");
  document.body.classList.remove("setup-open");
}

function render() {
  boardElement.replaceChildren();
  const board = game.board();
  const display = playerColor === "black"
    ? [...board].reverse().map(row => [...row].reverse())
    : board;

  turnLabel.textContent = text("Chess", "國際象棋", "国际象棋");
  statusElement.textContent = statusText();

  display.forEach((row, visualRow) => {
    row.forEach((piece, visualCol) => {
      const boardRow = playerColor === "black" ? 7 - visualRow : visualRow;
      const boardCol = playerColor === "black" ? 7 - visualCol : visualCol;
      const square = String.fromCharCode(97 + boardCol) + (8 - boardRow);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "square " + ((boardRow + boardCol) % 2 ? "dark" : "light");
      button.dataset.square = square;
      button.setAttribute("aria-label", square);

      if (square === selectedSquare) button.classList.add("selected");
      if (legalTargets.includes(square)) button.classList.add(piece ? "capture" : "legal");
      if (lastMove && (square === lastMove.from || square === lastMove.to)) button.classList.add("last");

      if (piece) {
        const span = document.createElement("span");
        span.className = "piece " + (piece.color === "w" ? "white" : "black");
        span.textContent = pieces[piece.color][piece.type];
        button.appendChild(span);
      }

      if (game.isCheck() && piece?.type === "k" && piece.color === game.turn()) {
        button.classList.add("check");
      }
      button.addEventListener("click", () => handleSquare(square));
      boardElement.appendChild(button);
    });
  });

}

function handleSquare(square) {
  if (botThinking || game.isGameOver() || !isPlayerTurn()) return;

  if (selectedSquare) {
    const move = legalTargets.includes(square)
      ? game.move({ from: selectedSquare, to: square, promotion: "q" })
      : null;
    if (move) {
      lastMove = { from: move.from, to: move.to };
      selectedSquare = null;
      legalTargets = [];
      saveGame();
      render();
      if (!game.isGameOver()) scheduleBot();
      return;
    }
  }

  const piece = game.get(square);
  if (piece && piece.color === (playerColor === "white" ? WHITE : BLACK)) {
    selectedSquare = square;
    legalTargets = game.moves({ square, verbose: true }).map(move => move.to);
  } else {
    selectedSquare = null;
    legalTargets = [];
  }
  render();
}

function pieceValue(type) {
  return { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 }[type] || 0;
}

function evaluate() {
  if (game.isCheckmate()) return game.turn() === WHITE ? -100000 : 100000;
  if (game.isDraw()) return 0;
  let score = 0;
  for (const row of game.board()) {
    for (const piece of row) {
      if (piece) score += pieceValue(piece.type) * (piece.color === WHITE ? 1 : -1);
    }
  }
  return score;
}

function minimax(depth, alpha, beta) {
  if (depth === 0 || game.isGameOver()) return evaluate();
  const moves = game.moves({ verbose: true });
  if (game.turn() === WHITE) {
    let best = -Infinity;
    for (const move of moves) {
      game.move(move);
      best = Math.max(best, minimax(depth - 1, alpha, beta));
      game.undo();
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const move of moves) {
    game.move(move);
    best = Math.min(best, minimax(depth - 1, alpha, beta));
    game.undo();
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

function chooseBotMove() {
  const moves = game.moves({ verbose: true });
  if (!moves.length) return null;

  if (difficulty === "easy") return moves[Math.floor(Math.random() * moves.length)];

  const depth = difficulty === "hard" ? 3 : 2;
  const maximizing = game.turn() === WHITE;
  let bestMove = moves[0];
  let bestScore = maximizing ? -Infinity : Infinity;

  for (const move of moves) {
    game.move(move);
    const score = maximizing
      ? minimax(depth - 1, bestScore, Infinity)
      : minimax(depth - 1, -Infinity, bestScore);
    game.undo();
    if (maximizing ? score > bestScore : score < bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }
  return bestMove;
}

function scheduleBot() {
  if (game.isGameOver() || isPlayerTurn()) return;
  botThinking = true;
  render();
  window.setTimeout(() => {
    const move = chooseBotMove();
    if (move) {
      const made = game.move(move);
      lastMove = made ? { from: made.from, to: made.to } : null;
      saveGame();
    }
    botThinking = false;
    selectedSquare = null;
    legalTargets = [];
    render();
  }, 320);
}

function newGame() {
  openSetup();
}

function startGame(selectedDifficulty) {
  difficulty = selectedDifficulty;
  closeSetup();
  game = new Chess();
  selectedSquare = null;
  legalTargets = [];
  lastMove = null;
  botThinking = false;
  hasGame = true;
  saveGame();
  render();
  if (playerColor === "black") scheduleBot();
}

async function loadGame() {
  try {
    const [fen, savedMove, savedDifficulty, savedColor] = await Promise.all([
      widget.storage.get("fen"),
      widget.storage.get("lastMove"),
      widget.storage.get("difficulty"),
      widget.storage.get("playerColor"),
    ]);
    if (fen && savedColor === playerColor) {
      const restored = new Chess(fen);
      game = restored;
      lastMove = savedMove || null;
      if (["easy", "medium", "hard"].includes(savedDifficulty)) difficulty = savedDifficulty;
      hasGame = true;
      render();
      if (!game.isGameOver() && !isPlayerTurn()) scheduleBot();
      return;
    }
  } catch (error) {
    game = new Chess();
    lastMove = null;
    hasGame = false;
  }
  render();
  openSetup();
}

newGameButton.addEventListener("click", newGame);

document.getElementById("setupBack").addEventListener("click", closeSetup);

document.querySelectorAll("[data-difficulty]").forEach(button => {
  button.addEventListener("click", () => startGame(button.dataset.difficulty));
});

widget.settings.onChange(settings => {
  const oldPlayerColor = playerColor;
  playerColor = settings.playerColor || "white";
  if (oldPlayerColor !== playerColor) {
    hasGame = false;
    newGame();
  }
  else render();
});

loadGame();
