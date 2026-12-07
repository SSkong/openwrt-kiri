# test/setup_runtime.sh —— build a local OpenWrt ucode runtime for backend tests.
#
# Downloads the OpenWrt aarch64 ipk payload (cached), unpacks it into
# .runtime/rootfs, and prepares .runtime/work with the plugin's ucode
# modules under importable names.  Run once before test/run.sh; the 24.10
# runtime is ABI-compatible for ucode language features used here.
#
# No root, no qemu needed: the ARM64 host runs the musl loader directly.

set -eu
cd "$(dirname "$0")"

BASE=https://downloads.openwrt.org/releases/24.10.0/packages/aarch64_cortex-a53/base
TARGET=https://downloads.openwrt.org/releases/24.10.0/targets/mediatek/filogic/packages

IPKS='
ucode_2025.07.18~3f64c808-r2_aarch64_cortex-a53.ipk
libucode20230711_2025.07.18~3f64c808-r2_aarch64_cortex-a53.ipk
ucode-mod-socket_2025.07.18~3f64c808-r2_aarch64_cortex-a53.ipk
ucode-mod-fs_2025.07.18~3f64c808-r2_aarch64_cortex-a53.ipk
ucode-mod-uci_2025.07.18~3f64c808-r2_aarch64_cortex-a53.ipk
libuci20250120_2025.01.20~16ff0bad-r1_aarch64_cortex-a53.ipk
libubox20240329_2025.07.23~49056d17-r1_aarch64_cortex-a53.ipk
libjson-c5_0.18-r1_aarch64_cortex-a53.ipk
'
TIPKS='
libc_1.2.5-r4_aarch64_cortex-a53.ipk
libgcc1_13.3.0-r4_aarch64_cortex-a53.ipk
'

mkdir -p cache .runtime/rootfs .runtime/work

fetch() {
	local url="$1" f
	f="cache/$(basename "$url")"
	[ -f "$f" ] || {
		echo "download $(basename "$url")"
		curl -fsSL "$url" -o "$f"
	}
}

for p in $IPKS; do fetch "$BASE/$p"; done
for p in $TIPKS; do fetch "$TARGET/$p"; done

# ipk = outer tar -> data.tar.gz; strip the leading "./"
for f in cache/*.ipk; do
	d=$(mktemp -d)
	tar xzf "$f" -C "$d"
	tar xzf "$d/data.tar.gz" -C .runtime/rootfs
	rm -rf "$d"
done

# module search path is /usr/lib/ucode/*.so + ./ ; put C modules next to the
# test scripts, under names that 24.10 ucode resolves (no dotted name).
cp .runtime/rootfs/usr/lib/ucode/fs.so .runtime/work/
cp .runtime/rootfs/usr/lib/ucode/socket.so .runtime/work/
cp .runtime/rootfs/usr/lib/ucode/uci.so .runtime/work/

echo "runtime ready: .runtime/rootfs (loader + ucode), .runtime/work (modules)"
