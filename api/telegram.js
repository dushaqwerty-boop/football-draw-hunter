const WELCOME = [
  "⚽ X-FACTOR",
  "АНАЛИТИКА И ПРОГНОЗЫ НА НИЧЬЮ",
  "",
  "Добро пожаловать! Я анализирую футбольные матчи и ищу кандидатов на ничью.",
  "",
  "Что учитывает модель:",
  "• взвешенную по свежести форму команд;",
  "• показатели дома и в гостях с поправкой на силу соперников;",
  "• ожидаемые голы, частоту ничьих и личные встречи;",
  "• расчётную вероятность ничьей;",
  "• доступные букмекерские коэффициенты и их ценность.",
  "",
  "Важно:",
  "• прогнозы появляются не каждый день — если подходящих матчей нет, я не буду придумывать сигнал;",
  "• модельная вероятность не является гарантией результата;",
  "• проверяй составы, травмы и актуальные коэффициенты самостоятельно.",
  "",
  "Команды:",
  "/start — приветствие",
  "/help — как работает X-FACTOR",
  "/scan — запустить анализ сейчас",
  "/stats — статистика прогнозов и теневых наблюдений",
  "/history — последние опубликованные прогнозы",
  "",
  "Будь на шаг впереди! 🖤💛"
].join("\n");


const KEYBOARD = {
  inline_keyboard: [
    [{ text: "🔎 Запустить анализ", callback_data: "scan" }],
    [
      { text: "📊 Статистика", callback_data: "stats" },
      { text: "📚 История прогнозов", callback_data: "history" }
    ]
  ]
};

const BUTTON_COMMANDS = new Map([
  ["🔎 Запустить анализ", "/scan"],
  ["📊 Статистика", "/stats"],
  ["📚 История прогнозов", "/history"]
]);

const CALLBACK_COMMANDS = new Map([
  ["scan", "/scan"],
  ["stats", "/stats"],
  ["history", "/history"]
]);

async function readForecastHistory() {
  const url = "https://raw.githubusercontent.com/dushaqwerty-boop/football-draw-hunter/main/data/forecast-history.json";
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Не удалось загрузить историю прогнозов (HTTP " + response.status + ")");
  const data = await response.json();
  return Array.isArray(data.predictions) ? data.predictions : [];
}

async function readShadowHistory() {
  const url = "https://raw.githubusercontent.com/dushaqwerty-boop/football-draw-hunter/main/data/shadow-history.json";
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Не удалось загрузить теневую историю (HTTP " + response.status + ")");
  const data = await response.json();
  return Array.isArray(data.observations) ? data.observations : [];
}

