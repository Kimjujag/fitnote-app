# 스펙온 (SpecOn)

내 스펙을 켜고(On) 기업에 맞춘다는 뜻이에요.

해 온 일을 정리하고, 공고와 자소서를 맞춰 보고, 그 내용으로 AI 모의 면접까지 하는 웹앱이에요. 없는 스펙을 만들어 주지 않고, 가진 경험을 근거로 보여줘요.

- 배포 주소: https://specon.vercel.app
- 만든 사람: 2026 연성대 AI 해커톤 4팀
- 만드는 데 쓴 AI: Claude

## 구조

| 위치 | 하는 일 |
|---|---|
| `public/` | 화면 |
| `api/ai.js` | 서버 함수. Groq AI를 부르고 결과를 검사 |
| `api/account.js` | 서버 함수. 회원가입, 로그인, 자료 저장(Supabase) |
| `docs/login.sql` | 로그인 자료를 담는 표와 접근 규칙 |
| `docs/spec.md` | 기능과 완료 기준 |
| `server.js` | 내 컴퓨터에서 확인할 때 쓰는 서버 |

## 내 컴퓨터에서 실행

1. `.env.local` 파일을 만들고 `env-example.txt`의 내용을 넣어요. 로그인 줄이 없으면 로그인 버튼만 숨겨져요.
2. `node server.js`를 실행하고 http://localhost:3001 을 열어요.

## 배포

Vercel에서 저장소를 가져오고 환경변수 `GROQ_API_KEY`, `GROQ_MODEL`을 등록해요. 로그인까지 쓰려면 Supabase에서 `docs/login.sql`을 실행하고 `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`도 등록해요.

이미지를 읽는 모델은 `GROQ_VISION_MODEL`로 바꿀 수 있어요. 등록하지 않으면 `qwen/qwen3.8-27b`를 써요. PDF는 브라우저에서 `public/vendor`의 pdf.js로 읽어요.
