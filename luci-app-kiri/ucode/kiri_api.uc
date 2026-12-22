// Kiri Engine API facade for rpcd.
//
// Keeps validation and Docker JSON shaping out of the JS frontend.  Every
// method returns { ok: true, data: ... } or { ok: false, error: "..." } so
// LuCI can render one error path.  No shell is used for container actions.

'use strict';

import { cursor } from 'uci';
import { readfile, writefile, mkdir, stat, popen, lsdir } from 'fs';
import { request, demux } from 'luci.kiri_http';

const DEFAULT_SOCKET = '/var/run/kiri/docker.sock';
const DEFAULT_ROOT = '/opt/kiri';

function str(v) { return (type(v) == 'string') ? trim(v) : ''; }
function ok(data) { return { ok: true, data: data }; }
function err(msg) { return { ok: false, error: '' + msg }; }

// The router's LAN address, for the default "LAN only" port binding mode.
// UCI stores CIDR ("192.168.20.1/24") — strip the prefix length.  Cached
// after the first lookup; a missing/empty value is reported so the
// frontend can warn (never silently binds everywhere).
let lan_ip_cache = null;

function lan_ipaddr() {
	if (lan_ip_cache != null) return lan_ip_cache;
	let ip = '';
	let ctx = cursor();
	ctx.load('network');
	let addrs = ctx.get('network', 'lan', 'ipaddr');
	ctx.unload();
	if (type(addrs) == 'array' && length(addrs)) ip = str(addrs[0]);
	else if (type(addrs) == 'string') ip = str(addrs);
	let slash = index(ip, '/');
	if (slash != -1) ip = substr(ip, 0, slash);
	if (!match(ip, /^[0-9]{1,3}(\.[0-9]{1,3}){3}$/)) ip = '';
	lan_ip_cache = ip;
	return ip;
}

// Test hook: override the LAN address so binding logic can be exercised.
function set_lan_ip_for_test(ip) { lan_ip_cache = ip; }

function load_cfg() {
	let ctx = cursor();
	ctx.load('kiri');
	let cfg = {
		socket: str(ctx.get('kiri', 'main', 'socket')) || DEFAULT_SOCKET,
		data_root: str(ctx.get('kiri', 'main', 'data_root')) || DEFAULT_ROOT,
		bridge_subnet: str(ctx.get('kiri', 'main', 'bridge_subnet')),
		http_proxy: str(ctx.get('kiri', 'main', 'http_proxy')),
		https_proxy: str(ctx.get('kiri', 'main', 'https_proxy')),
		no_proxy: str(ctx.get('kiri', 'main', 'no_proxy')),
		log_max_size: str(ctx.get('kiri', 'main', 'log_max_size')) || '10m',
		log_max_file: str(ctx.get('kiri', 'main', 'log_max_file')) || '3',
		default_memory: str(ctx.get('kiri', 'main', 'default_memory')),
		default_cpus: str(ctx.get('kiri', 'main', 'default_cpus')),
		default_pids: str(ctx.get('kiri', 'main', 'default_pids')),
		allow_privileged: str(ctx.get('kiri', 'main', 'allow_privileged')) || '0',
		enabled: str(ctx.get('kiri', 'main', 'enabled')) || '0'
	};
	ctx.unload();
	// Test hook: the rpcd backend never needs this, but it lets the ucode
	// module be exercised against a fake Engine API socket on a build host.
	let test_socket = getenv('KIRI_TEST_SOCKET');
	if (test_socket && test_socket != '') cfg.socket = test_socket;
	return cfg;
}

function api(cfg, method, path, opts) {
	opts = opts || {};
	let r = request({
		method: method,
		path: path,
		query: opts.query,
		body: opts.body,
		socket: cfg.socket
	});
	if (r.code == 0)
		return { code: 0, error: r.error || 'engine unavailable', body: null, raw_body: '' };
	return r;
}

function api_or_err(cfg, method, path, opts) {
	let r = api(cfg, method, path, opts);
	if (r.code == 0) return { error: r.error || 'engine unavailable' };
	if (r.code >= 400)
		return { error: (r.body && r.body.message) ? r.body.message : ('HTTP ' + r.code), code: r.code };
	return r;
}

function valid_id(v) {
	v = str(v);
	if (!v || length(v) > 256) return '';
	if (!match(v, /^[A-Za-z0-9][A-Za-z0-9_.:@\/-]*$/)) return '';
	return v;
}

function valid_name(v) {
	v = str(v);
	if (!v || length(v) > 128) return '';
	if (!match(v, /^[A-Za-z0-9][A-Za-z0-9_.-]*$/)) return '';
	return v;
}

function valid_image(v) {
	v = str(v);
	if (!v || length(v) > 255) return '';
	// registry:port/repo:tag@sha256:digest, all in one permissive token.
	if (!match(v, /^[A-Za-z0-9][A-Za-z0-9_.:@\/-]*$/)) return '';
	return v;
}

function valid_path(v) {
	v = str(v);
	if (!v || length(v) > 2048 || substr(v, 0, 1) != '/') return '';
	if (index(v, '/../') != -1 || substr(v, length(v) - 3) == '/..') return '';
	if (!match(v, /^\/[A-Za-z0-9_.\/@+-]*$/)) return '';
	return v;
}

function valid_subnet(v) {
	v = str(v);
	if (!match(v, /^[0-9]{1,3}(\.[0-9]{1,3}){3}\/[0-9]{1,2}$/)) return '';
	let p = split(v, '/');
	let pfx = int(p[1]);
	if (pfx < 8 || pfx > 30) return '';
	let o = split(p[0], '.');
	for (let i = 0; i < 4; i++) {
		let n = int(o[i]);
		if (n < 0 || n > 255) return '';
	}
	return v;
}

