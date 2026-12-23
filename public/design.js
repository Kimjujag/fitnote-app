"use strict";
/* 디자인 추천: 올린 파일은 이 화면의 메모리에만 두고 저장하지 않는다. 저장하는 것은 추천 결과뿐이다. */
const up = { file: null, refs: [], step: "", error: "", cache: null };
const MB = 1048576;
const FONT_NAMES = { gothic: "또렷한 고딕", serif: "차분한 명조", round: "부드러운 고딕", heavy: "굵고 강한 제목" };
const LAYOUT_NAMES = { number: "숫자를 크게 세운 배치", project: "프로젝트를 넓게 놓는 배치", resume: "종류별로 묶은 이력서 배치", side: "왼쪽 기둥이 있는 배치", poster: "이름을 크게 쓴 포스터 배치", cards: "같은 크기 칸으로 나눈 배치" };
const SPACING_NAMES = { wide: "여백 넓게", normal: "여백 보통", tight: "여백 촘촘하게" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function checkFile(file, types, max) {
  const ok = types.includes(file.type);
  if (!ok) return `${file.name}은(는) 쓸 수 없는 형식이에요. ${types.includes("application/pdf") ? "PDF, PNG, JPG" : "PNG, JPG"}만 올려 주세요.`;
  if (file.size > max * MB) return `${file.name}은(는) ${max}MB보다 커요. 더 작은 파일로 올려 주세요.`;
  return "";
}
function addFile(files) {
  const file = files[0]; if (!file) return;
  up.error = checkFile(file, ["application/pdf", "image/png", "image/jpeg"], 20);
  if (!up.error) { dropPreview(up.file); up.file = { file, name: file.name, url: file.type === "application/pdf" ? "" : URL.createObjectURL(file) }; up.cache = null; }
  renderUpload();
}
function addRefs(files) {
  up.error = "";
  for (const file of files) {
    const problem = up.refs.length >= 3 ? "레퍼런스 이미지는 3장까지 올릴 수 있어요." : checkFile(file, ["image/png", "image/jpeg"], 15);
    if (problem) { up.error = problem; break; }
    up.refs.push({ file, name: file.name, url: URL.createObjectURL(file) });
  }
  renderUpload();
}
const dropPreview = (f) => { if (f && f.url) URL.revokeObjectURL(f.url); };
function clearUploads() { dropPreview(up.file); up.refs.forEach(dropPreview); Object.assign(up, { file: null, refs: [], error: "", cache: null }); renderUpload(); }

function renderUpload() {
  const chip = (f, remove) => h("li", {}, f.url ? h("img", { src: f.url, alt: "" }) : h("i", {}, "PDF"), h("span", {}, f.name), h("button", { type: "button", "aria-label": `${f.name} 빼기`, disabled: !!up.step, onclick: remove }, "×"));
  $("file-list").replaceChildren(...(up.file ? [chip(up.file, () => { dropPreview(up.file); up.file = null; up.cache = null; renderUpload(); })] : []));
  $("ref-list").replaceChildren(...up.refs.map((f) => chip(f, () => { dropPreview(f); up.refs = up.refs.filter((x) => x !== f); renderUpload(); })));
  $("up-file").disabled = !!up.step; $("up-ref").disabled = !!up.step || up.refs.length >= 3;
  $("design-go").disabled = !!up.step || (!up.file && !state.items.length);
  $("design-go").textContent = up.step ? "추천하는 중" : up.error && up.failed ? "다시 시도하기" : "디자인 추천받기";
  $("design-status").textContent = up.step || up.error || (!up.file && !state.items.length ? "파일을 올리거나 나의 경험에 자료를 먼저 적어 주세요." : up.file ? "" : "파일이 없으면 나의 경험에 적은 자료로 추천해요.");
  $("design-status").className = up.error && !up.step ? "up-status bad" : up.step ? "up-status run" : "up-status";
}

/* 파일 읽기 */
async function toCanvas(source, max) {
  let bitmap;
  try { bitmap = await createImageBitmap(source); } catch { throw new Error("이미지를 열지 못했어요. 다른 파일로 올려 주세요."); }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const c = canvas.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, canvas.width, canvas.height); c.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  return canvas;
}
const jpeg = (canvas) => { for (const q of [0.82, 0.65, 0.45]) { const url = canvas.toDataURL("image/jpeg", q); if (url.length < 1400000) return url; } throw new Error("이미지가 너무 커요. 더 작은 이미지로 올려 주세요."); };
// 연락처와 주민등록번호처럼 보이는 글자는 보내기 전에 가린다.
const mask = (s) => s.replace(/\d{6}\s*[-–]\s*[1-8]\d{6}/g, "(가림)").replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "(가림)").replace(/(?:\+?82[-.\s]?)?0?1[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, "(가림)");
async function readPdf(file) {
  const pdfjs = await import("./vendor/pdf.min.mjs"), cdn = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/";
  pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";
  let task, doc;
  try { task = pdfjs.getDocument({ data: await file.arrayBuffer(), cMapUrl: cdn + "cmaps/", cMapPacked: true, standardFontDataUrl: cdn + "standard_fonts/", wasmUrl: cdn + "wasm/" }); doc = await task.promise; }
  catch (e) { throw new Error(e && e.name === "PasswordException" ? "비밀번호가 걸린 PDF예요. 비밀번호를 풀고 올려 주세요." : "PDF를 열지 못했어요. 다른 파일로 올려 주세요."); }
  try {
    let text = "";
    for (let n = 1; n <= Math.min(doc.numPages, 12) && text.length < 6000; n++) text += (await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str + (i.hasEOL ? "\n" : " ")).join("") + "\n";
    text = text.replace(/[ \t]+/g, " ").trim();
    if (text.replace(/[^가-힣a-zA-Z]/g, "").length >= 40) return { text: mask(text).slice(0, 6000) };
    const images = [];
    for (let n = 1; n <= Math.min(doc.numPages, 2); n++) {
      const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: 1300 / Math.max(base.width, base.height) }), canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise; images.push(jpeg(canvas));
    }
    return { images };
  } finally { task.destroy(); }
}
// 레퍼런스에서 많이 쓰인 색을 코드가 직접 센다. AI가 색을 어림짐작하지 않게 하기 위해서다.
function paletteOf(canvases) {
  const bins = new Map();
  for (const source of canvases) {
    const small = document.createElement("canvas"); small.width = small.height = 72;
    const c = small.getContext("2d", { willReadFrequently: true }); c.drawImage(source, 0, 0, 72, 72);
    const d = c.getImageData(0, 0, 72, 72).data;
    for (let i = 0; i < d.length; i += 4) { const key = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4, b = bins.get(key) || [0, 0, 0, 0]; b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2]; bins.set(key, b); }
  }
  const colors = [...bins.values()].map(([n, r, g, b]) => { const c = [r / n, g / n, b / n], sat = (Math.max(...c) - Math.min(...c)) / 255; return { c, sat, score: n * (0.15 + 3 * sat) }; }).sort((a, b) => b.score - a.score);
  const out = [];
  for (const x of colors) { if (out.length < 5 && out.every((o) => Math.hypot(...o.c.map((v, i) => v - x.c[i])) > 60)) out.push(x); }
  const vivid = out.filter((x) => x.sat > 0.18);
  return (vivid.length ? vivid : out).map((x) => "#" + x.c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""));
}
function sheet(canvases) { // 여러 장을 한 장으로 붙여서 보낸다
  if (canvases.length === 1) return jpeg(canvases[0]);
  const H = 900, all = document.createElement("canvas"), widths = canvases.map((c) => Math.round(c.width * H / c.height)), scale = Math.min(1, 1500 / widths.reduce((a, b) => a + b + 12, 0));
  all.width = Math.round(widths.reduce((a, b) => a + b + 12, 0) * scale); all.height = Math.round(H * scale);
  const c = all.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, all.width, all.height); let x = 0;
  canvases.forEach((s, i) => { c.drawImage(s, x, 0, widths[i] * scale, all.height); x += (widths[i] + 12) * scale; });
  return jpeg(all);
}
async function askDesign(task, data) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try { response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task, ...data }) }); }
    catch { throw new Error("인터넷 연결을 확인하고 다시 눌러 주세요."); }
    const result = await response.json().catch(() => ({}));
    if (response.ok) return result;
    if (response.status !== 429 || attempt) throw new Error(result.error || (response.status === 413 ? "파일이 너무 커요. 더 작은 파일로 올려 주세요." : "추천을 받지 못했어요. 다시 눌러 주세요."));
    for (let s = 40; s > 0; s--) { step(`AI가 잠시 쉬고 있어요. ${s}초 뒤에 이어서 할게요`); await sleep(1000); }
  }
}
const step = (text) => { up.step = text; renderUpload(); };
async function recommendDesigns() {
  if (up.step) return;
  Object.assign(up, { error: "", failed: false });
  try {
    let items = state.items.map(({ id, type, title, detail }) => ({ id, type, title, detail })), field = "", name = "", fromFile = false;
    if (up.file) {
      if (!up.cache) {
        step("파일을 읽고 있어요");
        const read = up.file.url ? { images: [jpeg(await toCanvas(up.file.file, 1300))] } : await readPdf(up.file.file);
        step("파일에서 경험을 찾고 있어요");
        up.cache = await askDesign("readfile", read);
      }
      ({ items, field, name } = up.cache); fromFile = true;
    }
    step(up.refs.length ? "레퍼런스의 색과 배치를 보고 있어요" : "어울리는 디자인을 고르고 있어요");
    const canvases = [];
    for (const r of up.refs) canvases.push(await toCanvas(r.file, 900));
    const result = await askDesign("design", { items, field, palette: canvases.length ? paletteOf(canvases) : [], images: canvases.length ? [sheet(canvases)] : [] });
    state.designs = { ...result, name, items: fromFile ? items : null };
    state.design = "a0"; up.step = ""; save(); renderPapers(); renderUpload(); renderCards();
    notice("디자인 3개를 추천했어요.", true);
    $("design-list").scrollIntoView({ block: "center" });
  } catch (error) { Object.assign(up, { step: "", error: error.message, failed: true }); renderUpload(); }
}
$("up-file").addEventListener("change", (e) => { addFile([...e.target.files]); e.target.value = ""; });
$("up-ref").addEventListener("change", (e) => { addRefs([...e.target.files]); e.target.value = ""; });
$("design-go").addEventListener("click", recommendDesigns);
for (const [id, add] of [["drop-file", addFile], ["drop-ref", addRefs]]) {
  const box = $(id);
  box.addEventListener("dragover", (e) => { e.preventDefault(); box.classList.add("over"); });
  box.addEventListener("dragleave", () => box.classList.remove("over"));
  box.addEventListener("drop", (e) => { e.preventDefault(); box.classList.remove("over"); if (!up.step) add([...e.dataTransfer.files]); });
}

/* 모든 화면 코드가 준비된 뒤에 처음 한 번 그린다 */
fillInputs(); render(); route();
