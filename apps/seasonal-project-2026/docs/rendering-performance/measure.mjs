// 렌더링 속도 재기. 다른 무거운 프로그램이 없을 때 하나씩 돌린다.
// 사용법: node measure.mjs [주소]   ONLY=0 (0 PC 8개, 1 PC 90개, 2 휴대폰 8개, 3 휴대폰 90개)   SHOT=저장할.png (PC 90개 화면)
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const pnpm = new URL('../../../../node_modules/.pnpm/', import.meta.url).pathname;
const { chromium } = createRequire(import.meta.url)(`${pnpm}${readdirSync(pnpm).find((d) => d.startsWith('playwright-core@'))}/node_modules/playwright-core`);
const U=process.argv[2]||'https://seasonal-project-2026.vercel.app',K='year-constellation-2026';
const W='여행 바다 산책 커피 영화 공부 회사 운동 요리 독서 사진 음악 게임 친구 동생 엄마 아빠 선배 서울 부산 제주 학교 도서관 공원 시장 카페 병원 은행 기차 비행기 자전거 마라톤 수영 등산 캠핑 축제 공연 전시 강의 시험 발표 회의 프로젝트 디자인 코드 블로그 일기 편지 선물 생일 결혼 이사 청소 빨래 화분 고양이 강아지 겨울 여름 가을 봄 눈 비 바람 하늘 달 별 노을 아침 저녁 주말 휴가 월급 저축 가방 신발 안경 시계 노트북 휴대폰 책상 의자 침대 창문 거울 우산 모자 장갑 목도리 케이크 피자 라면 김치 국수'.split(' ');
const heavy=Array.from({length:60},(_,i)=>`${i%12+1}월에 ${W[i%W.length]}와 ${W[(i*7+3)%W.length]}에서 ${W[(i*5+11)%W.length]}를 했다.`).join(' ');
const small='1월에 동생과 여행을 갔다. 바다를 봤다. 바다에서 친구를 만나 행복했다. 7월에는 친구와 커피를 마셨다.';
// 배터리가 20% 아래면 Chrome이 모든 화면을 30fps로 제한한다. 임시 프로필에서 그 기능을 끈다
const root=mkdtempSync(join(tmpdir(),'measure-'));
const open=(options)=>{const dir=mkdtempSync(join(root,'p-'));writeFileSync(join(dir,'Local State'),JSON.stringify({performance_tuning:{battery_saver_mode:{state:0}}}));return chromium.launchPersistentContext(dir,{channel:'chrome',...options})};
process.on('exit',()=>rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:200}));
const run=async(name,text,vp,rate)=>{const c=await open({viewport:vp,deviceScaleFactor:2});await c.addInitScript(([K,t])=>localStorage.setItem(K,t),[K,text]);const p=await c.newPage(),s=await c.newCDPSession(p);await s.send('Performance.enable');await p.goto(U);await s.send('Emulation.setCPUThrottlingRate',{rate});
 const M=async()=>Object.fromEntries((await s.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 const meas=async(label,ms,act)=>{const a=await M();const f=p.evaluate(ms=>new Promise(r=>{const g=[];let l=performance.now(),e=l+ms;const long=[];const o=new PerformanceObserver(x=>x.getEntries().forEach(q=>long.push(q.duration)));o.observe({entryTypes:['longtask']});(function t(n){g.push(n-l);l=n;n<e?requestAnimationFrame(t):(g.shift(),g.sort((x,y)=>x-y),r({fps:Math.round(1000*g.length/g.reduce((x,y)=>x+y,0)),p95:Math.round(g[Math.floor(g.length*.95)]),max:Math.round(g.at(-1)),long:long.length,longMax:Math.round(Math.max(0,...long))}))})(l)}),ms);if(act)await act();const r=await f,z=await M(),d=k=>Math.round((z[k]-a[k])/(z.Timestamp-a.Timestamp)*1000)/10;console.log([name,label,`fps ${r.fps} p95 ${r.p95}ms 최대 ${r.max}ms 긴작업 ${r.long}(${r.longMax}ms)`,`메인스레드 ${d('TaskDuration')}% = JS ${d('ScriptDuration')} 스타일 ${d('RecalcStyleDuration')} 레이아웃 ${d('LayoutDuration')}`].join(' | '))};
 await p.waitForTimeout(500);console.log(name,'별',await p.locator('#sky .node').count(),'선',await p.locator('#sky .edge').count(),'DOM',(await M()).Nodes);
 await meas('여는 중',4000);await p.waitForTimeout(9000);await meas('가만히',4000);if(process.env.SHOT&&name==='PC 많음'){await p.screenshot({path:process.env.SHOT})}
 // 별을 모두 지웠다가 한꺼번에 다시 띄운다
 const put=t=>p.evaluate(t=>{const e=document.querySelector('#journal');e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}))},t);
 await put('');await p.waitForFunction(()=>!document.querySelector('#sky .node'));await p.waitForTimeout(1000);await put(text);await p.waitForSelector('#sky .node',{state:'attached'});await meas('나타나는 중',1200);await p.waitForTimeout(9000);
 const j=p.locator('#journal');if(vp.width<821){await p.click('#drawer-handle');await p.waitForTimeout(600)}
 await j.focus();await p.evaluate(()=>{const e=document.querySelector('#journal');e.setSelectionRange(e.value.length,e.value.length)});
 await meas('글 쓰는 중',4000,async()=>{for(let i=0;i<12;i++){await p.keyboard.type(i%4===3?'다. ':'새글',{delay:20});await p.waitForTimeout(270)}});
 if(vp.width>=821){await p.waitForTimeout(3000);const q=await p.evaluate(()=>{const r=[...document.querySelectorAll('#sky .node .body')].map(e=>e.getBoundingClientRect()).find(r=>r.x>600&&r.y>250&&r.y<600);return[r.x+r.width/2,r.y+r.height/2]});await meas('별 끄는 중',3000,async()=>{await p.mouse.move(...q);await p.mouse.down();for(let i=0;i<60;i++){await p.mouse.move(q[0]+80*Math.sin(i/8),q[1]+60*Math.cos(i/8));await p.waitForTimeout(25)}await p.mouse.up()})}
 await c.close()};
const only=process.env.ONLY;const D={width:1280,height:800},Mo={width:375,height:667};
const L=[['PC 적음',small,D,1],['PC 많음',heavy,D,1],['휴대폰(4배 느리게) 적음',small,Mo,4],['휴대폰(4배 느리게) 많음',heavy,Mo,4]];
for(const l of L.filter((_,i)=>!only||only.includes(i)))await run(...l);
const b=await open(),p=await b.newPage();console.log('그리기 장치',await p.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl');const e=g?.getExtension('WEBGL_debug_renderer_info');return g?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'없음'}));await b.close();
