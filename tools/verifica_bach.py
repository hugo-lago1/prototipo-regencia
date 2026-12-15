
import re, json, xml.etree.ElementTree as ET
STEP={'c':0,'d':2,'e':4,'f':5,'g':7,'a':9,'b':11}
def kern_pitch(tok):
    m=re.search(r'([a-gA-G]+)([-#n]*)',tok)
    letters=m.group(1); acc=m.group(2)
    l=letters[0]; n=len(letters)
    if l.islower(): octv=3+n   # c=C4 ->'c' n=1 -> 4
    else: octv=4-n             # C=C3 -> n=1 -> 3
    s=STEP[l.lower()]+acc.count('#')-acc.count('-')
    return 12*(octv+1)+s
def kern_dur(tok):
    m=re.match(r'[\[_]*(\d+)(\.*)',tok)
    d=4.0/int(m.group(1)); 
    if m.group(2): d*=1.5
    return d
lines=open('/workspace/regencia-src/chor074.krn').read().split('\n')
spines=[[],[],[],[]]  # bass tenor alto sop
fer=[[],[],[],[]]
sec_split=None
body=False
for ln in lines:
    if ln.startswith('=') and not body: pass
    if ln.startswith('*') or ln.startswith('!'): continue
    toks=ln.split('\t')
    if len(toks)!=4: continue
    if toks[0].startswith('=:|!'): sec_split=[len(s) for s in spines]; continue
    if toks[0].startswith('='): continue
    for i,t in enumerate(toks):
        if t=='.': continue
        spines[i].append((kern_pitch(t),kern_dur(t))); fer[i].append(';' in t)
kern={'B':spines[0],'T':spines[1],'A':spines[2],'S':spines[3]}
kfer={'B':fer[0],'T':fer[1],'A':fer[2],'S':fer[3]}
# mxl
r=ET.parse('/workspace/regencia-src/b54/bwv244.54.xml').getroot()
names=['S','A','T','B']
mx={}; mfer={}
for nm,part in zip(names,r.findall('part')):
    seq=[];fs=[]
    for m in part.findall('measure'):
        for n in m.findall('note'):
            p=n.find('pitch'); 
            midi=12*(int(p.find('octave').text)+1)+STEP[p.find('step').text.lower()]+int(float(p.findtext('alter') or 0))
            d=int(n.find('duration').text)/4  # divisions=? check
            seq.append((midi,d)); fs.append(n.find('.//fermata') is not None)
    mx[nm]=seq; mfer[nm]=fs
# divisions
div=int(r.find('part').find('measure').find('attributes').find('divisions').text)
print('divisions',div)
for nm in names:
    seq=[(a,b*4/div) for a,b in mx[nm]]
    mx[nm]=seq
ok=True
for nm in names:
    k=kern[nm]; x=mx[nm]
    print(nm,len(k),len(x), k==x or [ (i,a,b) for i,(a,b) in enumerate(zip(k,x)) if a!=b][:5], kfer[nm]==mfer[nm])
json.dump({'sections':{}},open('/dev/null','w'))
for nm in names:
    print(nm, sum(d for _,d in kern[nm]), [ (i) for i,f in enumerate(kfer[nm]) if f])
print('split',sec_split)
