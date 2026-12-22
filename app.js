(function () {
  "use strict";

  const DATA = window.EXAM_DATA;
  const STORAGE_KEY = "spask_exam_trainer_v1";
  const LETTERS = ["А", "Б", "В", "Г", "Д"];

  // ================= STATE =================
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          theory: parsed.theory || {},
          practice: parsed.practice || {},
          tickets: parsed.tickets || {},
          attempts: parsed.attempts || 0,
          correctCount: parsed.correctCount || 0
        };
      }
    } catch (e) {
      // Ignore storage errors in restricted environments
    }
    return { theory: {}, practice: {}, tickets: {}, attempts: 0, correctCount: 0 };
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Ignore
    }
    updateGlobalStats();
  }

  // Session states
  let theorySession = { list: [], index: 0, answered: false, sessionScore: 0 };
  let practiceSession = { list: [], index: 0, mode: "input", answered: false };
  let ticketSession = null;
  let mistakeSession = { list: [], index: 0, answered: false };

  // ================= HELPERS =================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function getTopicById(id) {
    return DATA.TOPICS.find(t => t.id === id) || DATA.TOPICS[0];
  }

  function getTaskById(id) {
    return DATA.PRACTICE_TASKS.find(t => t.id === id);
  }

  function parseUserNumber(raw) {
    if (typeof raw !== "string") return NaN;
    const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
    if (!cleaned) return NaN;
    return Number(cleaned);
  }

  function isNumericMatch(userVal, task) {
    if (Number.isNaN(userVal)) return false;
    const tol = task.tolerance != null ? task.tolerance : 0.05;
    return Math.abs(userVal - task.answer) <= tol;
  }

  function formatNumberRu(num) {
    return String(num).replace(".", ",");
  }

  function getMistakeItems() {
    const items = [];
    DATA.THEORY_QUESTIONS.forEach(q => {
      if (state.theory[q.id] === "err") {
        items.push({ kind: "theory", item: q });
      }
    });
    DATA.PRACTICE_TASKS.forEach(t => {
      if (state.practice[t.id] === "err") {
        items.push({ kind: "practice", item: t });
      }
    });
    return items;
  }

  function prepareShuffledOptions(options, correctIndex) {
    const tagged = options.map((text, idx) => ({ text, isCorrect: idx === correctIndex }));
    const shuffled = shuffleArray(tagged);
    return {
      options: shuffled.map(x => x.text),
      correctIndex: shuffled.findIndex(x => x.isCorrect)
    };
  }

  // ================= NAVIGATION =================
  function switchView(viewName) {
    document.querySelectorAll(".nav-tab").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    document.querySelectorAll(".view").forEach(sec => {
      sec.classList.toggle("active", sec.id === "view-" + viewName);
    });

    if (viewName === "dashboard") renderDashboard();
    if (viewName === "tickets") renderTicketsGrid();
    if (viewName === "mistakes") initMistakesView();
    if (viewName === "reference") renderReference();
  }

  // ================= GLOBAL STATS & DASHBOARD =================
  function updateGlobalStats() {
    const theoryOk = Object.values(state.theory).filter(v => v === "ok").length;
    const practiceOk = Object.values(state.practice).filter(v => v === "ok").length;
    const mistakes = getMistakeItems().length;

    document.getElementById("statSolved").textContent = String(theoryOk + practiceOk);
    document.getElementById("statMistakes").textContent = String(mistakes);
    document.getElementById("navMistakeCount").textContent = String(mistakes);

    if (state.attempts > 0) {
      const pct = Math.round((state.correctCount / state.attempts) * 100);
      document.getElementById("statAccuracy").textContent = pct + "%";
    } else {
      document.getElementById("statAccuracy").textContent = "—";
    }
  }

  function renderDashboard() {
    const totalTheory = DATA.THEORY_QUESTIONS.length;
    const solvedTheory = Object.values(state.theory).filter(v => v === "ok").length;
    const totalPractice = DATA.PRACTICE_TASKS.length;
    const solvedPractice = Object.values(state.practice).filter(v => v === "ok").length;
    const totalTickets = DATA.TICKETS.length;
    const passedTickets = Object.values(state.tickets).filter(t => t && t.passed).length;

    document.getElementById("dashTheoryProgress").textContent = `${solvedTheory} / ${totalTheory}`;
    document.getElementById("dashTheoryBar").style.width = `${(solvedTheory / totalTheory) * 100}%`;

    document.getElementById("dashPracticeProgress").textContent = `${solvedPractice} / ${totalPractice}`;
    document.getElementById("dashPracticeBar").style.width = `${(solvedPractice / totalPractice) * 100}%`;

    document.getElementById("dashTicketsProgress").textContent = `${passedTickets} / ${totalTickets}`;
    document.getElementById("dashTicketsBar").style.width = `${(passedTickets / totalTickets) * 100}%`;

    const grid = document.getElementById("dashboardTopicsGrid");
    grid.innerHTML = DATA.TOPICS.map(topic => {
      const qs = DATA.THEORY_QUESTIONS.filter(q => q.topic === topic.id);
      const ok = qs.filter(q => state.theory[q.id] === "ok").length;
      const err = qs.filter(q => state.theory[q.id] === "err").length;
      const pct = qs.length ? Math.round((ok / qs.length) * 100) : 0;

      return `
        <div class="topic-card">
          <div>
            <div class="topic-num">${topic.id <= 10 ? "Тема " + topic.id : "Дополнительно"} · ${escapeHtml(topic.pages)}</div>
            <div class="topic-title">${escapeHtml(topic.shortTitle)}</div>
            <div class="topic-meta">Освоено: ${ok} из ${qs.length}${err ? ` · ошибок: ${err}` : ""}</div>
            <div class="progress-bar" style="margin-top:8px;">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
          <div style="display:flex; gap:8px; margin-top:4px;">
            <button class="btn btn-outline btn-sm" data-open-topic="${topic.id}">Тест по теме</button>
            <button class="btn btn-ghost btn-sm" data-ref-topic="${topic.id}">Конспект</button>
          </div>
        </div>
      `;
    }).join("");

    grid.querySelectorAll("[data-open-topic]").forEach(btn => {
      btn.addEventListener("click", () => {
        const tid = btn.getAttribute("data-open-topic");
        document.getElementById("theoryTopicSelect").value = tid;
        startTheorySession();
        switchView("theory");
      });
    });

    grid.querySelectorAll("[data-ref-topic]").forEach(btn => {
      btn.addEventListener("click", () => {
        const tid = Number(btn.getAttribute("data-ref-topic"));
        const t = getTopicById(tid);
        document.getElementById("refSearchInput").value = t.shortTitle;
        switchView("reference");
      });
    });
  }

  // ================= THEORY QUIZ =================
  function populateTheorySelect() {
    const sel = document.getElementById("theoryTopicSelect");
    const opts = [`<option value="all">Все темы (${DATA.THEORY_QUESTIONS.length} вопросов)</option>`];
    DATA.TOPICS.forEach(t => {
      const cnt = DATA.THEORY_QUESTIONS.filter(q => q.topic === t.id).length;
      const label = t.id <= 10 ? `Тема ${t.id}: ${t.shortTitle} (${cnt})` : `${t.shortTitle} (${cnt})`;
      opts.push(`<option value="${t.id}">${escapeHtml(label)}</option>`);
    });
    sel.innerHTML = opts.join("");
  }

  function startTheorySession() {
    const topicVal = document.getElementById("theoryTopicSelect").value;
    const orderVal = document.getElementById("theoryOrderSelect").value;

    let list = DATA.THEORY_QUESTIONS.filter(q => topicVal === "all" || q.topic === Number(topicVal));
    if (orderVal === "unsolved") {
      list = list.filter(q => state.theory[q.id] !== "ok");
    }
    if (orderVal === "shuffle") {
      list = shuffleArray(list);
    }

    theorySession = {
      list,
      index: 0,
      answered: false,
      sessionScore: 0
    };
    renderTheoryQuestion();
  }

  function renderTheoryQuestion() {
    const container = document.getElementById("theoryContainer");
    if (!theorySession.list.length) {
      container.innerHTML = `
        <div class="card">
          <h3>Все вопросы в этом фильтре уже решены верно!</h3>
          <p class="muted">Выберите «По порядку» или «Вперемешку», чтобы повторить тему, либо перейдите к другой теме.</p>
          <button class="btn btn-primary" id="btnTheoryShowAll">Показать все вопросы темы</button>
        </div>
      `;
      document.getElementById("btnTheoryShowAll").addEventListener("click", () => {
        document.getElementById("theoryOrderSelect").value = "sequential";
        startTheorySession();
      });
      return;
    }

    if (theorySession.index >= theorySession.list.length) {
      const total = theorySession.list.length;
      const score = theorySession.sessionScore;
      const pct = Math.round((score / total) * 100);
      container.innerHTML = `
        <div class="card">
          <div class="result-banner">
            <div class="grade-circle ${pct >= 75 ? "good" : "bad"}">${pct}%</div>
            <h2 style="margin:6px 0;">Тест завершён</h2>
            <p class="muted">Правильных ответов: <strong>${score} из ${total}</strong></p>
          </div>
          <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
            <button class="btn btn-primary" id="btnTheoryRestart">Пройти ещё раз</button>
            <button class="btn btn-outline" id="btnTheoryGoMistakes">Перейти к работе над ошибками</button>
          </div>
        </div>
      `;
      document.getElementById("btnTheoryRestart").addEventListener("click", startTheorySession);
      document.getElementById("btnTheoryGoMistakes").addEventListener("click", () => switchView("mistakes"));
      return;
    }

    const q = theorySession.list[theorySession.index];
    const topic = getTopicById(q.topic);
    const prepared = prepareShuffledOptions(q.options, q.correct);
    theorySession.answered = false;

    container.innerHTML = `
      <div class="card">
        <div class="quiz-header">
          <div>
            <span class="pill">${escapeHtml(topic.id <= 10 ? "Тема " + topic.id + " · " + topic.shortTitle : topic.shortTitle)}</span>
            ${q.type === "trap" ? '<span class="pill pill-amber" style="margin-left:6px;">Ловушка на экзамене</span>' : ""}
          </div>
          <span class="muted">Вопрос ${theorySession.index + 1} из ${theorySession.list.length}</span>
        </div>

        <div class="question-text">${escapeHtml(q.question)}</div>

        <div class="options-list" id="theoryOptions">
          ${prepared.options.map((opt, idx) => `
            <button class="option-btn" data-opt-idx="${idx}">
              <span class="option-letter">${LETTERS[idx]}</span>
              <span>${escapeHtml(opt)}</span>
            </button>
          `).join("")}
        </div>

        <div id="theoryFeedback"></div>

        <div class="quiz-footer">
          <button class="btn btn-ghost btn-sm" id="btnTheoryPrev" ${theorySession.index === 0 ? "disabled" : ""}>← Предыдущий</button>
          <button class="btn btn-primary" id="btnTheoryNext" disabled>
            ${theorySession.index + 1 === theorySession.list.length ? "Завершить тест" : "Следующий вопрос →"}
          </button>
        </div>
      </div>
    `;

    const optsWrap = document.getElementById("theoryOptions");
    optsWrap.querySelectorAll(".option-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        if (theorySession.answered) return;
        theorySession.answered = true;
        const chosen = Number(btn.getAttribute("data-opt-idx"));
        const isRight = chosen === prepared.correctIndex;

        state.attempts += 1;
        if (isRight) {
          state.correctCount += 1;
          state.theory[q.id] = "ok";
          theorySession.sessionScore += 1;
        } else {
          state.theory[q.id] = "err";
        }
        saveState();

        optsWrap.querySelectorAll(".option-btn").forEach((b, i) => {
          b.disabled = true;
          if (i === prepared.correctIndex) b.classList.add("correct");
          if (i === chosen && !isRight) b.classList.add("wrong");
        });

        const correctText = prepared.options[prepared.correctIndex];
        document.getElementById("theoryFeedback").innerHTML = `
          <div class="explanation-box ${isRight ? "is-correct" : "is-wrong"}">
            <div class="explanation-title">${isRight ? "✓ Верно!" : "✗ Ошибка — разберём правильный ответ"}</div>
            ${!isRight ? `<div class="explanation-correct-answer"><strong>Правильный ответ:</strong> ${escapeHtml(correctText)}</div>` : ""}
            <p class="explanation-body">${escapeHtml(q.explanation)}</p>
            ${q.formula ? `<div class="formula-chip">${escapeHtml(q.formula)}</div>` : ""}
          </div>
        `;
        document.getElementById("btnTheoryNext").disabled = false;
      });
    });

    document.getElementById("btnTheoryPrev").addEventListener("click", () => {
      if (theorySession.index > 0) {
        theorySession.index -= 1;
        renderTheoryQuestion();
      }
    });

    document.getElementById("btnTheoryNext").addEventListener("click", () => {
      theorySession.index += 1;
      renderTheoryQuestion();
    });
  }

  // ================= PRACTICE (44 TASKS) =================
  function populatePracticeSelect() {
    const sel = document.getElementById("practiceSectionSelect");
    const sections = Array.from(new Set(DATA.PRACTICE_TASKS.map(t => t.section)));
    const opts = [`<option value="all">Все разделы (44 задачи)</option>`];
    sections.forEach(sec => {
      const cnt = DATA.PRACTICE_TASKS.filter(t => t.section === sec).length;
      opts.push(`<option value="${escapeHtml(sec)}">${escapeHtml(sec)} (${cnt})</option>`);
    });
    sel.innerHTML = opts.join("");
  }

  function startPracticeSession() {
    const secVal = document.getElementById("practiceSectionSelect").value;
    const modeVal = document.getElementById("practiceModeSelect").value;
    const list = DATA.PRACTICE_TASKS.filter(t => secVal === "all" || t.section === secVal);
    practiceSession = {
      list,
      index: 0,
      mode: modeVal,
      answered: false
    };
    renderPracticeTask();
  }

  function renderPracticeTask() {
    const container = document.getElementById("practiceContainer");
    const task = practiceSession.list[practiceSession.index];
    if (!task) return;
    practiceSession.answered = false;

    const dotsHtml = practiceSession.list.map((t, idx) => {
      const st = state.practice[t.id];
      const cls = [
        "task-dot",
        idx === practiceSession.index ? "current" : "",
        st === "ok" ? "solved-ok" : (st === "err" ? "solved-bad" : "")
      ].join(" ");
      return `<button class="${cls}" data-task-idx="${idx}" title="Задача №${t.id}">${t.id}</button>`;
    }).join("");

    let interactionHtml = "";
    let preparedChoices = null;

    if (practiceSession.mode === "input") {
      interactionHtml = `
        <div class="numeric-row">
          <input type="text" id="practiceNumInput" class="num-input" placeholder="Введите число" autocomplete="off">
          <span class="unit-label">${escapeHtml(task.unit)}</span>
          <button class="btn btn-primary" id="btnCheckPracticeNum">Проверить</button>
          <button class="btn btn-ghost btn-sm" id="btnShowPracticeHint">Подсказать формулу</button>
        </div>
        <div id="practiceHintBox" class="hidden" style="margin-top:10px;">
          <span class="formula-chip">Формула: ${escapeHtml(task.formula)}</span>
        </div>
      `;
    } else {
      preparedChoices = prepareShuffledOptions(task.choices, 0);
      interactionHtml = `
        <div class="options-list" id="practiceOptions">
          ${preparedChoices.options.map((opt, idx) => `
            <button class="option-btn" data-opt-idx="${idx}">
              <span class="option-letter">${LETTERS[idx]}</span>
              <span>${escapeHtml(opt)}</span>
            </button>
          `).join("")}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="card">
        <div class="task-dots" id="practiceDots">${dotsHtml}</div>
        <div class="quiz-header">
          <div>
            <span class="pill pill-teal">Задача №${task.id} · ${escapeHtml(task.section)}</span>
            <span class="pill" style="margin-left:6px;">Тема ${task.topic}</span>
          </div>
          <span class="muted">${practiceSession.index + 1} из ${practiceSession.list.length}</span>
        </div>

        <div class="question-text">${escapeHtml(task.text)}</div>
        ${interactionHtml}
        <div id="practiceFeedback"></div>

        <div class="quiz-footer">
          <button class="btn btn-ghost btn-sm" id="btnPracticePrev" ${practiceSession.index === 0 ? "disabled" : ""}>← Предыдущая</button>
          <button class="btn btn-primary" id="btnPracticeNext" ${practiceSession.index + 1 >= practiceSession.list.length ? "disabled" : ""}>Следующая задача →</button>
        </div>
      </div>
    `;

    document.getElementById("practiceDots").querySelectorAll(".task-dot").forEach(dot => {
      dot.addEventListener("click", () => {
        practiceSession.index = Number(dot.getAttribute("data-task-idx"));
        renderPracticeTask();
      });
    });

    function showPracticeResult(isRight, userDisplay) {
      state.attempts += 1;
      if (isRight) {
        state.correctCount += 1;
        state.practice[task.id] = "ok";
      } else {
        state.practice[task.id] = "err";
      }
      saveState();

      // Refresh current dot color
      const dot = container.querySelector(`.task-dot[data-task-idx="${practiceSession.index}"]`);
      if (dot) {
        dot.classList.remove("solved-ok", "solved-bad");
        dot.classList.add(isRight ? "solved-ok" : "solved-bad");
      }

      const correctStr = `${formatNumberRu(task.answer)} ${task.unit === "(безразм.)" || task.unit === "(доли)" ? "" : task.unit}`.trim();
      document.getElementById("practiceFeedback").innerHTML = `
        <div class="explanation-box ${isRight ? "is-correct" : "is-wrong"}">
          <div class="explanation-title">${isRight ? "✓ Верно!" : "✗ Ошибка — проверьте расчёт"}</div>
          ${!isRight ? `<div class="explanation-correct-answer"><strong>Ваш ответ:</strong> ${escapeHtml(userDisplay)} &nbsp;|&nbsp; <strong>Правильный ответ:</strong> ${escapeHtml(correctStr)}</div>` : ""}
          <p class="explanation-body"><strong>Решение:</strong> ${escapeHtml(task.solution)}</p>
          <p class="explanation-body">${escapeHtml(task.explanation)}</p>
          <div class="formula-chip">${escapeHtml(task.formula)}</div>
        </div>
      `;
    }

    if (practiceSession.mode === "input") {
      const inp = document.getElementById("practiceNumInput");
      const btnCheck = document.getElementById("btnCheckPracticeNum");
      const btnHint = document.getElementById("btnShowPracticeHint");

      btnHint.addEventListener("click", () => {
        document.getElementById("practiceHintBox").classList.remove("hidden");
      });

      const handleCheck = () => {
        if (practiceSession.answered) return;
        const val = parseUserNumber(inp.value);
        if (Number.isNaN(val)) {
          inp.focus();
          return;
        }
        practiceSession.answered = true;
        inp.disabled = true;
        btnCheck.disabled = true;
        showPracticeResult(isNumericMatch(val, task), inp.value.trim());
      };

      btnCheck.addEventListener("click", handleCheck);
      inp.addEventListener("keydown", e => {
        if (e.key === "Enter") handleCheck();
      });
      inp.focus();
    } else {
      const optsWrap = document.getElementById("practiceOptions");
      optsWrap.querySelectorAll(".option-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          if (practiceSession.answered) return;
          practiceSession.answered = true;
          const chosen = Number(btn.getAttribute("data-opt-idx"));
          const isRight = chosen === preparedChoices.correctIndex;

          optsWrap.querySelectorAll(".option-btn").forEach((b, i) => {
            b.disabled = true;
            if (i === preparedChoices.correctIndex) b.classList.add("correct");
            if (i === chosen && !isRight) b.classList.add("wrong");
          });

          showPracticeResult(isRight, preparedChoices.options[chosen]);
        });
      });
    }

    document.getElementById("btnPracticePrev").addEventListener("click", () => {
      if (practiceSession.index > 0) {
        practiceSession.index -= 1;
        renderPracticeTask();
      }
    });

    document.getElementById("btnPracticeNext").addEventListener("click", () => {
      if (practiceSession.index + 1 < practiceSession.list.length) {
        practiceSession.index += 1;
        renderPracticeTask();
      }
    });
  }

  // ================= TICKETS (1–30) =================
  function renderTicketsGrid() {
    document.getElementById("ticketsSelectorWrap").classList.remove("hidden");
    document.getElementById("ticketRunnerWrap").classList.add("hidden");

    const grid = document.getElementById("ticketsGrid");
    grid.innerHTML = DATA.TICKETS.map(tk => {
      const rec = state.tickets[tk.num];
      const passed = rec && rec.passed;
      const scoreText = rec ? `${rec.score}/4` : "Не сдан";
      return `
        <button class="ticket-card ${passed ? "passed" : ""}" data-ticket-num="${tk.num}">
          <div class="ticket-card-top">
            <span class="ticket-number">Билет №${tk.num}</span>
            <span class="ticket-score">${scoreText}</span>
          </div>
          <div class="ticket-details">
            В1: Тема ${tk.q1} · В2: Тема ${tk.q2}<br>
            З3: Т.${tk.t3Topic} / №${tk.t3Id} · З4: Т.${tk.t4Topic} / №${tk.t4Id}
          </div>
        </button>
      `;
    }).join("");

    grid.querySelectorAll("[data-ticket-num]").forEach(btn => {
      btn.addEventListener("click", () => {
        startTicket(Number(btn.getAttribute("data-ticket-num")));
      });
    });
  }

  function pickRandomTheoryForTopic(topicId, excludeId) {
    const pool = DATA.THEORY_QUESTIONS.filter(q => q.topic === topicId && q.id !== excludeId);
    const source = pool.length ? pool : DATA.THEORY_QUESTIONS.filter(q => q.topic === topicId);
    return source[Math.floor(Math.random() * source.length)];
  }

  function startTicket(ticketNum) {
    const tk = DATA.TICKETS.find(t => t.num === ticketNum);
    if (!tk) return;

    const q1 = pickRandomTheoryForTopic(tk.q1, null);
    const q2 = pickRandomTheoryForTopic(tk.q2, q1 ? q1.id : null);
    const t3 = getTaskById(tk.t3Id);
    const t4 = getTaskById(tk.t4Id);

    ticketSession = {
      ticket: tk,
      steps: [
        { label: `Вопрос 1 (Тема ${tk.q1})`, kind: "theory", item: q1 },
        { label: `Вопрос 2 (Тема ${tk.q2})`, kind: "theory", item: q2 },
        { label: `Задача 3 (Тема ${tk.t3Topic}, практикум №${tk.t3Id})`, kind: "practice", item: t3 },
        { label: `Задача 4 (Тема ${tk.t4Topic}, практикум №${tk.t4Id})`, kind: "practice", item: t4 }
      ],
      index: 0,
      results: [],
      taskMode: "input"
    };

    document.getElementById("ticketsSelectorWrap").classList.add("hidden");
    document.getElementById("ticketRunnerWrap").classList.remove("hidden");
    renderTicketStep();
  }

  function renderTicketStep() {
    const wrap = document.getElementById("ticketRunnerWrap");
    if (!ticketSession) return;

    if (ticketSession.index >= ticketSession.steps.length) {
      renderTicketSummary();
      return;
    }

    const step = ticketSession.steps[ticketSession.index];
    const tk = ticketSession.ticket;
    let answered = false;

    if (step.kind === "theory") {
      const q = step.item;
      const prepared = prepareShuffledOptions(q.options, q.correct);

      wrap.innerHTML = `
        <div class="card">
          <div class="quiz-header">
            <div>
              <span class="pill">Билет №${tk.num}</span>
              <span class="pill pill-teal" style="margin-left:6px;">${escapeHtml(step.label)}</span>
            </div>
            <span class="muted">Этап ${ticketSession.index + 1} из 4</span>
          </div>
          <div class="question-text">${escapeHtml(q.question)}</div>
          <div class="options-list" id="tkOptions">
            ${prepared.options.map((opt, idx) => `
              <button class="option-btn" data-opt-idx="${idx}">
                <span class="option-letter">${LETTERS[idx]}</span>
                <span>${escapeHtml(opt)}</span>
              </button>
            `).join("")}
          </div>
          <div id="tkFeedback"></div>
          <div class="quiz-footer">
            <button class="btn btn-ghost btn-sm" id="btnTkBack">← К списку билетов</button>
            <button class="btn btn-primary" id="btnTkNext" disabled>Далее →</button>
          </div>
        </div>
      `;

      const optsWrap = document.getElementById("tkOptions");
      optsWrap.querySelectorAll(".option-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          if (answered) return;
          answered = true;
          const chosen = Number(btn.getAttribute("data-opt-idx"));
          const isRight = chosen === prepared.correctIndex;

          state.attempts += 1;
          if (isRight) {
            state.correctCount += 1;
            state.theory[q.id] = "ok";
          } else {
            state.theory[q.id] = "err";
          }
          saveState();

          ticketSession.results.push({
            label: step.label,
            question: q.question,
            isRight,
            userAnswer: prepared.options[chosen],
            correctAnswer: prepared.options[prepared.correctIndex],
            explanation: q.explanation,
            formula: q.formula
          });

          optsWrap.querySelectorAll(".option-btn").forEach((b, i) => {
            b.disabled = true;
            if (i === prepared.correctIndex) b.classList.add("correct");
            if (i === chosen && !isRight) b.classList.add("wrong");
          });

          document.getElementById("tkFeedback").innerHTML = `
            <div class="explanation-box ${isRight ? "is-correct" : "is-wrong"}">
              <div class="explanation-title">${isRight ? "✓ Верно!" : "✗ Ошибка"}</div>
              ${!isRight ? `<div class="explanation-correct-answer"><strong>Правильный ответ:</strong> ${escapeHtml(prepared.options[prepared.correctIndex])}</div>` : ""}
              <p class="explanation-body">${escapeHtml(q.explanation)}</p>
              ${q.formula ? `<div class="formula-chip">${escapeHtml(q.formula)}</div>` : ""}
            </div>
          `;
          document.getElementById("btnTkNext").disabled = false;
        });
      });
    } else {
      const task = step.item;
      const preparedChoices = prepareShuffledOptions(task.choices, 0);
      const isChoice = ticketSession.taskMode === "choice";

      wrap.innerHTML = `
        <div class="card">
          <div class="quiz-header">
            <div>
              <span class="pill">Билет №${tk.num}</span>
              <span class="pill pill-teal" style="margin-left:6px;">${escapeHtml(step.label)}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <button class="btn btn-ghost btn-sm" id="btnTkToggleMode">
                ${isChoice ? "Переключить на ввод числа" : "Показать варианты ответа"}
              </button>
              <span class="muted">Этап ${ticketSession.index + 1} из 4</span>
            </div>
          </div>

          <div class="question-text">${escapeHtml(task.text)}</div>

          ${isChoice ? `
            <div class="options-list" id="tkTaskOptions">
              ${preparedChoices.options.map((opt, idx) => `
                <button class="option-btn" data-opt-idx="${idx}">
                  <span class="option-letter">${LETTERS[idx]}</span>
                  <span>${escapeHtml(opt)}</span>
                </button>
              `).join("")}
            </div>
          ` : `
            <div class="numeric-row">
              <input type="text" id="tkNumInput" class="num-input" placeholder="Введите число" autocomplete="off">
              <span class="unit-label">${escapeHtml(task.unit)}</span>
              <button class="btn btn-primary" id="btnTkCheckNum">Проверить</button>
            </div>
          `}

          <div id="tkFeedback"></div>
          <div class="quiz-footer">
            <button class="btn btn-ghost btn-sm" id="btnTkBack">← К списку билетов</button>
            <button class="btn btn-primary" id="btnTkNext" disabled>
              ${ticketSession.index === 3 ? "Показать результат билета" : "Далее →"}
            </button>
          </div>
        </div>
      `;

      document.getElementById("btnTkToggleMode").addEventListener("click", () => {
        if (answered) return;
        ticketSession.taskMode = isChoice ? "input" : "choice";
        renderTicketStep();
      });

      const finishTask = (isRight, userDisplay) => {
        state.attempts += 1;
        if (isRight) {
          state.correctCount += 1;
          state.practice[task.id] = "ok";
        } else {
          state.practice[task.id] = "err";
        }
        saveState();

        const correctStr = `${formatNumberRu(task.answer)} ${task.unit === "(безразм.)" || task.unit === "(доли)" ? "" : task.unit}`.trim();
        ticketSession.results.push({
          label: step.label,
          question: task.text,
          isRight,
          userAnswer: userDisplay,
          correctAnswer: correctStr,
          explanation: `Решение: ${task.solution} ${task.explanation}`,
          formula: task.formula
        });

        document.getElementById("tkFeedback").innerHTML = `
          <div class="explanation-box ${isRight ? "is-correct" : "is-wrong"}">
            <div class="explanation-title">${isRight ? "✓ Верно!" : "✗ Ошибка"}</div>
            ${!isRight ? `<div class="explanation-correct-answer"><strong>Ваш ответ:</strong> ${escapeHtml(userDisplay)} &nbsp;|&nbsp; <strong>Правильный ответ:</strong> ${escapeHtml(correctStr)}</div>` : ""}
            <p class="explanation-body"><strong>Решение:</strong> ${escapeHtml(task.solution)}</p>
            <p class="explanation-body">${escapeHtml(task.explanation)}</p>
            <div class="formula-chip">${escapeHtml(task.formula)}</div>
          </div>
        `;
        document.getElementById("btnTkNext").disabled = false;
      };

      if (isChoice) {
        const optsWrap = document.getElementById("tkTaskOptions");
        optsWrap.querySelectorAll(".option-btn").forEach(btn => {
          btn.addEventListener("click", () => {
            if (answered) return;
            answered = true;
            const chosen = Number(btn.getAttribute("data-opt-idx"));
            const isRight = chosen === preparedChoices.correctIndex;
            optsWrap.querySelectorAll(".option-btn").forEach((b, i) => {
              b.disabled = true;
              if (i === preparedChoices.correctIndex) b.classList.add("correct");
              if (i === chosen && !isRight) b.classList.add("wrong");
            });
            finishTask(isRight, preparedChoices.options[chosen]);
          });
        });
      } else {
        const inp = document.getElementById("tkNumInput");
        const btnCheck = document.getElementById("btnTkCheckNum");
        const doCheck = () => {
          if (answered) return;
          const val = parseUserNumber(inp.value);
          if (Number.isNaN(val)) {
            inp.focus();
            return;
          }
          answered = true;
          inp.disabled = true;
          btnCheck.disabled = true;
          finishTask(isNumericMatch(val, task), inp.value.trim());
        };
        btnCheck.addEventListener("click", doCheck);
        inp.addEventListener("keydown", e => {
          if (e.key === "Enter") doCheck();
        });
        inp.focus();
      }
    }

    document.getElementById("btnTkBack").addEventListener("click", renderTicketsGrid);
    document.getElementById("btnTkNext").addEventListener("click", () => {
      ticketSession.index += 1;
      renderTicketStep();
    });
  }

  function renderTicketSummary() {
    const wrap = document.getElementById("ticketRunnerWrap");
    const tk = ticketSession.ticket;
    const score = ticketSession.results.filter(r => r.isRight).length;
    const grade = score === 4 ? 5 : score === 3 ? 4 : score === 2 ? 3 : 2;
    const passed = score >= 3;

    const prev = state.tickets[tk.num];
    if (!prev || score >= prev.score) {
      state.tickets[tk.num] = { score, passed };
      saveState();
    }

    wrap.innerHTML = `
      <div class="card">
        <div class="result-banner">
          <div class="grade-circle ${passed ? "good" : "bad"}">${grade}</div>
          <h2 style="margin:6px 0;">Билет №${tk.num} — результат: ${score} из 4</h2>
          <p class="muted">${passed ? "Отлично! Билет зачтён." : "Есть пробелы — разберите ошибки ниже и попробуйте снова."}</p>
        </div>

        ${ticketSession.results.map(r => `
          <div class="review-item ${r.isRight ? "ok" : "err"}">
            <div style="font-weight:700; margin-bottom:4px;">
              ${r.isRight ? "✓" : "✗"} ${escapeHtml(r.label)}
            </div>
            <div style="font-size:14px; margin-bottom:6px;">${escapeHtml(r.question)}</div>
            ${!r.isRight ? `
              <div style="font-size:13.5px; margin-bottom:4px;">
                <strong>Ваш ответ:</strong> ${escapeHtml(r.userAnswer)}<br>
                <strong>Правильный ответ:</strong> ${escapeHtml(r.correctAnswer)}
              </div>
            ` : ""}
            <div class="muted" style="color:var(--text); font-size:13.5px;">${escapeHtml(r.explanation)}</div>
          </div>
        `).join("")}

        <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:16px;">
          <button class="btn btn-primary" id="btnTkRetry">Пересдать билет №${tk.num}</button>
          <button class="btn btn-secondary" id="btnTkAnother">Случайный другой билет</button>
          <button class="btn btn-ghost" id="btnTkList">К списку билетов</button>
        </div>
      </div>
    `;

    document.getElementById("btnTkRetry").addEventListener("click", () => startTicket(tk.num));
    document.getElementById("btnTkAnother").addEventListener("click", () => {
      const rand = DATA.TICKETS[Math.floor(Math.random() * DATA.TICKETS.length)].num;
      startTicket(rand);
    });
    document.getElementById("btnTkList").addEventListener("click", renderTicketsGrid);
  }

  // ================= MISTAKES REVIEW =================
  function initMistakesView() {
    mistakeSession = {
      list: getMistakeItems(),
      index: 0,
      answered: false
    };
    renderMistakeItem();
  }

  function renderMistakeItem() {
    const container = document.getElementById("mistakesContainer");
    if (!mistakeSession.list.length) {
      container.innerHTML = `
        <div class="card" style="text-align:center; padding:32px 20px;">
          <h3 style="margin-top:0; color:var(--good);">Ошибок нет!</h3>
          <p class="muted">Как только вы ошибётесь в теории, практикуме или билете, этот вопрос автоматически появится здесь для закрепления.</p>
          <button class="btn btn-primary" id="btnMistakesToTheory">Перейти к тесту по теории</button>
        </div>
      `;
      document.getElementById("btnMistakesToTheory").addEventListener("click", () => switchView("theory"));
      return;
    }

    if (mistakeSession.index >= mistakeSession.list.length) {
      initMistakesView();
      return;
    }

    const entry = mistakeSession.list[mistakeSession.index];
    mistakeSession.answered = false;

    if (entry.kind === "theory") {
      const q = entry.item;
      const topic = getTopicById(q.topic);
      const prepared = prepareShuffledOptions(q.options, q.correct);

      container.innerHTML = `
        <div class="card">
          <div class="quiz-header">
            <div>
              <span class="pill pill-amber">Работа над ошибками · Теория</span>
              <span class="pill" style="margin-left:6px;">${escapeHtml(topic.shortTitle)}</span>
            </div>
            <span class="muted">Осталось ошибок: ${mistakeSession.list.length - mistakeSession.index}</span>
          </div>
          <div class="question-text">${escapeHtml(q.question)}</div>
          <div class="options-list" id="errOptions">
            ${prepared.options.map((opt, idx) => `
              <button class="option-btn" data-opt-idx="${idx}">
                <span class="option-letter">${LETTERS[idx]}</span>
                <span>${escapeHtml(opt)}</span>
              </button>
            `).join("")}
          </div>
          <div id="errFeedback"></div>
          <div class="quiz-footer">
            <span></span>
            <button class="btn btn-primary" id="btnErrNext" disabled>Следующая ошибка →</button>
          </div>
        </div>
      `;

      const optsWrap = document.getElementById("errOptions");
      optsWrap.querySelectorAll(".option-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          if (mistakeSession.answered) return;
          mistakeSession.answered = true;
          const chosen = Number(btn.getAttribute("data-opt-idx"));
          const isRight = chosen === prepared.correctIndex;

          state.attempts += 1;
          if (isRight) {
            state.correctCount += 1;
            state.theory[q.id] = "ok";
          }
          saveState();

          optsWrap.querySelectorAll(".option-btn").forEach((b, i) => {
            b.disabled = true;
            if (i === prepared.correctIndex) b.classList.add("correct");
            if (i === chosen && !isRight) b.classList.add("wrong");
          });

          document.getElementById("errFeedback").innerHTML = `
            <div class="explanation-box ${isRight ? "is-correct" : "is-wrong"}">
              <div class="explanation-title">${isRight ? "✓ Исправлено! Ошибка снята." : "✗ Снова ошибка — запомните объяснение"}</div>
              ${!isRight ? `<div class="explanation-correct-answer"><strong>Правильный ответ:</strong> ${escapeHtml(prepared.options[prepared.correctIndex])}</div>` : ""}
              <p class="explanation-body">${escapeHtml(q.explanation)}</p>
              ${q.formula ? `<div class="formula-chip">${escapeHtml(q.formula)}</div>` : ""}
            </div>
          `;
          document.getElementById("btnErrNext").disabled = false;
        });
      });
    } else {
      const task = entry.item;
      container.innerHTML = `
        <div class="card">
          <div class="quiz-header">
            <div>
              <span class="pill pill-amber">Работа над ошибками · Практикум №${task.id}</span>
              <span class="pill pill-teal" style="margin-left:6px;">${escapeHtml(task.section)}</span>
            </div>
            <span class="muted">Осталось ошибок: ${mistakeSession.list.length - mistakeSession.index}</span>
          </div>
          <div class="question-text">${escapeHtml(task.text)}</div>
          <div class="numeric-row">
            <input type="text" id="errNumInput" class="num-input" placeholder="Введите число" autocomplete="off">
            <span class="unit-label">${escapeHtml(task.unit)}</span>
            <button class="btn btn-primary" id="btnErrCheck">Проверить</button>
          </div>
          <div id="errFeedback"></div>
          <div class="quiz-footer">
            <span></span>
            <button class="btn btn-primary" id="btnErrNext" disabled>Следующая ошибка →</button>
          </div>
        </div>
      `;

      const inp = document.getElementById("errNumInput");
      const btnCheck = document.getElementById("btnErrCheck");
      const handleCheck = () => {
        if (mistakeSession.answered) return;
        const val = parseUserNumber(inp.value);
        if (Number.isNaN(val)) {
          inp.focus();
          return;
        }
        mistakeSession.answered = true;
        inp.disabled = true;
        btnCheck.disabled = true;
        const isRight = isNumericMatch(val, task);

        state.attempts += 1;
        if (isRight) {
          state.correctCount += 1;
          state.practice[task.id] = "ok";
        }
        saveState();

        const correctStr = `${formatNumberRu(task.answer)} ${task.unit === "(безразм.)" || task.unit === "(доли)" ? "" : task.unit}`.trim();
        document.getElementById("errFeedback").innerHTML = `
          <div class="explanation-box ${isRight ? "is-correct" : "is-wrong"}">
            <div class="explanation-title">${isRight ? "✓ Исправлено! Задача решена верно." : "✗ Снова ошибка — проверьте решение"}</div>
            ${!isRight ? `<div class="explanation-correct-answer"><strong>Правильный ответ:</strong> ${escapeHtml(correctStr)}</div>` : ""}
            <p class="explanation-body"><strong>Решение:</strong> ${escapeHtml(task.solution)}</p>
            <p class="explanation-body">${escapeHtml(task.explanation)}</p>
            <div class="formula-chip">${escapeHtml(task.formula)}</div>
          </div>
        `;
        document.getElementById("btnErrNext").disabled = false;
      };

      btnCheck.addEventListener("click", handleCheck);
      inp.addEventListener("keydown", e => {
        if (e.key === "Enter") handleCheck();
      });
      inp.focus();
    }

    document.getElementById("btnErrNext").addEventListener("click", () => {
      mistakeSession.index += 1;
      renderMistakeItem();
    });
  }

  // ================= REFERENCE VIEW =================
  function renderReference() {
    const query = (document.getElementById("refSearchInput").value || "").trim().toLowerCase();
    const container = document.getElementById("referenceContainer");

    const filteredTopics = DATA.TOPICS.filter(t => {
      if (!query) return true;
      const blob = [t.title, t.shortTitle, t.trap, ...t.summary, ...t.formulas].join(" ").toLowerCase();
      return blob.includes(query);
    });

    const filteredNorms = DATA.NORMS.filter(n => {
      if (!query) return true;
      return `${n.code} ${n.name} ${n.scope}`.toLowerCase().includes(query);
    });

    let html = "";

    if (!query || "перевод единиц кн мпа кпа см мм".includes(query)) {
      html += `
        <div class="card ref-section">
          <h3>Таблица перевода единиц (стр. 16)</h3>
          <table class="data-table">
            <thead><tr><th>Перевод</th><th>Где применяется</th></tr></thead>
            <tbody>
              <tr><td><strong>1 кН = 1000 Н</strong>; <strong>1 МПа = 1 Н/мм²</strong></td><td>Напряжения в стержнях</td></tr>
              <tr><td><strong>1 кПа = 1 кН/м²</strong>; <strong>1 МПа = 1000 кПа</strong></td><td>Грунты и давление под подошвой</td></tr>
              <tr><td><strong>1 см² = 100 мм²</strong>; <strong>1 см³ = 1000 мм³</strong></td><td>Площадь и момент сопротивления</td></tr>
              <tr><td><strong>1 кН·м = 10⁶ Н·мм</strong>; <strong>1 м = 1000 мм</strong></td><td>Изгиб и деформации</td></tr>
            </tbody>
          </table>
        </div>
      `;
    }

    filteredTopics.forEach(t => {
      html += `
        <div class="card ref-section">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <h3>${escapeHtml(t.title)}</h3>
            <span class="pill">${escapeHtml(t.pages)}</span>
          </div>
          <ul class="ref-list">
            ${t.summary.map(line => `<li>${escapeHtml(line)}</li>`).join("")}
          </ul>
          <div style="margin-top:8px; display:flex; flex-wrap:wrap; gap:6px;">
            ${t.formulas.map(f => `<span class="formula-chip">${escapeHtml(f)}</span>`).join("")}
          </div>
          <div class="trap-box"><strong>Частая ловушка на экзамене:</strong> ${escapeHtml(t.trap)}</div>
        </div>
      `;
    });

    if (filteredNorms.length) {
      html += `
        <div class="card ref-section">
          <h3>Нормативные источники (стр. 21)</h3>
          <table class="data-table">
            <thead><tr><th>Документ</th><th>Название</th><th>Что регламентирует</th></tr></thead>
            <tbody>
              ${filteredNorms.map(n => `
                <tr>
                  <td><strong>${escapeHtml(n.code)}</strong></td>
                  <td>${escapeHtml(n.name)}</td>
                  <td>${escapeHtml(n.scope)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    if (!html) {
      html = `<div class="card"><p class="muted">По запросу «${escapeHtml(query)}» ничего не найдено.</p></div>`;
    }

    container.innerHTML = html;
  }

  // ================= INIT =================
  function init() {
    populateTheorySelect();
    populatePracticeSelect();
    updateGlobalStats();
    renderDashboard();
    startTheorySession();
    startPracticeSession();

    // Navigation clicks
    document.querySelectorAll(".nav-tab").forEach(btn => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    // Dashboard quick actions
    document.getElementById("btnQuickTheory").addEventListener("click", () => {
      document.getElementById("theoryTopicSelect").value = "all";
      document.getElementById("theoryOrderSelect").value = "shuffle";
      startTheorySession();
      switchView("theory");
    });

    document.getElementById("btnRandomTicket").addEventListener("click", () => {
      const rand = DATA.TICKETS[Math.floor(Math.random() * DATA.TICKETS.length)].num;
      switchView("tickets");
      startTicket(rand);
    });

    document.getElementById("btnGoPractice").addEventListener("click", () => {
      switchView("practice");
    });

    document.getElementById("btnResetProgress").addEventListener("click", () => {
      if (confirm("Сбросить весь сохранённый прогресс, статистику и список ошибок?")) {
        state = { theory: {}, practice: {}, tickets: {}, attempts: 0, correctCount: 0 };
        saveState();
        renderDashboard();
        startTheorySession();
        startPracticeSession();
      }
    });

    // Theory toolbar
    document.getElementById("btnStartTheorySession").addEventListener("click", startTheorySession);
    document.getElementById("theoryTopicSelect").addEventListener("change", startTheorySession);

    // Practice toolbar
    document.getElementById("btnStartPracticeSession").addEventListener("click", startPracticeSession);
    document.getElementById("practiceSectionSelect").addEventListener("change", startPracticeSession);
    document.getElementById("practiceModeSelect").addEventListener("change", startPracticeSession);

    const unitsCard = document.getElementById("unitsInlineCard");
    document.getElementById("btnToggleUnitsModal").addEventListener("click", () => {
      unitsCard.classList.toggle("hidden");
    });
    document.getElementById("btnCloseUnits").addEventListener("click", () => {
      unitsCard.classList.add("hidden");
    });

    // Tickets random button
    document.getElementById("btnTicketsRandom").addEventListener("click", () => {
      const rand = DATA.TICKETS[Math.floor(Math.random() * DATA.TICKETS.length)].num;
      startTicket(rand);
    });

    // Reference search
    document.getElementById("refSearchInput").addEventListener("input", renderReference);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
