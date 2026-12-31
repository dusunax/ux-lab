// 망원경 사진기의 마크업. 동작은 lib/photo/camera.ts가 붙인다.
const POWERS = [25, 50, 75, 100, 150, 200];
const PENS = [
  { name: '검정', body: '#1b1a20', tip: '#17161a' },
  { name: '흰색', body: '#e9e6f0', tip: '#ffffff' },
  { name: '파랑', body: '#2447b8', tip: '#2c56d8', glitter: true },
];
const GLITTER = ['#8db2ff', '#dbe8ff', '#43d3ff', '#ffffff', '#a394ff'];
const FLECKS = Array.from({ length: 60 }, (_, i) => ({
  cx: (4.7 + ((i * 61) % 86) / 10).toFixed(1),
  cy: (5.5 + ((i * 37) % 60) * 0.65).toFixed(1),
  r: (0.25 + (i % 5) * 0.13).toFixed(2),
  fill: GLITTER[i % GLITTER.length],
}));

// 여러 그림이 함께 쓰는 금속 색. 숨긴 요소 안에 두면 색이 사라진다
const Metals = () => (
  <svg className="cam-defs" width="0" height="0" aria-hidden="true">
    <defs>
      <linearGradient id="cam-brass" x1="0" x2="1">
        <stop offset="0" stopColor="#5c3f15" /><stop offset=".35" stopColor="#f6dc98" />
        <stop offset=".62" stopColor="#b98d3c" /><stop offset="1" stopColor="#4e3511" />
      </linearGradient>
      <linearGradient id="cam-steel" x1="0" x2="1">
        <stop offset="0" stopColor="#5f646b" /><stop offset=".35" stopColor="#f1f3f5" /><stop offset="1" stopColor="#4b4f55" />
      </linearGradient>
      <linearGradient id="cam-gloss" x1="0" x2="1">
        <stop offset="0" stopOpacity=".45" /><stop offset=".3" stopColor="#fff" stopOpacity=".4" />
        <stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopOpacity=".5" />
      </linearGradient>
      <linearGradient id="cam-base" x1="0" x2="1" y1="0" y2="1">
        <stop offset="0" stopColor="#d5d9de" /><stop offset=".4" stopColor="#8a9098" />
        <stop offset=".6" stopColor="#a9afb6" /><stop offset="1" stopColor="#565b62" />
      </linearGradient>
      <linearGradient id="cam-collar" x1="0" x2=".5" y1="0" y2="1">
        <stop offset="0" stopColor="#fbfcfd" /><stop offset=".45" stopColor="#8d939b" />
        <stop offset=".62" stopColor="#d9dde1" /><stop offset="1" stopColor="#3d4147" />
      </linearGradient>
      <radialGradient id="cam-lamp" cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor="#d9261a" /><stop offset=".55" stopColor="#a3120d" />
        <stop offset=".85" stopColor="#5a0706" /><stop offset="1" stopColor="#220202" />
      </radialGradient>
      <radialGradient id="cam-lamp-hot" cx=".5" cy=".62" r=".42">
        <stop offset="0" stopColor="#ffc39a" /><stop offset=".3" stopColor="#ff5a36" stopOpacity=".85" />
        <stop offset="1" stopColor="#ff2a14" stopOpacity="0" />
      </radialGradient>
    </defs>
  </svg>
);

const Shutter = () => (
  <svg viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="47.5" fill="url(#cam-base)" stroke="#2c2f34" />
    <circle cx="50" cy="50" r="46" fill="none" stroke="#fff" strokeOpacity=".35" />
    <g fill="#24262a">
      <circle cx="50" cy="8.6" r="1.9" /><circle cx="50" cy="91.4" r="1.9" />
      <circle cx="8.6" cy="50" r="1.9" /><circle cx="91.4" cy="50" r="1.9" />
    </g>
    <circle cx="50" cy="51.5" r="36" opacity=".45" />
    <circle cx="50" cy="50" r="34.5" fill="url(#cam-collar)" />
    <circle cx="50" cy="50" r="31.6" fill="none" stroke="#1a1c1f" strokeOpacity=".55" strokeWidth="5.4" strokeDasharray="1.1 1.1" />
    <circle cx="50" cy="50" r="27.6" fill="#16171a" />
    <g className="cam-lamp">
      <circle cx="50" cy="50" r="26" fill="url(#cam-lamp)" />
      <circle className="cam-lamp-hot" cx="50" cy="50" r="26" fill="url(#cam-lamp-hot)" />
      <path d="M31.5 42a21 21 0 0 1 33-9.5q-17-3.5-33 9.5z" fill="#fff" opacity=".62" />
      <path d="M38 69.5a22 22 0 0 0 25-1" fill="none" stroke="#ff9d84" strokeOpacity=".5" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  </svg>
);

