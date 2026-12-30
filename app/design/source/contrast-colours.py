# Text contrast of looks F3 to F5, worst case. Normal text needs 4.5, large text (19 px bold and up) 3.
import json,subprocess
js=open('palettes.js').read()+';console.log(JSON.stringify(THEMES))'
T=json.loads(subprocess.run(['node','-e',js],capture_output=True,text=True,check=True).stdout)
rgb=lambda h:[int(h[i:i+2],16) for i in(1,3,5)]
def lum(c):
    v=[x/255 for x in c]; v=[x/12.92 if x<=.03928 else((x+.055)/1.055)**2.4 for x in v]; return .2126*v[0]+.7152*v[1]+.0722*v[2]
def con(a,b): a,b=sorted((lum(a),lum(b)),reverse=True); return (a+.05)/(b+.05)
mix=lambda c,o,a:[x*(1-a)+y*a for x,y in zip(c,o)]
W=[255]*3
for t,v in T.items():
    c={k:rgb(x) for k,x in v['css'].items() if isinstance(x,str)}
    r={'title on cream':con(c['ink'],c['c3']),'body on cream':con(c['body'],c['c3']),'soft on cream':con(c['soft'],c['c3']),'day in range':con(c['ink'],c['range']),'white on button':con(W,c['btn']),
       **({'Event page: text on orange':con(c['eventInk'],c['o1']),'Event page: text on sheet':con(c['eventInk'],c['s2']),'Event page: button':con(c['btn'],W)} if 'eventInk' in c else {'Event page: white on orange':con(W,c['o1']),'Event page: white on sheet':con(W,c['s1']),'Event page: picked chip':con(c['s2'],W)})}
    for k,p in v['pal'].items():
        f=rgb(p['map'].get('#f6e6d2',p['f']))
        r[k]=min(con(rgb(p['ink']),x) for x in(mix(f,W,.08),mix(mix(f,[58,20,11],.1),[64,26,13],.08)))
    lab=[f"{x:5.2f} {n}{'   <-- low' if x<4.5 else ''}" for n,x in r.items()]; print('##',t); print('\n'.join(lab))
