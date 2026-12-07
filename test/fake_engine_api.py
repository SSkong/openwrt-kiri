import json, os, socketserver, sys, urllib.parse
SOCK=sys.argv[1]
class H(socketserver.BaseRequestHandler):
    def setup(self):
        self.rfile=self.request.makefile('rb'); self.wfile=self.request.makefile('wb',0)
    def finish(self):
        try: self.wfile.flush()
        except Exception: pass
        self.rfile.close(); self.wfile.close()
    def send_response(self,code):
        self.wfile.write(('HTTP/1.1 %d X\r\n'%code).encode())
    def send_header(self,k,v):
        self.wfile.write(('%s: %s\r\n'%(k,v)).encode())
    def end_headers(self):
        self.wfile.write(b'\r\n')
    def handle(self):
        line=self.rfile.readline().decode('latin1').strip()
        if not line: return
        method,path,_=line.split(' ',2)
        headers={}
        while True:
            l=self.rfile.readline().decode('latin1')
            if l in ('\r\n','\n',''): break
            k,v=l.split(':',1); headers[k.lower().strip()]=v.strip()
        n=int(headers.get('content-length','0') or 0)
        body=self.rfile.read(n) if n else b''
        u=urllib.parse.urlparse(path); p=u.path; q=urllib.parse.parse_qs(u.query)
        if p.endswith('/_ping'):
            self.text('OK')
        elif p.endswith('/version'):
            self.json({'Version':'27.5.1','ApiVersion':'1.47','Os':'linux','KernelVersion':'6.12.71'})
        elif p.endswith('/info'):
            self.json({'NCPU':4,'MemTotal':4294967296,'KernelVersion':'6.12.71','Driver':'overlayfs','DockerRootDir':'/mnt/kiri','Warnings':[]})
        elif p.endswith('/containers/json'):
            self.json([{'Id':'abc123def456','Names':['/web'],'Image':'nginx:alpine','State':'running','Status':'Up 1 hour','Ports':[{'PrivatePort':80,'PublicPort':8080,'Type':'tcp'}],'Created':1700000000}])
        elif p.endswith('/containers/abc123def456/json'):
            self.json({'Id':'abc123def456','Name':'/web','Created':'2026-01-01T00:00:00Z','Config':{'Image':'nginx:alpine','Env':['A=B'],'Cmd':['nginx']},'HostConfig':{'RestartPolicy':{'Name':'unless-stopped'},'PortBindings':{'80/tcp':[{'HostIp':'192.168.1.1','HostPort':'8080'}]}},'State':{'Status':'running','Running':True},'Mounts':[],'NetworkSettings':{}})
        elif p.endswith('/logs'):
            payload=b'\x01\x00\x00\x00\x00\x00\x00\x06hello\n'
            self.raw(payload)
        elif p.endswith('/stats'):
            self.json({'cpu_stats':{'cpu_usage':{'total_usage':200},'system_cpu_usage':2000,'online_cpus':4},'precpu_stats':{'cpu_usage':{'total_usage':100},'system_cpu_usage':1000},'memory_stats':{'usage':1048576,'limit':10485760},'networks':{'eth0':{'rx_bytes':100,'tx_bytes':200}},'pids_stats':{'current':3}})
        elif p.endswith('/images/json'):
            self.json([{'Id':'sha256:deadbeef','RepoTags':['nginx:alpine'],'Size':12345678,'Created':1700000000,'Containers':1}])
        elif p.endswith('/images/create'):
            self.chunked([b'{"status":"Pulling from library/alpine"}\n',b'{"status":"Download complete"}\n'])
        elif p.endswith('/networks'):
            self.json([{'Name':'kiri0','Id':'net0','Driver':'bridge','IPAM':{'Config':[{'Subnet':'172.17.0.0/16','Gateway':'172.17.0.1'}]},'Containers':{}}])
        elif p.endswith('/volumes'):
            self.json({'Volumes':[{'Name':'appdata','Driver':'local','Mountpoint':'/mnt/kiri/volumes/appdata/_data','UsageData':{'RefCount':0,'Size':4096}}],'Warnings':[]})
        elif p.endswith('/system/df'):
            self.json({'LayersSize':1000000,'Images':[{'Size':12345678}],'Volumes':[{'UsageData':{'Size':4096}}]})
        elif p.endswith('/containers/create'):
            self.json({'Id':'newcontainer123','Warnings':[]},201)
        elif p.endswith('/containers/newcontainer123/start'):
            self.empty(204)
        elif p.endswith('/networks/create'):
            self.json({'Id':'netnew'},201)
        elif p.endswith('/volumes/create'):
            self.json({'Name':'v'},201)
        elif method=='DELETE' and '/containers/' in p:
            self.empty(204)
        elif method=='POST' and p.endswith('/stop'):
            self.empty(204)
        elif method=='POST' and (p.endswith('/start') or p.endswith('/restart') or p.endswith('/pause') or p.endswith('/unpause')):
            self.empty(204)
        elif method=='DELETE' and '/images/' in p:
            self.json([{'Deleted':'sha256:deadbeef'}])
        elif method=='DELETE' and '/networks/' in p:
            self.empty(204)
        elif method=='DELETE' and '/volumes/' in p:
            self.empty(204)
        else:
            self.json({'message':'not found: '+p},404)
    def text(self,s,code=200):
        b=s.encode(); self.send_response(code); self.send_header('Content-Type','text/plain'); self.send_header('Content-Length',str(len(b))); self.send_header('Connection','close'); self.end_headers(); self.wfile.write(b)
    def json(self,o,code=200):
        b=json.dumps(o).encode(); self.send_response(code); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(b))); self.send_header('Connection','close'); self.end_headers(); self.wfile.write(b)
    def raw(self,b,code=200):
        self.send_response(code); self.send_header('Content-Type','application/vnd.docker.raw-stream'); self.send_header('Content-Length',str(len(b))); self.send_header('Connection','close'); self.end_headers(); self.wfile.write(b)
    def empty(self,code=204):
        self.send_response(code); self.send_header('Content-Length','0'); self.send_header('Connection','close'); self.end_headers()
    def chunked(self,chunks):
        self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Transfer-Encoding','chunked'); self.send_header('Connection','close'); self.end_headers()
        for c in chunks:
            self.wfile.write(('%x\r\n'%len(c)).encode()+c+b'\r\n')
        self.wfile.write(b'0\r\n\r\n')
class S(socketserver.ThreadingUnixStreamServer):
    daemon_threads=True
    allow_reuse_address=True
if os.path.exists(SOCK): os.unlink(SOCK)
S(SOCK,H).serve_forever()
