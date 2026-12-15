
import struct, sys, collections
def vlq(d,i):
    v=0
    while True:
        b=d[i]; i+=1; v=(v<<7)|(b&0x7f)
        if not b&0x80: return v,i
def parse(path):
    d=open(path,'rb').read()
    assert d[:4]==b'MThd'
    fmt,ntr,div=struct.unpack('>HHH',d[8:14]); i=14
    tracks=[]
    for t in range(ntr):
        assert d[i:i+4]==b'MTrk'; ln=struct.unpack('>I',d[i+4:i+8])[0]; i+=8; end=i+ln
        tick=0; run=0; name=''; notes=[]; on={}; meta=[]
        while i<end:
            dt,i=vlq(d,i); tick+=dt
            b=d[i]
            if b==0xff:
                typ=d[i+1]; l,j=vlq(d,i+2); data=d[j:j+l]; i=j+l
                if typ==3: name=data.decode('latin1')
                if typ==0x51: meta.append(('tempo',tick,int.from_bytes(data,'big')))
                if typ==0x58: meta.append(('ts',tick,tuple(data)))
            elif b in (0xf0,0xf7):
                l,j=vlq(d,i+1); i=j+l
            else:
                if b&0x80: run=b; i+=1
                st=run&0xf0
                if st in (0xc0,0xd0): i+=1; continue
                a,c=d[i],d[i+1]; i+=2
                if st==0x90 and c>0: on[(run&0xf,a)]=(tick,c)
                elif st==0x80 or (st==0x90 and c==0):
                    k=(run&0xf,a)
                    if k in on:
                        s,v=on.pop(k); notes.append((s,tick,a,v))
        i=end
        tracks.append((name,notes,meta))
    return div,tracks
if __name__=='__main__':
    div,tr=parse(sys.argv[1]); print('div',div)
    for n,notes,meta in tr: print(repr(n),len(notes),meta[:4])
