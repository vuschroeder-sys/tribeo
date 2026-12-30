# Worst-case text contrast for look F2. Large text (19 px bold and up) needs 3, all other text 4.5.
import re
def rgb(h): return [int(h[i:i+2],16) for i in(1,3,5)]
def lum(c):
    v=[x/255 for x in c]; v=[x/12.92 if x<=.03928 else((x+.055)/1.055)**2.4 for x in v]; return .2126*v[0]+.7152*v[1]+.0722*v[2]
def con(a,b): a,b=sorted((lum(a),lum(b)),reverse=True); return (a+.05)/(b+.05)
def mix(c,o,a): return [x*(1-a)+y*a for x,y in zip(c,o)]
rows=[]
for n,t,b in [("ink on deepest page tone","#4e1f15","#e3bd9c"),("soft text on Feed","#74412f","#f3dfc9"),("ink on date tile","#4e1f15","#dcae8a"),("white on button","#ffffff","#a5573b"),("white on picked chip","#ffffff","#7a3a2b"),("soft text in message box","#74412f","#fbf2e7")]:
    rows.append((n,con(rgb(t),rgb(b))))
s=open('drawings.js').read()
for k,f,ink in re.findall(r"^(\w+):\{o:.*?f:'(#\w+)'.*?ink:'(#\w+)'",s,re.M):
    if k=='culture_stage': f='#f6e6d2'
    # shading at the label is at most half its end value; grain at most about 8 % darker
    c=[mix(rgb(f),[255]*3,.08),mix(mix(rgb(f),[58,20,11],.1),[64,26,13],.08)]
    rows.append((k,min(con(rgb(ink),x) for x in c)))
# A pure white photo under the tint and the gradient: number at 48 %, weekday at 80 % of the tile height
for n,a in(("number on white photo",.5),("weekday on white photo",.68)): rows.append((n,con([255]*3,mix(mix([255]*3,[150,84,50],.16),[58,20,11],a))))
for n,c in rows: print(f"{c:5.2f}  {n}")
