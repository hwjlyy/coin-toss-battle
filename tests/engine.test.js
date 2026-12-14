"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../engine.js");

test("金币守恒：任意步数后总金币不变", () => {
  const game = engine.createGame(50, 42);
  engine.stepGame(game, 30);
  const s = engine.stats(game);
  assert.equal(s.totalCoins, 50 * 2 * engine.START_COINS);
  assert.ok(s.totalRounds > 0);
});

test("破产结束一桌：一方连输 10 局归零", () => {
  const game = engine.createGame(1, 1);
  const table = game.tables[0];
  // Rigged coin: always heads, player 0 always wins.
  for (let i = 0; i < 10; i++) engine.stepTable(game, table, () => 0.1);
  assert.equal(table.done, true);
  assert.equal(table.winner, 0);
  assert.equal(table.players[0].coins, 200);
  assert.equal(table.players[1].coins, 0);
  assert.equal(engine.stepTable(game, table, () => 0.1), null);
});

test("同一种子结果可复现", () => {
  const a = engine.createGame(20, 20261214);
  const b = engine.createGame(20, 20261214);
  engine.stepGame(a, 25);
  engine.stepGame(b, 25);
  assert.deepEqual(
    a.tables.map((t) => t.players.map((p) => p.coins)),
    b.tables.map((t) => t.players.map((p) => p.coins))
  );
});

test("排行榜按金币降序", () => {
  const game = engine.createGame(10, 7);
  engine.stepGame(game, 15);
  const board = engine.leaderboard(game, 10);
  assert.equal(board.length, 10);
  for (let i = 1; i < board.length; i++) {
    assert.ok(board[i - 1].coins >= board[i].coins);
  }
});

test("极速跑完：所有桌最终分出胜负", () => {
  const game = engine.createGame(30, 99);
  let guard = 0;
  while (!engine.isFinished(game) && guard++ < 100000) engine.stepGame(game, 10);
  assert.equal(engine.isFinished(game), true);
  assert.equal(engine.tableWinners(game).length, 30);
  assert.equal(engine.stats(game).totalCoins, 30 * 200);
});

test("冠军赛：4 名桌冠军决出唯一冠军", () => {
  const winners = ["选手001", "选手003", "选手005", "选手007"].map((name) => ({ name }));
  const cup = engine.createTournament(winners, 123);
  const champion = engine.runTournament(cup);
  assert.ok(winners.some((w) => w.name === champion));
  assert.equal(cup.matches.length, 3); // 2 semifinals + 1 final
});

test("冠军赛：奇数人数有人轮空也能决出冠军", () => {
  const winners = ["甲", "乙", "丙", "丁", "戊"].map((name) => ({ name }));
  const cup = engine.createTournament(winners, 5);
  const champion = engine.runTournament(cup);
  assert.ok(winners.some((w) => w.name === champion));
});

test("存档序列化往返一致", () => {
  const game = engine.createGame(10, 314);
  engine.stepGame(game, 12);
  const restored = engine.deserialize(engine.serialize(game));
  engine.stepGame(game, 5);
  engine.stepGame(restored, 5);
  assert.deepEqual(restored, game);
});
