
import json, re, sys
sys.path.insert(0,'/workspace/regencia-src')
import xml.etree.ElementTree as ET
import midi

# ---------------- Bach ----------------
r=ET.parse('/workspace/regencia-src/b54/bwv244.54.xml').getroot()
div=int(r.find('part').find('measure').find('attributes').find('divisions').text)
names=['S','A','T','B']
bach={}
for nm,part in zip(names,r.findall('part')):
    t=0.0; notes=[]
    for m in part.findall('measure'):
        for n in m.findall('note'):
            p=n.find('pitch')
            alt=int(float(p.findtext('alter') or 0))
            pn=p.find('step').text+{1:'#',-1:'b',0:''}[alt]+p.find('octave').text
            d=int(n.find('duration').text)/div
            f=n.find('.//fermata') is not None
            notes.append([pn,t,d,1 if f else 0]); t+=d
    bach[nm]=notes
# durations in mxl: divisions=10080 per quarter; duration/div = quarters
A=lambda ns:[n for n in ns if n[1]<16-1e-9]
B_=lambda ns:[n for n in ns if n[1]>=16-1e-9]
full={}
for nm in names:
    ns=bach[nm]
    a=[[p,round(s,4),round(d,4),f] for p,s,d,f in A(ns)]
    b=[[p,round(s,4),round(d,4),f] for p,s,d,f in B_(ns)]
    out=[]
    out+=a
    out+=[[p,round(s+16,4),d,f] for p,s,d,f in a]
    out+=[[p,round(s+16,4),d,f] for p,s,d,f in b]   # B starts at 16 in mxl -> 32
    full[nm]=out
for nm in names:
    tot=sum(n[2] for n in full[nm]); print(nm,len(full[nm]),tot, full[nm][-1][1]+full[nm][-1][2])
fer={}
for nm in names:
    fer[nm]=[(n[1],n[1]+n[2]) for n in full[nm] if n[3]]
print(fer['S'])
for nm in names: assert fer[nm]==fer['S'], nm
ferm=[{'at':a,'end':b} for a,b in fer['S']]
# check no gaps/overlap
for nm in names:
    t=0
    for p,s,d,f in full[nm]:
        assert abs(s-t)<1e-6,(nm,s,t); t+=d
json.dump({'parts':full,'fermatas':ferm},open('/workspace/regencia-src/bach.json','w'))

# ---------------- Beethoven ----------------
PC={0:'C',2:'D',3:'Eb',4:'E',5:'F',6:'F#',7:'G',8:'Ab',9:'A',10:'Bb',11:'B'}
def spell(p):
    n=PC[p%12]; o=p//12-1
    return n[0]+n[1:]+str(o)
div2,tr=midi.parse('/workspace/regencia-src/b5full.mid')
tracks={'fl':1,'ob':2,'cl':3,'fg':4,'hn':5,'tr':6,'timp':7,'vn1':8,'vn2':9,'va':10,'vc':11,'cb':12}
def q(x):  # quantize to 1/4 beat
    return round(x*4)/4
beet={k:[] for k in tracks}
# bars 6-21 from MIDI (q = (tick-3072)/256 + 10)
for k,i in tracks.items():
    for s,e,p,v in sorted(tr[i][1]):
        if s<3072 or s>=11500: continue
        d=(e-s)/256
        if d<0.2: continue   # sequencer artifacts
        st=(s-3072)/256+10
        st=q(st+0.02); dd=max(0.25,q(d+0.1))
        beet[k].append([spell(p),st,dd,0])
# bars 1-5 (motif) written out from the score
motif=lambda g,e,f,dn: [[g,0.5,0.5],[g,1.0,0.5],[g,1.5,0.5],[e,2.0,2.0],[f,4.5,0.5],[f,5.0,0.5],[f,5.5,0.5],[dn,6.0,4.0]]
opening={'cl':('G4','Eb4','F4','D4'),'vn1':('G4','Eb4','F4','D4'),'vn2':('G4','Eb4','F4','D4'),
         'va':('G3','Eb3','F3','D3'),'vc':('G2','Eb2','F2','D2'),'cb':('G2','Eb2','F2','D2')}
for k,(g,e,f,dn) in opening.items():
    beet[k]=[[a,b,c,0] for a,b,c in motif(g,e,f,dn)]+beet[k]
# fix: Vn II bar 18 missing 4th eighth (G4 at 35.5) -- confirmed in the printed score
beet['vn2'].append(['G4',35.5,0.5,0])
# bar 21: strings/winds chord = quarter notes, Vn I G5 half (hold under fermata)
for k in beet:
    beet[k].sort(key=lambda n:(n[1],n[0]))
# clean-ups: single-line parts. keep chords as is (same start).
# tidy: Vn1 bar 21 extras (B4 at 39.9 -> 40) handled by quantization
ferm_b=[{'at':2,'end':4},{'at':8,'end':10},{'at':40,'end':42}]
for k in beet:
    print(k,len(beet[k]), beet[k][:3], '...', [n for n in beet[k] if n[1]>=34][:12] if k in('vn1','vn2','va') else '')
json.dump({'parts':beet,'fermatas':ferm_b},open('/workspace/regencia-src/beet.json','w'))
