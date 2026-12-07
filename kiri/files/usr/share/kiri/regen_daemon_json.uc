#!/usr/bin/ucode
// regen_daemon_json.uc —— regenerate $data_root/daemon/.kiri/daemon.json
// from /etc/config/kiri, run by /etc/init.d/kiri on every start.
//
// Why: LuCI's settings_set writes the file when the user saves, but
// hand-edited UCI, package upgrades or a wiped data root would leave the
// engine registry settings stale.  This makes daemon.json a pure function
// of UCI at engine start.  Idempotent: same UCI in, same file out; with no
// registry settings the file is removed so Kiri uses its own defaults.
//
//   ucode /usr/share/kiri/regen_daemon_json.uc
//
// Test bypasses (never set in production): KIRI_REGEN_CONFIG_DIR points at
// an alternate UCI config dir, KIRI_REGEN_ROOT overrides data_root.
// Exit 0 on success (including nothing to do), 1 on a write error.

'use strict';

import { cursor } from 'uci';
import { readfile, writefile, unlink, mkdir, stat } from 'fs';

function die(msg) {
	warn(msg + '\n');
	exit(1);
}

let cfg_dir = getenv('KIRI_REGEN_CONFIG_DIR');
let ctx = cfg_dir ? cursor(cfg_dir) : cursor();
ctx.load('kiri');

function str(v) { return (type(v) == 'string') ? trim(v) : ''; }

let data_root = str(ctx.get('kiri', 'main', 'data_root')) || '/mnt/kiri';
let root_override = getenv('KIRI_REGEN_ROOT');
if (root_override != null && root_override != '') data_root = str(root_override);

let mirrors = ctx.get('kiri', 'main', 'registry_mirror') || [];
let insecure = ctx.get('kiri', 'main', 'insecure_registry') || [];
ctx.unload();

function compact(list) {
	let out = [];
	if (type(list) == 'array')
		for (let i = 0; i < length(list); i++)
			if (str(list[i]) !== '') push(out, '' + list[i]);
	return out;
}

mirrors = compact(mirrors);
insecure = compact(insecure);

let path = data_root + '/daemon/.kiri/daemon.json';

// No registry settings: remove the file so Kiri uses its own defaults.
if (!length(mirrors) && !length(insecure)) {
	if (unlink(path)) print('removed ' + path + '\n');
	exit(0);
}

let obj = {};
if (length(mirrors)) obj['registry-mirrors'] = mirrors;
if (length(insecure)) obj['insecure-registries'] = insecure;
let text = sprintf('%J\n', obj);

// idempotent: skip the rewrite when the content already matches
if (readfile(path) == text) {
	print('up to date: ' + path + '\n');
	exit(0);
}

// fs.mkdir is single-level and returns null for an existing dir (or
// failure); stat distinguishes the two.
function ensure_dir(path) {
	if (stat(path)) return true;
	if (!mkdir(path, 493)) return false;
	return stat(path) != null;
}

if (!ensure_dir(data_root)) die('cannot create ' + data_root);
if (!ensure_dir(data_root + '/daemon')) die('cannot create ' + data_root + '/daemon');
if (!ensure_dir(data_root + '/daemon/.kiri')) die('cannot create ' + data_root + '/daemon/.kiri');

let n = writefile(path, text);
if (n != length(text)) die('cannot write ' + path);
system([ 'chmod', '600', path ]);
print('written ' + path + ' (' + n + ' bytes)\n');