function parse_memory(v) {
	v = str(v);
	if (v === '') return 0;
	let m = match(v, /^([0-9]+)([bkmg]?)$/);
	if (!m) return -1;
	let n = int(m[1]);
	let u = lc(m[2]);
	if (u == 'k') n *= 1024;
	else if (u == 'm') n *= 1048576;
	else if (u == 'g') n *= 1073741824;
	return n;
}

function parse_cpus(v) {
	v = str(v);
	if (v === '') return 0;
	if (!match(v, /^[0-9]+(\.[0-9]{1,9})?$/)) return -1;
	let p = split(v, '.');
	let whole = int(p[0]);
	let frac = 0;
	if (length(p) > 1) {
		let f = p[1];
		while (length(f) < 9) f += '0';
		frac = int(f);
	}
	return whole * 1000000000 + frac;
}

function parse_env(list) {
	let out = [];
	if (type(list) != 'array') return out;
	for (let i = 0; i < length(list); i++) {
		let e = list[i];
		let k, v;
		if (type(e) == 'object') { k = str(e.k); v = (e.v == null) ? '' : '' + e.v; }
		else { e = str(e); let p = index(e, '='); if (p <= 0) return null; k = substr(e, 0, p); v = substr(e, p + 1); }
		if (!match(k, /^[A-Za-z_][A-Za-z0-9_]*$/)) return null;
		if (length(v) > 4096 || index(v, '\n') != -1 || index(v, '\r') != -1) return null;
		push(out, k + '=' + v);
	}
	return out;
}

function parse_ports(list) {
	let exposed = {}, bindings = [];
	if (type(list) != 'array') return { exposed: exposed, bindings: bindings };
	for (let i = 0; i < length(list); i++) {
		let p = str(list[i]);
		if (p === '') continue;
		let proto = 'tcp';
		let slash = rindex(p, '/');
		if (slash != -1) { proto = lc(substr(p, slash + 1)); p = substr(p, 0, slash); }
		if (proto != 'tcp' && proto != 'udp') return null;

		let parts = split(p, ':');
		if (length(parts) < 1 || length(parts) > 3) return null;
		let cont = parts[length(parts) - 1];
		let host = (length(parts) >= 2) ? parts[length(parts) - 2] : '';
		let ip = (length(parts) == 3) ? parts[0] : '';

		let cn = int(cont), hn = host === '' ? 0 : int(host);
		if (cn < 1 || cn > 65535) return null;
		if (host !== '' && (hn < 1 || hn > 65535)) return null;
		if (ip !== '' && !match(ip, /^[0-9a-fA-F:.]+$/)) return null;

		let key = cont + '/' + proto;
		exposed[key] = {};
		if (host !== '')
			push(bindings, { key: key, ip: ip, port: host });
	}
	return { exposed: exposed, bindings: bindings };
}

function parse_binds(list) {
	let out = [];
	if (type(list) != 'array') return out;
	for (let i = 0; i < length(list); i++) {
		let b = str(list[i]);
		if (b === '') continue;
		let parts = split(b, ':');
		if (length(parts) < 2 || length(parts) > 3) return null;
		let src = parts[0], dst = parts[1], mode = (length(parts) == 3) ? parts[2] : '';
		if (mode != '' && mode != 'ro' && mode != 'rw') return null;
		if (!valid_path(dst)) return null;
		if (substr(src, 0, 1) == '/') {
			if (!valid_path(src)) return null;
		} else if (!valid_name(src)) {
			return null;
		}
		push(out, b);
	}
	return out;
}

