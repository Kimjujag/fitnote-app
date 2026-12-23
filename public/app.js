"use strict";
const $ = (id) => document.getElementById(id);
const KEY = "fitnote-v1";
const EMPTY = { name: "", items: [], company: "", posting: "", letter: "", match: null, matchSample: false, letterResult: null, letterSample: false, questions: [], questionsSample: false, current: 0, design: "", designs: null, peer: null, apps: [] };
const TABS = ["home", "file", "match", "interview", "status"];
const STATE = { met: "충족", partial: "일부 충족", unmet: "미충족", missing: "미확인", todo: "준비 필요" };
const APPLY = ["서류 작성중", "제출 완료", "면접 준비", "합격", "불합격"];
const OLD_APPLY = { "관심": "서류 작성중", "준비 중": "서류 작성중", "지원 완료": "제출 완료", "서류 심사": "제출 완료", "결과 대기": "제출 완료", "면접": "면접 준비" }; // 예전에 저장한 상태를 옮긴다
const CLOSED = ["합격", "불합격", "지원 취소"];

let state = load();
let drafts = {};      // 아직 적용하지 않은 다듬기 제안
let selected = "";    // 고른 카드
let editing = "";     // 고치는 중인 자료
let kind = "전체";     // 화면에 보여줄 종류. 매칭과 면접은 항상 전체 자료를 쓴다
let busy = "";        // 지금 기다리는 AI 작업
let failed = "";      // 실패해서 다시 시도하거나 예시를 권할 작업
let recorder = null;  // 음성 인식
let clock = { start: 0, total: 0, timer: null, spoken: false };

