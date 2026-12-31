'use client';

// 화면 마크업은 React가 한 번만 그리고, 별자리·패널 동작은 lib/의 바닐라 모듈이 DOM을 직접 다룬다.
// 이 컴포넌트는 상태가 없어서 다시 렌더링되지 않으므로 둘이 부딪히지 않는다.
import { useEffect } from 'react';
import Camera from './camera';

// Lucide의 telescope 아이콘(ISC 라이선스, https://lucide.dev/icons/telescope)
const Telescope = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="m10.065 12.493-6.18 1.318a.934.934 0 0 1-1.108-.702l-.537-2.15a1.07 1.07 0 0 1 .691-1.265l13.504-4.44" />
    <path d="m13.56 11.747 4.332-.924" />
    <path d="m16 21-3.105-6.21" />
    <path d="M16.485 5.94a2 2 0 0 1 1.455-2.425l1.09-.272a1 1 0 0 1 1.212.727l1.515 6.06a1 1 0 0 1-.727 1.213l-1.09.272a2 2 0 0 1-2.425-1.455z" />
    <path d="m6.158 8.633 1.114 4.456" />
    <path d="m8 21 3.105-6.21" />
    <circle cx="12" cy="13" r="2" />
  </svg>
);

export default function Observatory() {
  useEffect(() => {
    import('../lib/main').then(({ startApp }) => startApp());
  }, []);

  return (
      <main className="layout">
          <section className="paper" id="paper" aria-labelledby="title">
            <button id="drawer-handle" type="button" className="drawer-handle" aria-expanded="false" aria-controls="paper-body">
              <span className="grabber" aria-hidden="true"></span>
              <span className="drawer-title">관측 일지</span>
            </button>
            <button id="drawer-close" type="button" className="drawer-close" aria-label="관측 일지 닫기">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
            </button>
            <div id="paper-body" className="paper-body">
              <header>
                <p className="eyebrow"><span className="lamp" aria-hidden="true"></span>관측 일지 No.2026 · 맑음</p>
                <h1 id="title">밤하늘 이어보기</h1>
                <p className="hint">같은 문장에 나온 말끼리 선으로 이어져요.<br /><code>#태그</code>로 별을 직접 띄울 수 있어요.</p>
              </header>
              {/* 로그인했을 때만 보인다(lib/ui/stories.ts) */}
              <div id="story-bar" className="story-bar" hidden>
                <button id="story-btn" type="button" className="story-btn" popoverTarget="story-menu" aria-describedby="story-btn-hint">
                  <span id="story-title"></span>
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
                </button>
                <span id="story-btn-hint" className="sr-only">이야기 목록 열기</span>
                <div id="story-menu" className="story-menu" popover="auto" role="dialog" aria-label="이야기">
                  <ul id="story-list"></ul>
                  <button id="story-new" type="button" className="story-new">
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
                    새 이야기
                  </button>
                  <div id="story-tools" className="story-tools">
                    <button id="story-rename" type="button" aria-label="제목 바꾸기">
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l.7-2.8L10.9 3l2.1 2.1-7.2 7.2z" /></svg>
                    </button>
                    <button id="story-delete" type="button" aria-label="이야기 삭제">
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5" /></svg>
                    </button>
                  </div>
                  <form id="story-form" className="story-form" hidden>
                    <input id="story-title-input" type="text" pattern=".*\S.*" required autoComplete="off" spellCheck={false} />
                    <button id="story-form-ok"></button>
                  </form>
                </div>
              </div>
              <label className="sr-only" htmlFor="journal">올해 회고</label>
              <div className="journal" role="group" aria-label="올해 회고" tabIndex={-1}>
                {/* 되돌린 글의 배경색(lib/ui/journalMarks.ts) */}
                <div id="journal-marks" className="journal-marks" aria-hidden="true" hidden></div>
                <textarea id="journal" spellCheck={false} maxLength={10000} placeholder="3월에 처음으로 혼자 여행을 갔다…"></textarea>
              </div>
              <footer className="actions">
                <button id="cam-btn" type="button" className="cta" aria-haspopup="dialog">
                  <svg className="btn-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d="M2 5h3l1.2-2h3.6L11 5h3v8H2zM10.3 8.8a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 0 1 4.6 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  사진 찍기
                </button>
                <button id="clear" type="button" className="danger">
                  <svg className="btn-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  글 지우기
                </button>
                <span id="char-count" className="char-count" aria-live="polite"></span>
              </footer>
              {/* 모바일에서 서랍을 열고 쓰는 동안에는 지운 별자리 알림이 여기에 뜬다. 맨 아래에 있어야 키보드 바로 위에 붙는다 */}
              <div id="cleanup-notice-paper" role="status"></div>
              {/* 글이나 계정을 지우기 전에 한 번 묻는다. 문구는 여는 쪽에서 채운다 */}
              <dialog id="confirm-dialog" className="confirm" aria-labelledby="confirm-title" aria-describedby="confirm-message">
                <form method="dialog">
                  <h2 id="confirm-title"></h2>
                  <p id="confirm-message"></p>
                  <div className="confirm-actions">
                    <button value="cancel" className="ghost" autoFocus>취소</button>
                    <button id="confirm-ok" value="ok" className="danger"></button>
                  </div>
                </form>
              </dialog>
              <dialog id="keep-dialog" className="confirm" aria-labelledby="keep-title" aria-describedby="keep-message keep-times">
                <form method="dialog">
                  <h2 id="keep-title"></h2>
                  <p id="keep-message"></p>
                  <dl id="keep-times" className="keep-times">
                    <div><dt>계정의 글</dt><dd id="keep-account-at"></dd></div>
                    <div><dt>이 브라우저의 글</dt><dd id="keep-browser-at"></dd></div>
                  </dl>
                  <div className="confirm-actions">
                    <button value="later" className="ghost" autoFocus>나중에</button>
                    <button id="keep-account" value="account"></button>
                    <button id="keep-browser" value="browser"></button>
                  </div>
                </form>
              </dialog>
              {/* 모바일에서는 lib/ui/layout.ts가 이 패널을 밤하늘 쪽 #panel-pop으로 옮긴다 */}
              <div className="control-box" id="panel" data-state="locked">
                <span className="screw" aria-hidden="true"></span><span className="screw" aria-hidden="true"></span>
                <span className="screw" aria-hidden="true"></span><span className="screw" aria-hidden="true"></span>
                <div className="lock-col">
                  <button id="panel-lock" type="button" className="lock" aria-pressed="false" aria-label="열쇠 꽂기">
                    <span className="mark off" aria-hidden="true">OFF</span>
                    <span className="mark on" aria-hidden="true">ON</span>
                    <span className="cylinder" aria-hidden="true"><span className="turn"><span className="keyway"></span><span className="bow"></span></span></span>
                  </button>
                  {/* 패널 위에 놓인 황동 열쇠(위에서 내려다본 모습) */}
                  <div id="panel-hook" className="key-rest" aria-hidden="true">
                    <svg className="key-svg" viewBox="0 0 24 62" width="22" height="57">
                      <defs>
                        <linearGradient id="key-brass" x1="0" x2="1">
                          <stop offset="0" stopColor="#6b4a1c" /><stop offset="0.4" stopColor="#f3d58c" />
                          <stop offset="0.7" stopColor="#b9893a" /><stop offset="1" stopColor="#5a3d16" />
                        </linearGradient>
                        <linearGradient id="key-steel" x1="0" x2="1" y1="0" y2="1">
                          <stop offset="0" stopColor="#eef1f4" /><stop offset="0.5" stopColor="#7d838b" /><stop offset="1" stopColor="#d3d7dc" />
                        </linearGradient>
                      </defs>
                      <path d="M4 12h16a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V15a3 3 0 0 1 3-3z" fill="url(#key-brass)" />
                      <circle cx="12" cy="16" r="2.2" fill="#121214" />
                      <path d="M7 22.5h10M7 24.5h10" stroke="rgba(60, 40, 10, 0.45)" strokeWidth="0.6" />
                      <rect x="8" y="28" width="8" height="3" fill="url(#key-brass)" />
                      <path d="M9 31h6v4l2 2-2 2v3l2 2-2 2v3l2 2-2 3v6l-3 3-3-3z" fill="url(#key-brass)" />
                      <path d="M11 33v24" stroke="rgba(60, 40, 10, 0.4)" strokeWidth="0.8" />
                      <circle cx="12" cy="10" r="6.2" fill="none" stroke="url(#key-steel)" strokeWidth="1.5" />
                    </svg>
                  </div>
                </div>
                <div className="switch-bay">
                  <button id="redlight" type="button" className="toggle-switch" role="switch" aria-checked="false">
                    <span className="plate">적색등</span>
                    <span className="engrave on" aria-hidden="true">ON</span>
                    <span className="bat" aria-hidden="true"></span>
                    <span className="nut" aria-hidden="true"></span>
                    <span className="engrave off" aria-hidden="true">OFF</span>
                  </button>
                  <button id="labels" type="button" className="toggle-switch" role="switch" aria-checked="false">
                    <span className="plate">별 이름</span>
                    <span className="engrave on" aria-hidden="true">ON</span>
                    <span className="bat" aria-hidden="true"></span>
                    <span className="nut" aria-hidden="true"></span>
                    <span className="engrave off" aria-hidden="true">OFF</span>
                  </button>
                  <label className="year-counter">
                    <span className="plate">관측</span>
                    <span className="counter-window">
                      <input id="year-input" type="text" maxLength={10} autoComplete="off" spellCheck={false} defaultValue="2026" aria-label="이야기 제목, 밤하늘 가운데 글자" />
                    </span>
                    <span className="engrave counter-hint" aria-hidden="true">TARGET</span>
                  </label>
                  {/* 네모난 유리 케이스: 먼 쪽(위) 경첩을 축으로 가까운 쪽이 들려 올라간다 */}
                  <button id="panel-cover" type="button" className="glass-cover" aria-expanded="false" aria-disabled="true" aria-label="유리 덮개 열기">
                    <span className="glass-wall top" aria-hidden="true"></span>
                    <span className="glass-wall bottom" aria-hidden="true"></span>
                    <span className="glass-wall left" aria-hidden="true"></span>
                    <span className="glass-wall right" aria-hidden="true"></span>
                    <span className="glass-face" aria-hidden="true"><span className="lift-tab">LIFT</span></span>
                  </button>
                  {/* 경첩은 패널에 고정돼 있고 뚜껑만 이 축을 중심으로 돈다 */}
                  <span className="hinge left" aria-hidden="true"></span><span className="hinge right" aria-hidden="true"></span>
                </div>
              </div>
            </div>
            <div id="resize-handle" className="resize-handle" role="separator" aria-orientation="vertical" aria-label="일지 너비 조절" aria-controls="paper" tabIndex={0}></div>
          </section>

          <div id="drawer-scrim" className="drawer-scrim" hidden></div>

          <section className="sky-wrap" aria-label="회고 지식 그래프">
            <svg id="sky" className="hide-labels" role="img" aria-label="입력한 글에서 만든 지식 그래프"></svg>
            {/* 원격 저장소와 Google 로그인을 모두 설정했을 때만 보인다(lib/ui/account.ts) */}
            <button id="account-btn" type="button" className="sky-btn account-btn" popoverTarget="account" aria-haspopup="dialog" hidden>
              <Telescope />
            </button>
            <div id="account" className="account" popover="auto" role="dialog" aria-labelledby="account-title">
              <header>
                <span className="account-face" aria-hidden="true">
                  <Telescope />
                </span>
                <div className="account-who">
                  <div className="account-name">
                    <h2 id="account-title"></h2>
                    <button id="username-edit" type="button" aria-label="이름 바꾸기" hidden>
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l.6-2.8L10.8 3a1.4 1.4 0 0 1 2 2L5.7 12.3zM9.6 4.2l2 2" /></svg>
                    </button>
                  </div>
                  <form id="username-form" className="username-form" hidden>
                    <input id="username-input" type="text" aria-label="이름" aria-describedby="username-error" autoComplete="off" spellCheck={false} />
                    <button id="username-save" type="submit">저장</button>
                    <button id="username-cancel" type="button" className="ghost">취소</button>
                  </form>
                  <p id="username-error" className="username-error" role="alert"></p>
                </div>
              </header>
              <p id="account-message" className="account-message" role="status"></p>
              <div id="signed-out" hidden>
                {/* Google 로그인 버튼 지침의 밝은 테마. 로고의 색과 모양은 바꾸지 않는다 */}
                <button id="sign-in" type="button" className="google-btn">
                  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  Google로 로그인
                </button>
              </div>
              <div id="signed-in" hidden>
                <div id="ai" className="ai" hidden>
                  <label className="ai-switch">
                    AI 분석
                    <input id="ai-on" type="checkbox" role="switch" aria-describedby="ai-note" />
                  </label>
                  <p id="ai-note">켜면 글을 외부 AI에 보내 감정과 관계를 더 자세히 찾고, 뜻이 비슷한 기억도 찾을 수 있어요. 언제든 끌 수 있고, 끄면 더 보내지 않아요.</p>
                  <div id="ai-usage" className="ai-usage" hidden>
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <circle cx="10" cy="10" r="8" />
                      <circle id="ai-usage-ring" cx="10" cy="10" r="8" pathLength={100} />
                    </svg>
                    <p>
                      <b id="ai-usage-title"></b>
                      <span>한국 시간 밤 12시에 초기화돼요</span>
                    </p>
                  </div>
                </div>
                <p className="account-note">로그아웃해도 글은 계정에 남아요.</p>
                <button id="sign-out" type="button" className="ghost">로그아웃</button>
              </div>
              <div className="account-links">
                <button id="delete-account" type="button" hidden>계정 삭제</button>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a href="/privacy">개인정보처리방침</a>
              </div>
            </div>
            <div className="sky-tools">
              <button id="cam-sky-btn" type="button" className="sky-btn cam-sky-btn" aria-label="사진 찍기" aria-haspopup="dialog">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h3l1.2-2h3.6L11 5h3v8H2zM10.3 8.8a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 0 1 4.6 0" /></svg>
              </button>
              <button id="clist-btn" type="button" className="sky-btn" aria-label="별자리 목록" aria-expanded="false" aria-controls="clist">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 12l3.5-6 4 3L13 3.5" /><circle cx="3" cy="12" r="1.3" /><circle cx="6.5" cy="6" r="1.3" /><circle cx="10.5" cy="9" r="1.3" /><circle cx="13" cy="3.5" r="1.3" /></svg>
              </button>
              <button id="sample" type="button" className="sky-btn" aria-label="예시 보기" title="예시 보기">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2H9l3.5 3.5V14h-9zM9 2v3.5h3.5M6 8.5h4M6 11h4" /></svg>
              </button>
              <button id="fullscreen" type="button" className="sky-btn" aria-label="밤하늘 전체 화면" aria-pressed="false">
                <svg className="icon-off" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg>
                <svg className="icon-on" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4" /></svg>
              </button>
              {/* 브라우저는 누르기 전에는 소리를 낼 수 없어 처음에는 꺼져 있다 */}
              <button id="sound" type="button" className="sky-btn" aria-label="배경음" aria-pressed="false">
                <svg className="icon-off" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2zM11 6l4 4M15 6l-4 4" /></svg>
                <svg className="icon-on" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2zM11.5 5.5a3.5 3.5 0 0 1 0 5M13.5 3.5a6.5 6.5 0 0 1 0 9" /></svg>
              </button>
              <button id="panel-btn" type="button" className="sky-btn panel-btn" aria-label="조종 패널" aria-haspopup="dialog">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h12M2 11h12" /><circle cx="10.5" cy="5" r="2" /><circle cx="5.5" cy="11" r="2" /></svg>
              </button>
              <button id="guide-btn" type="button" className="sky-btn" aria-label="길잡이" aria-expanded="false" aria-controls="guide">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5.6a3 3 0 1 1 4.6 2.6c-1 .6-1.6 1.1-1.6 2.1M8 13.2v.1" /></svg>
              </button>
            </div>
            <section id="guide" className="guide" aria-label="길잡이" hidden>
              <button id="guide-close" type="button" className="guide-close" aria-label="길잡이 닫기">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
              </button>
              <div className="guide-link" aria-hidden="true">
                <p><span className="t-person">친구</span>와 <span className="t-place">바다</span>에서 <span className="t-emotion">행복했다</span>.</p>
                <svg viewBox="0 0 240 90">
                  <path d="M48 58L122 22L194 66Z" pathLength={1} />
                  <circle className="t-person" cx="48" cy="58" r="5" /><circle className="t-place" cx="122" cy="22" r="5" /><circle className="t-emotion" cx="194" cy="66" r="5" />
                </svg>
              </div>
              <svg className="guide-sound" viewBox="0 0 240 60" aria-hidden="true">
                <path d="M96 24v12M108 16v28M120 8v44M132 16v28M144 24v12" />
              </svg>
              <svg className="guide-steps" viewBox="0 0 240 44" aria-hidden="true">
                <line data-at="2" x1="40" y1="32" x2="120" y2="10" /><line data-at="3" x1="120" y1="10" x2="200" y2="30" />
                <circle data-at="1" cx="40" cy="32" r="5" /><circle data-at="2" cx="120" cy="10" r="5" /><circle data-at="3" cx="200" cy="30" r="5" />
              </svg>
              <div aria-live="polite" aria-atomic="true">
                <p id="guide-step" className="guide-step"></p>
                <h2 id="guide-title"></h2>
                <p id="guide-text" className="guide-text"></p>
              </div>
              <div className="guide-actions">
                <button id="guide-alt" type="button" className="ghost"></button>
                <button id="guide-next" type="button"></button>
              </div>
            </section>
            <Camera />
            <dialog id="panel-pop" className="panel-pop" aria-label="조종 패널"></dialog>
            <section id="clist" className="clist" aria-labelledby="clist-title" hidden>
              <header>
                <h2 id="clist-title">별자리</h2>
                <button id="clist-close" type="button" aria-label="별자리 목록 닫기">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
                </button>
              </header>
              <ul id="clist-items" className="clist-items"></ul>
              <p id="clist-empty" className="clist-empty">아직 이름 지은 별자리가 없어요.<br />별을 골라 상세 패널에서 이름을 지을 수 있어요.</p>
            </section>
            {/* AI 분석을 켠 계정에만 보인다 */}
            <section id="search" className="ask" aria-label="기억 찾기" hidden>
              <form id="search-form" className="ask-form" role="search">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 2c.6 3.4 1.6 4.4 5 5-3.4.6-4.4 1.6-5 5-.6-3.4-1.6-4.4-5-5 3.4-.6 4.4-1.6 5-5zM13 10.5c.3 1.5.7 1.9 2.2 2.2-1.5.3-1.9.7-2.2 2.2-.3-1.5-.7-1.9-2.2-2.2 1.5-.3 1.9-.7 2.2-2.2z" /></svg>
                <input id="search-input" type="text" maxLength={100} aria-label="별들에게 물어보기" aria-describedby="search-note" placeholder="별들에게 물어보세요" autoComplete="off" enterKeyHint="search" />
                <button id="search-close" type="button" aria-label="지우고 닫기">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
                </button>
                <button id="search-submit" type="submit" aria-label="물어보기">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" /></svg>
                </button>
              </form>
              <div id="search-pop" className="ask-pop" hidden>
                <p id="search-about" className="ask-about" hidden><b>관련 기억</b> <q id="search-from"></q></p>
                <p id="search-status" className="ask-status" role="status"></p>
                <div id="search-hint">
                  <div id="search-examples" className="ask-examples" role="group" aria-label="예시 질문"></div>
                  <p id="search-note" className="ask-note">모든 이야기에서 비슷한 문장을 찾아요. 물어보면 질문과 글을 외부 AI에 보내요.</p>
                </div>
                <ul id="search-items" className="clist-items"></ul>
              </div>
            </section>
            {/* 지운 별자리 알림. 스크린 리더가 읽도록 자리는 늘 두고, 내용은 lib/ui/cleanupNotice.ts가 채운다 */}
            <div id="cleanup-notice" role="status"></div>
            <p id="empty" className="empty"><span className="empty-text">맑은 밤이에요.<br />첫 문장을 쓰면 별이 뜰 것 같아요.</span></p>

            <ul className="legend" aria-label="별 종류 필터">
              <li className="t-time"><button type="button" data-filter="time" aria-pressed="false"><i></i>시간 <span data-count="time">0</span></button></li>
              <li className="t-emotion"><button type="button" data-filter="emotion" aria-pressed="false"><i></i>감정 <span data-count="emotion">0</span></button></li>
              <li className="t-person"><button type="button" data-filter="person" aria-pressed="false"><i></i>사람 <span data-count="person">0</span></button></li>
              <li className="t-place"><button type="button" data-filter="place" aria-pressed="false"><i></i>장소 <span data-count="place">0</span></button></li>
              <li className="t-topic"><button type="button" data-filter="topic" aria-pressed="false"><i></i>그 밖의 말 <span data-count="topic">0</span></button></li>
            </ul>
            <p id="stats" className="stats" aria-live="polite"></p>

            <aside id="detail" className="detail" hidden>
              <header>
                <div>
                  <p className="detail-kicker">관측 기록 <span id="detail-id" className="detail-id"></span></p>
                  <h2 id="detail-title"></h2>
                </div>
                <button id="detail-close" type="button" aria-label="닫기">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
                </button>
              </header>
              <div className="meta">
                <span id="detail-meta"></span>
                <select id="detail-type" aria-label="별 종류">
                  <option value="time">시간</option>
                  <option value="emotion">감정</option>
                  <option value="person">사람</option>
                  <option value="place">장소</option>
                  <option value="topic">그 밖의 말</option>
                </select>
              </div>
              <div className="cname">
                <p id="cname-show" className="cname-show">
                  <span id="cname-text" className="cname-text"></span>
                  <button id="cname-edit" type="button" className="cname-edit">별자리 이름 짓기</button>
                </p>
                <form id="cname-form" className="cname-form" hidden>
                  <input id="cname-input" type="text" aria-label="별자리 이름" placeholder="비우고 지으면 별자리를 지워요" autoComplete="off" />
                  <button type="submit">짓기</button>
                  <button id="cname-cancel" type="button">취소</button>
                </form>
              </div>
              <div id="detail-sentences" className="sentences"></div>
              <div id="detail-relations-wrap" hidden>
                <h3>관계</h3>
                <dl id="detail-relations" className="relations"></dl>
              </div>
              <div id="detail-neighbors-wrap">
                <h3 id="detail-neighbors-title">함께 나온 말</h3>
                <div id="detail-neighbors" className="chips"></div>
              </div>
            </aside>
          </section>
        </main>
  );
}
