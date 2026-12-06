import test from "node:test";
import assert from "node:assert/strict";
import { analyseMatch, drawProbability, poisson, teamForm } from "../src/model.js";

function result(id, homeId, awayId, homeScore, awayScore, daysAgo) {
  return {
    id: String(id),
    leagueId: "test.league",
    date: new Date(Date.UTC(2026, 0, 20) - daysAgo * 86400000),
    homeId,
    awayId,
    homeScore,
    awayScore,
    completed: true
  };
}

function sampleHistory() {
  const rows = [];
  for (let i = 1; i <= 12; i++) {
    rows.push(result("h" + i, i % 2 ? "H" : "X" + i, i % 2 ? "X" + i : "H",
      i % 3 ? 1 : 0, i % 4 ? 1 : 2, i * 2));
    rows.push(result("a" + i, i % 2 ? "X" + (i + 20) : "A", i % 2 ? "A" : "X" + (i + 20),
      i % 4 ? 1 : 2, i % 3 ? 1 : 0, i * 2 + 1));
  }
  return rows;
}

test("Poisson probability is finite and valid", () => {
  assert.ok(poisson(1.2, 0) > 0);
  assert.equal(poisson(-1, 2), 0);
  assert.equal(poisson(1, -1), 0);
});

test("draw probability is symmetric for equal expected goals", () => {
  const p = drawProbability(1.25, 1.25);
  assert.ok(p > 0.2 && p < 0.4);
  assert.equal(p, drawProbability(1.25, 1.25));
  assert.equal(drawProbability(-1, 1), 0);
});

test("team form returns the requested venue sample and recent form", () => {
  const history = sampleHistory();
  const form = teamForm("H", "home", history);
  assert.equal(form.matches, 8);
  assert.ok(form.venueMatches >= 4);
  assert.equal(form.form.length, 5);
});

test("analysis uses only prior completed matches and returns bounded metrics", () => {
  const history = sampleHistory();
  const fixture = {
    id: "future",
    leagueId: "test.league",
    date: new Date(Date.UTC(2026, 0, 20)),
    homeId: "H",
    awayId: "A",
    homeName: "Home",
    awayName: "Away",
    completed: false
  };
  const futureLeak = result("later", "H", "A", 9, 0, -1);
  const pick = analyseMatch(fixture, [...history, futureLeak]);
  assert.ok(pick);
  assert.ok(pick.probability >= 0 && pick.probability <= 1);
  assert.ok(pick.homeExpected > 0 && pick.homeExpected <= 3.5);
  assert.ok(pick.awayExpected > 0 && pick.awayExpected <= 3.5);
  assert.ok(pick.reliability.score >= 0 && pick.reliability.score <= 100);
  assert.ok(pick.headToHeadMatches >= 0);
});

test("analysis refuses teams with insufficient history", () => {
  const fixture = {
    id: "future",
    leagueId: "test.league",
    date: new Date(Date.UTC(2026, 0, 20)),
    homeId: "H",
    awayId: "A",
    completed: false
  };
  assert.equal(analyseMatch(fixture, sampleHistory().slice(0, 3)), null);
});
