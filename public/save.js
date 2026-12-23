"use strict";
/* 고른 디자인을 인쇄 창 없이 바로 PDF 파일로 내려받는다. */
const loadScript = (src) => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = h("script", { src }); s.onload = ok; s.onerror = () => { s.remove(); no(new Error("load")); }; document.head.append(s); });
const pdfName = () => `${((state.designs && state.designs.items && state.designs.name) || state.name || "나의 경험").replace(/[\\/:*?"<>|]/g, "").trim()}_포트폴리오.pdf`;
function askSave(message) {
  $("save-body").replaceChildren(
    h("h2", {}, "내 파일을 다운로드할까요?"), h("p", { class: "fine" }, pdfName()), message && h("p", { class: "login-msg bad", role: "alert" }, message) || "",
    h("button", { class: "btn", type: "button", id: "save-yes", onclick: saveDesign }, "다운로드"),
    h("button", { class: "btn line", type: "button", onclick: () => $("save").close() }, "취소"));
  if (!$("save").open) $("save").showModal();
}
async function saveDesign() {
  const button = $("save-yes"); button.disabled = true; button.textContent = "PDF를 만드는 중";
  let stage;
  try {
    await Promise.all([loadScript("vendor/html2canvas-pro.min.js"), loadScript("vendor/jspdf.umd.min.js"), document.fonts.ready]);
    // 화면 크기와 상관없이 A4 너비로 다시 그려서 찍는다.
    stage = h("div", { class: "pdf-stage", "aria-hidden": "true" }, document.querySelector("#paper-view .paper-box").cloneNode(true)); document.body.append(stage);
    const paper = stage.querySelector(".paper"), box = paper.getBoundingClientRect(), scale = 2.5;
    const canvas = await html2canvas(paper, { scale, backgroundColor: "#ffffff", logging: false, windowWidth: 1200 });
    const W = canvas.width, total = canvas.height, H = Math.round(W * 297 / 210), src = document.createElement("canvas"); src.width = W; src.height = total;
    const read = src.getContext("2d", { willReadFrequently: true }); read.drawImage(canvas, 0, 0);
    // 글자도 선도 없는 줄인지 본다. 그런 줄에서만 쪽을 나눠서 글자가 잘리지 않게 한다.
    const clean = (y) => { const d = read.getImageData(0, y, W, 1).data; let turns = 0; for (let i = 4; i < d.length; i += 4) if (Math.abs(d[i] - d[i - 4]) + Math.abs(d[i + 1] - d[i - 3]) + Math.abs(d[i + 2] - d[i - 2]) > 12 && ++turns > 3) return false; return true; };
    const above = (from, to) => { for (let y = Math.min(from, total - 1); y > to; y--) if (clean(y)) return y; return 0; };
    const ends = [...paper.querySelectorAll("article")].map((x) => Math.round((x.getBoundingClientRect().bottom - box.top) * scale) + 8).sort((x, y) => y - x), last = Math.min(total, (ends[0] || total) + 60);
    const pdf = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
    for (let y = 0, page = 0; page < 12 && (page === 0 || y < last - 8); page++) {
      const top = page ? Math.round(H * 0.045) : 0, room = H - top, rest = total - y;
      let size = rest;
      if (rest > room + 8) size = ((ends.find((e) => e > y + room * 0.55 && e <= y + room - 4 && clean(e)) || above(y + room - 4, y + room * 0.5) || y + room) - y);
      size = Math.min(size, room, rest);
      const sheet = document.createElement("canvas"); sheet.width = W; sheet.height = H; const c = sheet.getContext("2d"), fill = above(y + size - 6, y) || y;
      c.drawImage(src, 0, fill, W, 1, 0, 0, W, H);
      c.drawImage(src, 0, y, W, size, 0, top, W, size);
      if (top + size < H) c.drawImage(src, 0, fill, W, 1, 0, top + size - 6, W, H - top - size + 6);
      if (page) pdf.addPage(); pdf.addImage(sheet.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 210, 297);
      y += size;
    }
    pdf.save(pdfName()); $("save").close(); notice("PDF 파일을 내려받았어요.", true);
  } catch (error) { console.error("pdf", error); askSave("PDF를 만들지 못했어요. 다시 눌러 주세요."); }
  finally { if (stage) stage.remove(); }
}
$("print-design").addEventListener("click", () => askSave());
$("save-close").addEventListener("click", () => $("save").close());
