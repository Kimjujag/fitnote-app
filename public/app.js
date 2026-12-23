"use strict";
const $ = (id) => document.getElementById(id);
const KEY = "fitnote-v1";
const EMPTY = { name: "", headline: "", items: [], company: "", posting: "", order: "input", match: null, matchSample: false, questions: [], questionsSample: false, current: 0 };
const STATE = { met: "충족", partial: "일부 충족", missing: "부족" };

let state = load();
let drafts = {};      // 아직 적용하지 않은 다듬기 제안
let busy = "";        // 지금 기다리는 AI 작업
let failed = "";      // 실패해서 예시 결과를 권할 작업
let recorder = null;  // 음성 인식
let clock = { start: 0, total: 0, timer: null, spoken: false };

function load() {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { ...EMPTY }; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장이 막힌 브라우저에서도 화면은 동작한다 */ }
}
// 글자는 항상 텍스트로 넣어서 붙여넣은 내용이 코드로 실행되지 않게 한다.
function h(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "class") node.className = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false && c !== ""));
  return node;
}
let noticeTimer;
function notice(message, ok) {
  clearTimeout(noticeTimer);
  $("notice").textContent = message;
  $("notice").classList.toggle("ok", !!ok);
  $("notice").hidden = !message;
  if (message) noticeTimer = setTimeout(() => { $("notice").hidden = true; }, ok ? 3500 : 9000);
}
async function ask(task, data) {
  busy = task; failed = ""; notice(""); render();
  try {
    const response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task, ...data }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "서버에 연결하지 못했어요. 다시 눌러 주세요.");
    return result;
  } catch (error) {
    failed = task;
    notice(error instanceof TypeError ? "인터넷 연결을 확인하고 다시 눌러 주세요." : error.message);
    return null;
  } finally { busy = ""; }
}
const itemById = (id) => state.items.find((i) => i.id === id);
const forAI = () => state.items.map(({ id, type, title, detail }) => ({ id, type, title, detail }));
// 자료가 바뀌면 예전 비교 결과는 맞지 않으므로 지운다.
function forgetResults() { state.match = null; state.matchSample = false; state.questions = []; state.questionsSample = false; state.current = 0; state.order = "input"; }

/* 1. 내 자료 */
function fitOrder() {
  if (state.order !== "fit" || !state.match) return state.items;
  const score = (id) => state.match.requirements.reduce((s, r) => s + (r.evidenceId === id ? (r.status === "met" ? 2 : 1) : 0), 0);
  return [...state.items].sort((a, b) => score(b.id) - score(a.id));
}
function renderPaper() {
  $("order").value = state.order;
  $("order").disabled = !state.match;
  $("order").title = state.match ? "" : "공고에 맞추기를 먼저 하면 고를 수 있어요";
  const entries = fitOrder().map((item) => {
    const p = item.polished, d = drafts[item.id];
    return h("section", { class: "entry" },
      h("span", { class: "kind" }, item.type),
      h("h3", {}, item.title),
      p ? [h("p", {}, p.summary), p.action && h("p", {}, p.action), p.result && h("p", { class: "result" }, p.result)] : item.detail && h("p", {}, item.detail),
      h("div", { class: "entry-tools" },
        h("button", { class: "text-btn", type: "button", disabled: !!busy, onclick: () => polish(item) }, busy === "polish" && polishing === item.id ? "다듬는 중" : p ? "다시 다듬기" : "AI로 다듬기"),
        p && h("button", { class: "text-btn", type: "button", onclick: () => { delete item.polished; save(); render(); } }, "원래대로"),
        h("button", { class: "text-btn danger", type: "button", onclick: () => { state.items = state.items.filter((i) => i !== item); delete drafts[item.id]; forgetResults(); save(); render(); } }, "삭제")),
      d && h("div", { class: "draft" },
        h("p", {}, d.summary), d.action && h("p", {}, d.action), d.result && h("p", { class: "result" }, d.result),
        d.missing.map((m) => h("p", { class: "pen" }, m)),
        h("div", { class: "btns" },
          h("button", { class: "btn", type: "button", onclick: () => { item.polished = d; delete drafts[item.id]; save(); render(); } }, "이대로 쓰기"),
          h("button", { class: "btn line", type: "button", onclick: () => { delete drafts[item.id]; render(); } }, "안 쓰기"))));
  });
  $("paper").replaceChildren(
    h("header", {}, h("h2", {}, state.name || "이름"), h("p", {}, state.headline || "한 줄 소개가 여기에 들어가요")),
    ...(entries.length ? entries : [h("p", { class: "empty" }, "아직 자료가 없어요. 왼쪽에서 하나만 적어 보세요.")]));
}
let polishing = "";
async function polish(item) {
  polishing = item.id;
  const result = await ask("polish", { item });
  if (result) drafts[item.id] = result;
  render();
}