function formatStats(predictions, observations = []) {
  const currentPredictions = predictions.filter(item => item.modelVersion === "poisson-v2");
  const settled = currentPredictions.filter(item => item.status === "settled");
  const valuePicks = currentPredictions.filter(item => item.kind === "value").length;
  const watchlistPicks = currentPredictions.filter(item => item.kind === "watchlist").length;
  const currentShadow = observations.filter(item => item.modelVersion === "poisson-v2");
  const settledShadow = currentShadow.filter(item =>
    item.status === "settled" && Number.isFinite(item.brier)
  );
  const shadowWins = settledShadow.filter(item => item.actualDraw).length;
  const shadowBrier = settledShadow.length
    ? settledShadow.reduce((sum, item) => sum + item.brier, 0) / settledShadow.length
    : null;
  const pricedShadow = settledShadow.filter(item =>
    Number.isFinite(item.drawOdds) && Number.isFinite(item.profitUnits)
  );
  const shadowOddsBuckets = [
    { label: "до 3,00", min: 0, max: 3 },
    { label: "3,00–3,49", min: 3, max: 3.5 },
    { label: "3,50–3,99", min: 3.5, max: 4 },
    { label: "4,00+", min: 4, max: Infinity }
  ];
  const shadowBucketLines = shadowOddsBuckets.map(bucket => {
    const sample = pricedShadow.filter(item =>
      item.drawOdds >= bucket.min && item.drawOdds < bucket.max
    );
    if (!sample.length) return bucket.label + ": пока 0 завершённых";
    const wins = sample.filter(item => item.actualDraw).length;
    const profit = sample.reduce((sum, item) => sum + item.profitUnits, 0);
    return bucket.label + ": " + sample.length + " матч. | ничьи " +
      wins + "/" + sample.length + " | виртуальный ROI " +
      (profit >= 0 ? "+" : "") + (profit / sample.length * 100).toFixed(1).replace(".", ",") + "%";
  });
  const shadowEdgeSample = pricedShadow.filter(item => Number.isFinite(item.marketEdge));
  const shadowEdgeBuckets = [
    { label: "до +5 п.п.", min: -Infinity, max: 0.05 },
    { label: "+5–10 п.п.", min: 0.05, max: 0.10 },
    { label: "+10 п.п. и выше", min: 0.10, max: Infinity }
  ];
  const shadowEdgeLines = shadowEdgeBuckets.map(bucket => {
    const sample = shadowEdgeSample.filter(item =>
      item.marketEdge >= bucket.min && item.marketEdge < bucket.max
    );
    if (!sample.length) return bucket.label + ": пока 0 завершённых";
    const wins = sample.filter(item => item.actualDraw).length;
    const profit = sample.reduce((sum, item) => sum + item.profitUnits, 0);
    return bucket.label + ": " + wins + "/" + sample.length +
      " ничьих | виртуальный ROI " +
      (profit >= 0 ? "+" : "") + (profit / sample.length * 100).toFixed(1).replace(".", ",") + "%";
  });
  const wins = settled.filter(item => item.actualDraw).length;
  const priced = settled.filter(item => Number.isFinite(item.profitUnits));
  const profit = priced.reduce((sum, item) => sum + item.profitUnits, 0);
  const roi = priced.length ? (profit / priced.length * 100).toFixed(1).replace(".", ",") + "%" : "пока недостаточно данных";
  const settledValue = settled.filter(item =>
    item.kind === "value" && Number.isFinite(item.drawOdds) &&
    Number.isFinite(item.profitUnits)
  );
  const oddsBuckets = [
    { label: "до 3,00", min: 0, max: 3 },
    { label: "3,00–3,49", min: 3, max: 3.5 },
    { label: "3,50–3,99", min: 3.5, max: 4 },
    { label: "4,00+", min: 4, max: Infinity }
  ];
  const bucketLines = oddsBuckets.map(bucket => {
    const sample = settledValue.filter(item =>
      item.drawOdds >= bucket.min && item.drawOdds < bucket.max
    );
    if (!sample.length) return bucket.label + ": пока 0 завершённых";
    const bucketWins = sample.filter(item => item.actualDraw).length;
    const bucketProfit = sample.reduce((sum, item) => sum + item.profitUnits, 0);
    const bucketRoi = bucketProfit / sample.length * 100;
    return bucket.label + ": " + sample.length + " матч. | ничьи " +
      bucketWins + "/" + sample.length + " | ROI " +
      (bucketRoi >= 0 ? "+" : "") + bucketRoi.toFixed(1).replace(".", ",") + "%";
  });
  const edgeSample = settledValue.filter(item => Number.isFinite(item.marketEdge));
  const edgeBuckets = [
    { label: "до +5 п.п.", min: -Infinity, max: 0.05 },
    { label: "+5–10 п.п.", min: 0.05, max: 0.10 },
    { label: "+10 п.п. и выше", min: 0.10, max: Infinity }
  ];
  const edgeLines = edgeBuckets.map(bucket => {
    const sample = edgeSample.filter(item =>
      item.marketEdge >= bucket.min && item.marketEdge < bucket.max
    );
    if (!sample.length) return bucket.label + ": пока 0 завершённых";
    const edgeWins = sample.filter(item => item.actualDraw).length;
    return bucket.label + ": " + edgeWins + "/" + sample.length + " ничьих";
  });
  return [
    "📊 X-FACTOR | СТАТИСТИКА",
    "",
    "Всего записей в архиве: " + predictions.length,
    "Прогнозы poisson-v2: " + currentPredictions.length +
      " | ценовые сигналы: " + valuePicks + " | watchlist: " + watchlistPicks,
    "Ожидают результата: " + currentPredictions.filter(item => item.status === "pending").length,
    "Завершено: " + settled.length,
    "Угадано ничьих: " + wins,
    "Точность: " + (settled.length ? (wins / settled.length * 100).toFixed(1).replace(".", ",") + "%" : "пока нет данных"),
    "ROI по прогнозам с сохранённым коэффициентом: " + roi,
    "",
    "💹 Результаты по коэффициентам (только завершённые ценовые сигналы):",
    ...bucketLines,
    "Результаты по перевесу модели над рынком:",
    ...edgeLines,
    "",
    "🧪 Теневые наблюдения poisson-v2 (не прогнозы): " + currentShadow.length,
    "Завершено наблюдений: " + settledShadow.length +
      (settledShadow.length ? " | ничьи: " + shadowWins + " (" +
        (shadowWins / settledShadow.length * 100).toFixed(1).replace(".", ",") +
        "%) | Brier: " + (shadowBrier === null ? "н/д" : shadowBrier.toFixed(4)) : ""),
    "Сохранён коэффициент до матча: " + currentShadow.filter(item => Number.isFinite(item.drawOdds)).length +
      " | завершено с коэффициентом: " + pricedShadow.length,
    "Теневые результаты по коэффициентам (виртуально, не ставки):",
    ...shadowBucketLines,
    "Теневые результаты по перевесу над рынком:",
    ...shadowEdgeLines,
    "",
    "Разбивка по коэффициентам и перевесу пока исследовательская: малые выборки не доказывают прибыльность.",
    "Статистика не гарантирует будущую доходность. Теневые наблюдения не являются рекомендациями к ставке."
  ].join("\n");
}
function formatHistory(predictions) {
  if (!predictions.length) return "📚 История прогнозов пока пуста. Когда бот сохранит первый прогноз, он появится здесь.";
  const latest = [...predictions].sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff)).slice(0, 10);
  return [
    "📚 X-FACTOR | ПОСЛЕДНИЕ ПРОГНОЗЫ",
    "",
    ...latest.map((item, index) => {
      const status = item.status === "settled"
        ? (item.actualDraw ? "✅ Ничья" : "❌ Не ничья")
        : "⏳ Ожидает результата";
      const date = item.kickoff ? new Date(item.kickoff).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" }) : "дата не указана";
      const probability = Number.isFinite(item.probability) ? (item.probability * 100).toFixed(1).replace(".", ",") + "%" : "н/д";
      const kind = item.kind === "value" ? "ценовой сигнал" :
        item.kind === "watchlist" ? "watchlist" : "архив";
      return (index + 1) + ". " + item.home + " — " + item.away + "\n" +
        "   " + date + " | вероятность: " + probability + " | " + kind + "\n" +
        "   " + status;
    })
  ].join("\n");
}

