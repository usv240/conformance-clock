import json, subprocess, time, sys
repo, a11y, bug, y0, y1, outf = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), sys.argv[6]
def cnt(q):
    for k in range(5):
        p = subprocess.run(['gh','api','-X','GET','search/issues','-f',f'q={q}','-f','per_page=1'],capture_output=True,text=True,encoding='utf-8')
        if p.returncode==0:
            time.sleep(2.2); return json.loads(p.stdout)['total_count']
        time.sleep(30*(k+1))
    raise RuntimeError(q)
L=lambda x: f'label:"{x}"'
rows=[]
for y in range(y0,y1+1):
    b=f'repo:{repo} is:issue {L(bug)} created:{y}-01-01..{y}-12-31'
    r=dict(year=y)
    r['a_tot']=cnt(f'{b} {L(a11y)}'); r['a_open']=cnt(f'{b} {L(a11y)} is:open')
    r['a_np']=cnt(f'{b} {L(a11y)} reason:"not planned"')
    r['o_tot']=cnt(f'{b} -{L(a11y)}'); r['o_open']=cnt(f'{b} -{L(a11y)} is:open')
    r['o_np']=cnt(f'{b} -{L(a11y)} reason:"not planned"')
    rows.append(r); print(r, flush=True)
json.dump(rows,open(outf,'w'))