/* 2. 공고에 맞추기 */
function renderMatch() {
  const button = document.querySelector("#match-form .btn");
  button.disabled = !!busy;
  button.textContent = busy === "match" ? "공고를 읽는 중" : "내 자료와 맞춰 보기";
  const m = state.match;
  if (!m) {
    $("match-result").replaceChildren(...(failed === "match" && isSample() ? [sampleOffer("match")] : []));
    return;
  }
  const count = (s) => m.requirements.filter((r) => r.status === s).length;
  $("match-result").replaceChildren(
    h("div", { class: "tally" },
      state.matchSample && h("span", { class: "sample-tag" }, "미리 넣어 둔 예시 결과"),
      h("h2", {}, `요구 ${m.requirements.length}개 중 ${count("met")}개는 바로 보여줄 수 있어요`),
      h("p", {}, `일부 충족 ${count("partial")}개, 부족 ${count("missing")}개`)),
    h("table", { class: "fit" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "공고가 찾는 것"), h("th", { scope: "col" }, "내 자료의 근거"))),
      h("tbody", {}, m.requirements.map((r) => {
        const item = itemById(r.evidenceId);
        return h("tr", {}, h("td", {}, r.name),
          h("td", {}, h("span", { class: "state" }, STATE[r.status]),
            item ? h(r.status === "met" ? "mark" : "span", { class: r.status === "met" ? "ev" : "ev part" }, item.title) : h("span", { class: "pen" }, "여기가 비어 있어요"),
            h("small", {}, r.reason)));
      }))),
    m.prepare.length ? h("div", { class: "prepare" }, h("h2", {}, "지원하기 전에 채울 것"),
      h("ul", {}, m.prepare.map((p) => h("li", {}, h("strong", {}, p.what), h("small", {}, p.why))))) : "",
    h("div", { class: "next" }, h("button", { class: "btn", type: "button", disabled: !!busy, onclick: makeQuestions }, "이 결과로 면접 연습하기")));
}
$("match-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const result = await ask("match", { items: forAI(), posting: state.posting });
  if (result) { forgetResults(); state.match = result; save(); }
  render();
  if (result) $("match-result").scrollIntoView({ behavior: "smooth" });
});