const Pen = ({ body, tip, glitter }: (typeof PENS)[number]) => (
  <svg viewBox="0 0 18 66" aria-hidden="true">
    <g transform="rotate(180 9 33)">
      <rect x="4" y="4" width="10" height="42" rx="1.8" fill={body} />
      {glitter && FLECKS.map((fleck, i) => <circle key={i} {...fleck} />)}
      <rect x="4" y="4" width="10" height="42" rx="1.8" fill="url(#cam-gloss)" />
      <rect x="4" y="45" width="10" height="3.7" fill="url(#cam-brass)" />
      <path d="M4.8 48.7h8.4l-2.6 11.3h-3.2z" fill="url(#cam-steel)" />
      <path d="M7.6 60h2.8l-.9 5.5h-1z" fill={tip} stroke="#8b9098" strokeWidth=".5" />
    </g>
  </svg>
);

const Eraser = () => (
  <svg viewBox="0 0 18 66" aria-hidden="true">
    <rect x="4.5" y="4" width="9" height="22" rx="2.8" fill="#f0a79c" />
    <rect x="4.5" y="24" width="9" height="42" fill="#33407a" />
    <rect x="4.5" y="4" width="9" height="62" rx="2.8" fill="url(#cam-gloss)" opacity=".7" />
    <rect x="4.2" y="21" width="9.6" height="4" fill="url(#cam-brass)" />
  </svg>
);

export default function Camera() {
  return (
    <dialog id="cam" className="cam" aria-label="망원경 사진기" data-shot="none">
      <Metals />
      <div id="cam-scope" className="cam-scope">
        <div id="cam-stage" className="cam-stage">
          <div className="cam-view"><canvas id="cam-glass" aria-hidden="true"></canvas></div>
          <canvas id="cam-eyepiece" tabIndex={0} role="application" aria-label="렌즈. 화살표 키로 하늘을 옮기고, 더하기와 빼기 키로 배율을 바꿔요"></canvas>
          {POWERS.map((power) => <button key={power} type="button" className="cam-power" aria-label={`${power}배`} aria-pressed="false">{power}×</button>)}
        </div>
        <div className="cam-deck cam-plate">
          <svg className="cam-pointer" viewBox="-22 -31 44 76" aria-hidden="true">
            <path d="M0 -25Q1.5 -5 10 0Q1.5 4 0 19Q-1.5 4 -10 0Q-1.5 -5 0 -25Z" fill="#c8974a" />
            <path d="M0 -25Q-1.5 -5 -10 0L0 0Z" fill="#ffeebf" /><path d="M0 -25Q1.5 -5 10 0L0 0Z" fill="#dcae60" />
            <path d="M0 19Q-1.5 4 -10 0L0 0Z" fill="#c4914a" /><path d="M0 19Q1.5 4 10 0L0 0Z" fill="#80572a" />
          </svg>
          <button id="cam-names" type="button" className="cam-names" role="switch" aria-checked="false">별 이름<i aria-hidden="true"></i></button>
          <div className="cam-zoom">
            <label htmlFor="cam-zoom">배율</label>
            <span><button id="cam-out" type="button" className="cam-screw" aria-label="한 단계 축소"></button><input id="cam-zoom" type="range" min={0} max={POWERS.length - 1} step={0.05} defaultValue={0} /><button id="cam-in" type="button" className="cam-screw plus" aria-label="한 단계 확대"></button></span>
          </div>
          <button id="cam-shutter" type="button" aria-label="촬영"><Shutter /></button>
        </div>
      </div>

      <div id="cam-dim" className="cam-dim"></div>
      <div id="cam-shot" className="cam-shot" role="group" aria-label="찍은 사진">
        <button id="cam-recall" type="button" className="cam-recall" aria-label="찍은 사진 다시 보기"></button>
        <div className="cam-paper">
          <canvas id="cam-sheet" aria-hidden="true"></canvas>
          <canvas id="cam-picture" role="img" aria-label="밤하늘 사진"></canvas>
          <canvas id="cam-drawing" role="img" aria-label="사진에 그린 그림"></canvas>
        </div>
        <div className="cam-tray cam-plate">
          <div className="cam-pens" role="radiogroup" aria-label="그리기 도구">
            {PENS.map((pen) => (
              <button key={pen.name} type="button" className="cam-pen" role="radio" aria-checked="false">
                <i><Pen {...pen} /></i>{pen.name}
              </button>
            ))}
            <button type="button" className="cam-pen" role="radio" aria-checked="false"><i><Eraser /></i>지우개</button>
          </div>
          <button id="cam-wipe" type="button" className="cam-act"><i><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.7-3.8M3 2.5v2.8h2.8" /></svg></i>초기화</button>
          <button id="cam-save" type="button" className="cam-act"><i><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7.5M4.8 7L8 10.2L11.2 7M3 13.5h10" /></svg></i>저장</button>
        </div>
      </div>

      <div className="cam-top">
        <button id="cam-sound" type="button" className="sky-btn" aria-label="배경음" aria-pressed="false">
          <svg className="icon-off" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2zM11 6l4 4M15 6l-4 4" /></svg>
          <svg className="icon-on" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2zM11.5 5.5a3.5 3.5 0 0 1 0 5M13.5 3.5a6.5 6.5 0 0 1 0 9" /></svg>
        </button>
        <button id="cam-close" type="button" className="sky-btn" aria-label="사진기 닫기">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
        </button>
      </div>
    </dialog>
  );
}
