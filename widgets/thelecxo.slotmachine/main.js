var $ = function (id) { return document.getElementById(id); };

var SYMBOLS = ["\uD83C\uDF52", "\uD83C\uDF4B", "\uD83D\uDD14", "\uD83D\uDC8E", "7\uFE0F\u20E3"];
var SYMBOL_H = 76;

var startingCoins = 100;
var spinCost = 10;
var balance = startingCoins;
var isSpinning = false;
var isDragging = false;
var hasSpun = false;
var hasStoredBalance = false;

var MAX_PULL = 70;
var TRIGGER_PULL = 45;
var MAX_ANGLE = 170;
var KNOB_GROW = 0.15;

var startY = 0;
var currentPull = 0;
var returnTimer = null;

/* ---------- i18n ---------- */

var STRINGS = {
  "en": {
    balance: "Balance",
    refill: "Refill",
    pull: "Pull the lever!",
    spinning: "Spinning...",
    outOfCoins: "Out of coins!",
    jackpot: "JACKPOT! +{n} Coins",
    win: "You won +{n} Coins!",
    tryAgain: "Try again!"
  },
  "zh-TW": {
    balance: "餘額",
    refill: "補充",
    pull: "拉下拉桿！",
    spinning: "轉動中...",
    outOfCoins: "金幣用完了！",
    jackpot: "大獎！+{n} 金幣",
    win: "你贏了 +{n} 金幣！",
    tryAgain: "再試一次！"
  },
  "zh-CN": {
    balance: "余额",
    refill: "补充",
    pull: "拉下拉杆！",
    spinning: "转动中...",
    outOfCoins: "金币用完了！",
    jackpot: "大奖！+{n} 金币",
    win: "你赢了 +{n} 金币！",
    tryAgain: "再试一次！"
  }
};

function getLang() {
  var loc = (typeof widget !== "undefined" && widget.locale) ? String(widget.locale) : (navigator.language || "en");
  if (STRINGS[loc]) return loc;
  var low = loc.toLowerCase();
  if (low.indexOf("zh") === 0) {
    return (/tw|hk|mo|hant/.test(low)) ? "zh-TW" : "zh-CN";
  }
  return "en";
}

var LANG = getLang();

function t(key, n) {
  var table = STRINGS[LANG] || STRINGS.en;
  var str = table[key] || STRINGS.en[key] || key;
  return n === undefined ? str : str.replace("{n}", formatNumber(n));
}

function applyStaticText() {
  $("balance-label").textContent = t("balance");
  $("refill").textContent = t("refill");
}

/* ---------- storage (widget.storage only) ---------- */

function parseBalance(val) {
  if (val && typeof val === "object" && "value" in val) {
    val = val.value;
  }
  if (val === null || val === undefined || val === "") return null;
  var num = Number(val);
  if (!isFinite(num) || isNaN(num)) return null;
  return num;
}

async function saveBalance(val) {
  try {
    if (typeof widget !== "undefined" && widget.storage && typeof widget.storage.set === "function") {
      await Promise.resolve(widget.storage.set("balance", val));
    }
  } catch (err) {}
}

function loadBalance() {
  updateUI();
  try {
    if (typeof widget !== "undefined" && widget.storage && typeof widget.storage.get === "function") {
      Promise.resolve(widget.storage.get("balance"))
        .then(function (val) {
          var stored = parseBalance(val);
          if (stored !== null) {
            hasStoredBalance = true;
            if (!hasSpun) {
              balance = stored;
              updateUI();
            }
          }
        })
        .catch(function () {});
    }
  } catch (err) {}
}

/* ---------- settings ---------- */

function applySettings(settings) {
  if (!settings) return;
  if (typeof settings.startingCoins === "number" && settings.startingCoins >= 20) {
    startingCoins = settings.startingCoins;
    if (!hasStoredBalance && !hasSpun) {
      balance = startingCoins;
    }
  }
  if (typeof settings.spinCost === "number" && settings.spinCost >= 1) {
    spinCost = settings.spinCost;
  }
  updateUI();
}

function formatNumber(n) {
  try {
    var locale = (typeof widget !== "undefined" && widget.locale) ? widget.locale : undefined;
    return n.toLocaleString(locale);
  } catch (err) {
    return String(n);
  }
}

function updateUI() {
  $("balance").textContent = formatNumber(balance);
  var outOfCoins = balance < spinCost && !isSpinning;
  $("refill").hidden = !outOfCoins;
  if (outOfCoins) {
    $("message").textContent = t("outOfCoins");
  }
}

/* ---------- reels ---------- */

