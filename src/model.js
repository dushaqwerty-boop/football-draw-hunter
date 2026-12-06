const FORM_SIZE = 8;
const RECENCY_DECAY = 0.88;

export function average(values, fallback) {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : fallback;
}

function weightedAverage(values, fallback, decay = RECENCY_DECAY) {
  if (!values.length) return fallback;
  let weighted = 0;
  let totalWeight = 0;
  values.forEach((value, index) => {
    const weight = decay ** index;
    weighted += value * weight;
    totalWeight += weight;
  });
  return totalWeight ? weighted / totalWeight : fallback;
}

function validResult(match) {
  return match.completed &&
    Number.isFinite(match.homeScore) &&
    Number.isFinite(match.awayScore) &&
    match.date instanceof Date &&
    !Number.isNaN(match.date.getTime());
}

function opponentAdjustedScore(teamId, match, results, leagueGoals) {
  const isHome = match.homeId === teamId;
  let scored = isHome ? match.homeScore : match.awayScore;
  let conceded = isHome ? match.awayScore : match.homeScore;
  const opponentId = isHome ? match.awayId : match.homeId;
  const opponentHistory = results
    .filter(prior => validResult(prior) && prior.date < match.date &&
      (prior.homeId === opponentId || prior.awayId === opponentId))
    .sort((a, b) => b.date - a.date)
    .slice(0, 10);

  if (opponentHistory.length >= 3) {
    const opponentScored = weightedAverage(opponentHistory.map(prior =>
      prior.homeId === opponentId ? prior.homeScore : prior.awayScore
    ), leagueGoals);
    const opponentConceded = weightedAverage(opponentHistory.map(prior =>
      prior.homeId === opponentId ? prior.awayScore : prior.homeScore
    ), leagueGoals);
    const attackAdjustment = Math.max(0.75, Math.min(1.25,
      leagueGoals / Math.max(0.4, opponentConceded)));
    const defenceAdjustment = Math.max(0.75, Math.min(1.25,
      leagueGoals / Math.max(0.4, opponentScored)));
    scored *= attackAdjustment;
    conceded *= defenceAdjustment;
  }
  return { scored, conceded, venue: isHome ? "home" : "away" };
}

export function teamForm(teamId, side, results, adjustForOpponents = false) {
  const history = results
    .filter(match => validResult(match) && match.date < new Date(8640000000000000) &&
      (match.homeId === teamId || match.awayId === teamId))
    .sort((a, b) => b.date - a.date)
    .slice(0, FORM_SIZE);
  const leagueGoals = weightedAverage(
    history.flatMap(match => [match.homeScore, match.awayScore]), 1.25
  );
  const all = history.map(match => adjustForOpponents
    ? opponentAdjustedScore(teamId, match, results, leagueGoals)
    : {
        scored: match.homeId === teamId ? match.homeScore : match.awayScore,
        conceded: match.homeId === teamId ? match.awayScore : match.homeScore,
        venue: match.homeId === teamId ? "home" : "away"
      }
  );
  const venueMatches = all.filter(item => item.venue === side);
  const scored = weightedAverage(all.map(item => item.scored), 1.25);
  const conceded = weightedAverage(all.map(item => item.conceded), 1.25);
  const venueScored = weightedAverage(venueMatches.map(item => item.scored), scored);
  const venueConceded = weightedAverage(venueMatches.map(item => item.conceded), conceded);
  const drawRate = weightedAverage(history.map(match =>
    match.homeScore === match.awayScore ? 1 : 0
  ), 0.26);
  const points = history.slice(0, 5).map(match => {
    const isHome = match.homeId === teamId;
    const scoredGoals = isHome ? match.homeScore : match.awayScore;
    const concededGoals = isHome ? match.awayScore : match.homeScore;
    return scoredGoals > concededGoals ? "В" :
      scoredGoals < concededGoals ? "П" : "Н";
  });

  return {
    matches: all.length,
    venueMatches: venueMatches.length,
    scored,
    conceded,
    venueScored,
    venueConceded,
    drawRate,
    form: points.join("")
  };
}

export function poisson(lambda, goals) {
  if (!Number.isFinite(lambda) || lambda < 0 || !Number.isInteger(goals) || goals < 0) {
    return 0;
  }
  let probability = Math.exp(-lambda);
  for (let i = 1; i <= goals; i++) probability *= lambda / i;
  return probability;
}

export function drawProbability(homeExpected, awayExpected) {
  if (![homeExpected, awayExpected].every(value =>
    Number.isFinite(value) && value >= 0
  )) return 0;
  let probability = 0;
  for (let goals = 0; goals <= 10; goals++) {
    probability += poisson(homeExpected, goals) * poisson(awayExpected, goals);
  }
  return Math.max(0, Math.min(1, probability));
}

