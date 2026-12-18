import json, subprocess, sys
it = json.load(open(sys.argv[1], encoding='utf-8'))['items']
out = []
for i in it:
    n = i['number']
    p = subprocess.run(['gh','api','--paginate',f'repos/microsoft/vscode/issues/{n}/events?per_page=100'],capture_output=True,text=True,encoding='utf-8')
    try:
        ev = json.loads(p.stdout.replace('][', ','))
    except Exception as e:
        print('fail', n, p.stderr[:100], file=sys.stderr); continue
    lab = [e['created_at'] for e in ev if e.get('event')=='labeled' and e.get('label',{}).get('name')=='accessibility-sla']
    unl = [e['created_at'] for e in ev if e.get('event')=='unlabeled' and e.get('label',{}).get('name')=='accessibility-sla']
    out.append(dict(n=n, created=i['created_at'], closed=i['closed_at'], state=i['state'], reason=i.get('state_reason'),
                    labels=[l['name'] for l in i['labels']], sla_on=min(lab) if lab else None, sla_off=unl))
json.dump(out, open(sys.argv[2],'w'), indent=0)
print(len(out))
