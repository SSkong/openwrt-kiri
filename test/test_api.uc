import { request, demux } from 'kiri_http';
import * as api from 'kiri_api';

const cfg = api.load_cfg();
print('cfg socket: ' + cfg.socket + '\n');

function show(name, v) {
	print(name + ' => ' + sprintf('%.70J', v) + '\n');
}

show('status', api.status(cfg));
show('containers', api.containers(cfg, { all: 1 }));
show('container', api.container(cfg, { id: 'abc123def456' }));
show('logs', api.logs(cfg, { id: 'abc123def456', tail: '10' }));
show('stats', api.stats(cfg, { id: 'abc123def456' }));
show('images', api.images(cfg));
show('networks', api.networks(cfg));
show('volumes', api.volumes(cfg));
show('df', api.df(cfg));
show('pull', api.image_pull(cfg, { image: 'alpine', tag: '3.20' }));
show('create', api.create(cfg, { spec: { image: 'nginx:alpine', name: 'web', ports: ['192.168.1.1:8080:80'], env: [{k:'A',v:'b'}], volumes: ['appdata:/usr/share/nginx/html'], memory: '256m', cpus: '0.5', pids: '128', restart: 'unless-stopped' }, start: '1' }));
show('action-remove', api.action(cfg, { id: 'abc123def456', op: 'remove', force: '0', volumes: '0' }));
show('net-create', api.network_create(cfg, { name: 'appnet', subnet: '172.20.0.0/24', gateway: '172.20.0.1' }));
show('net-create-bad', api.network_create(cfg, { name: 'x', subnet: '999.1.1.1/99' }));
show('vol-create', api.volume_create(cfg, { name: 'newvol' }));
show('img-remove', api.image_remove(cfg, { id: 'sha256:deadbeef', force: '1' }));
show('create-bad-ports', api.create(cfg, { spec: { image: 'x', ports: ['99999:1'] }, start: '0' }));
show('create-bad-env', api.create(cfg, { spec: { image: 'x', env: [{'B AD':'v'}] }, start: '0' }));
