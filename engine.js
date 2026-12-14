/*
 * Coin Toss Battle - pure simulation engine.
 * No DOM access: usable in the browser and in Node tests.
 * Rules: every table has 2 players with 100 coins each. Each round both
 * bet 10 coins and a fair coin flip decides who takes the 20-coin pot
 * (net +10 / -10). A table ends when one player reaches 0.
 */
(function (global) {
  "use strict";

  var START_COINS = 100;
  var BET = 10;

  // mulberry32: small deterministic PRNG, state is a single integer so a
  // whole game (including the random stream) can be saved and resumed.
  function nextRandom(game) {
    game.rngState = (game.rngState + 0x6d2b79f5) >>> 0;
    var t = game.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function playerName(index) {
    var n = String(index + 1);
    while (n.length < 3) n = "0" + n;
    return "选手" + n;
  }

  function createGame(tableCount, seed) {
    if (!Number.isInteger(tableCount) || tableCount < 1) {
      throw new Error("桌数必须是正整数");
    }
    var actualSeed =
      seed === undefined || seed === null
        ? Math.floor(Math.random() * 1000000000)
        : seed >>> 0;
    var tables = [];
    for (var i = 0; i < tableCount; i++) {
      tables.push({
        id: i + 1,
        round: 0,
        done: false,
        winner: null,
        lastWinner: null,
        players: [0, 1].map(function (side) {
          return {
            name: playerName(i * 2 + side),
            tableId: i + 1,
            coins: START_COINS,
            wins: 0,
            losses: 0,
          };
        }),
      });
    }
    return {
      tableCount: tableCount,
      seed: actualSeed,
      rngState: actualSeed,
      totalRounds: 0,
      tables: tables,
    };
  }

  // Play one round on one table. `randomFn` is injectable for tests.
  function stepTable(game, table, randomFn) {
    if (table.done) return null;
    var rand = randomFn || function () { return nextRandom(game); };
    var winnerSide = rand() < 0.5 ? 0 : 1;
    var loserSide = 1 - winnerSide;
    table.players[winnerSide].coins += BET;
    table.players[loserSide].coins -= BET;
    table.players[winnerSide].wins += 1;
    table.players[loserSide].losses += 1;
    table.round += 1;
    table.lastWinner = winnerSide;
    game.totalRounds += 1;
    if (table.players[loserSide].coins <= 0) {
      table.players[loserSide].coins = 0;
      table.done = true;
      table.winner = winnerSide;
    }
    return winnerSide;
  }

  // Advance every unfinished table by `roundsPerTable` rounds.
  // Returns how many table-rounds were actually played.
  function stepGame(game, roundsPerTable) {
    var rounds = roundsPerTable || 1;
    var played = 0;
    for (var r = 0; r < rounds; r++) {
      for (var i = 0; i < game.tables.length; i++) {
        if (!game.tables[i].done) {
          stepTable(game, game.tables[i]);
          played += 1;
        }
      }
    }
    return played;
  }

  function isFinished(game) {
    return game.tables.every(function (t) { return t.done; });
  }

  function allPlayers(game) {
    var out = [];
    game.tables.forEach(function (t) {
      t.players.forEach(function (p) { out.push(p); });
    });
    return out;
  }

  function leaderboard(game, limit) {
    return allPlayers(game)
      .slice()
      .sort(function (a, b) {
        return b.coins - a.coins || b.wins - a.wins || a.tableId - b.tableId;
      })
      .slice(0, limit || 10);
  }

  function stats(game) {
    var players = allPlayers(game);
    var richest = players[0];
    var poorest = players[0];
    players.forEach(function (p) {
      if (p.coins > richest.coins) richest = p;
      if (p.coins < poorest.coins) poorest = p;
    });
    var doneTables = game.tables.filter(function (t) { return t.done; }).length;
    return {
      totalRounds: game.totalRounds,
      doneTables: doneTables,
      activeTables: game.tableCount - doneTables,
      richest: richest,
      poorest: poorest,
      totalCoins: players.reduce(function (sum, p) { return sum + p.coins; }, 0),
    };
  }

  function tableWinners(game) {
    return game.tables
      .filter(function (t) { return t.done; })
      .map(function (t) { return t.players[t.winner]; });
  }

  /*
   * Champion tournament: table winners are paired into a single-elimination
   * bracket. Every match resets both players to 100 coins and replays the
   * same bet-10 coin-flip rules until one side is bankrupt. An odd player
   * out receives a bye into the next round.
   */
  function createTournament(winners, seed) {
    if (!winners || winners.length < 2) {
      throw new Error("冠军赛至少需要 2 名桌冠军");
    }
    var actualSeed =
      seed === undefined || seed === null
        ? Math.floor(Math.random() * 1000000000)
        : seed >>> 0;
    return {
      seed: actualSeed,
      rngState: actualSeed,
      round: 1,
      entrants: winners.map(function (p) { return p.name; }),
      alive: winners.map(function (p) { return p.name; }),
      matches: [],
      champion: null,
    };
  }

  function playMatch(tournament, nameA, nameB) {
    var coins = [START_COINS, START_COINS];
    var flips = 0;
    while (coins[0] > 0 && coins[1] > 0) {
      var winnerSide = nextRandom(tournament) < 0.5 ? 0 : 1;
      coins[winnerSide] += BET;
      coins[1 - winnerSide] -= BET;
      flips += 1;
    }
    var winner = coins[0] > 0 ? nameA : nameB;
    var match = {
      round: tournament.round,
      a: nameA,
      b: nameB,
      winner: winner,
      flips: flips,
      finalCoins: coins,
    };
    tournament.matches.push(match);
    return match;
  }

  // Play one full bracket round. Returns the matches played this round.
  function stepTournament(tournament) {
    if (tournament.champion) return [];
    var alive = tournament.alive;
    if (alive.length === 1) {
      tournament.champion = alive[0];
      return [];
    }
    var next = [];
    var played = [];
    for (var i = 0; i + 1 < alive.length; i += 2) {
      var match = playMatch(tournament, alive[i], alive[i + 1]);
      played.push(match);
      next.push(match.winner);
    }
    if (alive.length % 2 === 1) next.push(alive[alive.length - 1]); // bye
    tournament.alive = next;
    tournament.round += 1;
    if (next.length === 1) tournament.champion = next[0];
    return played;
  }

  function runTournament(tournament) {
    while (!tournament.champion) stepTournament(tournament);
    return tournament.champion;
  }

  function serialize(game) {
    return JSON.stringify(game);
  }

  function deserialize(text) {
    var game = JSON.parse(text);
    if (!game || !Array.isArray(game.tables) || typeof game.rngState !== "number") {
      throw new Error("存档格式不正确");
    }
    return game;
  }

  var api = {
    START_COINS: START_COINS,
    BET: BET,
    createGame: createGame,
    stepTable: stepTable,
    stepGame: stepGame,
    isFinished: isFinished,
    leaderboard: leaderboard,
    stats: stats,
    tableWinners: tableWinners,
    createTournament: createTournament,
    stepTournament: stepTournament,
    runTournament: runTournament,
    serialize: serialize,
    deserialize: deserialize,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    global.CoinEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
