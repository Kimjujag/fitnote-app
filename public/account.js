"use strict";
/* 로그인: 서버에 Supabase 설정이 있을 때만 버튼이 보인다. 로그인하지 않아도 모든 기능을 쓸 수 있다. */
const account = { email: "", mode: "login", timer: null, saving: Promise.resolve(true) };
const DIRTY = "specon-dirty";
const mark = (on) => { try { on ? localStorage.setItem(DIRTY, "1") : localStorage.removeItem(DIRTY); } catch { /* 저장이 막힌 브라우저 */ } };
const isDirty = () => { try { return !!localStorage.getItem(DIRTY); } catch { return false; } };
async function callAccount(action, data) {
  let response;
  try { response = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...data }) }); }
  catch { throw new Error("인터넷 연결을 확인하고 다시 눌러 주세요."); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) { if (response.status === 401 && account.email) { account.email = ""; showAccount(); } throw new Error(result.error || "잠시 뒤에 다시 눌러 주세요."); }
  return result;
}
function showAccount() {
  $("account").textContent = account.email ? "내 계정" : "로그인";
  $("privacy").textContent = account.email
    ? "적은 내용은 이 브라우저와 내 계정에 저장돼요. AI 버튼을 누를 때만 자료, 공고, 자소서, 답변이 AI 서비스(Groq)로 전송되니 주민등록번호나 연락처는 적지 마세요."
    : "로그인하지 않으면 적은 내용은 이 브라우저에만 저장돼요. AI 버튼을 누를 때만 자료, 공고, 자소서, 답변이 AI 서비스(Groq)로 전송되니 주민등록번호나 연락처는 적지 마세요.";
}
function useData(data) {
  stopAnswer(); drafts = {}; failed = ""; editing = ""; selected = "";
  state = { ...structuredClone(EMPTY), ...data };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 화면은 동작한다 */ }
  mark(false); fillInputs(); render();
}
function pushNow() {
  clearTimeout(account.timer);
  account.saving = account.saving.then(async () => {
    if (!account.email || !isDirty()) return true;
    mark(false);
    try { await callAccount("save", { data: state }); return true; } catch (error) { mark(true); account.problem = error.message; return false; }
  });
  return account.saving;
}
document.addEventListener("specon:save", () => {
  if (!account.email) return;
  mark(true); clearTimeout(account.timer);
  account.timer = setTimeout(async () => { if (!(await pushNow())) notice("계정에 저장하지 못했어요. 이 브라우저에는 남아 있어요."); }, 1200);
});
const hasWork = (s) => !!(s && ((s.items || []).length || s.posting || s.letter || s.name || (s.apps || []).length));

function dialogBody(...nodes) { $("account-body").replaceChildren(...nodes.flat().filter(Boolean)); }
const line = (text, bad) => h("p", { class: bad ? "login-msg bad" : "login-msg", role: bad ? "alert" : "status" }, text);
function loginForm(message, bad, email = "") {
  const joining = account.mode === "signup";
  dialogBody(
    h("h2", {}, joining ? "회원가입" : "로그인"),
    h("p", { class: "fine" }, joining ? "가입하면 다른 컴퓨터에서도 이어서 쓸 수 있어요" : "저장해 둔 자료를 이어서 써요"),
    h("form", { class: "login-form", onsubmit: submitLogin },
      h("label", {}, "이메일", h("input", { type: "email", name: "email", required: true, maxlength: 120, autocomplete: "email", value: email })),
      h("label", {}, "비밀번호", h("input", { type: "password", name: "password", required: true, minlength: joining ? 8 : 1, maxlength: 72, autocomplete: joining ? "new-password" : "current-password" })),
      joining && h("p", { class: "fine" }, "8자 이상 적어 주세요. 다른 곳에서 쓰는 비밀번호는 쓰지 마세요."),
      message && line(message, bad),
      h("button", { class: "btn", type: "submit" }, joining ? "가입하기" : "로그인")),
    h("button", { class: "text-btn", type: "button", onclick: () => { account.mode = joining ? "login" : "signup"; loginForm(); } }, joining ? "이미 계정이 있어요" : "처음이에요. 회원가입"));
}
async function submitLogin(event) {
  event.preventDefault();
  const form = event.target, data = Object.fromEntries(new FormData(form)), button = form.querySelector(".btn");
  button.disabled = true; button.textContent = "확인하는 중";
  try {
    const result = await callAccount(account.mode, data);
    if (result.confirm) { account.mode = "login"; return loginForm("확인 메일을 보냈어요. 메일 속 링크를 누른 뒤 로그인해 주세요.", false, data.email); }
    account.email = result.email; showAccount();
    await afterLogin();
  } catch (error) { loginForm(error.message, true, data.email); }
}
async function afterLogin() {
  let saved;
  try { saved = (await callAccount("load")).data; }
  catch (error) { return dialogBody(h("h2", {}, "로그인했어요"), line(`저장된 자료는 불러오지 못했어요. ${error.message}`, true), h("button", { class: "btn", type: "button", onclick: afterLogin }, "다시 불러오기")); }
  const done = (text) => { $("login").close(); notice(text, true); };
  const upload = async () => { mark(true); (await pushNow()) ? done("이 브라우저의 자료를 계정에 저장했어요.") : done("로그인했어요. 자료는 잠시 뒤에 다시 저장할게요."); };
  if (!hasWork(saved)) return hasWork(state) ? upload() : done("로그인했어요.");
  if (!hasWork(state) || JSON.stringify({ ...EMPTY, ...saved }) === JSON.stringify(state)) { useData(saved); return done("저장해 둔 자료를 불러왔어요."); }
  dialogBody(h("h2", {}, "어느 자료를 쓸까요?"), h("p", { class: "fine" }, "계정과 이 브라우저에 자료가 따로 있어요. 고르지 않은 쪽은 지워져요."),
    h("button", { class: "btn", type: "button", onclick: () => { useData(saved); done("계정에 저장해 둔 자료를 불러왔어요."); } }, `계정 자료 쓰기 (자료 ${(saved.items || []).length}개)`),
    h("button", { class: "btn line", type: "button", onclick: upload }, `이 브라우저 자료 쓰기 (자료 ${state.items.length}개)`));
}
function accountPage(message) {
  dialogBody(h("h2", {}, "내 계정"), h("p", {}, account.email), h("p", { class: "fine" }, "적는 내용이 계정에 자동으로 저장돼요. 로그아웃하면 이 브라우저에 있는 자료는 지워져요."), message && line(message, true),
    h("button", { class: "btn", type: "button", onclick: logout }, "로그아웃"));
}
async function logout() {
  if (!(await pushNow())) return accountPage(`아직 저장하지 못한 내용이 있어서 로그아웃하지 않았어요. ${account.problem || ""}`);
  try { await callAccount("logout"); } catch (error) { if (account.email) return accountPage(error.message); }
  account.email = ""; useData({}); showAccount(); $("login").close(); go("home"); notice("로그아웃했어요.", true);
}
$("account").addEventListener("click", () => { account.email ? accountPage() : (account.mode = "login", loginForm()); $("login").showModal(); });
$("login-close").addEventListener("click", () => $("login").close());
(async () => {
  try {
    const result = await callAccount("status");
    if (!result.ready) return;
    account.email = result.email || ""; $("account").hidden = false; showAccount();
    if (!account.email) return;
    if (isDirty()) return void pushNow();
    const { data } = await callAccount("load");
    if (hasWork(data) && !isDirty()) useData(data);
  } catch { /* 로그인을 못 써도 나머지 기능은 그대로 쓴다 */ }
})();