/* 3. 면접 연습 */
async function makeQuestions() {
  stopAnswer();
  location.hash = "interview";
  const gaps = state.match ? state.match.requirements.filter((r) => r.status !== "met").map((r) => r.name) : [];
  const result = await ask("questions", { items: forAI(), posting: state.posting, gaps });
  if (result) { state.questions = result.questions; state.questionsSample = false; state.current = 0; save(); resetClock(); }
  render();
  window.scrollTo(0, 0);
}
function resetClock() { clearInterval(clock.timer); clock = { start: 0, total: 0, timer: null, spoken: false }; }
const seconds = () => Math.round((clock.total + (clock.start ? Date.now() - clock.start : 0)) / 1000);
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
function startClock() {
  if (clock.start) return;
  clock.start = Date.now();
  clock.timer = setInterval(() => { if ($("clock")) $("clock").textContent = mmss(seconds()); }, 500);
}
function stopClock() { if (clock.start) { clock.total += Date.now() - clock.start; clock.start = 0; } clearInterval(clock.timer); }
function stopAnswer() {
  if (recorder) { const r = recorder; recorder = null; r.onend = null; r.stop(); }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  stopClock();
}
function speak(message) {
  if (!("speechSynthesis" in window)) return notice("이 브라우저는 읽어 주기를 지원하지 않아요.");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(message);
  u.lang = "ko-KR";
  speechSynthesis.speak(u);
}
function toggleMic() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return notice("말로 답하기는 크롬에서 쓸 수 있어요. 지금은 글로 적어 주세요.");
  if (recorder) { stopAnswer(); $("mic").textContent = "이어서 말하기"; $("mic").classList.remove("rec"); return; }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  const r = new Recognition();
  r.lang = "ko-KR"; r.continuous = true; r.interimResults = true;
  let base = $("answer").value ? $("answer").value.trim() + " " : "";
  r.onresult = (event) => {
    let all = "";
    for (const part of event.results) all += part[0].transcript;
    $("answer").value = (base + all).slice(0, 1500);
    state.questions[state.current].draft = $("answer").value;
  };
  r.onerror = (event) => { if (event.error === "not-allowed") notice("마이크를 허용해 주세요. 글로 적어도 돼요."); };
  r.onend = () => { recorder = null; stopClock(); if ($("mic")) { $("mic").textContent = "이어서 말하기"; $("mic").classList.remove("rec"); } save(); };
  recorder = r; clock.spoken = true;
  r.start(); startClock();
  $("mic").textContent = "말하기 멈추기"; $("mic").classList.add("rec");
}
async function sendAnswer() {
  const q = state.questions[state.current];
  stopAnswer();
  q.draft = $("answer").value.trim();
  const time = seconds(), spoken = clock.spoken;
  const result = await ask("feedback", { items: forAI(), question: q.question, answer: q.draft });
  if (result) { q.answer = q.draft; q.time = time; q.spoken = spoken; q.review = result; save(); resetClock(); }
  render();
}
function goTo(index) { stopAnswer(); resetClock(); state.current = index; save(); render(); window.scrollTo({ top: 0 }); }
function addFollowup(q) {
  const next = state.questions[state.current + 1];
  if (!next || next.from !== q.question) state.questions.splice(state.current + 1, 0, { question: q.review.followup, kind: "꼬리 질문", itemId: q.itemId, intent: "방금 답변의 빈틈을 확인해요.", from: q.question });
  goTo(state.current + 1);
}
function renderReview(q) {
  const r = q.review, at = r.quote ? q.answer.indexOf(r.quote) : -1;
  const chars = q.answer.replace(/\s/g, "").length;
  return h("div", { class: "review" },
    h("p", { class: "said" }, at < 0 ? q.answer : [q.answer.slice(0, at), h("u", {}, r.quote), q.answer.slice(at + r.quote.length)]),
    h("p", { class: "pen note" }, r.weak),
    h("dl", {},
      r.useItem && h("div", {}, h("dt", {}, "내 자료에 있는데 빠졌어요"), h("dd", {}, h("mark", {}, r.useItem))),
      r.good && h("div", {}, h("dt", {}, "좋았던 점"), h("dd", {}, r.good)),
      h("div", {}, h("dt", {}, "답변 기록"), h("dd", {}, q.spoken && q.time > 2 ? `${mmss(q.time)} 동안 ${chars}자, 1분에 ${Math.round(chars / q.time * 60)}자 속도` : `${chars}자`))),
    h("div", { class: "follow" }, h("span", { class: "history" }, "면접관이 다시 물어요"), h("strong", {}, r.followup),
      h("div", { class: "controls" },
        h("button", { class: "btn", type: "button", onclick: () => addFollowup(q) }, "꼬리 질문에 답하기"),
        h("button", { class: "btn line", type: "button", onclick: () => { delete q.review; q.draft = q.answer; save(); render(); } }, "이 질문 다시 답하기"))));
}
const isSample = () => state.posting === SAMPLE.posting && state.items.length > 0 && state.items.every((i) => SAMPLE.items.some((s) => s.id === i.id));
function sampleOffer(task) {
  return h("div", { class: "next" }, h("button", { class: "btn line", type: "button", onclick: () => {
    if (task === "match") { state.match = structuredClone(SAMPLE.match); state.matchSample = true; }
    else { state.questions = structuredClone(SAMPLE.questions.questions); state.questionsSample = true; state.current = 0; }
    failed = ""; notice(""); save(); render();
    if (task === "questions") window.scrollTo(0, 0);
  } }, "미리 넣어 둔 예시 결과 보기"));
}
function renderInterview() {
  const box = $("interview"), q = state.questions[state.current];
  if (!q || busy === "questions") {
    return box.replaceChildren(h("div", { class: "lead" },
      h("h1", {}, busy === "questions" ? "면접관이 내 자료를 읽고 있어요" : "내 자료를 읽은 면접관이 물어봐요"),
      h("p", {}, "누구에게나 하는 질문 말고, 내가 적은 경험과 부족한 부분을 물어요.")),
      h("button", { class: "btn", type: "button", disabled: !!busy, onclick: makeQuestions }, busy === "questions" ? "질문을 만드는 중" : "면접 질문 5개 만들기"),
      failed === "questions" && isSample() ? sampleOffer("questions") : "");
  }
  const item = itemById(q.itemId);
  const answering = !q.review;
  box.replaceChildren(h("div", { class: "stage" },
    h("div", { class: "ask" },
      state.questionsSample && h("span", { class: "sample-tag" }, "미리 넣어 둔 예시 질문"),
      h("p", { class: "meta" }, q.kind === "꼬리 질문" ? q.kind : `${q.kind} 질문`, item ? [", ", h("mark", {}, item.title)] : ""),
      h("h1", {}, q.question),
      h("p", { class: "meta" }, q.intent),
      answering ? [
        h("div", { class: "controls" },
          h("button", { class: "btn line", type: "button", onclick: () => speak(q.question) }, "질문 듣기"),
          h("button", { class: "btn line", type: "button", id: "mic", disabled: !!busy, onclick: toggleMic }, "말로 답하기"),
          h("span", { class: "clock", id: "clock", "aria-label": "말한 시간" }, mmss(seconds()))),
        h("label", {}, "내 답변", h("textarea", { id: "answer", rows: 7, maxlength: 1500, placeholder: "말로 답하면 여기에 받아 적어요. 직접 적어도 돼요.", oninput: (e) => { q.draft = e.target.value; save(); } }, q.draft || "")),
        h("button", { class: "btn", type: "button", disabled: !!busy, onclick: sendAnswer }, busy === "feedback" ? "답변을 읽는 중" : "답변 내기"),
      ] : renderReview(q)),
    h("aside", {},
      h("ol", { class: "queue" }, state.questions.map((x, i) => h("li", {}, h("button", { type: "button", "aria-current": i === state.current ? "true" : null, onclick: () => goTo(i) }, x.review && h("span", { class: "done" }, "답함 "), x.question)))),
      h("button", { class: "text-btn", type: "button", disabled: !!busy, onclick: makeQuestions }, "질문 새로 만들기"))));
}

