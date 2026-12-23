/* 첫 화면: 한 번 굴리면 한 장씩 */
const story = (() => {
  const root = document.getElementById("story"), scene = document.getElementById("scene");
  const says = [...scene.querySelectorAll(".say")], names = ["처음", "내 포트폴리오", "자소서 매칭", "AI 모의 면접", "시작하기"];
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const snaps = says.map((_, i) => { const s = document.createElement("div"); s.className = "snap"; s.style.top = `calc(var(--page)*${i})`; root.querySelector(".snaps").append(s); return s; });
  const dots = names.map((name, i) => { const li = document.createElement("li"), b = document.createElement("button"); b.type = "button"; b.title = name; b.setAttribute("aria-label", name); b.onclick = () => go(i); li.append(b); scene.querySelector(".dots").append(li); return b; });
  let page = -1, locked = 0, lastTime = 0, lastSize = 0;
  const height = () => snaps[0].offsetHeight;
  function show(i) {
    if (i === page) return;
    page = i; scene.dataset.page = i;
    says.forEach((s, n) => { s.classList.toggle("now", n === i); s.classList.toggle("past", n < i); s.inert = n !== i; });
    dots.forEach((d, n) => n === i ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current"));
  }
  function go(i) { scrollTo({ top: i * height(), behavior: calm ? "auto" : "smooth" }); }
  const active = () => document.documentElement.classList.contains("telling");
  function sync() { if (active()) show(Math.max(0, Math.min(says.length - 1, Math.round(scrollY / height())))); }
  addEventListener("scroll", sync, { passive: true });
  addEventListener("resize", sync);
  // 마우스 휠과 터치패드는 한 장씩만 넘긴다. 손가락 스크롤은 브라우저의 기본 넘김을 쓴다.
  addEventListener("wheel", (e) => {
    if (!active() || e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const last = (says.length - 1) * height(), down = e.deltaY > 0;
    if (down && page === says.length - 1) return;
    const below = scrollY > last + 4;
    e.preventDefault();
    const now = e.timeStamp, size = Math.abs(e.deltaY), fresh = now - lastTime > 90 || size > lastSize * 1.4;
    lastTime = now; lastSize = size;
    if (now < locked || !fresh || size < 4) return;
    locked = now + 750;
    go(Math.max(0, Math.min(says.length - 1, page + (down ? 1 : below ? 0 : -1))));
  }, { passive: false });
  scene.querySelector(".down").onclick = () => go(1);
  return { on(yes) { document.documentElement.classList.toggle("telling", yes); if (yes) { page = -1; sync(); } }, go };
})();