function getRandomSymbol() {
  return SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

var reels = [$("reel1"), $("reel2"), $("reel3")];

function makeSym(s) {
  var d = document.createElement("div");
  d.className = "sym";
  d.textContent = s;
  return d;
}

function fillStrip(strip, list) {
  strip.innerHTML = "";
  for (var i = 0; i < list.length; i++) {
    strip.appendChild(makeSym(list[i]));
  }
}

function setStatic(reel, sym) {
  var strip = reel.firstElementChild;
  reel.dataset.symbol = sym;
  strip.className = "strip";
  fillStrip(strip, [sym]);
}

function startReel(reel) {
  var strip = reel.firstElementChild;
  var list = SYMBOLS.slice().sort(function () { return Math.random() - 0.5; });
  list.push(list[0]);
  strip.className = "strip";
  fillStrip(strip, list);
  strip.style.setProperty("--dist", "-" + (SYMBOLS.length * SYMBOL_H) + "px");
  void strip.offsetWidth;
  strip.classList.add("spinning");
}

function stopReel(reel, finalSym) {
  var strip = reel.firstElementChild;
  reel.dataset.symbol = finalSym;
  strip.className = "strip";
  fillStrip(strip, [getRandomSymbol(), finalSym]);
  void strip.offsetWidth;
  strip.classList.add("landing");
}

for (var r = 0; r < reels.length; r++) {
  setStatic(reels[r], SYMBOLS[0]);
}

/* ---------- lever ---------- */

var lever = $("lever");
var rod = $("lever-rod");
var knob = $("lever-knob");

function setPull(px) {
  currentPull = Math.max(0, Math.min(MAX_PULL, px));
  var ratio = currentPull / MAX_PULL;
  var angle = ratio * MAX_ANGLE;
  rod.style.transform = "rotate(" + angle + "deg)";
  knob.style.transform = "scale(" + (1 + ratio * KNOB_GROW) + ")";
}

function startDrag(clientY, e) {
  if (isSpinning || balance < spinCost) return;

  clearTimeout(returnTimer);
  rod.classList.remove("returning");
  rod.style.transform = "rotate(0deg)";
  knob.style.transform = "scale(1)";

  isDragging = true;
  startY = clientY;
  currentPull = 0;
  if (e && e.cancelable) e.preventDefault();
}

function moveDrag(clientY) {
  if (!isDragging) return;
  setPull(clientY - startY);
}

function release() {
  if (!isDragging) return;
  isDragging = false;

  var pulled = currentPull;
  var ratio = pulled / MAX_PULL;
  currentPull = 0;

  rod.style.setProperty("--from", (ratio * MAX_ANGLE) + "deg");
  rod.style.setProperty("--k", String(1 + ratio * KNOB_GROW));
  rod.style.transform = "";
  knob.style.transform = "";
  void rod.offsetWidth;
  rod.classList.add("returning");

  clearTimeout(returnTimer);
  returnTimer = setTimeout(function () {
    rod.classList.remove("returning");
    rod.style.transform = "rotate(0deg)";
  }, 820);

  if (pulled >= TRIGGER_PULL) {
    spin();
  }
}

lever.addEventListener("mousedown", function (e) { startDrag(e.clientY, e); });
window.addEventListener("mousemove", function (e) { moveDrag(e.clientY); });
window.addEventListener("mouseup", release);

lever.addEventListener("touchstart", function (e) {
  startDrag(e.touches[0].clientY, e);
}, { passive: false });

window.addEventListener("touchmove", function (e) {
  if (!isDragging) return;
  moveDrag(e.touches[0].clientY);
  if (e.cancelable) e.preventDefault();
}, { passive: false });

window.addEventListener("touchend", release);
window.addEventListener("touchcancel", release);

$("refill").addEventListener("click", async function () {
  if (isSpinning) return;
  hasSpun = true;
  balance = startingCoins;
  $("message").textContent = t("pull");
  updateUI();
  await saveBalance(balance);
});

/* ---------- game ---------- */

async function spin() {
  if (isSpinning || balance < spinCost) return;

  hasSpun = true;
  isSpinning = true;
  balance -= spinCost;
  updateUI();
  saveBalance(balance);
  $("message").textContent = t("spinning");

  for (var i = 0; i < reels.length; i++) startReel(reels[i]);

  for (var j = 0; j < reels.length; j++) {
    await sleep(600 + j * 400);
    stopReel(reels[j], getRandomSymbol());
  }

  await sleep(450);

  var s1 = reels[0].dataset.symbol;
  var s2 = reels[1].dataset.symbol;
  var s3 = reels[2].dataset.symbol;

  // Average return ~0.92x the spin cost (5 symbols: 3 of a kind 4%, 2 of a kind 48%)
  var win3 = spinCost * 5;
  var win2 = Math.round(spinCost * 1.5);

  if (s1 === s2 && s2 === s3) {
    balance += win3;
    $("message").textContent = t("jackpot", win3);
  } else if (s1 === s2 || s2 === s3 || s1 === s3) {
    balance += win2;
    $("message").textContent = t("win", win2);
  } else {
    $("message").textContent = t("tryAgain");
  }

  await saveBalance(balance);

  isSpinning = false;
  updateUI();
}

function init() {
  applyStaticText();
  $("message").textContent = t("pull");

  try {
    if (typeof widget !== "undefined" && widget.settings) {
      applySettings(widget.settings.get());
      if (typeof widget.settings.onChange === "function") {
        widget.settings.onChange(applySettings);
      }
    }
  } catch (err) {}

  loadBalance();
}

init();