/* 공통 */
function render() { renderPaper(); renderMatch(); renderInterview(); }
function route() {
  const tab = ["file", "match", "interview"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "file";
  if (tab !== "interview") stopAnswer();
  for (const t of ["file", "match", "interview"]) $("view-" + t).hidden = t !== tab;
  document.querySelectorAll("nav a").forEach((a) => a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  window.scrollTo(0, 0);
}
function fillInputs() { for (const id of ["name", "headline", "company", "posting"]) $(id).value = state[id]; }
for (const id of ["name", "headline", "company", "posting"]) $(id).addEventListener("input", (e) => {
  state[id] = e.target.value;
  if (id === "posting" && (state.match || state.questions.length)) { forgetResults(); renderMatch(); renderInterview(); }
  save(); renderPaper();
});
$("item-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = $("item-title").value.trim();
  if (!title) { notice("제목을 적어 주세요."); return $("item-title").focus(); }
  if (state.items.length >= 12) return notice("자료는 12개까지 넣을 수 있어요. 안 쓰는 자료를 지워 주세요.");
  state.items.push({ id: "i" + Date.now().toString(36), type: new FormData(event.target).get("type"), title, detail: $("item-detail").value.trim() });
  forgetResults(); save(); render();
  $("item-title").value = $("item-detail").value = "";
  $("item-title").focus();
  notice("자료를 추가했어요.", true);
});
$("order").addEventListener("change", (e) => { state.order = e.target.value; save(); renderPaper(); });
$("print").addEventListener("click", () => window.print());
$("fill-sample").addEventListener("click", () => {
  if (state.items.length && !isSample() && !confirm("지금 적은 자료를 지우고 예시로 바꿀까요?")) return;
  stopAnswer(); drafts = {}; failed = "";
  state = { ...EMPTY, ...structuredClone({ name: SAMPLE.name, headline: SAMPLE.headline, items: SAMPLE.items, company: SAMPLE.company, posting: SAMPLE.posting }) };
  save(); fillInputs(); render();
  notice("가상 인물의 자료로 채웠어요.", true);
});
window.addEventListener("hashchange", route);
fillInputs(); render(); route();