function upgrade(saved) {
  const next = { ...structuredClone(EMPTY), ...saved };
  next.apps = (next.apps || []).map((a) => ({ ...a, status: OLD_APPLY[a.status] || a.status }));
  return next;
}
function load() {
  try { return upgrade(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return { ...EMPTY }; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장이 막힌 브라우저에서도 화면은 동작한다 */ }
  document.dispatchEvent(new Event("specon:save"));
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
  node.append(...children.flat(2).filter((c) => c != null && c !== false && c !== ""));
  return node;
}
let noticeTimer;
function notice(message, ok) {
  clearTimeout(noticeTimer);
  $("notice").textContent = message;
  $("notice").classList.toggle("ok", !!ok);
  $("notice").hidden = !message;
  if (message) noticeTimer = setTimeout(() => { $("notice").hidden = true; }, ok ? 3000 : 8000);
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
const go = (tab) => { location.hash = tab; };
// 자료나 공고가 바뀌면 예전 결과는 맞지 않으므로 지운다.
function forgetResults() {
  Object.assign(state, { match: null, matchSample: false, letterResult: null, letterSample: false, questions: [], questionsSample: false, current: 0 });
}
const sameSample = () => state.posting === SAMPLE.posting && state.items.length > 0 && state.items.every((i) => SAMPLE.items.some((s) => s.id === i.id));
function sampleOffer(task) {
  return h("button", { class: "btn line", type: "button", onclick: () => {
    if (task === "match") Object.assign(state, { match: structuredClone(SAMPLE.match), matchSample: true });
    if (task === "match" && state.letter === SAMPLE.letter) Object.assign(state, { letterResult: structuredClone(SAMPLE.letterResult), letterSample: true });
    if (task === "questions") Object.assign(state, { questions: structuredClone(SAMPLE.questions.questions), questionsSample: true, current: 0 });
    failed = ""; notice(""); save(); render();
    if (task === "questions") window.scrollTo(0, 0);
  } }, "미리 넣어 둔 예시 결과 보기");
}

/* 첫 화면 스위치 */
function power(on) { $("scene").dataset.on = on; $("power").setAttribute("aria-checked", on); }
$("power").addEventListener("click", () => power($("power").getAttribute("aria-checked") !== "true"));
setTimeout(() => power(true), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700);

/* 1. 나의 경험 */
const usedCount = (id) => state.match ? state.match.requirements.filter((r) => r.evidenceId === id).length : 0;
function renderCards() {
  $("paper-name").textContent = state.name ? `${state.name}의 경험` : "나의 경험";
  $("kind").value = kind;
  $("clear-all").disabled = !state.items.length && !state.designs;
  $("item-submit").textContent = editing ? "고친 내용 저장" : "자료 추가";
  $("item-cancel").hidden = !editing;
  const cards = state.items.filter((i) => kind === "전체" || i.type === kind).map((item) => {
    const p = item.polished, d = drafts[item.id], on = selected === item.id, used = usedCount(item.id);
    return h("article", { class: on ? "card on" : "card" },
      h("button", { class: "card-main", type: "button", "aria-expanded": on ? "true" : "false", onclick: () => { selected = on ? "" : item.id; renderCards(); } },
        h("small", {}, item.type, used > 0 && h("span", { class: "used" }, `공고 근거 ${used}곳`)),
        h("b", {}, item.title),
        p ? [h("span", { class: "body" }, p.summary), p.action && h("span", { class: "body" }, p.action), p.result && h("span", { class: "body result" }, p.result)]
          : item.detail && h("span", { class: "body" }, item.detail)),
      on && h("div", { class: "card-tools" },
        h("button", { class: "text-btn", type: "button", disabled: !!busy, onclick: () => polish(item) }, busy === "polish" ? "다듬는 중" : p ? "다시 다듬기" : "AI로 다듬기"),
        h("button", { class: "text-btn", type: "button", onclick: () => edit(item) }, "고치기"),
        p && h("button", { class: "text-btn", type: "button", onclick: () => { delete item.polished; save(); renderCards(); } }, "원래대로"),
        h("button", { class: "text-btn danger", type: "button", onclick: () => remove(item) }, "삭제")),
      on && d && h("div", { class: "draft" },
        h("p", {}, d.summary), d.action && h("p", {}, d.action), d.result && h("p", {}, h("b", {}, d.result)),
        d.missing.map((m) => h("p", { class: "pen" }, m)),
        h("div", { class: "btns" },
          h("button", { class: "btn small", type: "button", onclick: () => { item.polished = d; delete drafts[item.id]; save(); renderCards(); } }, "이대로 쓰기"),
          h("button", { class: "btn small line", type: "button", onclick: () => { delete drafts[item.id]; renderCards(); } }, "안 쓰기"))));
  });
  $("cards").replaceChildren(...(cards.length ? cards : [h("p", { class: "empty" }, state.items.length ? "이 종류로 적은 자료가 아직 없어요" : "아직 자료가 없어요. 위에서 하나만 적어 보세요.")]));
  renderPapers();
}
async function polish(item) {
  const result = await ask("polish", { item });
  if (result) drafts[item.id] = result;
  render();
}
function fillForm(type, title, detail) {
  document.querySelector(`#item-form input[value="${type}"]`).checked = true;
  $("item-title").value = title; $("item-detail").value = detail;
}
function edit(item) {
  editing = item.id;
  fillForm(item.type, item.title, item.detail);
  renderCards();
  $("item-form").scrollIntoView({ block: "center" });
  $("item-detail").focus();
}
function remove(item) {
  state.items = state.items.filter((i) => i !== item);
  delete drafts[item.id];
  if (editing === item.id) { editing = ""; fillForm("경험", "", ""); }
  forgetResults(); save(); render();
}
$("item-cancel").addEventListener("click", () => { editing = ""; fillForm("경험", "", ""); renderCards(); });
$("item-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = $("item-title").value.trim(), detail = $("item-detail").value.trim(), type = new FormData(event.target).get("type");
  if (!title) { notice("제목을 적어 주세요."); return $("item-title").focus(); }
  const target = itemById(editing);
  if (target) {
    Object.assign(target, { type, title, detail }); delete target.polished; delete drafts[target.id]; selected = target.id;
  } else {
    if (state.items.length >= 12) return notice("자료는 12개까지 넣을 수 있어요. 안 쓰는 자료를 지워 주세요.");
    selected = "i" + Date.now().toString(36);
    state.items.push({ id: selected, type, title, detail });
  }
  editing = ""; if (kind !== type) kind = "전체";
  forgetResults(); save(); render();
  fillForm(type, "", "");
  notice(target ? "고친 내용을 저장했어요." : "자료를 추가했어요.", true);
});
$("kind").addEventListener("change", (e) => { kind = e.target.value; renderCards(); });
$("clear-all").addEventListener("click", () => {
  const synced = $("account").textContent === "내 계정" ? " 계정에 저장된 자료도 지워져요." : "";
  if (!confirm(`${state.items.length ? `자료 ${state.items.length}개를 모두` : "디자인 추천 결과를"} 삭제할까요?${synced} 되돌릴 수 없어요.`)) return;
  state.items = []; state.design = ""; state.designs = null; clearUploads(); drafts = {}; selected = ""; editing = ""; kind = "전체";
  fillForm("경험", "", ""); forgetResults(); save(); render();
  notice("자료를 모두 삭제했어요.", true);
});
$("print").addEventListener("click", () => window.print());
$("to-design").addEventListener("click", () => $("designs").scrollIntoView());
$("design-back").addEventListener("click", () => { state.designs = null; state.design = ""; save(); renderCards(); });

/* 2. 자소서 매칭 */
// 자료에 없다고 해서 못하는 사람으로 단정하지 않는다. 있는지 없는지는 본인이 정한다.
function answerMissing(r, have) {
  if (!have) { r.answer = "none"; save(); return renderMatch(); }
  editing = ""; fillForm("경험", "", ""); renderCards();
  go("file");
  setTimeout(() => {
    $("item-title").placeholder = `${r.name}에 맞는 내 경험`;
    $("item-title").focus();
    notice(`"${r.name}"에 맞는 경험을 적고 다시 맞춰 보세요.`, true);
  }, 60);
}
function requirement(r) {
  const item = itemById(r.evidenceId);
  const shown = r.status === "missing" && r.answer === "none" ? "todo" : r.status;
  return h("li", {},
    h("div", { class: "name" }, h("span", {}, r.level && h("b", {}, r.level + " "), r.name), h("span", { class: "state " + shown }, STATE[shown])),
    item ? h(r.status === "met" ? "mark" : "span", { class: r.status === "met" ? "ev" : "ev part" }, item.title)
      : h("span", { class: "pen" }, shown === "todo" ? "지금부터 준비해요" : "적어 둔 게 없어요"),
    h("p", {}, r.reason),
    shown === "missing" && h("div", { class: "have" }, h("span", {}, "해 본 적이 있나요?"),
      h("button", { class: "chip-btn", type: "button", onclick: () => answerMissing(r, true) }, "있어요, 적을게요"),
      h("button", { class: "chip-btn", type: "button", onclick: () => answerMissing(r, false) }, "아직 없어요")),
    shown === "todo" && h("button", { class: "text-btn", type: "button", onclick: () => { delete r.answer; save(); renderMatch(); } }, "다시 고르기"));
}
function markLetter(letter, claims) {
  const spots = claims.map((c) => [letter.indexOf(c.quote), c.quote.length]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0]);
  const out = []; let end = 0;
  for (const [at, length] of spots) {
    if (at < end) continue;
    out.push(letter.slice(end, at), h("u", {}, letter.slice(at, at + length))); end = at + length;
  }
  return [...out, letter.slice(end)];
}
function letterBox() {
  if (state.letter.trim().length < 50) return "";
  if (busy === "letter") return h("section", { class: "box wait" }, h("h2", {}, "자소서를 읽고 있어요"), h("p", {}, "나의 경험에 근거가 있는지 하나씩 확인해요"));
  const l = state.letterResult;
  if (!l) return h("section", { class: "box" }, h("h2", {}, "자소서는 아직 못 봤어요"), h("p", {}, "공고 비교는 끝났어요. 자소서만 다시 확인할 수 있어요."), h("div", { class: "controls gap" }, h("button", { class: "btn small", type: "button", disabled: !!busy, onclick: checkLetter }, "자소서 확인하기")));
  return h("section", { class: "box" },
    state.letterSample && h("span", { class: "tag" }, "미리 넣어 둔 예시 결과"),
    h("h2", {}, l.claims.length ? `자소서에서 근거가 약한 곳 ${l.claims.length}곳` : "근거 없는 말은 찾지 못했어요"),
    h("div", { class: "letter" }, markLetter(state.letter, l.claims)),
    l.claims.length > 0 && h("ul", { class: "notes" }, l.claims.map((c) => h("li", {}, h("q", {}, c.quote), h("span", { class: "pen" }, c.why)))),
    l.missing.length > 0 && [h("h3", { class: "sub" }, "있는데 안 쓴 강점"), h("ul", { class: "notes" }, l.missing.map((m) => itemById(m.itemId) && h("li", {}, h("b", {}, h("mark", {}, itemById(m.itemId).title)), h("p", {}, m.why))))]);
}
function renderMatch() {
  const button = document.querySelector("#match-form .btn");
  button.disabled = !!busy;
  button.textContent = busy === "match" ? "공고를 읽는 중" : busy === "letter" ? "자소서를 읽는 중" : "맞춰 보기";
  const m = state.match, box = $("match-result");
  if (busy === "match") return box.replaceChildren(h("section", { class: "box wait" }, h("h2", {}, "공고를 읽고 있어요"), h("p", {}, "요구 사항마다 내 자료에서 근거를 찾아요")));
  if (!m) return box.replaceChildren(h("section", { class: "box wait" },
    h("h2", {}, "맞춰 본 결과가 여기에 나와요"), h("p", {}, state.items.length ? `나의 경험에 적은 자료 ${state.items.length}개를 근거로 써요.` : "나의 경험에 자료를 먼저 하나 이상 적어 주세요."),
    failed === "match" && sameSample() ? h("div", { class: "controls" }, sampleOffer("match")) : ""));
  const count = (s) => m.requirements.filter((r) => r.status === s).length;
  const none = m.requirements.filter((r) => r.status === "missing" && r.answer === "none").length;
  const rest = [["일부 충족", count("partial")], ["미충족", count("unmet")], ["미확인", count("missing") - none], ["준비 필요", none]].filter(([, n]) => n).map(([k, n]) => `${k} ${n}개`).join(", ");
  box.replaceChildren(
    h("section", { class: "box" },
      state.matchSample && h("span", { class: "tag" }, "미리 넣어 둔 예시 결과"),
      h("h2", {}, `요구 ${m.requirements.length}개 중 ${count("met")}개는 바로 보여줄 수 있어요`),
      rest && h("p", {}, rest),
      h("ul", { class: "reqs" }, m.requirements.map(requirement)),
      h("p", { class: "fine" }, "미확인은 못한다는 뜻이 아니라 적어 둔 자료가 없다는 뜻이에요.")),
    letterBox(),
    m.prepare.length ? h("section", { class: "box" }, h("h2", {}, "지원하기 전에 할 일"),
      h("ul", { class: "notes" }, m.prepare.map((p) => h("li", {}, h("b", {}, p.what), h("p", {}, p.why), p.done && h("p", {}, h("b", { class: "tiny" }, "끝난 기준 "), p.done))))) : "",
    h("div", { class: "controls" },
      h("button", { class: "btn", type: "button", disabled: !!busy, onclick: makeQuestions }, "이 결과로 모의 면접 보기"),
      h("button", { class: "btn line", type: "button", onclick: () => { addApp(state.company || "이름 없는 회사", "", APPLY[0]); } }, "지원 목록에 담기")));
}
async function checkLetter() {
  const result = await ask("letter", { items: forAI(), posting: state.posting, letter: state.letter });
  if (result) { state.letterResult = result; state.letterSample = false; save(); }
  render();
}
$("match-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const length = state.letter.trim().length;
  if (length > 0 && length < 50) return notice("자소서는 50자 이상 붙여넣거나 비워 주세요.");
  const result = await ask("match", { items: forAI(), posting: state.posting });
  if (result) { forgetResults(); state.match = result; save(); }
  render();
  if (!result) return;
  if (matchMedia("(max-width: 960px)").matches) $("match-result").scrollIntoView();
  if (length) await checkLetter();
});