const HELP = [
  "📊 КАК РАБОТАЕТ X-FACTOR",
  "",
  "Я ищу футбольные матчи, в которых статистическая модель видит повышенную вероятность ничьей.",
  "",
  "При анализе учитываются:",
  "• свежая форма команд с повышенным весом последних матчей;",
  "• домашние/гостевые показатели и поправка на силу соперников;",
  "• ожидаемые голы, частота ничьих и личные встречи;",
  "• расчётная вероятность ничьей;",
  "• букмекерские коэффициенты — чтобы оценить, есть ли потенциальная ценность у прогноза.",
  "",
  "Как читать прогноз:",
  "• вероятность — оценка модели, а не гарантия;",
  "• коэффициент — ориентир, который нужно перепроверить у букмекера;",
  "• отсутствие прогноза означает, что сейчас нет кандидатов, прошедших фильтры.",
  "",
  "Важно: даже высокая расчётная вероятность не исключает проигрыш. Проверяй составы, травмы и актуальные коэффициенты самостоятельно.",
  "",
  "Команды:",
  "/start — приветствие",
  "/help — эта справка",
  "/scan — запустить анализ сейчас",
  "/stats — статистика и проверка качества модели",
  "/history — последние опубликованные прогнозы",
  "",
  "X-FACTOR — только аналитика ничьих. 🖤💛"
].join("\n");

