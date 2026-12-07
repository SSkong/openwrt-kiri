// test_bind.uc —— port binding scope (lan/loopback/all + explicit ip).
//
// The LAN address comes from network.lan; the test bypass is
// set_lan_ip_for_test(), exported only for tests.  Every case prints a
// {ok, ip/error} object so the expectation checker can verify it; HostIp is
// extracted from the generated PortBindings.
import * as api from 'kiri_api';

const cfg = api.load_cfg();

function result(b) {
	if (b.error) return { ok: false, error: b.error };
	let ip = '';
	let pb = (b.body.HostConfig || {}).PortBindings || {};
	for (let k in pb) { ip = pb[k][0].HostIp || ''; break; }
	return { ok: true, ip: ip };
}

function expect(name, b) { print(name + ' => ' + sprintf('%.70J', result(b)) + '\n'); }

// Pin the LAN address so expectations are deterministic.
api.set_lan_ip_for_test('192.168.1.1');
print('lan-ip-valid => ' + sprintf('%.70J', { ok: api.lan_ipaddr() == '192.168.1.1', ip: api.lan_ipaddr() }) + '\n');

// 1. lan mode, no explicit ip -> binds to the LAN address only.
expect('bind-lan', api.build_create({ image: 'nginx:alpine', ports: ['8080:80'], bind_mode: 'lan' }));

// 2. loopback mode -> 127.0.0.1.
expect('bind-loopback', api.build_create({ image: 'nginx:alpine', ports: ['8080:80'], bind_mode: 'loopback' }));

// 3. all mode -> empty HostIp (every address).
expect('bind-all', api.build_create({ image: 'nginx:alpine', ports: ['8080:80'], bind_mode: 'all' }));

// 4. explicit per-port ip wins over bind_mode.
expect('bind-explicit-ip', api.build_create({ image: 'nginx:alpine', ports: ['10.0.0.9:8080:80'], bind_mode: 'lan' }));

// 5. lan mode with no readable LAN address and no explicit ip -> refused,
//    never silently falls back to binding every address.
api.set_lan_ip_for_test('');
expect('bind-lan-missing', api.build_create({ image: 'nginx:alpine', ports: ['8080:80'], bind_mode: 'lan' }));

// 6. all-explicit ports must not depend on network.lan at all.
api.set_lan_ip_for_test('');
expect('bind-all-still-ok-without-lan', api.build_create({ image: 'nginx:alpine', ports: ['10.0.0.9:8080:80'], bind_mode: 'lan' }));

// 7. unknown mode is a validation error.
expect('bind-bad-mode', api.build_create({ image: 'nginx:alpine', ports: ['8080:80'], bind_mode: 'wan' }));