/* 3. AI 모의 면접 */
async function makeQuestions() {
  stopAnswer();
  go("interview");
  const gaps = state.match ? state.match.requirements.filter((r) => r.status !== "met").map((r) => r.name) : [];
  const result = await ask("questions", { items: forAI(), posting: state.posting, letter: state.letter, gaps });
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
  const base = $("answer").value ? $("answer").value.trim() + " " : "";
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
  if (result) { Object.assign(q, { answer: q.draft, time, spoken, review: result }); save(); resetClock(); }
  render();
}
function goTo(index) { stopAnswer(); resetClock(); state.current = index; save(); renderInterview(); window.scrollTo(0, 0); }
function addFollowup(q) {
  const next = state.questions[state.current + 1];
  if (!next || next.from !== q.question) state.questions.splice(state.current + 1, 0, { question: q.review.followup, kind: "꼬리 질문", itemId: q.itemId, intent: "방금 답변의 빈틈을 확인해요.", ready: "", from: q.question });
  goTo(state.current + 1);
}
function renderReview(q) {
  const r = q.review, chars = q.answer.replace(/\s/g, "").length;
  return [h("section", { class: "panel" },
    h("p", { class: "said" }, markLetter(q.answer, r.quote ? [{ quote: r.quote }] : [])),
    h("p", { class: "pen note" }, r.weak),
    h("dl", {},
      r.useItem && h("div", {}, h("dt", {}, "나의 경험에 있는데 빠졌어요"), h("dd", {}, h("mark", {}, r.useItem))),
      r.good && h("div", {}, h("dt", {}, "좋았던 점"), h("dd", {}, r.good)),
      h("div", {}, h("dt", {}, "답변 기록"), h("dd", {}, q.spoken && q.time > 2 ? `${mmss(q.time)} 동안 ${chars}자, 1분에 ${Math.round(chars / q.time * 60)}자 속도` : `${chars}자`)))),
  h("section", { class: "follow" }, h("span", {}, "면접관이 다시 물어요"), h("strong", {}, r.followup),
    h("div", { class: "controls" },
      h("button", { class: "btn dark", type: "button", onclick: () => addFollowup(q) }, "꼬리 질문에 답하기"),
      h("button", { class: "btn white", type: "button", onclick: () => { delete q.review; q.draft = q.answer; save(); renderInterview(); } }, "이 질문 다시 답하기")))];
}
function renderInterview() {
  const box = $("stage"), q = state.questions[state.current];
  if (!q || busy === "questions") {
    return box.replaceChildren(h("div", { class: "stage" }, h("section", { class: "flash" },
      h("h1", {}, busy === "questions" ? "면접관이 나의 경험을 읽고 있어요" : "나의 경험을 읽은 면접관이 물어봐요"),
      h("p", {}, "누구에게나 하는 질문 말고, 내가 적은 경험과 부족한 부분을 물어요."),
      h("button", { class: "btn", type: "button", disabled: !!busy, onclick: makeQuestions }, busy === "questions" ? "질문을 만드는 중" : "면접 질문 5개 만들기"),
      failed === "questions" && sameSample() ? sampleOffer("questions") : "")));
  }
  const item = itemById(q.itemId);
  let number = 0;
  box.replaceChildren(h("div", { class: "stage" },
    h("ol", { class: "steps", "aria-label": "질문 목록" }, state.questions.map((x, i) => h("li", {},
      h("button", { type: "button", class: x.review ? "done" : null, title: x.question, "aria-current": i === state.current ? "true" : null, onclick: () => goTo(i) }, x.from ? "꼬리 질문" : `질문 ${++number}`)))),
    h("section", { class: "flash" },
      h("span", { class: "kind" }, state.questionsSample ? "미리 넣어 둔 예시 질문" : q.kind === "꼬리 질문" ? q.kind : `${q.kind} 질문`),
      h("h1", {}, q.question),
      h("details", { class: "tip" },
        h("summary", {}, h("span", { class: "open" }, "답변 팁 보기"), h("span", { class: "close" }, "답변 팁 닫기")),
        h("dl", { class: "tip-body" },
          h("div", {}, h("dt", {}, "면접관이 확인하려는 것"), h("dd", {}, q.intent)),
          q.ready && h("div", {}, h("dt", {}, "준비할 내용"), h("dd", {}, q.ready)),
          item && h("div", {}, h("dt", {}, "꺼내 쓸 내 경험"), h("dd", {}, h("mark", {}, item.title), item.detail && h("p", {}, item.detail)))))),
    q.review ? renderReview(q) : h("section", { class: "panel" },
      h("div", { class: "controls" },
        h("button", { class: "btn small line", type: "button", onclick: () => speak(q.question) }, "질문 듣기"),
        h("button", { class: "btn small line", type: "button", id: "mic", disabled: !!busy, onclick: toggleMic }, "말로 답하기"),
        h("span", { class: "clock", id: "clock", "aria-label": "말한 시간" }, mmss(seconds()))),
      h("label", {}, "내 답변", h("textarea", { id: "answer", rows: 6, maxlength: 1500, placeholder: "말로 답하면 여기에 받아 적어요. 직접 적어도 돼요.", oninput: (e) => { q.draft = e.target.value; save(); } }, q.draft || "")),
      h("button", { class: "btn", id: "send", type: "button", disabled: !!busy, onclick: sendAnswer }, busy === "feedback" ? "답변을 읽는 중" : "답변 내기")),
    h("div", { class: "center" },
      h("p", { class: "fine" }, "AI가 만든 예상 질문이에요. 실제 면접에 그대로 나온다는 뜻은 아니에요."),
      h("button", { class: "text-btn", type: "button", disabled: !!busy, onclick: makeQuestions }, "질문 새로 만들기"))));
}

