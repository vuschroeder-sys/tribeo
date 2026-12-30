// Shared by looks D, E and F: the same Event page content and icons. Needs common.js.
const EV={title:'Offener Spieleabend',date:'Tue 12 Jan',time:'19:00 – 22:00',prov:'Café Zwölfbohnen',addr:'Mühlgasse 4, Brückstadt',price:'Free',lang:'In German',
 desc:'Wir bringen über 80 Spiele mit und erklären die Regeln am Tisch. Komm allein, zu zweit oder mit der Familie.',who:'Für alle, auch ohne Vorkenntnisse'};
const PICKED=[1,2,3];
const TABS=['Ausgehen','Sport','Lernen & Kreatives'];
const ln=(d,s=24,w=1.8)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const G={child:'<circle cx="12" cy="8" r="3.4"/><path d="M6.5 19.5c0-4 2.4-6 5.5-6s5.500 2 5.500 6M10.500 3.200 12 4.600l1.500-1.400"/>',
 partner:'<circle cx="8.300" cy="8.500" r="3"/><circle cx="15.700" cy="8.500" r="3"/><path d="M3 19c0-3.600 2.200-5.500 5.300-5.500 1.500 0 2.800.500 3.700 1.400.900-.900 2.200-1.400 3.700-1.400 3.100 0 5.300 1.900 5.300 5.500"/>',
 friend:'<circle cx="12" cy="7.500" r="3.500"/><path d="M5 19.500c0-4 2.800-6.300 7-6.300s7 2.300 7 6.300"/>',
 other:'<path d="M12 5v14M5 12h14"/>'};
// Line icons, one per category
const CI=['<path d="M4 5h16M5 5c0 6 1 10-1 14h4c2-4 2-9 1-14M19 5c0 6-1 10 1 14h-4c-2-4-2-9-1-14"/>',
 '<path d="M6 8h9v11a1.500 1.500 0 0 1-1.500 1.500h-6A1.500 1.500 0 0 1 6 19zM15 10.500h2.500a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H15M6 8c-1-3 2-4.500 4-3 1.500-2 5-1 5 3"/>',
 '<path d="M3 19 9.500 7l4 7 2-3 5.500 8zM16.500 6.500h.01"/>',
 '<path d="M5 19l1-4L16.500 4.500l3 3L9 18zM14 7l3 3"/>',
 '<rect x="4" y="8" width="16" height="11" rx="1.500"/><path d="M9 8V5.500h6V8M4 13h16"/>',
 '<path d="M4 19V11l8-6 8 6v8M9.500 19v-5h5v5M3 19h18"/>',
 '<path d="M12 3l6 7-6 7-6-7zM12 17c-2 1.500 2 2.500 0 4M6 10h12M12 3v14"/>',
 '<path d="M12 4v16M4 12h16M6.500 6.500l11 11M17.500 6.500l-11 11"/>'];
const tick=(s=16,w=3)=>ln('<path d="M5 12.500l4.500 4.500L19 7.500"/>',s,w);
const arrow=ln('<path d="M5 12h14M13 6l6 6-6 6"/>');
const show3=(a,b,c)=>{document.body.classList.add('three');document.body.innerHTML=`<div class="phone search">${status}${a}${tabs}</div><div class="phone feed">${status}${b}${tabs}</div><div class="phone event">${status}${c}</div>`};
