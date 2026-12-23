// 회원가입, 로그인, 자료 저장. Supabase 주소와 키는 환경변수로만 읽고, 로그인 정보는 화면 코드가 읽을 수 없는 쿠키에 둔다.
const MAX = 300000;
const JOBS = ["마케팅", "기획", "디자인", "개발", "영업", "경영지원", "게임", "기타"];
const fail = (status, message) => Object.assign(new Error(message), { status });
const MESSAGES = {
  invalid_credentials: [401, "이메일이나 비밀번호가 맞지 않아요."],
  email_not_confirmed: [403, "메일로 보낸 링크를 먼저 눌러 주세요."],
  user_already_exists: [409, "이미 가입한 이메일이에요. 로그인해 주세요."],
  email_exists: [409, "이미 가입한 이메일이에요. 로그인해 주세요."],
  weak_password: [400, "비밀번호를 더 어렵게 적어 주세요."],
  email_address_invalid: [400, "쓸 수 없는 이메일 주소예요."],
  over_email_send_rate_limit: [429, "확인 메일을 너무 많이 보냈어요. 한 시간쯤 뒤에 다시 해 주세요."],
  over_request_rate_limit: [429, "요청이 많아요. 잠시 뒤에 다시 눌러 주세요."],
  signup_disabled: [403, "지금은 새로 가입할 수 없어요."],
};
async function supabase(path, { method = "POST", token, body, headers } = {}) {
  let response;
  try {
    response = await fetch(process.env.SUPABASE_URL.trim().replace(/\/+$/, "") + path, {
      method, signal: AbortSignal.timeout(9000),
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY.trim(), "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }), ...headers },
      body: body && JSON.stringify(body),
    });
  } catch { throw fail(502, "로그인 서버에 연결하지 못했어요. 잠시 뒤에 다시 눌러 주세요."); }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* 아래에서 처리 */ }
  if (response.ok) return data;
  const code = data && (data.error_code || data.code);
  if (MESSAGES[code]) throw fail(...MESSAGES[code]);
  if (response.status === 401) throw fail(401, "로그인이 끝났어요. 다시 로그인해 주세요.");
  console.error("supabase", path.split("?")[0], response.status, code);
  throw fail(502, "지금은 처리하지 못했어요. 잠시 뒤에 다시 눌러 주세요.");
}
const readCookies = (req) => Object.fromEntries((req.headers.cookie || "").split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));
function setCookies(req, res, session) {
  const secure = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || "") ? "" : "; Secure";
  const make = (name, value, age) => `${name}=${value}; Path=/api/account; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`;
  res.setHeader("Set-Cookie", session ? [make("specon_at", session.access_token, session.expires_in || 3600), make("specon_rt", session.refresh_token, 2592000)] : [make("specon_at", "", 0), make("specon_rt", "", 0)]);
}
const claims = (token) => { try { return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")); } catch { return {}; } };

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method !== "POST") throw fail(405, "이 주소는 화면에서만 써요.");
    if (!/^application\/json/.test(req.headers["content-type"] || "")) throw fail(415, "잘못된 요청이에요.");
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw fail(403, "잘못된 요청이에요.");
    let input = req.body;
    if (typeof input === "string") { try { input = JSON.parse(input); } catch { throw fail(400, "잘못된 요청이에요."); } }
    const { action, email, password, data } = input || {};
    const ready = !!(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY);
    if (!ready) { if (action === "status") return res.status(200).json({ ready: false }); throw fail(503, "로그인이 아직 준비되지 않았어요."); }

    if (action === "signup" || action === "login") {
      if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email) || email.length > 120) throw fail(400, "이메일 주소를 확인해 주세요.");
      if (typeof password !== "string" || !password || password.length > 72) throw fail(400, "비밀번호를 확인해 주세요.");
      if (action === "signup" && password.length < 8) throw fail(400, "비밀번호는 8자 이상 적어 주세요.");
      const session = await supabase(action === "signup" ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", { body: { email: email.trim(), password } });
      if (!session || !session.access_token) return res.status(200).json({ confirm: true });
      setCookies(req, res, session);
      return res.status(200).json({ email: session.user.email });
    }

    // 내 위치 확인: 로그인 없이 쓰고, 이름이나 이메일은 받지 않는다.
    if (action === "compare" || action === "compare_delete") {
      const { id, job, projects, certs, acts, lang } = input;
      if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw fail(400, "잘못된 요청이에요.");
      if (action === "compare_delete") { await supabase("/rest/v1/rpc/specon_compare_delete", { body: { p_id: id } }); return res.status(200).json({ ok: true }); }
      if (!JOBS.includes(job)) throw fail(400, "직무를 골라 주세요.");
      if (![projects, certs, acts].every((n) => Number.isInteger(n) && n >= 0 && n <= 20)) throw fail(400, "숫자는 0에서 20 사이로 적어 주세요.");
      return res.status(200).json(await supabase("/rest/v1/rpc/specon_compare", { body: { p_id: id, p_job: job, p_projects: projects, p_certs: certs, p_lang: lang === true, p_acts: acts } }));
    }

    const cookies = readCookies(req);
    let token = cookies.specon_at;
    const renew = async () => {
      if (!cookies.specon_rt) throw fail(401, "로그인이 필요해요.");
      try { const s = await supabase("/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: cookies.specon_rt } }); setCookies(req, res, s); token = s.access_token; }
      catch (error) { if (error.status === 502 || error.status === 429) throw error; setCookies(req, res, null); throw fail(401, "로그인이 끝났어요. 다시 로그인해 주세요."); }
    };
    const withLogin = async (work) => {
      let fresh = false;
      if (!token) { await renew(); fresh = true; }
      try { return await work(); } catch (error) { if (error.status !== 401 || fresh) throw error; await renew(); return work(); }
    };

    if (action === "status") {
      if (!token && !cookies.specon_rt) return res.status(200).json({ ready });
      try { const user = await withLogin(() => supabase("/auth/v1/user", { method: "GET", token })); return res.status(200).json({ ready, email: user.email }); }
      catch (error) { if (error.status !== 401) throw error; return res.status(200).json({ ready }); }
    }
    if (action === "logout") {
      if (token) await supabase("/auth/v1/logout?scope=local", { token }).catch(() => {});
      setCookies(req, res, null);
      return res.status(200).json({ ok: true });
    }
    if (action === "load") {
      const rows = await withLogin(() => supabase("/rest/v1/specon_saves?select=data&limit=1", { method: "GET", token }));
      return res.status(200).json({ data: rows && rows[0] ? rows[0].data : null });
    }
    if (action === "save") {
      if (!data || typeof data !== "object" || Array.isArray(data) || JSON.stringify(data).length > MAX) throw fail(400, "저장할 자료를 확인해 주세요.");
      await withLogin(() => supabase("/rest/v1/specon_saves?on_conflict=user_id", { token, headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: { user_id: claims(token).sub, data, updated_at: new Date().toISOString() } }));
      return res.status(200).json({ ok: true });
    }
    throw fail(400, "잘못된 요청이에요.");
  } catch (error) {
    if (!error.status) console.error("account", error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : "지금은 처리하지 못했어요. 잠시 뒤에 다시 눌러 주세요." });
  }
};
