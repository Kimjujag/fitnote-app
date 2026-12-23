# 스펙온 (SpecOn)

내 스펙을 켜고(On) 기업에 맞춘다는 뜻이에요.

포트폴리오를 정리하고, 공고와 자소서를 맞춰 보고, 그 내용으로 AI 모의 면접까지 하는 웹앱이에요. 없는 스펙을 만들어 주지 않고, 가진 경험을 근거로 보여줘요.

- 배포 주소: https://specon.vercel.app
- 만든 사람: 2026 연성대 AI 해커톤 4팀
- 만드는 데 쓴 AI: Claude

## 구조

| 위치 | 하는 일 |
|---|---|
| `public/` | 화면 |
| `api/ai.js` | 서버 함수. Groq AI를 부르고 결과를 검사 |
| `docs/spec.md` | 기능과 완료 기준 |
| `server.js` | 내 컴퓨터에서 확인할 때 쓰는 서버 |

## 내 컴퓨터에서 실행

1. `.env.local` 파일을 만들고 `env-example.txt`의 두 줄을 넣어요.
2. `node server.js`를 실행하고 http://localhost:3001 을 열어요.

## 배포

Vercel에서 저장소를 가져오고 환경변수 `GROQ_API_KEY`, `GROQ_MODEL`을 등록해요.
