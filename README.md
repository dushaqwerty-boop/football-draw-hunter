# X-FACTOR — Прогнозы на ничью

Telegram-бот с аналитикой футбольных матчей и кандидатами на ничью.

## What it does

- Scans 15 competitions: England, Spain, Germany, Italy, France, Netherlands, Portugal, UEFA Champions League, UEFA Europa League, Scotland, Belgium, Turkey, MLS, Brazil and Argentina.
- Downloads recent results and upcoming fixtures from ESPN's public scoreboard feed.
- Uses each team's last eight completed matches with recency weighting, separate home/away splits, opponent-strength adjustment and Bayesian shrinkage toward league scoring rates.
- Estimates expected goals from league baselines and opponent-adjusted attack/defence strengths; calculates draw probability with a Poisson model and adds low-weight venue, overall draw-rate and head-to-head signals. The current model version is `poisson-v2`.
- Sends up to three statistical candidates only when the model estimate is at least 30% and data coverage is at least 55/100. This is a research/watchlist threshold, not a high-confidence probability. When the Odds API key is configured, value screening requires fresh (six hours or newer) quotes from at least three distinct bookmakers and estimated value of at least 8%; otherwise the message is explicitly labelled as a statistical watchlist.
- Saves every sent pick with its original probability and quoted odds in `data/forecast-history.json`.
- Checks completed fixtures automatically and calculates hit rate and simulated flat-stake ROI (1 unit per pick).
- Runs a rolling historical validation over the most recent 270 days, preceded by a 95-day warm-up history window.
- Records up to three shadow observations in each 5-point probability band from 15% to 50%, then settles them against final scores. These are research observations, not public picks or betting recommendations.
- Shows both published-pick statistics and shadow-model validation in the Telegram `/stats` command.
- Keeps shadow-model metrics separated by model version so historical observations from `poisson-v1` are not mixed with `poisson-v2`.
- Rejects missing, malformed or stale bookmaker quotes and uses the median no-vig market probability across distinct bookmakers.

The 30% threshold is a research/watchlist filter, not a calibrated probability or guarantee. The model is under evaluation and must not be treated as a betting system until prospective results establish calibration and value. Shadow observations are collected to evaluate calibration; they must not be interpreted as picks. The rolling test reports how often selected historical fixtures actually ended in a draw and the Brier score; a small sample is not reliable evidence. Simulated ROI uses the odds saved when a pick was first recorded and a flat 1-unit stake; it does not represent actual betting activity. Check team news, lineups, motivation and market odds independently. ESPN's feed is unofficial and may change.

## GitHub Actions secrets

In **Settings → Secrets and variables → Actions**, create:

- `TELEGRAM_BOT_TOKEN`: token from BotFather (keep it private).
- `TELEGRAM_CHAT_ID`: numeric chat ID or channel ID where the bot is allowed to post.

Never put credentials in source files or send them in chat.

## Run

GitHub Actions supports manual runs and a daily scheduled run at 06:00 UTC. Each run persists the pick history to the repository. Updating `src/index.js` also triggers a run.

The workflow checks JavaScript syntax and runs built-in Node.js model unit tests before starting the bot.
