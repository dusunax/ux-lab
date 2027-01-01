# 원격 저장소와 동기화

로그인한 사용자의 글과 별자리를 Neo4j에 저장한다. 저장소 접속 정보와 Google 로그인 설정이 모두 있을 때만 로그인 버튼이 보이고, 하나라도 없으면 브라우저에만 저장한다.

## 저장소와 로그인 설정

[`.env.local`을 만든 뒤](../README.md#별도-설정이-필요한-기능) AuraDB와 Docker 중 하나로 저장소를 준비한다. 개발 서버는 `.env.local`이 바뀌면 다시 읽고 새로 연결한다.

### AuraDB

1. [Neo4j Aura](https://console.neo4j.io)에서 인스턴스 생성
2. 접속 정보 파일을 내려받아 보관. 비밀번호는 생성할 때 한 번만 표시
3. 파일의 `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`, `NEO4J_DATABASE`를 `.env.local`에 입력

Free 인스턴스는 용량 제한이 있고, 오래 쓰지 않으면 자동으로 삭제된다.

서버 함수는 저장소와 같은 지역에서 실행한다. 요청 하나에 저장소를 여러 번 오가서, 둘이 멀면 그만큼 느려진다. 저장소 지역을 바꾸면 `vercel.json`의 `regions`도 함께 바꾼다.

### 로컬 Docker

AuraDB 없이 로컬에서만 확인할 때 쓴다.

1. `.env.local`의 `NEO4J_PASSWORD`를 8자 이상으로 설정
2. 모노레포 루트에서 컨테이너 실행

   ```bash
   cd apps/seasonal-project-2026 && docker compose --env-file .env.local up -d
   ```

3. [Neo4j Browser](http://localhost:7474)에서 접속 확인. 포트는 `127.0.0.1`에만 공개

### Google 로그인

1. [Google Cloud Console](https://console.cloud.google.com/auth/clients)에서 OAuth 클라이언트를 `웹 애플리케이션`으로 생성
2. 승인된 리디렉션 URI 추가
   - 로컬: `http://localhost:3226/api/auth/callback/google`
   - 배포: `https://seasonal-project-2026.vercel.app/api/auth/callback/google`
3. 받은 값을 `.env.local`의 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`에 입력
4. `openssl rand -base64 32`로 만든 값을 `NEXTAUTH_SECRET`에 입력
   - 로그인 쿠키를 암호화하는 값. 바꾸면 모든 사용자가 다시 로그인해야 함
5. `NEXTAUTH_URL`에 `http://localhost:3226` 입력. Vercel에서는 비워 둠

## 인증과 개인정보 최소화

| 항목 | 방식 |
|---|---|
| Google 요청 범위 | `openid`만. 이름과 이메일은 받지 않음 |
| 사용자 id | Google 고유 번호로 만든 `google-<번호>` |
| 유저네임 | 처음 로그인할 때 `별지기 4821`처럼 생성. 20자까지 변경. 자기 화면에만 보여 중복 허용 |
| 세션 | 암호화된 쿠키에만 보관하고 30일 뒤 만료 |
| 저장 권한 | 세션 쿠키의 사용자에게만 허용. 화면이 알던 계정과 다르면 거절 |
| 비밀값 | 서버 환경변수로만 읽음. 브라우저에는 사용 가능 여부와 자기 계정 id만 전달 |

사용자는 로그인할 때만 만들고, 저장 요청은 이미 있는 사용자만 받는다.

저장하는 정보와 지우는 방법은 개인정보처리방침(`/privacy`)에 적는다. 저장하는 값이나 글을 보내는 곳이 바뀌면 이 페이지도 함께 고친다.

## 이야기 관리

- 로그인 전: 글 하나만 작성
- 로그인 후: 일지 위 버튼에서 이야기 생성, 선택, 제목 변경, 삭제

로그인한 계정의 이야기에는 아래 규칙을 적용한다.

- 개수: 계정당 30개까지. 하나 남은 이야기는 삭제 불가
- 이야기 전환: 현재 이야기를 저장한 뒤 선택한 이야기 열기
  - 저장이나 불러오기에 실패하면 현재 이야기 유지
  - 같은 브라우저의 다른 탭도 새로고침해 그 이야기로 이동
- 접근 제한: 이야기 id를 세션의 사용자 id와 이어 붙여 조회
- 삭제한 이야기: 다른 화면에서 저장해도 되살아나지 않음

## 데이터 동기화와 충돌 해결

### 로그인 직후

계정의 이야기를 불러와 무엇을 남길지 정한다. 규칙은 `lib/model/syncDecision.ts`에 있다.

| 상황 | 처리 |
|---|---|
| 계정에 이야기가 없음 | 브라우저의 글과 제목으로 첫 이야기 생성. 글이 없으면 빈 이야기 생성 |
| 이 계정으로 쓴 적 없는 브라우저가 비어 있음 | 가장 최근에 고친 이야기 열기 |
| 이 계정으로 쓰던 브라우저 | 쓰던 이야기 열기. 저장하지 못한 변경이 있으면 저장하고, 없으면 계정의 글 불러오기. 다른 기기에서 바꾸지 않았는데 제목만 다르면 브라우저의 제목 저장 |
| 저장하지 못한 변경이 있고, 다른 기기나 탭에서 계정의 글도 변경됨 | 어느 글을 남길지 질문 |
| 이 계정으로 쓴 적 없는 브라우저에 다른 글이 있음 | 브라우저의 글을 새 이야기로 추가. 최근 이야기가 비어 있으면 그 이야기에 저장 |
| 브라우저에 다른 계정으로 쓰던 글이 남아 있음 | 새 이야기로 추가할지 지울지 질문 |
| 쓰던 이야기가 다른 곳에서 삭제됨 | 저장하지 못한 글이 있으면 새 이야기로 추가할지 질문하고, 없으면 가장 최근 이야기 열기 |

묻는 창에는 계정의 글을 저장한 때와 브라우저의 글을 마지막으로 바꾼 때를 보여 준다. 고르지 않은 글은 따로 보관하지 않는다. `나중에`를 고르면 양쪽을 그대로 두고 계정에 저장하지 않는다.

### 저장과 버전 확인

```mermaid
sequenceDiagram
  participant B as 브라우저
  participant S as 서버
  participant N as 원격 저장소
  B->>B: 글·제목·별자리 변경 후 잠시 대기
  B->>S: 원문, 직접 고른 별 종류, 아는 버전, 새 버전
  S->>N: 저장된 버전 조회
  alt 브라우저가 아는 버전
    S->>S: 규칙 엔진으로 원문 다시 분석
    S->>N: 한 트랜잭션에서 문장·언급·관계와 버전 교체
    S-->>B: 저장 완료
  else 모르는 버전
    S-->>B: 저장 거절(412)
    B->>S: 계정의 글 다시 불러오기
    B->>B: 로그인 직후 규칙대로 처리
  end
```

- 저장 요청은 하나씩 전송. 전송 중에 바뀐 값은 응답을 받은 뒤 최신 값만 전송
- 탭을 닫으면 기다리던 저장을 바로 전송
- 연결에 실패하면 브라우저에만 저장하고, 다시 연결된 뒤 열 때 전송

### 로그아웃

저장을 마친 뒤 브라우저의 글과 제목, 별자리를 지운다.

- 저장 실패: 로그아웃하지 않고 알림
- 계정에 없는 글: 유지(`나중에`를 고른 글, 로그아웃 중 다른 탭에서 바꾼 글)
- 다른 탭: 로그인 상태가 바뀌면 새로고침. 쓰던 글이 있으면 어느 글을 남길지 질문

### 계정 삭제

1. 사용자와 이야기, 문장, 별, 별자리를 한 트랜잭션에서 삭제
2. 로그아웃
3. 이 브라우저의 글 삭제
   - 어느 글을 남길지 고르지 않은 상태면 유지

다른 기기의 로그인도 풀린다. 쿠키의 로그인 시각(`since`)과 사용자의 가입 시각(`createdAt`)을 비교하므로, 다시 가입해도 삭제 전에 로그인한 기기는 새 계정에 쓰지 못한다.

## 그래프 모델

```mermaid
flowchart LR
  user((User)) -- OWNS --> story((Story))
  story -- CONTAINS --> sentence((Sentence))
  sentence -- "MENTIONS<br/>surface, role" --> entity((Entity))
  entity -- "RELATES<br/>P710 · P276 · P585 · P828" --> entity
  story -- HAS_ENTITY --> entity
  story -- HAS_CONSTELLATION --> constellation((Constellation))
  constellation -- ANCHORED_AT --> entity
  constellation -- HAS_MEMBER --> entity
```

| 노드·관계 | 뜻 | 저장 기준 |
|---|---|---|
| `Story` | 글 하나 | id는 `사용자 id:이야기 id`. 이름이 같은 별도 이야기가 다르면 다른 별 |
| `Entity` | 별 하나 | 이야기 안에서 별 이름(`label`)으로 유일. 종류·목록 번호·달을 함께 저장 |
| `RELATES` | [추출한 관계](analysis-engine.md#관계-추출-규칙) 네 가지 | 근거 문장 id를 함께 저장 |
| `Constellation` | 별자리 | 이름 지을 때의 구성원 유지. 글에서 사라진 구성원도 별자리가 가리키는 동안 보존 |

기능별 추가 속성은 각 문서에 있다: [AI 분석](llm-engine.md#저장-구조), [문장 임베딩](semantic-search/README.md#문장-임베딩).

공출현(같은 문장에 나온 단어 쌍)은 저장하지 않고, 같은 `Sentence`를 `MENTIONS`하는 두 `Entity`를 집계해 구한다.

```cypher
MATCH (:Story {id: $storyId})-[:CONTAINS]->(s)-[:MENTIONS]->(a), (s)-[:MENTIONS]->(b)
WHERE a.label < b.label
RETURN a.label AS source, b.label AS target, count(s) AS weight
```