async function sendTelegram(token, chatId, text, replyMarkup = KEYBOARD) {
  const response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true, reply_markup: replyMarkup }),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error("Telegram sendMessage failed: HTTP " + response.status + " " +
      (result.description || "Unknown error"));
  }
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      res.status(200).json({ ok: false, tokenConfigured: false });
      return;
    }
    try {
      const [meResponse, webhookResponse] = await Promise.all([
        fetch("https://api.telegram.org/bot" + token + "/getMe"),
        fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo")
      ]);
      const [me, initialWebhook] = await Promise.all([meResponse.json(), webhookResponse.json()]);
      let webhook = initialWebhook;

      // Telegram inline buttons arrive as callback_query updates. Keep them enabled
      // alongside normal messages so the visible keyboard can actually work.
      if (webhook.ok && webhook.result.url &&
          !(webhook.result.allowed_updates || []).includes("callback_query")) {
        const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
        const setWebhookBody = {
          url: webhook.result.url,
          allowed_updates: ["message", "callback_query"]
        };
        if (webhookSecret) setWebhookBody.secret_token = webhookSecret;

        const setWebhookResponse = await fetch("https://api.telegram.org/bot" + token + "/setWebhook", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(setWebhookBody),
          signal: AbortSignal.timeout(10000)
        });
        const setWebhookResult = await setWebhookResponse.json();
        if (setWebhookResponse.ok && setWebhookResult.ok) {
          const refreshed = await fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo", {
            signal: AbortSignal.timeout(10000)
          });
          webhook = await refreshed.json();
          console.info("Telegram webhook updated to receive message and callback_query updates");
        } else {
          console.error("Telegram setWebhook failed:", setWebhookResult.description || setWebhookResponse.status);
        }
      }

      res.status(200).json({
        ok: true,
        tokenConfigured: true,
        bot: me.ok ? me.result.username : null,
        getMeOk: me.ok,
        webhookOk: webhook.ok,
        webhook: webhook.ok ? {
          url: webhook.result.url,
          hasCustomCertificate: webhook.result.has_custom_certificate,
          pendingUpdateCount: webhook.result.pending_update_count,
          lastErrorDate: webhook.result.last_error_date || null,
          lastErrorMessage: webhook.result.last_error_message || null,
          allowedUpdates: webhook.result.allowed_updates || null
        } : null,
        telegramError: !me.ok ? me.description : (!webhook.ok ? webhook.description : null)
      });
    } catch (error) {
      res.status(200).json({ ok: false, tokenConfigured: true, error: error.message });
    }
    return;
  }

  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  console.info("Telegram webhook update received");

  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const receivedSecret = req.headers["x-telegram-bot-api-secret-token"];
  if (!expectedSecret || receivedSecret !== expectedSecret) {
    res.status(401).send("Unauthorized");
    return;
  }

  const update = req.body || {};
  const callbackQuery = update.callback_query;
  const message = update.message || (callbackQuery && callbackQuery.message);
  const chatId = message && message.chat && message.chat.id;
  const messageText = typeof (update.message && update.message.text) === "string"
    ? update.message.text.trim()
    : "";
  const callbackData = callbackQuery && typeof callbackQuery.data === "string"
    ? callbackQuery.data
    : "";

  if (!chatId || (!messageText && !callbackData)) {
    res.status(200).json({ ok: true });
    return;
  }

  const normalizedText = callbackData
    ? (CALLBACK_COMMANDS.get(callbackData) || "")
    : (BUTTON_COMMANDS.get(messageText) || messageText);
  const command = normalizedText ? normalizedText.split(/\s+/)[0].split("@")[0].toLowerCase() : "";
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("TELEGRAM_BOT_TOKEN is not configured");
    res.status(200).json({ ok: true });
    return;
  }

  try {
    let replyText;
    if (command === "/start") {
      replyText = WELCOME;
      try {
        await fetch("https://api.telegram.org/bot" + token + "/setMyCommands", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ commands: [
            { command: "start", description: "Открыть главное меню" },
            { command: "help", description: "Как работает X-FACTOR" },
            { command: "scan", description: "Запустить анализ" },
            { command: "stats", description: "Статистика прогнозов" },
            { command: "history", description: "История прогнозов" }
          ] }),
          signal: AbortSignal.timeout(10000)
        });
      } catch (error) {
        console.error("Не удалось обновить меню команд:", error.message);
      }
    } else if (command === "/help") {
      replyText = HELP;
    } else if (command === "/stats" || command === "/history") {
      try {
        const predictions = await readForecastHistory();
        if (command === "/stats") {
          const observations = await readShadowHistory();
          replyText = formatStats(predictions, observations);
        } else {
          replyText = formatHistory(predictions);
        }
      } catch (error) {
        console.error("Forecast history read failed:", error.message);
        replyText = "⚠️ Не удалось загрузить историю прогнозов. Попробуй немного позже.";
      }
    } else if (command === "/myid") {
      replyText = "Твой Telegram chat ID: " + chatId + "\\nДобавь его в Vercel как XFACTOR_ADMIN_CHAT_ID, чтобы только ты мог запускать ручной анализ.";
    } else if (command === "/scan") {
      const adminChatId = (process.env.XFACTOR_ADMIN_CHAT_ID || "").trim();
      if (!adminChatId || String(chatId) !== adminChatId) {
        replyText = "🔒 Ручной запуск анализа доступен только администратору. Для настройки отправь /myid и добавь полученный ID в Vercel (XFACTOR_ADMIN_CHAT_ID).";
      } else {
      const githubToken = process.env.GITHUB_ACTIONS_TOKEN;
      if (!githubToken) {
        replyText = [
          "⚙️ Ручной запуск почти готов.",
          "",
          "Нужно добавить в Vercel Production переменную GITHUB_ACTIONS_TOKEN — GitHub fine-grained token с доступом только к репозиторию dushaqwerty-boop/football-draw-hunter и разрешением Actions: Read and write.",
          "",
          "После добавления переменной команда /scan будет запускать полный анализ 15 турниров."
        ].join("\n");
      } else {
        const dispatchResponse = await fetch(
          "https://api.github.com/repos/dushaqwerty-boop/football-draw-hunter/actions/workflows/daily.yml/dispatches",
          {
            method: "POST",
            headers: {
              "Accept": "application/vnd.github+json",
              "Authorization": "Bearer " + githubToken,
              "X-GitHub-Api-Version": "2022-11-28",
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ ref: "main" }),
            signal: AbortSignal.timeout(10000)
          }
        );
        if (dispatchResponse.status === 204) {
          replyText = "🔎 X-FACTOR: ручной анализ запущен!\n\nПроверяю 15 турниров и ближайшие 10 дней. Результат придёт сюда отдельным сообщением, как только анализ завершится. 🖤💛";
          console.info("Manual X-FACTOR scan dispatched by Telegram chat");
        } else {
          const details = await dispatchResponse.text();
          console.error("GitHub workflow dispatch failed:", dispatchResponse.status, details.slice(0, 500));
          replyText = "⚠️ Не удалось запустить анализ через GitHub (HTTP " +
            dispatchResponse.status + "). Проверь GITHUB_ACTIONS_TOKEN и права Actions: Read and write.";
        }
      }
      }
    } else {
      res.status(200).json({ ok: true });
      return;
    }

    let delivered = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await sendTelegram(token, chatId, replyText);
        console.info("Telegram reply sent successfully:", command);
        delivered = true;
        break;
      } catch (error) {
        console.error("Telegram reply attempt failed:", attempt, error.message);
      }
    }
    if (!delivered) console.error("Telegram reply was not delivered after retries:", command);
    if (callbackQuery && callbackQuery.id) {
      try {
        await fetch("https://api.telegram.org/bot" + token + "/answerCallbackQuery", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callback_query_id: callbackQuery.id }),
          signal: AbortSignal.timeout(10000)
        });
      } catch (error) {
        console.error("Telegram callback acknowledgement failed:", error.message);
      }
    }
  } catch (error) {
    console.error("Webhook handler error:", error.message);
  }

  res.status(200).json({ ok: true });
}
