"use strict";
/* 내 위치 확인: 같은 직무로 참여한 사람들과 숫자만 비교한다. 실제 사람이 10명 모이기 전에는 순위를 만들지 않는다. */
const JOBS = ["마케팅", "기획", "디자인", "개발", "영업", "경영지원", "게임", "기타"];
const COUNTS = [["projects", "프로젝트", "개", "프로젝트"], ["certs", "관련 자격증", "개", "자격증"], ["acts", "대외활동과 수상", "번", "경험"]];
let peerBusy = false;
const peer = () => state.peer || (state.peer = {});
const countOf = (type) => state.items.filter((i) => i.type === type).length;
const clampCount = (v) => Math.max(0, Math.min(20, Math.round(Number(v)) || 0));
function peerInput() {
  const p = peer();
  // 직접 고친 숫자가 없으면 나의 경험에 적은 개수를 따라간다.
  const fixed = p.fixed || {};
  return { job: p.job || JOBS[0], projects: fixed.projects ? p.projects : countOf("프로젝트"), certs: fixed.certs ? p.certs : countOf("자격증"), acts: p.acts ?? 0, lang: !!p.lang };
}
// 예시 화면에만 쓰는 가상의 40명. 실제 통계가 아니다.
function samplePeers(me) {
  const people = Array.from({ length: 39 }, (_, i) => ({ projects: [1, 2, 0, 3, 1, 2, 4, 1][i % 8], certs: [1, 0, 2, 1, 3][i % 5], acts: [0, 1, 1, 2, 0, 3, 1][i % 7], lang: i % 5 < 2 }));
  people.push(me);
  const score = (x) => (Math.min(x.projects, 3) + Math.min(x.certs, 3) + Math.min(x.acts, 3)) / 3 + (x.lang ? 1 : 0), n = people.length;
  const top = (get) => Math.ceil(100 * (people.filter((x) => get(x) > get(me)).length + (people.filter((x) => get(x) === get(me)).length + 1) / 2) / n);
  const mean = (list, get) => list.reduce((s, x) => s + Number(get(x)), 0) / list.length;
  const best = [...people].sort((a, b) => score(b) - score(a)).slice(0, Math.ceil(n * 0.2));
  const result = { n, top: top(score), lang: { rate: Math.round(100 * mean(people, (x) => x.lang)), best: Math.round(100 * mean(best, (x) => x.lang)) } };
  for (const [key] of COUNTS) result[key] = { avg: Math.round(10 * mean(people, (x) => x[key])) / 10, best: Math.round(10 * mean(best, (x) => x[key])) / 10, top: top((x) => x[key]) };
  return result;
}
async function comparePeers(sample) {
  const p = peer(), me = peerInput();
  if (sample) { Object.assign(p, me, { result: samplePeers(me), sample: true, tip: "" }); save(); renderPeer(); return askTip(); }
  peerBusy = true; renderPeer();
  try {
    p.id = p.id || crypto.randomUUID();
    Object.assign(p, me, { result: await callAccount("compare", { id: p.id, ...me }), sample: false, joined: true, tip: "" });
  } catch (error) { notice(error.message); }
  peerBusy = false; save(); renderPeer(); askTip();
}
// 비교가 끝나면 AI가 화면의 숫자만 보고 한 줄로 알려준다. 실패하면 숫자로 만든 문장이 그대로 남는다.
async function askTip() {
  const p = peer(), r = p.result; if (!r || r.need || p.tip) return;
  const rows = [...COUNTS.map(([key, name, unit]) => ({ name, mine: p[key] + unit, avg: r[key].avg + unit, best: r[key].best + unit })), { name: "어학 점수", mine: p.lang ? "있음" : "없음", avg: "모름", best: "모름" }];
  try {
    const response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task: "tip", job: p.job, rows }) });
    const { tip } = await response.json(); if (!response.ok || !tip || peer() !== p || p.result !== r) return;
    p.tip = tip; save(); renderPeer();
  } catch { /* 숫자로 만든 문장을 그대로 쓴다 */ }
}
async function leavePeers() {
  try { await callAccount("compare_delete", { id: peer().id }); } catch (error) { return notice(error.message); }
  const { job, projects, certs, acts, lang, fixed } = peer();
  state.peer = { job, projects, certs, acts, lang, fixed }; save(); renderPeer(); notice("비교에 넣은 내 숫자를 지웠어요.", true);
}
function addExperience(type) {
  kind = "전체"; editing = ""; fillForm(type, "", ""); renderCards(); go("file");
  setTimeout(() => { $("item-form").scrollIntoView({ block: "center" }); $("item-title").focus({ preventScroll: true }); }, 60);
}
function peerAdvice(r, me) {
  const gaps = COUNTS.map(([key, name, unit, type]) => ({ name, unit, type, mine: me[key], best: Number(r[key].best), gap: (r[key].best - me[key]) / Math.max(1, r[key].best) })).sort((a, b) => b.gap - a.gap);
  const g = gaps[0];
  const ai = peer().tip;
  if (ai) return h("div", { class: "peer-tip" }, h("p", {}, h("small", {}, "AI 한 줄 처방"), ai), h("button", { class: "btn small", type: "button", onclick: () => addExperience(g.type) }, "경험 추가하기"));
  if (g.gap <= 0) return h("div", { class: "peer-tip" }, h("p", {}, "세 가지 숫자 모두 상위 20% 평균과 같거나 높아요. 이제 경험 하나를 더 자세히 적어 보세요."), h("button", { class: "btn small", type: "button", onclick: () => go("file") }, "나의 경험 보기"));
  return h("div", { class: "peer-tip" }, h("p", {}, `상위 20%는 ${g.name} 수가 평균 ${g.best}${g.unit}, 나는 ${g.mine}${g.unit}${g.unit === "번" ? "이에요" : "예요"}. 해 둔 일이 있다면 더 적어 보세요.`),
    h("button", { class: "btn small", type: "button", onclick: () => addExperience(g.type) }, "경험 추가하기"));
}
function peerResult(p) {
  const r = p.result;
  if (!r) return null;
  if (r.need) return h("div", { class: "peer-result" }, h("h3", {}, `${p.job} 직무는 지금 ${r.n}명이 참여했어요`), h("p", {}, `${r.need}명이 모이면 실제 위치를 볼 수 있어요. 그 전에는 예시로 미리 볼 수 있어요.`), h("div", { class: "peer-bar soon" }, h("i", { style: `width:${r.n * 100 / r.need}%` })));
  const at = Math.max(4, Math.min(96, 100 - r.top));
  const row = (name, value, note, width, good) => h("li", {}, h("b", {}, name), h("span", {}, value), h("div", { class: "peer-bar" }, h("i", { class: good ? null : "low", style: `width:${width}%` })), h("em", { class: good ? null : "low" }, note));
  return h("div", { class: "peer-result" },
    p.sample && h("p", { class: "peer-sample" }, "예시 화면이에요. 가상의 40명과 비교했고 실제 통계가 아니에요."),
    h("h3", {}, p.sample ? `예시로는 ${p.job} 직무 ${r.n}명 중 ` : `${p.job} 직무 참여자 ${r.n}명 중 `, h("mark", {}, `상위 ${r.top}%`), "예요"),
    h("div", { class: "peer-gauge", role: "img", "aria-label": `상위 ${r.top}퍼센트 위치` }, h("i", { style: `width:${at}%` }), h("img", { src: "mascot.webp", alt: "", width: 920, height: 660, style: `left:${at}%` })),
    h("ul", {}, COUNTS.map(([key, name, unit]) => { const x = r[key], low = p[key] < x.avg; return row(name, `${p[key]}${unit}`, low ? `평균 ${x.avg}${unit}보다 적어요` : p[key] === Number(x.avg) ? "평균과 같아요" : `상위 ${x.top}%`, Math.max(3, 100 - x.top), !low); }),
      row("어학 점수", p.lang ? "있음" : "없음", `${r.lang.rate}%가 있다고 했어요`, p.lang ? 100 : 3, p.lang)),
    peerAdvice(r, p),
    h("p", { class: "fine" }, "네 항목을 같은 비중으로 계산해요. 개수만 비교한 값이라 합격 확률이 아니에요."));
}
function renderPeer() {
  const p = peer(), me = peerInput(), ready = !$("account").hidden;
  if (p.result && Object.keys(me).some((k) => me[k] !== p[k])) p.result = null, p.tip = ""; // 숫자가 바뀌면 예전 결과는 맞지 않는다
  const set = (key, value) => { p[key] = value; if (p.result) p.result = null; p.tip = ""; save(); };
  const number = (key, name) => h("label", {}, name, h("input", { type: "number", min: 0, max: 20, inputmode: "numeric", value: String(me[key]), id: "peer-" + key, onchange: (e) => { p.fixed = { ...p.fixed, [key]: true }; set(key, clampCount(e.target.value)); renderPeer(); } }));
  $("peer").replaceChildren(
    h("form", { class: "peer-form", onsubmit: (e) => { e.preventDefault(); comparePeers(false); } },
      h("label", {}, "지원 직무", h("select", { id: "peer-job", onchange: (e) => { set("job", e.target.value); renderPeer(); } }, JOBS.map((j) => h("option", { selected: j === me.job }, j)))),
      number("projects", "프로젝트 수"), number("certs", "관련 자격증 수"), number("acts", "대외활동과 수상 수"),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "peer-lang", checked: me.lang, onchange: (e) => { set("lang", e.target.checked); renderPeer(); } }), "어학 점수가 있어요"),
      h("div", { class: "peer-go" },
        ready && h("button", { class: "btn", type: "submit", disabled: peerBusy }, peerBusy ? "비교하는 중" : "익명으로 비교하기"),
        h("button", { class: "btn line", type: "button", onclick: () => comparePeers(true) }, "예시로 보기")),
      h("p", { class: "fine" }, "익명으로 비교하기를 누르면 직무와 위 숫자만 이름 없이 저장돼요. 한 줄 처방을 쓸 때 이 숫자가 AI 서비스(Groq)로 전송돼요. ", p.joined && h("button", { class: "text-btn", type: "button", onclick: leavePeers }, "내 숫자 지우기"))),
    peerResult(p) || "");
}