function build_create(spec) {
	spec = spec || {};
	let image = valid_image(spec.image);
	if (!image) return { error: 'Image name is required' };

	let name = '';
	if (str(spec.name) !== '') {
		name = valid_name(spec.name);
		if (!name) return { error: 'Container name is required' };
	}

	let body = { Image: image };
	let hc = {};

	let cmdRaw = spec.cmd;
	if (type(cmdRaw) == 'array') cmdRaw = join(cmdRaw, '\n');  // array form
	if (str(cmdRaw) !== '') {
		// One command argument per line (multi-line textarea).  A single
		// line containing spaces is split on spaces for backward compat.
		let raw = str(cmdRaw);
		let cmd = [];
		if (index(raw, '\n') == -1) {
			let parts = split(raw, ' ');
			for (let i = 0; i < length(parts); i++)
				if (parts[i] !== '') push(cmd, parts[i]);
		} else {
			let lines = split(raw, '\n');
			for (let i = 0; i < length(lines); i++) {
				let t = trim(lines[i]);
				if (t !== '') push(cmd, t);
			}
		}
		if (length(cmd)) body.Cmd = cmd;
	}

	let env = parse_env(spec.env);
	if (env == null) return { error: 'Invalid environment variable format' };
	if (length(env)) body.Env = env;

	let ports = parse_ports(spec.ports);
	if (ports == null) return { error: 'Invalid port mapping format' };
	let keys = [];
	for (let k in ports.exposed) push(keys, k);
	if (length(keys)) {
		body.ExposedPorts = ports.exposed;

		// Binding scope: "lan" (default) publishes on the LAN address only,
		// "all" on every address, "loopback" on 127.0.0.1, or an explicit ip
		// given per-port as ip:host:cont.  Published ports are reachable for
		// anyone who can route to the bound address, so defaulting to the LAN
		// keeps them off the WAN by default on a router.
		let bind_mode = str(spec.bind_mode) || 'lan';
		if (bind_mode != 'lan' && bind_mode != 'all' && bind_mode != 'loopback')
			return { error: 'Invalid bind mode (lan/all/loopback)' };

		// Is any binding missing an explicit host ip?  Only those need the
		// mode default; all-explicit specs must not depend on network.lan.
		let need_default = false;
		for (let i = 0; i < length(ports.bindings); i++)
			if (ports.bindings[i].ip === '') need_default = true;

		let default_ip = '';
		if (need_default) {
			if (bind_mode == 'lan') {
				default_ip = lan_ipaddr();
				if (default_ip == '')
					return { error: 'Cannot read IP from network.lan; select "all interfaces" or specify an IP' };
			} else if (bind_mode == 'loopback') {
				default_ip = '127.0.0.1';
			}
		}

		let pb = {};
		for (let i = 0; i < length(ports.bindings); i++) {
			let b = ports.bindings[i];
			if (!pb[b.key]) pb[b.key] = [];
			let ip = (b.ip !== '') ? b.ip : default_ip;
			push(pb[b.key], { HostIp: ip, HostPort: b.port });
		}
		hc.PortBindings = pb;
	}

	let binds = parse_binds(spec.volumes);
	if (binds == null) return { error: 'Invalid mount format' };
	if (length(binds)) hc.Binds = binds;

	if (str(spec.network) !== '') {
		let net = valid_name(spec.network);
		if (!net) return { error: 'Network name is required' };
		hc.NetworkMode = net;
	}

	let restart = str(spec.restart) || 'unless-stopped';
	if (!match(restart, /^(no|always|unless-stopped|on-failure)$/))
		return { error: 'Invalid restart policy' };
	hc.RestartPolicy = { Name: restart };

	let mem = parse_memory(spec.memory);
	if (mem < 0) return { error: 'Invalid memory limit' };
	if (mem > 0) hc.Memory = mem;

	let cpus = parse_cpus(spec.cpus);
	if (cpus < 0) return { error: 'Invalid CPU limit' };
	if (cpus > 0) hc.NanoCpus = cpus;

	if (str(spec.pids) !== '') {
		let pids = int(str(spec.pids));
		if (pids < 1 || pids > 1048576) return { error: 'Invalid PIDs limit' };
		hc.PidsLimit = pids;
	}

	if (spec.privileged == true || spec.privileged == '1') hc.Privileged = true;
	if (spec.read_only == true || spec.read_only == '1') hc.ReadonlyRootfs = true;
	if (spec.auto_remove == true || spec.auto_remove == '1') hc.AutoRemove = true;

	let lsize = str(spec.log_max_size);
	let lfile = str(spec.log_max_file);
	if (lsize !== '' || lfile !== '') {
		let conf = {};
		if (lsize !== '') conf['max-size'] = lsize;
		if (lfile !== '') conf['max-file'] = lfile;
		body.HostConfig = hc;
		body.HostConfig.LogConfig = { Type: 'json-file', Config: conf };
		return { name: name, body: body };
	}

	body.HostConfig = hc;
	return { name: name, body: body };
}

function create(cfg, a) {
	a = a || {};
	let spec = a.spec;
	let start = a.start;
	let b = build_create(spec);
	if (b.error) return err(b.error);
	let q = b.name ? { name: b.name } : {};
	let r = api_or_err(cfg, 'POST', '/containers/create', { query: q, body: b.body });
	if (r.error && match(r.error, /^[Nn]o such image/i)) {
		// Image was never pulled: pull it, then retry the create once
		// (transparent to the user).  Split repo:tag on the last colon
		// after the last slash so registry hosts survive.
		let image = str(spec.image || '');
		let slash = rindex(image, '/');
		let colon = rindex(image, ':');
		let repo = image, tag = '';
		if (colon > slash) { repo = substr(image, 0, colon); tag = substr(image, colon + 1); }
		if (!tag) tag = 'latest';
		let p = api_or_err(cfg, 'POST', '/images/create', { query: { fromImage: repo, tag: tag } });
		if (p.error) return err('Image pull failed: ' + p.error);
		let r2 = api_or_err(cfg, 'POST', '/containers/create', { query: q, body: b.body });
		if (r2.error) return err(r2.error);
		r = r2;
	}
	if (r.error) return err(r.error);
	let id = (r.body || {}).Id || '';
	if (!id) return err('Engine did not return container ID');
	if (start == true || start == '1') {
		let s = api_or_err(cfg, 'POST', '/containers/' + id + '/start');
		if (s.error) return err('Container created but failed to start: ' + s.error);
	}
	return ok({ id: id, warnings: (r.body || {}).Warnings || [] });
}

function update(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid container ID');
	let body = {};
	let mem = parse_memory(a.memory);
	if (a.memory != null && str(a.memory) !== '') {
		if (mem < 0) return err('Invalid memory limit');
		if (mem > 0) body.Memory = mem;
	}
	let cpus = parse_cpus(a.cpus);
	if (a.cpus != null && str(a.cpus) !== '') {
		if (cpus < 0) return err('Invalid CPU limit');
		if (cpus > 0) body.NanoCpus = cpus;
	}
	let pids = a.pids;
	if (pids != null && str(pids) !== '') {
		pids = int(pids);
		if (pids < 1 || pids > 1048576) return err('Invalid PIDs limit');
		body.PidsLimit = pids;
	}
	let cnt = 0;
	for (let k in body) cnt++;
	if (!cnt) return err('Nothing to update');
	let r = api_or_err(cfg, 'POST', '/containers/' + id + '/update', { body: body });
	if (r.error) return err(r.error);
	return ok({ id: id });
}

function action(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	let op = str(a.op);
	let args = a;
	if (!id) return err('Invalid container ID');
	if (op != 'start' && op != 'stop' && op != 'restart' &&
	    op != 'pause' && op != 'unpause' && op != 'remove')
		return err('Unknown container operation');
	let path = '/containers/' + id + '/' + op;
	let method = 'POST';
	let query = {};
	if (op == 'remove') {
		path = '/containers/' + id;
		method = 'DELETE';
		query.force = (args.force == true || args.force == '1') ? 1 : 0;
		query.v = (args.volumes == true || args.volumes == '1') ? 1 : 0;
	} else if (op == 'stop' || op == 'restart') {
		let t = int(args.timeout) || 10;
		if (t < 0) t = 10;
		query.t = t;
	}
	let r = api_or_err(cfg, method, path, { query: query });
	if (r.error) return err(r.error);
	return ok({ id: id, op: op });
}

