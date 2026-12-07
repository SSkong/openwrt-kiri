// test_regen.uc —— regen_daemon_json.uc as a subprocess against a temp UCI.
//
// The script reads /etc/config/kiri (or KIRI_REGEN_CONFIG_DIR), mirrors the
// LuCI settings into $data_root/daemon/.kiri/daemon.json and is idempotent:
// same UCI in, same file out; no registry lists -> file removed.
import { readfile, writefile, mkdir, unlink, popen } from 'fs';

function show(name, v) { print(name + ' => ' + sprintf('%.60J', v) + '\n'); }

let dir = '/tmp/kiri-regen-test';
system([ 'rm', '-rf', dir ]);
mkdir(dir, 493);
mkdir(dir + '/etc', 493);
mkdir(dir + '/etc/config', 493);
let uci = dir + '/etc/config/kiri';
let data = dir + '/data';
mkdir(data, 493);

// resolve paths relative to this file's directory
// ucode resolves "./<mod>.so" relative to the *script's* directory, so the
// production script cannot import uci/fs when run from elsewhere.  The test
// copies it next to the .so modules first.
let home = getenv('KIRI_TEST_HOME');
const UCODE = home + '/rootfs/usr/bin/ucode';
const LOADER = home + '/rootfs/lib/ld-musl-aarch64.so.1';
const LIBS = home + '/rootfs/lib:' + home + '/rootfs/usr/lib';
const SCRIPT_SRC = getenv('KIRI_TEST_REGEN_SCRIPT');
const SCRIPT = sourcepath() + '.regen.uc';
system([ 'cp', SCRIPT_SRC, SCRIPT ]);

function run_regen() {
	// ucode resolves C modules via ./; cd to the dir holding the .so copies
	let cwd = getenv('KIRI_TEST_MODULE_DIR') || '.';
	let p = popen('cd ' + cwd + ' && KIRI_REGEN_CONFIG_DIR=' + dir + '/etc/config KIRI_REGEN_ROOT=' + data +
		' ' + LOADER + ' --library-path ' + LIBS + ' ' + UCODE + ' ' + SCRIPT + ' 2>&1', 'r');
	let out = '';
	while (true) {
		let d = p.read(4096);
		if (!d || d === '') break;
		out += d;
	}
	p.close();
	return out;
}

function expect(name, cond, detail) {
	print(name + ' => ' + sprintf('%.60J', { ok: cond ? true : false, detail: detail || '' }) + '\n');
}

// 1. mirrors + insecure lists -> file written with both keys
writefile(uci,
	"config kiri 'main'\n" +
	"	option data_root '" + data + "'\n" +
	"	list registry_mirror 'https://m1.example.com/'\n" +
	"	list registry_mirror 'https://m2.example.com/'\n" +
	"	list insecure_registry 'reg.lan:5000'\n");
let out1 = run_regen();
let text1 = readfile(data + '/daemon/.kiri/daemon.json') || '';
expect('regen-write', index(out1, 'written') != -1, trim(out1));
expect('regen-content',
	index(text1, 'm1.example.com') != -1 && index(text1, 'reg.lan:5000') != -1,
	trim(text1));

// 2. same UCI again -> idempotent, no rewrite
let out2 = run_regen();
expect('regen-idempotent', index(out2, 'up to date') != -1, trim(out2));

// 3. drop the lists -> file removed
writefile(uci,
	"config kiri 'main'\n" +
	"	option data_root '" + data + "'\n");
let out3 = run_regen();
expect('regen-removes',
	index(out3, 'removed') != -1 && readfile(data + '/daemon/.kiri/daemon.json') == null,
	trim(out3));
