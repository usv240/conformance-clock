import json, urllib.request, urllib.parse, time, random, statistics
from datetime import datetime
U="https://gitlab.com/api/v4/projects/278964/issues?"
H={"User-Agent":"research-script/0.1"}
def get(p):
    for k in range(4):
        try:
            r=urllib.request.urlopen(urllib.request.Request(U+urllib.parse.urlencode(p),headers=H),timeout=120)
            d=json.load(r); tot=r.headers.get('X-Total'); time.sleep(1); return d,tot
        except Exception as e: print('retry',e); time.sleep(5*(k+1))
    return [],None
ts=lambda s: datetime.strptime(s[:19],"%Y-%m-%dT%H:%M:%S")
A=[]
for y in (2020,2021,2022,2023,2024):
    pg=1
    while True:
        d,_=get(dict(labels="accessibility,type::bug",created_after=f"{y}-01-01",created_before=f"{y+1}-01-01",per_page=100,page=pg,scope="all",state="all"))
        A+=d
        if len(d)<100: break
        pg+=1
R=[]
random.seed(7)
for y in (2020,2021,2022,2023,2024):
    pages=random.sample(range(1,45),4)
    for pg in pages:
        d,_=get(dict(labels="type::bug",not_labels="accessibility",created_after=f"{y}-01-01",created_before=f"{y+1}-01-01",per_page=100,page=pg,scope="all",state="all",order_by="created_at"))
        R+=d
def summ(X,name):
    cl=[(ts(i['closed_at'])-ts(i['created_at'])).days for i in X if i['closed_at']]
    sev={}
    for i in X:
        s=[l for l in i['labels'] if l.startswith('severity::')]; sev[s[0] if s else 'none']=sev.get(s[0] if s else 'none',0)+1
    slo=sum(1 for i in X if any(l.startswith('SLO::') or l=='missed-SLO' for l in i['labels']))
    print(name,'n',len(X),'open',sum(i['state']=='opened' for i in X),'median days to close',statistics.median(cl) if cl else None,
          'closed<=90d',round(sum(c<=90 for c in cl)/max(1,len(cl)),3),'>365',round(sum(c>365 for c in cl)/max(1,len(cl)),3),'sev',sev,'SLO-labelled',slo)
summ(A,'a11y'); summ(R,'other sample')
json.dump(dict(A=[{k:i[k] for k in ('iid','created_at','closed_at','state','labels','title')} for i in A]),open('gl_a11y.json','w'))