/* 4. 준비 현황: 합격 확률은 보여주지 않는다. 한 일과 할 일을 보여준다. */
function addApp(company, due, status, interview = "") {
  if (state.apps.some((a) => a.company === company)) return notice(`${company}은(는) 이미 지원 목록에 있어요.`, true);
  if (state.apps.length >= 20) return notice("지원 목록은 20개까지 담을 수 있어요.");
  state.apps.push({ id: "a" + Date.now().toString(36), company, due, interview, status });
  save(); renderStatus(); notice("지원 목록에 담았어요.", true);
}
const daysTo = (date) => Math.round((new Date(date + "T00:00") - new Date(new Date().toDateString())) / 864e5);
function dday(name, date, closed) {
  if (!date) return h("span", { class: "dday past" }, `${name} 날짜 없음`);
  const days = daysTo(date);
  return h("span", { class: "dday" + (days < 0 ? " past" : days <= 3 && !closed ? " near" : "") }, `${name} ${days > 0 ? `D-${days}` : days === 0 ? "D-Day" : "지남"}`);
}
// 남은 날짜가 가까운 회사부터. 날짜가 지났거나 없는 회사, 결과가 나온 회사는 뒤로 보낸다.
const nextDay = (a) => (CLOSED.includes(a.status) ? 10000 : 0) + Math.min(...[a.due, a.interview].filter(Boolean).map(daysTo).filter((d) => d >= 0), 9999);
function dateField(a, key, name) {
  return h("label", { class: "date" }, name, h("input", { type: "date", value: a[key] || null, "aria-label": `${a.company} ${name}`, onchange: (e) => { a[key] = e.target.value; save(); renderStatus(); } }));
}
function renderStatus() {
  renderPeer();
  const polished = state.items.filter((i) => i.polished).length, answered = state.questions.filter((q) => q.review).length;
  const unknown = state.match ? state.match.requirements.filter((r) => r.status === "missing" && !r.answer).length : 0;
  const rows = [
    ["file", "나의 경험", state.items.length ? `자료 ${state.items.length}개, 다듬은 자료 ${polished}개` : "아직 적은 자료가 없어요", !state.items.length ? "시작 전" : polished ? "진행 중" : "다듬기 전"],
    ["match", "공고 비교", state.match ? (unknown ? `확인할 항목이 ${unknown}개 남았어요` : "모든 항목을 확인했어요") : "공고를 붙여넣으면 시작해요", state.match ? (unknown ? "보완 필요" : "확인 완료") : "시작 전"],
    ["match", "자소서", state.letterResult ? (state.letterResult.claims.length ? `근거가 약한 곳이 ${state.letterResult.claims.length}곳 있어요` : "근거 없는 말은 찾지 못했어요") : "자소서를 붙여넣으면 확인해요", state.letterResult ? (state.letterResult.claims.length ? "보완 필요" : "확인 완료") : "시작 전"],
    ["interview", "모의 면접", state.questions.length ? `질문 ${state.questions.length}개 중 ${answered}개에 답했어요` : "질문을 만들면 시작해요", !state.questions.length ? "시작 전" : answered === state.questions.length ? "확인 완료" : "진행 중"],
  ];
  $("ready").replaceChildren(...rows.map(([tab, name, detail, label]) => h("a", { class: "ready " + (label === "확인 완료" ? "ok" : label === "시작 전" ? "" : "go"), href: "#" + tab }, h("small", {}, label), h("b", {}, name), h("span", {}, detail))));
  const apps = [...state.apps].sort((a, b) => nextDay(a) - nextDay(b));
  $("apps").replaceChildren(...(apps.length ? apps.map((a) => h("li", {},
    h("div", {}, h("b", {}, a.company), h("span", { class: "ddays" }, dday("서류", a.due, CLOSED.includes(a.status)), dday("면접", a.interview, CLOSED.includes(a.status)))),
    dateField(a, "due", "서류 마감일"), dateField(a, "interview", "면접일"),
    h("select", { "aria-label": `${a.company} 지원 상태`, onchange: (e) => { a.status = e.target.value; save(); renderStatus(); } }, (APPLY.includes(a.status) ? APPLY : [a.status, ...APPLY]).map((s) => h("option", { selected: s === a.status }, s))),
    h("button", { class: "text-btn danger", type: "button", onclick: () => { state.apps = state.apps.filter((x) => x !== a); save(); renderStatus(); } }, "삭제")))
    : [h("li", { class: "empty" }, "아직 담은 회사가 없어요. 위에 적거나 자소서 매칭 결과에서 담아 보세요.")]));
}
$("app-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const company = $("app-company").value.trim();
  if (!company) { notice("회사 이름을 적어 주세요."); return $("app-company").focus(); }
  addApp(company, $("app-due").value, APPLY[0], $("app-interview").value);
  $("app-company").value = $("app-due").value = $("app-interview").value = "";
});

