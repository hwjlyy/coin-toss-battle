"use strict";
/* Coin Toss Battle UI. Simulation lives in engine.js; this file only
 * renders state and wires controls. Rendering is capped (first 100 table
 * cards, top-10 leaderboard, top-20 chart) so 1000 tables stay smooth. */
(function () {
  var E = window.CoinEngine;
  var SAVE_KEY = "coin-toss-battle-save-v1";
  var CUP_KEY = "coin-toss-battle-cup-v1";
  var RENDER_TABLE_LIMIT = 100;

  var els = {};
  ["tableCount", "playBtn", "pauseBtn", "speed", "fastBtn", "resetBtn",
   "seedText", "saveState", "statRounds", "statDone", "statActive",
   "statRichest", "statPoorest", "tables", "tablesHint", "jumpInput",
   "jumpBtn", "leaderboard", "chart", "cupBtn", "cupResult", "detail",
   "detailTitle", "detailClose", "detailStatus", "detailBarFill", "coin",
   "fighter0", "fighter1"].forEach(function (id) {
    els[id] = document.getElementById(id);
  });

  var game = null;
  var timer = null;
  var watchingId = null;
  var lastDetailRound = -1;
  var cupDone = false;

  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, E.serialize(game));
      els.saveState.textContent = "进度已自动保存";
    } catch (err) {
      els.saveState.textContent = "本地保存不可用";
    }
  }

  function loadSaved() {
    try {
      var text = localStorage.getItem(SAVE_KEY);
      if (!text) return null;
      return E.deserialize(text);
    } catch (err) {
      return null;
    }
  }

  function newGame() {
    stopTimer();
    game = E.createGame(Number(els.tableCount.value));
    watchingId = null;
    lastDetailRound = -1;
    els.detail.hidden = true;
    els.cupResult.innerHTML = "";
    cupDone = false;
    try { localStorage.removeItem(CUP_KEY); } catch (err) {}
    save();
    render();
  }

  function tableCard(table) {
    var a = table.players[0];
    var b = table.players[1];
    var pct = Math.round((a.coins / (a.coins + b.coins || 1)) * 100);
    var status = table.done
      ? "冠军 " + esc(table.players[table.winner].name)
      : "进行中";
    return (
      '<button type="button" class="table-card' + (table.done ? " done" : "") +
      '" data-table="' + table.id + '">' +
      '<span class="t-title">第 ' + table.id + ' 桌 <span class="t-round">' +
      status + " · " + table.round + " 轮</span></span>" +
      '<span class="versus"><span>' + esc(a.name) + '</span>' +
      '<span class="coins' + (a.coins === 0 ? " broke" : "") + '">' + a.coins + "</span></span>" +
      '<span class="versus"><span>' + esc(b.name) + '</span>' +
      '<span class="coins' + (b.coins === 0 ? " broke" : "") + '">' + b.coins + "</span></span>" +
      '<span class="mini-bar"><i style="width:' + pct + '%"></i></span>' +
      "</button>"
    );
  }

  function renderTables() {
    var shown = game.tables.slice(0, RENDER_TABLE_LIMIT);
    els.tables.innerHTML = shown.map(tableCard).join("");
    els.tablesHint.textContent =
      game.tableCount > RENDER_TABLE_LIMIT
        ? "共 " + game.tableCount + " 桌，为保证不卡只渲染前 " + RENDER_TABLE_LIMIT +
          " 桌；其余桌用上面的跳桌观看，排行榜和统计包含全部桌子。"
        : "点任意一桌看近距离对战。";
  }

  function renderBoard() {
    els.leaderboard.innerHTML = E.leaderboard(game, 10).map(function (p) {
      return "<li>" + esc(p.name) + ' <span class="from">第 ' + p.tableId +
        ' 桌</span><span class="coins">' + p.coins + "</span></li>";
    }).join("");

    var top = E.leaderboard(game, 20);
    var max = top.length ? Math.max(top[0].coins, 1) : 1;
    els.chart.innerHTML = top.map(function (p) {
      return '<div class="chart-row"><span>' + esc(p.name) + "</span>" +
        '<span class="chart-track"><span class="chart-fill" style="display:block;width:' +
        Math.round((p.coins / max) * 100) + '%"></span></span>' +
        '<span class="val">' + p.coins + "</span></div>";
    }).join("");
  }

  function renderStats() {
    var s = E.stats(game);
    els.statRounds.textContent = s.totalRounds.toLocaleString("zh-CN");
    els.statDone.textContent = s.doneTables + " / " + game.tableCount;
    els.statActive.textContent = s.activeTables;
    els.statRichest.textContent = s.richest.name + " · " + s.richest.coins;
    els.statPoorest.textContent = s.poorest.name + " · " + s.poorest.coins;
    els.seedText.textContent = game.seed;
    els.cupBtn.disabled = cupDone || !E.isFinished(game);
    els.cupBtn.textContent = cupDone
      ? "冠军赛已结束"
      : E.isFinished(game)
        ? "开始冠军赛（" + game.tableCount + " 名桌冠军）"
        : "开始冠军赛（等全部桌打完）";
  }

  function renderDetail() {
    if (!watchingId) return;
    var table = game.tables[watchingId - 1];
    if (!table) return;
    els.detail.hidden = false;
    els.detailTitle.textContent = "第 " + table.id + " 桌 · 第 " + table.round + " 轮";
    [0, 1].forEach(function (side) {
      var box = side === 0 ? els.fighter0 : els.fighter1;
      var p = table.players[side];
      box.querySelector(".fighter-name").textContent = p.name;
      box.querySelector(".fighter-coins").textContent = p.coins + " 金币";
      box.classList.toggle("win", table.lastWinner === side && !table.done);
      box.classList.toggle("lose", table.lastWinner !== null && table.lastWinner !== side && !table.done);
      if (table.done) {
        box.classList.toggle("win", table.winner === side);
        box.classList.toggle("lose", table.winner !== side);
      }
    });
    var a = table.players[0].coins;
    var b = table.players[1].coins;
    els.detailBarFill.style.width = Math.round((a / (a + b || 1)) * 100) + "%";

    if (table.done) {
      els.detailStatus.textContent =
        table.players[table.winner].name + " 拿下本桌全部 200 金币，晋级冠军赛。";
      els.coin.querySelector("span").textContent = "胜";
    } else if (table.lastWinner !== null && table.round !== lastDetailRound) {
      els.detailStatus.textContent =
        "上一轮 " + table.players[table.lastWinner].name + " 赢下奖池 +10 金币。";
      els.coin.querySelector("span").textContent = table.lastWinner === 0 ? "正" : "反";
      els.coin.classList.remove("flipping");
      void els.coin.offsetWidth; // restart animation
      els.coin.classList.add("flipping");
    } else if (table.round === 0) {
      els.detailStatus.textContent = "双方各 100 金币，点开始抛硬币。";
    }
    lastDetailRound = table.round;
  }

  function render() {
    renderStats();
    renderTables();
    renderBoard();
    renderDetail();
  }

  function tick() {
    var speed = Number(els.speed.value);
    E.stepGame(game, speed);
    render();
    save();
    if (E.isFinished(game)) stopTimer();
  }

  function startTimer() {
    if (timer || E.isFinished(game)) return;
    timer = setInterval(tick, 450);
    els.playBtn.disabled = true;
    els.pauseBtn.disabled = false;
    els.playBtn.textContent = "对战中…";
  }

  function stopTimer() {
    if (timer) clearInterval(timer);
    timer = null;
    els.playBtn.disabled = false;
    els.pauseBtn.disabled = true;
    els.playBtn.textContent = game && game.totalRounds > 0 && !E.isFinished(game) ? "继续" : "开始";
  }

  // Fast-forward in small chunks so the page never freezes, even at 1000 tables.
  function fastForward() {
    stopTimer();
    els.fastBtn.disabled = true;
    els.fastBtn.textContent = "极速对战中…";
    function chunk() {
      var started = Date.now();
      while (!E.isFinished(game) && Date.now() - started < 40) {
        E.stepGame(game, 5);
      }
      render();
      if (!E.isFinished(game)) {
        setTimeout(chunk, 0);
      } else {
        els.fastBtn.disabled = false;
        els.fastBtn.textContent = "极速跑完";
        save();
        stopTimer();
      }
    }
    chunk();
  }

  function runCup() {
    var winners = E.tableWinners(game);
    var cup = E.createTournament(winners, game.seed + 1);
    var html = "";
    var roundNo = 1;
    while (!cup.champion) {
      var matches = E.stepTournament(cup);
      if (matches.length) {
        html += "<div><strong>第 " + roundNo + " 轮</strong>（" +
          matches.length + " 场）</div>";
        // Show at most 8 matches per round to keep the page readable.
        matches.slice(0, 8).forEach(function (m) {
          html += '<div class="match">' + esc(m.a) + " vs " + esc(m.b) +
            "，抛了 " + m.flips + ' 次，<span class="winner">' +
            esc(m.winner) + "</span> 晋级</div>";
        });
        if (matches.length > 8) {
          html += '<div class="match">…其余 ' + (matches.length - 8) + " 场略</div>";
        }
      }
      roundNo += 1;
    }
    html += '<div class="champion">总冠军：' + esc(cup.champion) + "</div>";
    els.cupResult.innerHTML = html;
    cupDone = true;
    try {
      localStorage.setItem(CUP_KEY, JSON.stringify(
        { seed: game.seed, tableCount: game.tableCount, html: html }));
    } catch (err) {}
    renderStats();
  }

  els.playBtn.addEventListener("click", startTimer);
  els.pauseBtn.addEventListener("click", stopTimer);
  els.fastBtn.addEventListener("click", fastForward);
  els.resetBtn.addEventListener("click", newGame);
  els.tableCount.addEventListener("change", newGame);
  els.cupBtn.addEventListener("click", runCup);
  els.tables.addEventListener("click", function (event) {
    var card = event.target.closest("[data-table]");
    if (!card) return;
    watchingId = Number(card.getAttribute("data-table"));
    lastDetailRound = -1;
    renderDetail();
    els.detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  els.jumpBtn.addEventListener("click", function () {
    var id = Math.min(Math.max(Number(els.jumpInput.value) || 1, 1), game.tableCount);
    watchingId = id;
    lastDetailRound = -1;
    renderDetail();
    els.detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  els.detailClose.addEventListener("click", function () {
    watchingId = null;
    els.detail.hidden = true;
  });

  // Resume a saved game if there is one, otherwise start fresh.
  var saved = loadSaved();
  if (saved && saved.tableCount) {
    game = saved;
    els.tableCount.value = String(saved.tableCount);
    els.saveState.textContent = "已恢复上次进度，点重开一局可清掉";
    try {
      var cup = JSON.parse(localStorage.getItem(CUP_KEY) || "null");
      if (cup && cup.seed === game.seed && cup.tableCount === game.tableCount &&
          E.isFinished(game)) {
        cupDone = true;
        els.cupResult.innerHTML = cup.html;
      }
    } catch (err) {}
    render();
    stopTimer();
  } else {
    newGame();
  }
})();
