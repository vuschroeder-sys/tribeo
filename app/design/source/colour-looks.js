// The screens of looks F3 and F4. The page's own name decides on the colours.
const TH=THEMES[document.currentScript.dataset.theme],C=TH.css;window.PALETTE=TH.pal;window.RING=TH.ring;
document.head.insertAdjacentHTML('beforeend',`<link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=Figtree:wght@400;500;600;700&display=block"><style>
body.six{width:1416px;height:1940px;flex-wrap:wrap;gap:52px 40px;align-content:flex-start}
.phone{font-family:Figtree;color:${C.ink};border-color:#2a1210}
.k1{background:linear-gradient(${C.c1},${C.c2})}.k2{background:linear-gradient(${C.c1},${C.c2} 60%,${C.c3})}.k3{background:linear-gradient(${C.c2},${C.c3})}
.k4{background:linear-gradient(${C.c2},${C.c3} 21%,${C.range} 28%,${C.o1} 43%,${C.o2} 54%)}
.p{padding:0 20px;position:relative}h1,h2,.cap{font-family:'Bricolage Grotesque';font-weight:800;text-transform:uppercase;letter-spacing:-.6px}
nav{height:68px;color:${C.soft};background:${C.c3}}nav .on{color:${C.ink}}nav .on svg{stroke-width:3}.k1 nav{background:${C.c2}}
.top{display:flex;justify-content:space-between;align-items:center;font-size:15.500px;font-weight:600;height:36px}.top span{display:flex;align-items:center;gap:4px}
h1{font-size:42px;line-height:.96;margin:6px 0 10px}
.go{height:56px;border-radius:28px;background:${C.btn};color:#fff;font-size:18px;display:flex;align-items:center;justify-content:center}
.mon{display:flex;justify-content:space-between;align-items:center;font-size:19px;font-weight:700;margin:14px 4px 8px}
.cal{font-size:18px;font-weight:500}.cal i{height:46px;margin:1px 0}.cal .wd{height:30px;font-size:14px;color:${C.soft}}
.in{background:${C.range}}.from,.to{position:relative;background:none;color:#fff;font-weight:700;z-index:0}
.from::after,.to::after{content:'';position:absolute;inset:0;z-index:-2;background:linear-gradient(90deg,transparent 50%,${C.range} 50%)}.to::after{transform:scaleX(-1)}
.from::before,.to::before{content:'';position:absolute;width:46px;height:46px;border-radius:50%;background:${C.btn};z-index:-1}
.mo.in:not(.from){border-radius:23px 0 0 23px}.su.in:not(.to){border-radius:0 23px 23px 0}
.sum{margin:16px 0 12px;font-size:17px;font-weight:600;text-align:center}.hills{position:absolute;left:0;bottom:68px;width:100%;height:170px}
.dr{position:relative;height:572px}.dr>div{position:absolute;width:196px;height:147px}.dr svg.o{width:100%;height:100%;display:block}
.dr .n{position:absolute;font:700 17px/1.08 'Bricolage Grotesque';text-align:center;transform:translate(-50%,-50%);white-space:nowrap}
.bd{position:absolute;width:32px;height:32px;border-radius:50%;background:${C.picked};color:#fff;display:flex;align-items:center;justify-content:center}
.sw{display:flex;gap:18px;font-size:16px;font-weight:600;white-space:nowrap;border-bottom:1.500px solid ${C.line};color:${C.soft}}.sw span{padding-bottom:8px}.sw .on{box-shadow:inset 0 -4px ${C.btn};color:${C.ink}}
.rw{display:flex;gap:14px;padding:12px 0;border-bottom:1.500px solid ${C.line}}
.tile{width:92px;height:104px;border-radius:20px;flex:none;position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center}
.tile::before{content:'';position:absolute;inset:0;background:linear-gradient(150deg,rgba(255,255,255,.12),rgba(58,20,11,.08))}
.tile>*{position:relative}.tile .cap{font-size:42px;line-height:.92}.tile small{font-size:14.500px;font-weight:600}
.ph{position:relative;overflow:hidden;background-size:cover;background-position:center}.ph::before{content:'';position:absolute;inset:0;background:rgba(150,84,50,${C.tint})}
.tile.ph{color:#fff;justify-content:flex-end;padding-bottom:9px}.tile.ph::after{content:'';position:absolute;inset:0;background:linear-gradient(rgba(58,20,11,0),rgba(58,20,11,.5) 48%,rgba(58,20,11,.8))}.tile.ph>*{z-index:1}
.tt{font-size:19.500px;line-height:1.04;margin-bottom:4px;letter-spacing:-.4px}.tx{flex:1;font-size:15px;line-height:1.35;color:${C.body}}.tx .cap,.lk{color:${C.ink}}
.lk{font-size:14.500px;font-weight:600;display:flex;gap:6px;align-items:center;margin-bottom:3px}
.big{height:208px;border-radius:28px;margin:0 20px;overflow:hidden;position:relative}
.scene{background:linear-gradient(${C.w1},${C.w2} 62%,${C.fl1} 62%,${C.fl2});display:flex;justify-content:center;align-items:flex-end}.scene svg{width:252px;height:189px;margin-bottom:4px}
.fact{display:flex;justify-content:space-between;align-items:center;padding:11px 24px 12px;font-size:15.500px;font-weight:500;line-height:1.34;color:#fff}.fact .cap{font-size:32px}.fact b{font-weight:700}
.sheet{position:absolute;left:0;right:0;bottom:0;height:412px;background:linear-gradient(${C.s1},${C.s2});border-radius:32px 32px 0 0;padding:16px 20px;color:#fff;box-shadow:0 -10px 34px rgba(80,20,8,.18)}
.sheet h2{font-size:23px;line-height:1.1;padding-bottom:7px;border-bottom:1.500px solid ${C.sheetline};margin-bottom:8px}.sheet p{font-size:15.500px;line-height:1.38;margin-bottom:12px}
.ch{display:flex;gap:7px;margin-bottom:9px}.ch span{flex:1;height:44px;border-radius:22px;border:1.500px solid #fff;display:flex;align-items:center;justify-content:center;gap:5px;font-size:15px;font-weight:600}.ch .on{background:#fff;color:${C.s2}}.ch.a span{height:38px;font-size:14.500px}
.im{position:absolute;left:20px;right:20px;bottom:20px;height:60px;border-radius:30px;background:#fff;color:${C.s2};display:flex;align-items:center;justify-content:space-between;padding:0 24px;font-size:20px}.im small{font:600 15px Figtree;text-transform:none;letter-spacing:0}
</style>`);
const keys=Object.keys(DRAW),names=['Kultur<br>& Bühne','Ausgehen &<br>Geselliges','Sport,<br>Bewegung<br>& Draußen','Lernen &<br>Kreatives','Business &<br>Networking','Gemeinschaft<br>& Engagement','Kinder &<br>Familie','Sonstiges'];
const pos=[[2,0],[196,0],[-2,146],[196,148],[2,288],[190,290],[2,430],[194,428]];
const P=n=>`background-image:url(photos/${n}.jpg)`;
EVENTS[0].pic='games';EVENTS[2].pic='food';EVENTS[0].who='Für alle';
const SPORT=[{wd:'Sat',d:9,t:'10:00',title:'Gemütliche Waldrunde',prov:'Wanderfreunde Brückstadt',who:'Für alle, die gern gehen',price:'Free',pic:'forest',heart:true},{wd:'Sun',d:10,t:'08:30',title:'Sanftes Yoga am Morgen',prov:'Tanzhaus Morgenrot',who:'Für Anfänger',price:'9\u00a0€'},{wd:'Thu',d:14,t:'18:00',title:'Tischtennis-Rundlauf',prov:'Nachbarhaus Linde',who:'Für alle',price:'Free'},{wd:'Sun',d:17,t:'08:30',title:'Sanftes Yoga am Morgen',prov:'Tanzhaus Morgenrot',who:'Für Anfänger',price:'9\u00a0€'}];
const feed=(key,title,on,events)=>`<div class="phone k3">${status}<div class="p"><div class="top"><span style="margin-left:-7px">${back}Fri 8 – Sun 17 Jan</span>Brückstadt, 10 km</div><h1 style="font-size:36px">${title}</h1><div style="position:absolute;right:6px;top:36px;width:112px;height:84px">${drawing(key)}</div><div class="sw">${TABS.map((t,i)=>`<span class="${i==on?'on':''}">${t}</span>`).join('')}</div>${events.map(e=>`<div class="rw"><div class="tile ${e.pic?'ph':''}" style="${e.pic?P(e.pic):`background:${TH.pal[key].f};color:${TH.pal[key].ink}`}"><span class="cap">${e.d}</span><small>${e.wd}</small></div><div class="tx">${e.liked?`<div class="lk">${heart(1,C.btn,14)}Provider you like</div>`:''}<div class="cap tt">${e.title}</div>${e.t} · ${e.price}<br>${e.prov}<br>${e.who}</div>${heart(e.heart||0,C.ink,26)}</div>`).join('')}</div>${tabs}</div>`;
const guests=`<h2>Bringing Guests?</h2><div class="ch">${[['Child',1],['Partner',0],['Friend',1],['Other',0]].map(([k,on])=>`<span class="${on?'on':''}">${on?tick(15):ln(G.other,14,2.600)}${k}</span>`).join('')}</div><div style="font-size:15px;font-weight:600;margin-bottom:6px">Age of the child</div><div class="ch a">${['0–2','3–5','6–9','10–13','14–17'].map(a=>`<span class="${a=='10–13'?'on':''}">${a}</span>`).join('')}</div><div class="im cap">I’m going <small>with 1 child and 1 friend</small></div>`;
const event=v=>`<div class="phone k4">${status}<div class="p"><div class="top"><span style="margin-left:-7px">${back}Ausgehen</span>${heart(0,'currentColor',28)}</div><h1>Offener<br>Spieleabend</h1></div>${v}<div class="fact"><div><b>${EV.date}, ${EV.time}</b><br>${EV.prov}<br>${EV.addr} · ${EV.lang}</div><div class="cap">${EV.price}</div></div><div class="sheet"><h2>About</h2><p>${EV.desc} <b>${EV.who}</b></p>${guests}</div></div>`;
addEventListener('DOMContentLoaded',()=>{document.body.classList.add('six');
document.body.innerHTML=`<div class="phone k1">${status}<div class="p"><h1 style="margin-top:14px">When do you<br>have time?</h1><div class="mon"><span style="opacity:.35">${back}</span>January 2027<span style="transform:scaleX(-1);display:flex">${back}</span></div><div class="cal">${cal()}</div><div class="sum">Fri 8 – Sun 17 January</div><div class="go cap" style="position:relative;z-index:2">Next</div></div>
<svg class="hills" viewBox="0 0 400 170" preserveAspectRatio="none"><path d="M0 92C60 52 110 60 170 84S300 40 400 74V170H0Z" fill="${C.h1}"/><path d="M0 122C80 88 150 128 220 112S340 84 400 108V170H0Z" fill="${C.h2}"/><path d="M0 150C70 126 160 152 240 142S350 130 400 142V170H0Z" fill="${C.h3}"/></svg>${tabs}</div>
<div class="phone k2">${status}<div class="p"><div class="top"><span style="margin-left:-7px">${back}Fri 8 – Sun 17 January</span></div><h1>What are<br>you up for?</h1></div><div class="dr">${keys.map((k,i)=>{const on=PICKED.includes(i),d=DRAW[k];return `<div style="left:${pos[i][0]}px;top:${pos[i][1]}px">${drawing(k,{ring:on})}<div class="n" style="left:${(d.label[0]+10)/216*196}px;top:${(d.label[1]+10)/162*147}px;color:${TH.pal[k].ink};${d.z?`font-size:${d.z}px`:''}">${names[i]}</div>${on?`<div class="bd" style="right:${i==2?26:2}px;top:0">${tick(17)}</div>`:''}</div>`}).join('')}</div><div class="p"><div class="go cap">Show Events</div></div>${tabs}</div>
${feed('going_out_social','Ausgehen &<br>Geselliges',0,EVENTS)}${event(`<div class="big ph" style="${P('games')}"></div>`)}${event(`<div class="big scene">${drawing('going_out_social')}</div>`)}${feed('sport_outdoors','Sport,<br>Bewegung<br>& Draußen',1,SPORT)}`});
