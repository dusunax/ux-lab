# 밤하늘 이어보기 (seasonal-project-2026)

한 해를 돌아보며 쓴 글을 밤하늘의 별과 별자리로 보여 주는 2026 연말 회고용 웹앱이다. 지식 그래프에 감성을 담아 작은 천문대에 들른 듯한 경험을 표현했다.

글 속 시간, 사람, 장소, 감정의 관계를 Force-directed Graph로 그리고, 별마다 소리를 입혔다. 밤하늘을 사진으로 찍어 꾸미고 저장할 수 있다. 로그인 후 여러 글들을 저장하고 AI 분석과 의미 검색을 쓸 수 있다.

배포: https://seasonal-project-2026.vercel.app

- [소개](#소개)
  - [영상 소개](#영상-소개)
  - [동작](#동작)
  - [분석 엔진](#분석-엔진)
  - [디자인](#디자인)
- [개발](#개발)
  - [기술 스택](#기술-스택)
  - [구조](#구조)
  - [실행](#실행)
  - [주요 PR](#주요-pr)

## 소개

### 영상 소개

| 앱 소개 (10″) | 사진 찍기 기능 (10″) |
| :---: | :---: |
| [▶ 유튜브 쇼츠](https://www.youtube.com/shorts/UyYwfazBEI4) | [▶ 유튜브 쇼츠](https://www.youtube.com/shorts/Feq_Cf1FDOs) |
| [![앱 소개 쇼츠: 이름 붙은 별자리 네 개가 뜬 밤하늘](./docs/promo/shorts-intro.webp)](https://www.youtube.com/shorts/UyYwfazBEI4) | [![사진 찍기 쇼츠: "2026년 잘 살았다"라고 쓴 밤하늘 폴라로이드](./docs/promo/shorts-photo.webp)](https://www.youtube.com/shorts/Feq_Cf1FDOs) |

### 동작

| 기능 | 내용 | 상세 |
|---|---|---|
| 별과 선 | 시간·감정·사람·장소·그 밖의 말을 추출해 별로 표시하고, 관계에 따라 연결 | [텍스트 분석과 관계 추출](docs/analysis-engine.md) |
| 별자리 | 선택한 별과 연결된 별들을 묶어 별자리로 저장하고 이름 지정 | [화면과 상호작용](docs/interaction.md#별자리) |
| 사진 찍기 | 망원경 렌즈로 밤하늘을 찍고, 폴라로이드에 그림을 그려 PNG로 저장 | [화면과 상호작용](docs/interaction.md#사진-촬영과-편집) |
| 소리 | 별을 선택하거나 새 별이 나타날 때 별마다 정해진 음 재생, 배경음 재생 | [디자인과 사운드](docs/design.md#사운드-합성) |
| 글 저장 | 로그인 전: 글 하나를 브라우저에 저장<br/>로그인 후: 글 여러 개를 계정에 저장하고 다른 기기에서 이어 쓰기 | [원격 저장소와 동기화](docs/remote-storage.md) |
| 별들에게 물어보기 | 계정의 모든 글에서 질문과 뜻이 비슷한 문장 찾기 | [의미 검색](docs/semantic-search/README.md) |

### 분석 엔진

규칙 엔진은 브라우저에서 사전과 형태소 규칙으로 단어와 관계를 추출해 입력 즉시 반영한다. 로그인한 사용자가 AI 분석을 켜면, 입력이 멈춘 뒤 LLM 엔진이 규칙으로 추출하지 못한 표현을 보완한다.

| 엔진 | 추출 대상 | 글 전송 대상 | 상세 |
|---|---|---|---|
| 규칙 | 시간, 감정 단어, 명사, 조사·어미로 드러나는 관계 | 없음 | [텍스트 분석과 관계 추출](docs/analysis-engine.md) |
| LLM | 상황으로 드러나는 감정, 반어, 목록에 없는 사람·장소 | 글을 보관하지 않는 AI 제공처 | [LLM 분석 엔진 설계](docs/llm-engine.md) |

### 디자인

밤에 별 관측소에 간 장면을 콘셉트로 삼았다. 화면 표현, 소리, 글꼴의 기준은 [디자인과 사운드](docs/design.md)에 있다.

## 개발

### 기술 스택

| 영역 | 기술 | 쓰는 곳 |
|---|---|---|
| 프레임워크 | Next.js(App Router), React, TypeScript | 화면 마크업과 API |
| 그래픽 | SVG, Canvas | 밤하늘, 폴라로이드 사진 |
| 사운드 | Web Audio API | 배경음과 효과음 합성 |
| 저장소 | localStorage, Neo4j | 브라우저 저장, 로그인한 사용자의 글과 별자리 |
| 인증 | NextAuth.js, Google OAuth | 로그인 |
| AI | OpenRouter | 감정·인물 분석, 의미 검색 |
| 테스트 | Vitest | 분석 엔진, 저장·동기화 규칙 |
| 배포 | Vercel, Vercel Analytics | 호스팅, 방문 통계 |

### 구조

```text
seasonal-project-2026/
├── app/                # 화면과 API
│   ├── api/
│   ├── privacy/        # 개인정보처리방침
│   └── styles/
├── lib/
│   ├── main.ts         # 시작점
│   ├── analysis/       # 텍스트 분석
│   │   └── engines/    # 규칙, LLM
│   ├── sky/            # 밤하늘 렌더링
│   ├── ui/             # 일지와 패널
│   ├── photo/          # 사진 촬영
│   ├── audio/          # 소리 합성
│   ├── model/          # 브라우저 저장, 동기화
│   └── server/         # 서버 전용
└── docs/
```

별이 많을 때의 렌더링 속도와 개선 과정은 [렌더링 속도 기록](docs/rendering-performance/README.md)에 있다.

### 실행

모노레포 루트에서 실행한다.

1. 의존성 설치

   ```bash
   pnpm install
   ```

2. 개발 서버 실행 후 http://localhost:3226 접속

   ```bash
   pnpm --filter @ux-lab/seasonal-project-2026 run dev
   ```

단위 테스트:

```bash
pnpm --filter @ux-lab/seasonal-project-2026 test
```

#### 별도 설정 없이 쓸 수 있는 기능

- 글쓰기와 규칙 엔진 분석
- 별과 별자리
- 사진 찍기

#### 별도 설정이 필요한 기능

외부 서비스의 접속 정보가 필요하다.

1. `.env.example`을 `.env.local`로 복사
2. 아래 표의 설정 방법에 따라 접속 정보 발급
3. 발급받은 값을 `.env.local`에 입력

| 기능 | 필요한 접속 정보 | 설정 방법 |
|---|---|---|
| 로그인, 글 여러 개 쓰기, 다른 기기에서 이어 쓰기 | Neo4j 저장소, Google 로그인 | [저장소와 로그인 설정](docs/remote-storage.md#저장소와-로그인-설정) |
| AI 분석, 별들에게 물어보기 | 위의 값과 OpenRouter API 키, 모델 이름 | [LLM 엔진 활성화 절차](docs/llm-engine.md#활성화-절차) |

### 주요 PR

- [#133 의미 검색](https://github.com/dusunax/ux-lab/pull/133): 질문에서 결과까지의 처리 흐름, 검색 정확도, 시연 영상
- [#124 AI 분석의 반어·감정 인식](https://github.com/dusunax/ux-lab/pull/124): 앞 문장을 함께 보냈을 때의 전후 비교, 참고 논문
- [#125 AI 분석 응답 시간](https://github.com/dusunax/ux-lab/pull/125): 첫 결과까지 걸린 시간의 전후 비교, 요청 분할 기준
- [#103 그래프 저장소](https://github.com/dusunax/ux-lab/pull/103): 초기 그래프 모델과 ERD, 저장·동기화 규칙
- [#111 밤하늘 렌더링](https://github.com/dusunax/ux-lab/pull/111): 별이 많을 때의 fps 전후 비교, 원인별 개선
- [#113 기기 간 저장 충돌](https://github.com/dusunax/ux-lab/pull/113): 버전 비교로 덮어쓰기를 막는 방법, 참고한 서비스
- [#128 첫 방문 안내](https://github.com/dusunax/ux-lab/pull/128): 직접 써 보며 익히는 단계 구성과 근거, 시연 영상
