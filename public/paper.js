"use strict";
/* 포트폴리오 디자인 3개: 같은 자료를 세 가지 모양으로 보여주고, 고른 것을 PDF로 저장한다. */
const DESIGNS = [
  ["number", "숫자 강조형", "결과 숫자가 가장 먼저 보여요"],
  ["project", "프로젝트형", "프로젝트를 크게, 나머지는 작게 보여요"],
  ["resume", "한 줄 정리형", "종류별로 묶어 이력서처럼 읽혀요"],
];
const TYPE_ORDER = ["프로젝트", "경험", "자격증", "역량"];
const NUMBER = /\d[\d,.]*\s?(?:%|퍼센트|명|개월|개|회|건|점|위|등|배|만 ?원|원|시간|편|장|곳|급)/g;
const lastNumber = (item) => {
  const p = item.polished, text = p ? [p.result, p.action, p.summary].filter(Boolean).find((t) => t.match(NUMBER)) || "" : item.detail || "";
  const found = text.match(NUMBER);
  return found ? found[found.length - 1].trim() : "";
};
// 추천은 AI가 아니라 적어 둔 자료를 세어서 정하고, 이유를 그대로 보여준다.
function recommend(items) {
  const numbers = items.filter(lastNumber).length, projects = items.filter((i) => i.type === "프로젝트").length;
  if (projects >= 2 && projects >= numbers) return ["project", `프로젝트가 ${projects}개라서 추천해요`];
  if (numbers >= 2) return ["number", `숫자로 적은 자료가 ${numbers}개라서 추천해요`];
  if (projects >= 2) return ["project", `프로젝트가 ${projects}개라서 추천해요`];
  return ["resume", "자료를 고르게 보여줄 때 잘 맞아서 추천해요"];
}
function paperBody(item) {
  const p = item.polished;
  return p ? [h("p", {}, [p.summary, p.action].filter(Boolean).join(" ")), p.result && h("p", { class: "p-result" }, p.result)] : item.detail && h("p", {}, item.detail);
}
function paper(kind, items) {
  const head = h("header", {}, h("h3", {}, state.name || "이름"), state.headline && h("p", {}, state.headline));
  const entry = (i) => h("article", { class: i.type === "프로젝트" ? "big" : null }, h("small", {}, i.type), h("h4", {}, i.title), paperBody(i));
  let body;
  if (kind === "number") body = items.map((i) => h("article", {}, h("strong", { class: lastNumber(i) ? null : "none" }, lastNumber(i) || i.type), h("div", {}, lastNumber(i) && h("small", {}, i.type), h("h4", {}, i.title), paperBody(i))));
  else if (kind === "project") body = [...items.filter((i) => i.type === "프로젝트"), ...items.filter((i) => i.type !== "프로젝트")].map(entry);
  else body = TYPE_ORDER.filter((t) => items.some((i) => i.type === t)).map((t) => h("section", {}, h("h5", {}, t), h("div", {}, items.filter((i) => i.type === t).map((i) => h("article", {}, h("h4", {}, i.title), paperBody(i))))));
  return h("div", { class: "paper-box" }, h("div", { class: `paper p-${kind}` }, head, h("div", { class: "p-body" }, body)));
}
function renderPapers() {
  const items = fitOrder();
  $("designs").hidden = !items.length;
  if (!items.length) return;
  const [best, why] = recommend(items), chosen = state.design || best;
  $("design-why").textContent = `${DESIGNS.find((d) => d[0] === best)[1]}: ${why}`;
  $("design-list").replaceChildren(...DESIGNS.map(([id, name, note]) => h("button", { type: "button", class: "design", "aria-pressed": id === chosen ? "true" : "false", onclick: () => { state.design = id; save(); renderPapers(); } },
    h("span", { class: "thumb", "aria-hidden": "true" }, paper(id, items)),
    h("span", { class: "design-name" }, h("b", {}, name), id === best && h("i", {}, "추천")), h("span", { class: "design-note" }, note))));
  $("paper-view").replaceChildren(paper(chosen, items));
}
