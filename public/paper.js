"use strict";
/* 디자인 3개: 같은 자료를 세 가지 모양으로 보여주고, 고른 것을 PDF로 저장한다. */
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
const mainFirst = (items) => [...items.filter((i) => i.type === "프로젝트"), ...items.filter((i) => i.type !== "프로젝트")];
function paper(pick, items, name) {
  const kind = pick.layout, head = h("header", {}, h("h3", {}, name || "이름"));
  const entry = (i) => h("article", { class: i.type === "프로젝트" ? "big" : null }, h("small", {}, i.type), h("h4", {}, i.title), paperBody(i));
  const grouped = (types) => types.filter((t) => items.some((i) => i.type === t)).map((t) => h("section", {}, h("h5", {}, t), h("div", {}, items.filter((i) => i.type === t).map((i) => h("article", {}, h("h4", {}, i.title), paperBody(i))))));
  let body;
  if (kind === "number") body = items.map((i) => h("article", {}, h("strong", { class: lastNumber(i) ? null : "none" }, lastNumber(i) || i.type), h("div", {}, lastNumber(i) && h("small", {}, i.type), h("h4", {}, i.title), paperBody(i))));
  else if (kind === "resume") body = grouped(TYPE_ORDER);
  else if (kind === "side") { const small = grouped(["역량", "자격증"]); if (small.length) head.append(...small); body = grouped(small.length ? ["프로젝트", "경험"] : TYPE_ORDER); }
  else body = mainFirst(items).map(entry);
  const c = pick.colors, gap = { wide: 1.3, tight: 0.75 }[pick.spacing] || 1;
  const style = c ? `--pb:${c.bg};--pi:${c.ink};--pa:${c.accent};--pf:${c.panel || c.accent};--pl:${c.big || c.accent};--ps:${c.soft};--po:${c.on};--g:${gap}` : null;
  return h("div", { class: "paper-box" }, h("div", { class: `paper p-${kind}${c ? ` themed f-${pick.font}` : ""}`, style }, head, h("div", { class: "p-body" }, body)));
}
function renderPapers() {
  const ai = state.designs, items = ai && ai.items ? ai.items : state.items, name = (ai && ai.items && ai.name) || state.name;
  const has = items.length > 0;
  for (const id of ["design-list", "paper-bar", "paper-view"]) $(id).hidden = !has;
  $("design-back").hidden = !ai;
  if (!has) { $("design-why").textContent = "포트폴리오 파일이나 나의 경험으로 어울리는 디자인을 추천해요"; return renderUpload(); }
  let list;
  if (ai) {
    list = ai.picks.map((p, i) => ({ id: "a" + i, pick: p, name: p.name, more: [h("span", { class: "swatches" }, ["bg", "panel", "accent", "ink"].filter((k) => p.colors[k]).map((k) => h("i", { style: `background:${p.colors[k]}`, title: p.colors[k] }))), h("span", { class: "design-spec" }, `${FONT_NAMES[p.font]}, ${SPACING_NAMES[p.spacing]}`), h("span", { class: "design-spec" }, LAYOUT_NAMES[p.layout]), h("span", { class: "design-note" }, p.why)] }));
    $("design-why").textContent = [ai.reference && `레퍼런스에서 본 것: ${ai.reference}`, ai.items ? "올린 파일을 AI가 읽은 내용이니 잘못 읽은 곳이 없는지 확인해 주세요." : !ai.reference && "나의 경험에 적은 자료로 추천했어요"].filter(Boolean).join(" ");
  } else {
    const [best, why] = recommend(items);
    list = DESIGNS.map(([id, title, note]) => ({ id, pick: { layout: id }, name: title, best: id === best, more: [h("span", { class: "design-note" }, note)] }));
    $("design-why").textContent = `아래는 기본 디자인이에요. ${DESIGNS.find((d) => d[0] === best)[1]}은 ${why.replace("추천해요", "잘 맞아요")}`;
    if (!list.some((d) => d.id === state.design)) state.design = best;
  }
  const chosen = list.find((d) => d.id === state.design) || list[0];
  $("design-list").replaceChildren(...list.map((d) => h("button", { type: "button", class: "design", "aria-pressed": d === chosen ? "true" : "false", onclick: () => { state.design = d.id; save(); renderPapers(); $("paper-bar").scrollIntoView(); } },
    h("span", { class: "thumb", "aria-hidden": "true" }, paper(d.pick, items, name)),
    h("span", { class: "design-name" }, h("b", {}, d.name), d.best && h("i", {}, "추천")), d.more)));
  $("paper-title").textContent = `${chosen.name} 크게 보기`;
  $("paper-view").replaceChildren(paper(chosen.pick, items, name));
  renderUpload();
}
