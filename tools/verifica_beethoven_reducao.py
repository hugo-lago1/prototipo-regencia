
import json, xml.etree.ElementTree as ET
STEP={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
r=ET.parse('/workspace/regencia-src/b5/score.xml').getroot()
div=None
red=[] # (start,dur,pc)
mstart=0.0
part=r.find('part')
for m in part.findall('measure'):
    n=int(m.get('number'))
    if n>21: break
    a=m.find('attributes')
    if a is not None and a.find('divisions') is not None: div=int(a.find('divisions').text)
    t=0.0; last_start=0.0
    for e in m:
        if e.tag=='note':
            d=int(e.find('duration').text)/div
            if e.find('chord') is not None: st=last_start
            else: st=t; t+=d; last_start=st
            if e.find('rest') is None:
                p=e.find('pitch'); pc=(STEP[p.find('step').text]+int(float(p.findtext('alter') or 0)))%12
                red.append((mstart+st, d, pc))
        elif e.tag=='backup': t-=int(e.find('duration').text)/div
        elif e.tag=='forward': t+=int(e.find('duration').text)/div
    mstart+=2.0
ours=json.load(open('/workspace/regencia-src/beet.json'))['parts']
# apply same fixes as scores: vn1 bar21
PC={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def pcof(name):
    s=name[0]; acc=0
    if name[1]=='#': acc=1
    elif name[1]=='b': acc=-1
    return (PC[s]+acc)%12
mine=[]
for k,v in ours.items():
    for name,st,d,f in v: mine.append((st,d,pcof(name),k))
def sounding(notes,t):
    return {n[2] for n in notes if n[0]<=t+1e-6 and t<n[0]+n[1]-1e-6}
bad=0
for i in range(0,84):
    t=i*0.5+0.01
    a=sounding(red,t); b=sounding(mine,t)
    # ignore fermata extension: compare only pcs
    if a!=b:
        bad+=1
        print('t=%.1f bar %d: reduction %s ours %s'%(i*0.5, int(i*0.5//2)+1, sorted(a), sorted(b)))
print('mismatching half-beat slots:',bad,'of 84')