/* 공통 */
function render() { renderCards(); renderMatch(); renderInterview(); renderStatus(); }
function route() {
  const hash = location.hash.slice(1), tab = TABS.includes(hash) ? hash : "home";
  if (tab !== "interview") stopAnswer();
  if (tab === "status") renderStatus();
  for (const t of TABS) $("view-" + t).hidden = t !== tab;
  document.querySelectorAll("nav a").forEach((a) => a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  window.scrollTo(0, 0);
  story.on(tab === "home");
}
document.querySelector(".logo").addEventListener("click", () => { if (!$("view-home").hidden) story.go(0); });
const FIELDS = ["name", "company", "posting", "letter"];
function fillInputs() { for (const id of FIELDS) $(id).value = state[id]; }
for (const id of FIELDS) $(id).addEventListener("input", (e) => {
  state[id] = e.target.value;
  if (id === "posting" && state.match) { forgetResults(); render(); }
  if (id === "letter" && state.match) { state.letterResult = null; state.letterSample = false; renderMatch(); }
  save();
  if (id === "name") renderCards();
});
// 예시 지원 목록의 날짜는 누른 날을 기준으로 현지 날짜로 만든다.
function dayFromNow(n) {
  if (n == null) return "";
  const now = new Date(), d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n), two = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
function sampleApps() {
  const mine = state.apps.filter((a) => !String(a.id).startsWith("sample-"));
  const samples = SAMPLE.apps.map(({ dueIn, interviewIn, ...a }) => ({ ...a, due: dayFromNow(dueIn), interview: dayFromNow(interviewIn) }));
  return [...mine, ...samples.slice(0, Math.max(0, 20 - mine.length))];
}
function fillSample() {
  stopAnswer(); drafts = {}; failed = ""; editing = ""; selected = SAMPLE.items[0].id; kind = "전체";
  const peerNow = state.peer && Object.keys(state.peer).length ? state.peer : structuredClone(SAMPLE.peer);
  state = { ...structuredClone(EMPTY), apps: sampleApps(), peer: peerNow, ...structuredClone({ name: SAMPLE.name, items: SAMPLE.items, company: SAMPLE.company, posting: SAMPLE.posting, letter: SAMPLE.letter }) };
}
document.querySelectorAll("[data-sample]").forEach((button) => button.addEventListener("click", () => {
  const mine = state.items.length > 0 && !state.items.every((i) => SAMPLE.items.some((s) => s.id === i.id));
  if (mine && !confirm("지금 적은 자료를 지우고 예시로 바꿀까요?")) return;
  fillSample(); save(); fillInputs(); render();
  notice("가상 인물의 자료로 채웠어요.", true);
  if (button.dataset.go || !["#file", "#match"].includes(location.hash)) go("file");
}));
window.addEventListener("hashchange", route);
