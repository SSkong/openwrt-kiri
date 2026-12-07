import * as api from 'kiri_api';
const cfg = api.load_cfg();

function show(name, v) { print(name + ' => ' + sprintf('%.40J', v) + '\n'); }

show('action-remove', api.action(cfg, { id: 'abc123def456', op: 'remove', force: '1', volumes: '1' }));
show('action-stop', api.action(cfg, { id: 'abc123def456', op: 'stop', timeout: '5', force: '', volumes: '' }));
show('img-remove', api.image_remove(cfg, { id: 'sha256:deadbeef', force: '1' }));
show('net-remove', api.network_remove(cfg, { id: 'net0' }));
show('vol-remove', api.volume_remove(cfg, { name: 'appdata', force: '0' }));
show('action-bad', api.action(cfg, { id: 'x', op: 'exploit', force: '', volumes: '' }));
show('id-bad', api.action(cfg, { id: 'abc; rm -rf /', op: 'start', force: '', volumes: '' }));
show('prune-unknown', api.prune(cfg, { what: 'everything' }));