function container_rename(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid container ID');
	let name = valid_name(a.name);
	if (!name) return err('Invalid container name');
	let r = api_or_err(cfg, 'POST', '/containers/' + id + '/rename', { query: { name: name } });
	if (r.error) return err(r.error);
	return ok({ id: id, name: name });
}

function containers(cfg, a) {
	a = a || {};
	let r = api_or_err(cfg, 'GET', '/containers/json', { query: { all: a.all ? 1 : 0 } });
	if (r.error) return err(r.error);
	let out = [];
	let list = (type(r.body) == 'array') ? r.body : [];
	for (let i = 0; i < length(list); i++) {
		let c = list[i];
		let names = [];
		if (type(c.Names) == 'array')
			for (let j = 0; j < length(c.Names); j++) push(names, replace(c.Names[j], /^\//, ''));
		push(out, {
			id: c.Id, names: names, name: names[0] || substr(c.Id, 0, 12),
			image: c.Image, image_id: c.ImageID, command: c.Command,
			state: c.State, status: c.Status, created: c.Created,
			ports: c.Ports || [], labels: c.Labels || {}
		});
	}
	return ok(out);
}

function container(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid container ID');
	let r = api_or_err(cfg, 'GET', '/containers/' + id + '/json');
	if (r.error) return err(r.error);
	let c = r.body || {};
	let cfgj = c.Config || {}, hc = c.HostConfig || {}, st = c.State || {};
	let mounts = [];
	for (let i = 0; i < length(c.Mounts || []); i++) {
		let m = c.Mounts[i];
		push(mounts, { type: m.Type, name: m.Name, source: m.Source, destination: m.Destination, rw: m.RW });
	}
	return ok({
		id: c.Id, name: replace(c.Name || '', /^\//, ''), image: cfgj.Image,
		created: c.Created, state: st, config: cfgj, host_config: hc,
		mounts: mounts, network_settings: c.NetworkSettings || {}
	});
}

function logs(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid container ID');
	let tail = int(a.tail) || 200;
	if (tail < 1) tail = 1;
	if (tail > 2000) tail = 2000;
	let r = api_or_err(cfg, 'GET', '/containers/' + id + '/logs',
		{ query: { stdout: 1, stderr: 1, tail: tail, timestamps: 1 } });
	if (r.error) return err(r.error);
	return ok({ text: demux(r.raw_body) });
}

function stats(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid container ID');
	let r = api_or_err(cfg, 'GET', '/containers/' + id + '/stats',
		{ query: { stream: 0, 'one-shot': 1 } });
	if (r.error) return err(r.error);
	let s = r.body || {};
	let cur = s.cpu_stats || {}, pre = s.precpu_stats || {};
	let cu = (cur.cpu_usage || {}).total_usage || 0;
	let pu = (pre.cpu_usage || {}).total_usage || 0;
	let cs = cur.system_cpu_usage || 0, ps = pre.system_cpu_usage || 0;
	let ncpu = cur.online_cpus || pre.online_cpus || 1;
	let pct = 0;
	if (cs > ps && cu >= pu) pct = ((cu - pu) * 100.0) / (cs - ps) * ncpu;

	let mem = s.memory_stats || {};
	let mu = mem.usage || 0, ml = mem.limit || 0;
	let rx = 0, tx = 0;
	if (type(s.networks) == 'object') {
		for (let n in s.networks) {
			rx += s.networks[n].rx_bytes || 0;
			tx += s.networks[n].tx_bytes || 0;
		}
	}
	return ok({
		cpu_pct: (pct < 0 || pct > 100000) ? 0 : pct,
		mem_usage: mu, mem_limit: ml, mem_pct: ml ? (mu * 100.0 / ml) : 0,
		net_rx: rx, net_tx: tx, pids: (s.pids_stats || {}).current || 0
	});
}

function images(cfg) {
	let r = api_or_err(cfg, 'GET', '/images/json');
	if (r.error) return err(r.error);
	let out = [];
	let list = (type(r.body) == 'array') ? r.body : [];
	for (let i = 0; i < length(list); i++) {
		let im = list[i];
		let tags = im.RepoTags || [];
		push(out, {
			id: im.Id, tags: tags, name: tags[0] || '<none>:<none>',
			size: im.Size, created: im.Created, containers: im.Containers || 0,
			labels: im.Labels || {}
		});
	}
	return ok(out);
}

function image_pull(cfg, a) {
	a = a || {};
	let image = valid_image(a.image);
	if (!image) return err('Image name is required');
	let tag = valid_name(a.tag) || 'latest';
	let r = api_or_err(cfg, 'POST', '/images/create',
		{ query: { fromImage: image, tag: tag } });
	if (r.error) return err(r.error);
	// NDJSON progress; return the last lines so the UI can show a result.
	let lines = [];
	let all = split(r.raw_body || '', '\n');
	for (let i = 0; i < length(all); i++)
		if (trim(all[i]) !== '') push(lines, all[i]);
	let start = length(lines) > 20 ? length(lines) - 20 : 0;
	let tail = [];
	for (let i = start; i < length(lines); i++) push(tail, lines[i]);
	return ok({ log: join('\n', tail), image: image + ':' + tag });
}

function image_remove(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid image ID');
	let r = api_or_err(cfg, 'DELETE', '/images/' + id, { query: { force: a.force ? 1 : 0 } });
	if (r.error) return err(r.error);
	return ok({ removed: id });
}

function prune(cfg, a) {
	a = a || {};
	let what = a.what;
	let path;
	if (what == 'images') path = '/images/prune';
	else if (what == 'containers') path = '/containers/prune';
	else if (what == 'volumes') path = '/volumes/prune';
	else if (what == 'networks') path = '/networks/prune';
	else return err('Unknown prune type');
	let r = api_or_err(cfg, 'POST', path);
	if (r.error) return err(r.error);
	return ok(r.body || {});
}

function networks(cfg) {
	let r = api_or_err(cfg, 'GET', '/networks');
	if (r.error) return err(r.error);
	return ok(type(r.body) == 'array' ? r.body : []);
}

function network_create(cfg, spec) {
	let name = valid_name(spec.name);
	if (!name) return err('Network name is required');
	let body = { Name: name, Driver: 'bridge' };
	let subnet = valid_subnet(spec.subnet);
	if (str(spec.subnet) !== '' && !subnet) return err('Invalid subnet');
	if (subnet) {
		let ipam = { Config: [ { Subnet: subnet } ] };
		let gw = str(spec.gateway);
		if (gw !== '') {
			if (!match(gw, /^[0-9]{1,3}(\.[0-9]{1,3}){3}$/)) return err('Invalid gateway');
			ipam.Config[0].Gateway = gw;
		}
		body.IPAM = ipam;
	}
	if (spec.internal == true || spec.internal == '1') body.Internal = true;
	if (spec.ipv6 == true || spec.ipv6 == '1') body.EnableIPv6 = true;
	let r = api_or_err(cfg, 'POST', '/networks/create', { body: body });
	if (r.error) return err(r.error);
	return ok(r.body || {});
}

function network_remove(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid network ID');
	let r = api_or_err(cfg, 'DELETE', '/networks/' + id);
	if (r.error) return err(r.error);
	return ok({ removed: id });
}

function volumes(cfg) {
	let r = api_or_err(cfg, 'GET', '/volumes');
	if (r.error) return err(r.error);
	let list = (r.body && type(r.body.Volumes) == 'array') ? r.body.Volumes : [];
	return ok(list);
}

function volume_create(cfg, a) {
	a = a || {};
	let name = valid_name(a.name);
	if (!name) return err('Volume name is required');
	let r = api_or_err(cfg, 'POST', '/volumes/create', { body: { Name: name, Driver: 'local' } });
	if (r.error) return err(r.error);
	return ok(r.body || {});
}

function volume_remove(cfg, a) {
	a = a || {};
	let name = valid_name(a.name);
	if (!name) return err('Volume name is required');
	let r = api_or_err(cfg, 'DELETE', '/volumes/' + name, { query: { force: a.force ? 1 : 0 } });
	if (r.error) return err(r.error);
	return ok({ removed: name });
}

function df(cfg) {
	let r = api_or_err(cfg, 'GET', '/system/df');
	if (r.error) return err(r.error);
	return ok(r.body || {});
}

function status(cfg) {
	let out = { socket: cfg.socket, data_root: cfg.data_root, engine: {}, counts: {} };
	let ping = api(cfg, 'GET', '/_ping');
	out.engine.ok = (ping.code == 200 && trim(ping.raw_body || '') == 'OK');
	out.engine.error = ping.code == 0 ? (ping.error || 'engine unavailable') : '';

	let ver = api(cfg, 'GET', '/version');
	if (ver.code == 200 && ver.body) out.engine.version = ver.body;

	let info = api(cfg, 'GET', '/info');
	if (info.code == 200 && info.body) {
		out.engine.info = info.body;
		out.engine.warnings = info.body.Warnings || [];
	}

	let c = api(cfg, 'GET', '/containers/json', { query: { all: 1 } });
	if (c.code == 200 && type(c.body) == 'array') {
		let running = 0, stopped = 0, paused = 0;
		for (let i = 0; i < length(c.body); i++) {
			let st = c.body[i].State;
			if (st == 'running') running++;
			else if (st == 'paused') paused++;
			else stopped++;
		}
		out.counts.containers = length(c.body);
		out.counts.running = running;
		out.counts.paused = paused;
		out.counts.stopped = stopped;
	}

	let im = api(cfg, 'GET', '/images/json');
	if (im.code == 200 && type(im.body) == 'array') out.counts.images = length(im.body);

	let nw = api(cfg, 'GET', '/networks');
	if (nw.code == 200 && type(nw.body) == 'array') out.counts.networks = length(nw.body);

	let vo = api(cfg, 'GET', '/volumes');
	if (vo.code == 200 && vo.body && type(vo.body.Volumes) == 'array')
		out.counts.volumes = length(vo.body.Volumes);

	let d = api(cfg, 'GET', '/system/df');
	if (d.code == 200 && d.body) out.df = d.body;

	return ok(out);
}

function check(id, label, good, detail) {
	return { id: id, label: label, ok: good ? true : false, detail: detail || '' };
}

function cmd_output(cmd) {
	let p = popen(cmd, 'r');
	if (!p) return '';
	let out = '';
	while (true) {
		let d = p.read(4096);
		if (!d || d === '') break;
		out += d;
	}
	p.close();
	return out;
}

function doctor(cfg) {
	let checks = [];
	let ping = api(cfg, 'GET', '/_ping');
	push(checks, check('engine', 'Engine API', ping.code == 200, ping.code == 200 ? 'OK' : (ping.error || ('HTTP ' + ping.code))));

	let st = null;
	try { st = stat(cfg.socket); } catch (e) { st = null; }
	push(checks, check('socket', 'API socket', st != null, cfg.socket));

	let controllers = readfile('/sys/fs/cgroup/cgroup.controllers') || '';
	let has_cpu = index(controllers, 'cpu') != -1;
	let has_mem = index(controllers, 'memory') != -1;
	let has_pids = index(controllers, 'pids') != -1;
	push(checks, check('cgroup', 'cgroup v2 (cpu/memory/pids)', has_cpu && has_mem && has_pids,
		trim(controllers) || '/sys/fs/cgroup not mounted'));

	let fs = readfile('/proc/filesystems') || '';
	push(checks, check('overlay', 'overlayfs', index(fs, 'overlay') != -1, ''));

	let seccomp = readfile('/proc/sys/kernel/seccomp/actions_avail') || '';
	let self_status = readfile('/proc/self/status') || '';
	push(checks, check('seccomp', 'seccomp filter', seccomp !== '' || index(self_status, 'Seccomp:') != -1,
		seccomp !== '' ? trim(seccomp) : ''));

	let root = cfg.data_root;
	let mounts = readfile('/proc/mounts') || '';
	let best = '', bestlen = 0;
	let lines = split(mounts, '\n');
	for (let i = 0; i < length(lines); i++) {
		let p = split(lines[i], ' ');
		if (length(p) < 3) continue;
		let mp = p[1];
		let prefix = (mp == '/') ? '/' : mp + '/';
		if (mp == '/' || index(root + '/', prefix) == 0 || root == mp) {
			if (length(mp) > bestlen) { bestlen = length(mp); best = p[2]; }
		}
	}
	let goodfs = (best == 'ext4' || best == 'xfs' || best == 'f2fs' || best == 'btrfs');
	push(checks, check('data_root', 'Data root filesystem', goodfs, root + ' on ' + (best || 'unknown')));

	let year = int(trim(cmd_output('date +%Y 2>/dev/null'))) || 0;
	push(checks, check('clock', 'System clock', year >= 2020, year ? ('' + year) : 'unknown'));

	let nft = trim(cmd_output('command -v nft 2>/dev/null'));
	if (nft !== '') {
		let out = cmd_output('nft list chain inet fw4 forward 2>/dev/null');
		let count = 0;
		let ls = split(out, '\n');
		for (let i = 0; i < length(ls); i++)
			if (index(ls[i], 'comment "kiri"') != -1) count++;
		push(checks, check('fw4', 'fw4 forward rules', count >= 4,
			count + '  rules (need >= 4)'));
	} else {
		let fw = readfile('/etc/config/firewall') || '';
		let auto = (index(fw, "option auto_includes '0'") == -1);
		push(checks, check('fw4', 'fw4 include', auto,
			auto ? 'nft CLI not installed; cannot count; auto_includes not disabled' : 'auto_includes is disabled'));
	}

	let all = true;
	for (let i = 0; i < length(checks); i++) if (!checks[i].ok) all = false;
	return ok({ checks: checks, all_ok: all });
}

function settings_get(cfg) {
	let ctx = cursor();
	ctx.load('kiri');
	let out = {
		enabled: str(ctx.get('kiri', 'main', 'enabled')) || '1',
		data_root: cfg.data_root,
		socket: cfg.socket,
		bridge_subnet: cfg.bridge_subnet,
		registry_mirror: ctx.get('kiri', 'main', 'registry_mirror') || [],
		insecure_registry: ctx.get('kiri', 'main', 'insecure_registry') || [],
		http_proxy: cfg.http_proxy,
		https_proxy: cfg.https_proxy,
		no_proxy: cfg.no_proxy,
		log_max_size: cfg.log_max_size,
		log_max_file: cfg.log_max_file,
		default_memory: cfg.default_memory,
		default_cpus: cfg.default_cpus,
		default_pids: cfg.default_pids,
		allow_privileged: cfg.allow_privileged,
		address_pool: ''
	};
	// Container address pool lives in the daemon (addresses.json), read via
	// the Engine API; tolerate an unreachable engine so the page still loads.
	let ar = api(cfg, 'GET', '/kiri/addresses');
	if (ar && ar.code == 200 && ar.body && type(ar.body) == 'object' && ar.body.pool)
		out.address_pool = str(ar.body.pool);
	ctx.unload();
	return ok(out);
}

function json_list(v) {
	if (type(v) != 'array') return [];
	let out = [];
	for (let i = 0; i < length(v); i++) {
		let s = str(v[i]);
		if (s !== '') push(out, s);
	}
	return out;
}

function write_daemon_json(data_root, mirrors, insecure) {
	let dir = data_root + '/daemon/.kiri';
	// fs.mkdir is single-level: create each parent ourselves.  $data_root
	// normally exists (a mount, validated by the init script) and daemon/
	// is made there, but settings may be saved before the first start.
	mkdir(data_root, 493);
	mkdir(data_root + '/daemon', 493);
	mkdir(data_root + '/daemon/.kiri', 493);
	let obj = {};
	if (length(mirrors)) obj['registry-mirrors'] = mirrors;
	if (length(insecure)) obj['insecure-registries'] = insecure;
	let path = dir + '/daemon.json';
	if (!writefile(path, sprintf('%J\n', obj))) return false;
	system([ 'chmod', '600', path ]);
	return true;
}

function settings_set(cfg, spec) {
	spec = spec || {};
	let ctx = cursor();
	ctx.load('kiri');

	if (spec.data_root != null && str(spec.data_root) !== '') {
		let root = str(spec.data_root);
		if (substr(root, 0, 1) != '/' || length(root) > 512) return err('Invalid data root');
		ctx.set('kiri', 'main', 'data_root', root);
	}
	if (spec.socket != null && str(spec.socket) !== '') {
		let s = str(spec.socket);
		if (substr(s, 0, 1) != '/') return err('Invalid socket path');
		ctx.set('kiri', 'main', 'socket', s);
	}
	if (spec.bridge_subnet != null) {
		let s = str(spec.bridge_subnet);
		if (s !== '' && !valid_subnet(s)) return err('Invalid bridge subnet');
		ctx.set('kiri', 'main', 'bridge_subnet', s);
	}
	if (spec.http_proxy != null) ctx.set('kiri', 'main', 'http_proxy', str(spec.http_proxy));
	if (spec.https_proxy != null) ctx.set('kiri', 'main', 'https_proxy', str(spec.https_proxy));
	if (spec.no_proxy != null) ctx.set('kiri', 'main', 'no_proxy', str(spec.no_proxy));
	if (spec.log_max_size != null) ctx.set('kiri', 'main', 'log_max_size', str(spec.log_max_size) || '10m');
	if (spec.log_max_file != null) ctx.set('kiri', 'main', 'log_max_file', str(spec.log_max_file) || '3');
	if (spec.default_memory != null) ctx.set('kiri', 'main', 'default_memory', str(spec.default_memory));
	if (spec.default_cpus != null) ctx.set('kiri', 'main', 'default_cpus', str(spec.default_cpus));
	if (spec.default_pids != null) ctx.set('kiri', 'main', 'default_pids', str(spec.default_pids));
	if (spec.allow_privileged != null) ctx.set('kiri', 'main', 'allow_privileged', (spec.allow_privileged == true || spec.allow_privileged == '1') ? '1' : '0');

	let mirrors = json_list(spec.registry_mirror);
	let insecure = json_list(spec.insecure_registry);
	if (spec.registry_mirror != null) ctx.set('kiri', 'main', 'registry_mirror', mirrors);
	if (spec.insecure_registry != null) ctx.set('kiri', 'main', 'insecure_registry', insecure);

	if (!ctx.commit('kiri')) {
		ctx.unload();
		return err('Failed to write UCI');
	}
	let root = str(ctx.get('kiri', 'main', 'data_root')) || DEFAULT_ROOT;
	ctx.unload();

	if (!write_daemon_json(root, mirrors, insecure))
		return ok({ restart_required: true, warning: 'daemon.json write failed; image acceleration will not take effect until engine restart' });

	if (spec.address_pool != null && str(spec.address_pool) !== '') {
		let ar = api_or_err(cfg, 'PUT', '/kiri/addresses', { body: { pool: str(spec.address_pool) } });
		if (ar.error) return err('Address pool: ' + ar.error);
	}

	return ok({ restart_required: true });
}

function service(cfg, action) {
	action = str(action);
	if (action != 'restart' && action != 'start' && action != 'stop')
		return err('Unknown service action');
	let rc = system([ '/etc/init.d/kiri', action ]);
	return ok({ action: action, rc: rc });
}

// Enable/disable the engine: flips UCI kiri.main.enabled and
// starts/stops accordingly.  Disabling also stops running containers
// (the daemon stops them itself on SIGTERM).
function set_enabled(cfg, enabled) {
	let on = (enabled == true || enabled == '1' || enabled == 'on');
	let ctx = cursor();
	ctx.load('kiri');
	ctx.set('kiri', 'main', 'enabled', on ? '1' : '0');
	if (!ctx.commit('kiri')) {
		ctx.unload();
		return err('Failed to write UCI');
	}
	ctx.unload();

	let rc = system([ '/etc/init.d/kiri', on ? 'start' : 'stop' ]);
	return ok({ enabled: on, rc: rc });
}


// ---- docker compose (client-side orchestration; the daemon does not
// parse compose files, so we drive the docker compose CLI with
// DOCKER_HOST pointed at kiri's socket). ----
function sh_quote(s) {
	return "'" + replace('' + s, "'", "'\\''") + "'";
}

function compose_dirs(cfg) {
	let ctx = cursor();
	ctx.load('kiri');
	let dirs = ctx.get('kiri', 'main', 'compose_dirs');
	ctx.unload();
	if (type(dirs) == 'array' && length(dirs)) return dirs;
	return [ '/opt', '/root', '/srv' ];
}

function compose_file(dir) {
	let names = [ 'compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml' ];
	for (let i = 0; i < length(names); i++) {
		let st = null;
		try { st = stat(dir + '/' + names[i]); } catch (e) { st = null; }
		if (st) return dir + '/' + names[i];  // existence is enough (a file)
	}
	return null;
}

function compose_run(cfg, file, args, timeout) {
	let sock = cfg.socket;
	// sh -c so DOCKER_HOST reaches the plugin; compose lives in docker's
	// cli-plugins dir (docker compose ...).  `file` is the compose file path.
	let cmd = "DOCKER_HOST=unix://" + sh_quote(sock) +
		" docker compose -f " + sh_quote(file) + " " + args;
	let p = popen(cmd, 'r');
	if (!p) return err('Cannot run docker compose');
	let out = '';
	while (true) {
		let d = p.read(8192);
		if (!d || d === '') break;
		out += d;
	}
	p.close();
	return ok({ out: out });
}

function compose_projects(cfg) {
	let out = [];
	let dirs = compose_dirs(cfg);
	for (let i = 0; i < length(dirs); i++) {
		let base = dirs[i];
		// the project itself or one level down (/opt/demo/compose.yaml)
		let f = compose_file(base);
		if (f) { push(out, { dir: base, file: f }); continue; }
		// lsdir misbehaves inside a loaded module on some builds; list via
		// popen instead (split lines, drop empties).
		let entries = [];
		let p = popen('ls -1 ' + sh_quote(base) + ' 2>/dev/null', 'r');
		if (p) {
			while (true) {
				let d = p.read(4096);
				if (!d || d === '') break;
				let ls = split(d, '\n');
				for (let j = 0; j < length(ls); j++)
					if (trim(ls[j]) !== '') push(entries, ls[j]);
			}
			p.close();
		}
		for (let j = 0; j < length(entries); j++) {
			let sub = base + '/' + entries[j];
			let sf = compose_file(sub);
			if (sf) push(out, { dir: sub, file: sf });
		}
	}
	return ok(out);
}

function compose_services(cfg, a) {
	a = a || {};
	let f = compose_file(str(a.dir));
	if (!f) return err('No compose file found in this directory');
	return compose_run(cfg, f, 'config --services');
}

function compose_up(cfg, a) {
	a = a || {};
	let f = compose_file(str(a.dir));
	if (!f) return err('No compose file found in this directory');
	// -d: detached; --wait is avoided so the call returns at once
	return compose_run(cfg, f, 'up -d');
}

function compose_down(cfg, a) {
	a = a || {};
	let f = compose_file(str(a.dir));
	if (!f) return err('No compose file found in this directory');
	return compose_run(cfg, f, 'down');
}

function compose_restart(cfg, a) {
	a = a || {};
	let f = compose_file(str(a.dir));
	if (!f) return err('No compose file found in this directory');
	return compose_run(cfg, f, 'restart');
}

function compose_pull(cfg, a) {
	a = a || {};
	let f = compose_file(str(a.dir));
	if (!f) return err('No compose file found in this directory');
	return compose_run(cfg, f, 'pull');
}

// ---- container file browsing (docker exec ls, dockerpanel's archive idea) ----
function archive_list(cfg, a) {
	a = a || {};
	let id = valid_id(a.id);
	if (!id) return err('Invalid container ID');
	let path = str(a.path) || '/';
	if (substr(path, 0, 1) != '/') path = '/' + path;
	if (index(path, '/../') != -1) return err('Invalid path');
	// ls -la through the engine's CLI (DOCKER_HOST -> kiri socket)
	let cmd = "DOCKER_HOST=unix://" + sh_quote(cfg.socket) +
		" docker exec " + sh_quote(id) + " ls -la --time-style=long-iso " + sh_quote(path);
	let p = popen(cmd, 'r');
	if (!p) return err('Cannot list container files');
	let out = '';
	while (true) {
		let d = p.read(8192);
		if (!d || d === '') break;
		out += d;
	}
	p.close();
	let entries = [];
	let lines = split(out, '\n');
	for (let i = 0; i < length(lines); i++) {
		let t = trim(lines[i]);
		if (t === '' || index(t, 'total ') == 0) continue;
		let f = split(t, /[ \t]+/);
		if (length(f) < 8) continue;
		let isdir = (substr(f[0], 0, 1) == 'd');
		let name = '';
		for (let j = 7; j < length(f); j++) {
			if (name != '') name += ' ';
			name += f[j];
		}
		// "name -> target" symlinks keep only the name
		let arrow = index(name, ' -> ');
		if (arrow != -1) name = substr(name, 0, arrow);
		if (name === '.' || name === '..') continue;
		let size = int(f[4]) || 0;
		push(entries, {
			dir: isdir, name: name,
			size: size,
			mtime: (length(f) >= 7) ? f[5] + ' ' + f[6] : ''
		});
	}
	return ok({ path: path, entries: entries });
}

// ---- compose file online editing (dockge-style) ----
function compose_read(cfg, a) {
	let f = compose_file(str(a.dir));
	if (!f) return err('No compose file found in this directory');
	let text = readfile(f) || '';
	return ok({ file: f, text: text });
}

function compose_save(cfg, a) {
	let dir = str(a.dir);
	let f = compose_file(dir);
	if (!f) return err('No compose file found in this directory');
	let text = str(a.text);
	if (length(text) > 1048576) return err('File too large (>1MB)');
	if (!writefile(f, text)) return err('Write failed');
	return ok({ file: f, bytes: length(text) });
}

// create a new compose project: mkdir + write template compose.yaml
function compose_create(cfg, a) {
	let name = str(a.name);
	if (!name || index(name, '/') != -1 || index(name, '..') != -1)
		return err('Invalid project name');
	// default to first scan directory (typically /opt, sibling of kiri data root)
	let dirs = compose_dirs(cfg);
	let base = dirs[0] || '/opt';
	if (substr(base, length(base) - 1) == '/') base = substr(base, 0, length(base) - 1);
	let full = base + '/' + name;
	if (stat(full)) return err('Project already exists');
	if (!mkdir(full)) return err('Failed to create directory');
	let tmpl = "services:\n  web:\n    image: alpine:3.20\n    command: sleep 3600\n";
	if (!writefile(full + '/compose.yaml', tmpl)) return err('Failed to write template');
	return ok({ dir: full, file: full + '/compose.yaml' });
}

// ---- events (bounded docker events poll, dockerpanel-style) ----
function events_tail(cfg, a) {
	let since = int(a.since) || 0;
	let cmd = "DOCKER_HOST=unix://" + sh_quote(cfg.socket) +
		" timeout 4 docker events --since " + since + " --format '{{.Time}} {{.Action}} {{.Actor.Actor}}' 2>/dev/null";
	let p = popen(cmd, 'r');
	if (!p) return err('Cannot read events');
	let out = '';
	while (true) {
		let d = p.read(8192);
		if (!d || d === '') break;
		out += d;
	}
	p.close();
	let lines = split(out, '\n');
	let entries = [];
	for (let i = length(lines) - 1; i >= 0; i--) {
		let t = trim(lines[i]);
		if (t !== '') push(entries, t);
		if (length(entries) >= 50) break;
	}
	return ok({ entries: entries });
}
export {
	load_cfg, status, containers, container, container_rename, logs, stats, create, action, update,
	images, image_pull, image_remove, prune,
	networks, network_create, network_remove,
	volumes, volume_create, volume_remove, df,
	doctor, settings_get, settings_set, service, set_enabled, build_create,
	compose_projects, compose_services, compose_up, compose_down, compose_restart, compose_pull,
	archive_list, compose_read, compose_save, compose_create, events_tail,
	lan_ipaddr, set_lan_ip_for_test
};
