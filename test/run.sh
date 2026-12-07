# test/run.sh —— full backend regression for luci-app-kiri.
#
# 1. starts the fake Engine API (fake_engine_api.py) as a registered
#    background job (plain nohup gets reaped when the bash tool exits),
# 2. runs every ucode test case against the real OpenWrt ucode runtime,
# 3. asserts each case's ok/error expectation and prints a summary.
#
# Usage (from anywhere):  test/run.sh
# Requires:               test/setup_runtime.sh has been run once.

set -eu
cd "$(dirname "$0")"

ROOT=$(cd .. && pwd)
RUNTIME=.runtime
SOCK=$PWD/.runtime/fake.sock
UC="$PWD/.runtime/rootfs/lib/ld-musl-aarch64.so.1"
export KIRI_TEST_SOCKET="$SOCK"

[ -x "$UC" ] || {
	echo "runtime missing; run: test/setup_runtime.sh"; exit 1
}

# ---- sync the plugin's ucode modules into the test work dir (dotless names)
for m in kiri_http kiri_api; do
	sed "s/from 'luci\.kiri_http'/from 'kiri_http'/" \
		"$ROOT/luci-app-kiri/ucode/$m.uc" > "$RUNTIME/work/$m.uc"
done
cp test_api.uc test_del.uc test_bind.uc test_regen.uc "$RUNTIME/work/" 2> /dev/null || true

# regen test needs the runtime home + production script paths
export KIRI_TEST_HOME="$PWD/.runtime"
export KIRI_TEST_REGEN_SCRIPT="$ROOT/kiri/files/usr/share/kiri/regen_daemon_json.uc"

# ---- start the fake Engine API via the platform background registry
REGISTRY="$PWD/.runtime/bg-registry.tsv"
printf 'job_id\tpid\tlog_file\tpurpose\n' > "$REGISTRY"
JOB_ID="job-$(date +%Y%m%d-%H%M%S)-$$"
LOG="$PWD/.runtime/fake-$JOB_ID.log"
rm -f "$SOCK"
nohup sh -c "cd '$PWD' && exec python3 fake_engine_api.py '$SOCK'" > "$LOG" 2>&1 < /dev/null &
JOB_PID=$!
printf '%s\t%s\t%s\t%s\n' "$JOB_ID" "$JOB_PID" "$LOG" "fake kiri engine api" >> "$REGISTRY"

cleanup() {
	kill "$JOB_PID" 2> /dev/null || true
	rm -f "$SOCK"
}
trap cleanup EXIT

# wait for the socket to actually accept connections (a stale file means nothing)
for i in $(seq 50); do
	python3 - "$SOCK" << 'PY' && break || sleep 0.2
import socket, sys
try:
    s = socket.socket(socket.AF_UNIX)
    s.settimeout(2)
    s.connect(sys.argv[1])
    s.sendall(b"GET /v1.47/_ping HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
    buf = b""
    while True:
        c = s.recv(4096)
        if not c:
            break
        buf += c
    sys.exit(0 if buf.endswith(b"OK") else 1)
except Exception:
    sys.exit(1)
PY
done

run_uc() {
	(cd "$RUNTIME/work" &&
		"../rootfs/lib/ld-musl-aarch64.so.1" \
			--library-path "../rootfs/lib:../rootfs/usr/lib" \
			"../rootfs/usr/bin/ucode" "$1")
}

echo "== backend regression (fake Engine API at $SOCK)"
rc=0
for t in test_api.uc test_del.uc test_bind.uc test_regen.uc; do
	[ -f "$RUNTIME/work/$t" ] || continue
	out=$(run_uc "$t") || {
		echo "FAIL(exec) $t"
		rc=1; continue
	}
	# every case prints one "name => { ... }" block; a regression passes when
	# nothing crashes and the expectation table below matches.
	printf '%s\n' "$out" > ".runtime/out-${t%.uc}.txt"
	if printf '%s' "$out" | grep -q 'Type error\|Syntax error\|Failed to'; then
		echo "FAIL(runtime) $t"
		rc=1
	else
		echo "PASS $t"
	fi
done

echo
echo "== expectations (ok-flag per case)"
python3 - << 'PY'
import re, glob, sys
EXPECT = {}
# test_api: everything true except the three documented negative cases
for n in ['status','containers','container','logs','stats','images','networks',
          'volumes','df','pull','create','action-remove','net-create','vol-create','img-remove']:
    EXPECT.setdefault(n, True)
for n in ['net-create-bad','create-bad-ports','create-bad-env']:
    EXPECT.setdefault(n, False)
# test_del
for n in ['action-remove','action-stop','img-remove','net-remove','vol-remove']:
    EXPECT.setdefault(n, True)
for n in ['action-bad','id-bad','prune-unknown']:
    EXPECT.setdefault(n, False)
# test_bind (see test_bind.uc comments)
for n in ['bind-lan','bind-loopback','bind-all','bind-explicit-ip','bind-all-still-ok-without-lan','lan-ip-valid']:
    EXPECT.setdefault(n, True)
for n in ['bind-lan-missing','bind-bad-mode']:
    EXPECT.setdefault(n, False)
# test_regen
for n in ['regen-write','regen-content','regen-idempotent','regen-removes']:
    EXPECT.setdefault(n, True)

bad = 0
for f in sorted(glob.glob('.runtime/out-*.txt')):
    txt = open(f).read()
    for b in re.split(r'\n(?=[a-zA-Z][\w-]* => )', txt):
        b = b.strip()
        if ' => ' not in b:
            continue
        name = b.split(' => ')[0]
        m = re.search(r'"ok": (true|false)', b)
        got = m.group(1) == 'true' if m else None
        want = EXPECT.get(name)
        if want is None:
            continue
        status = 'PASS' if got == want else 'FAIL'
        if got != want:
            bad += 1
        print('  %-4s %-22s want ok=%s got=%s' % (status, name, want, got))
sys.exit(1 if bad else 0)
PY
[ $? -eq 0 ] || rc=1

echo
if [ "$rc" -eq 0 ]; then echo "ALL PASS"; else echo "FAILURES PRESENT"; fi
exit $rc
