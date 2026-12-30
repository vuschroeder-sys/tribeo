// Made-up sample content shared by the three looks. No real venues.
const CATS=['Kultur & Bühne','Ausgehen & Geselliges','Sport, Bewegung & Draußen','Lernen & Kreatives','Business & Networking','Gemeinschaft & Engagement','Kinder & Familie','Sonstiges'];
const EVENTS=[
 {wd:'Tue',d:12,t:'19:00',title:'Offener Spieleabend',prov:'Café Zwölfbohnen',who:'Für alle, auch ohne Vorkenntnisse',price:'Free',liked:true},
 {wd:'Fri',d:8,t:'20:00',title:'Kneipenquiz für Einzelstarter',prov:'Zum Schiefen Krug',who:'Für alle, die ohne Team kommen',price:'5 €'},
 {wd:'Sat',d:9,t:'18:30',title:'Lange Tafel mit Suppe',prov:'Kochlöffelei Brückstadt',who:'Für Nachbarn und Neuzugezogene',price:'8 €',heart:true},
 {wd:'Sun',d:10,t:'15:00',title:'Tanztee mit Liveband',prov:'Tanzhaus Morgenrot',who:'Für Tanzlustige jeden Alters',price:'6 €'},
 {wd:'Wed',d:13,t:'19:30',title:'Stammtisch für Neue in der Stadt',prov:'Zum Schiefen Krug',who:'Für alle, die neu hier sind',price:'Free'},
];
const FROM=8,TO=17;
const cal=()=>['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=>`<i class="wd">${x}</i>`).join('')+'<i></i>'.repeat(4)+
 Array.from({length:31},(_,k)=>{const n=k+1,c=(k+4)%7;return `<i class="day ${n>=FROM&&n<=TO?'in':''} ${n==FROM?'from':''} ${n==TO?'to':''} ${c==0?'mo':''} ${c==6?'su':''}"><b>${n}</b></i>`}).join('');
const heart=(on,c='currentColor',s=24)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${on?c:'none'}" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M12 20.5 4.2 12.7a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1z"/></svg>`;
const icS=`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`;
const icC=`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M4 10.5h16M8.5 3v4M15.5 3v4"/></svg>`;
const back=`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`;
const tabs=`<nav><span class="on">${icS}Search</span><span>${heart(0)}Liked</span><span>${icC}Calendar</span></nav>`;
const status=`<div class="status"><span>9:41</span><svg width="26" height="13" viewBox="0 0 26 13"><rect x=".5" y=".5" width="22" height="12" rx="3.5" fill="none" stroke="currentColor"/><rect x="2.5" y="2.5" width="15" height="8" rx="1.8" fill="currentColor"/><rect x="24" y="4" width="2" height="5" rx="1" fill="currentColor"/></svg></div>`;
const show=(search,feed)=>document.body.innerHTML=`<div class="phone search">${status}${search}${tabs}</div><div class="phone feed">${status}${feed}${tabs}</div>`;