function dataReliability(home, away) {
  // Coverage is a measure of available observations, never a success probability.
  const matchCoverage = (home.matches / FORM_SIZE + away.matches / FORM_SIZE) / 2;
  const venueCoverage = (
    Math.min(home.venueMatches, 5) / 5 +
    Math.min(away.venueMatches, 5) / 5
  ) / 2;
  const score = Math.round(100 * (
    0.65 * Math.min(1, matchCoverage) +
    0.35 * Math.min(1, venueCoverage)
  ));
  return {
    score,
    label: score >= 75 ? "повышенная" : score >= 55 ? "средняя" : "низкая"
  };
}

function venueDrawRate(teamId, side, results, leagueRate) {
  const matches = results
    .filter(match => validResult(match) &&
      (side === "home" ? match.homeId === teamId : match.awayId === teamId))
    .sort((a, b) => b.date - a.date)
    .slice(0, 10);
  const draws = matches.map(match => match.homeScore === match.awayScore ? 1 : 0);
  const priorMatches = 7;
  return {
    matches: matches.length,
    rate: (draws.reduce((sum, value) => sum + value, 0) +
      leagueRate * priorMatches) / (matches.length + priorMatches)
  };
}

function headToHeadDrawRate(homeId, awayId, results, leagueRate) {
  const meetings = results
    .filter(match => validResult(match) &&
      ((match.homeId === homeId && match.awayId === awayId) ||
       (match.homeId === awayId && match.awayId === homeId)))
    .sort((a, b) => b.date - a.date)
    .slice(0, 6);
  const draws = meetings.filter(match => match.homeScore === match.awayScore).length;
  const priorMeetings = 5;
  return {
    matches: meetings.length,
    rate: (draws + leagueRate * priorMeetings) / (meetings.length + priorMeetings)
  };
}

function strengthFactor(value, baseline, sampleSize, priorMatches = 5) {
  const safeBaseline = Math.max(0.25, baseline);
  const shrunk = (value * sampleSize + safeBaseline * priorMatches) /
    (sampleSize + priorMatches);
  return Math.max(0.65, Math.min(1.45, shrunk / safeBaseline));
}

export function analyseMatch(match, results, adjustForOpponents = false) {
  // Strictly exclude the fixture itself and all future results to prevent data leakage.
  const history = results.filter(result =>
    validResult(result) && result.date < match.date
  );
  const home = teamForm(match.homeId, "home", history, adjustForOpponents);
  const away = teamForm(match.awayId, "away", history, adjustForOpponents);
  if (home.matches < 4 || away.matches < 4) return null;

  const leagueHomeGoals = weightedAverage(
    history.sort((a, b) => b.date - a.date).map(result => result.homeScore), 1.35
  );
  const leagueAwayGoals = weightedAverage(
    history.map(result => result.awayScore), 1.10
  );
  const homeAttack = strengthFactor(home.venueScored, leagueHomeGoals, home.venueMatches);
  const awayDefence = strengthFactor(away.venueConceded, leagueHomeGoals, away.venueMatches);
  const awayAttack = strengthFactor(away.venueScored, leagueAwayGoals, away.venueMatches);
  const homeDefence = strengthFactor(home.venueConceded, leagueAwayGoals, home.venueMatches);

  const homeExpected = Math.min(3.5, Math.max(0.15,
    leagueHomeGoals * homeAttack * awayDefence));
  const awayExpected = Math.min(3.5, Math.max(0.15,
    leagueAwayGoals * awayAttack * homeDefence));
  const poissonProbability = drawProbability(homeExpected, awayExpected);

  const leagueRate = average(history.map(result =>
    result.homeScore === result.awayScore ? 1 : 0
  ), 0.26);
  const homeDrawProfile = venueDrawRate(match.homeId, "home", history, leagueRate);
  const awayDrawProfile = venueDrawRate(match.awayId, "away", history, leagueRate);
  const venueDrawSignal = (homeDrawProfile.rate + awayDrawProfile.rate) / 2;
  const overallDrawSignal = (home.drawRate + away.drawRate) / 2;
  const headToHead = headToHeadDrawRate(match.homeId, match.awayId, history, leagueRate);

  // The added signals are deliberately shrunk and low-weighted; backtests decide whether
  // this candidate blend should ever replace the baseline model.
  const probability = 0.82 * poissonProbability +
    0.10 * venueDrawSignal +
    0.05 * overallDrawSignal +
    0.03 * headToHead.rate;

  return {
    ...match,
    home,
    away,
    homeExpected,
    awayExpected,
    homeDrawRate: homeDrawProfile.rate,
    awayDrawRate: awayDrawProfile.rate,
    headToHeadDrawRate: headToHead.rate,
    headToHeadMatches: headToHead.matches,
    probability: Math.max(0, Math.min(1, probability)),
    reliability: dataReliability(home, away)
  };
}
