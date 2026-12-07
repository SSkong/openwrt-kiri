# SPDX-License-Identifier: Apache-2.0
#
# kiri - OpenWrt package for the Kiri container engine.
#
# Kiri's Linux mode is a single foreground daemon plus a root kiri-init
# agent; containers are clone3()'d by the agent, with no dockerd,
# containerd, runc or per-container shim.  This package builds the two
# binaries from the upstream workspace, installs the procd service, the
# UCI defaults and the fw4 include fragments.
#
# Build note: OpenWrt's rust-package.mk links against the target musl
# dynamically and uses panic=unwind.  The package therefore depends on
# libgcc1.  If you prefer upstream's static musl binaries, override
# RUSTFLAGS/CARGO_RUSTFLAGS in a local.mk and drop +libgcc1.

include $(TOPDIR)/rules.mk

PKG_NAME:=kiri
PKG_VERSION:=0.3.0
PKG_RELEASE:=1

PKG_SOURCE_PROTO:=git
PKG_SOURCE_URL:=https://github.com/libracoder/kiri.git
PKG_SOURCE_VERSION:=v$(PKG_VERSION)
PKG_MIRROR_HASH:=9110be0c4ce5302656a6a53e8c3b5ba54d5a3e717267f0909a3b3e7a3c788af7
PKG_SOURCE_SUBDIR:=$(PKG_NAME)-$(PKG_VERSION)
PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_SOURCE_SUBDIR)

PKG_LICENSE:=Apache-2.0
PKG_LICENSE_FILES:=LICENSE NOTICE
PKG_MAINTAINER:=OpenWrt Kiri maintainers
PKG_BUILD_DEPENDS:=rust/host
PKG_BUILD_PARALLEL:=1

include $(INCLUDE_DIR)/package.mk
include $(TOPDIR)/feeds/packages/lang/rust/rust-package.mk

define Package/kiri
  SECTION:=utils
  CATEGORY:=Utilities
  SUBMENU:=Container
  TITLE:=Kiri container engine (Docker-compatible)
  URL:=https://github.com/libracoder/kiri
  # kiri CLI (kiri ps/run/...) shells out to the docker CLI with
  # DOCKER_HOST pointed at kiri's socket; without it every CLI command
  # fails with "no docker CLI found".  docker-cli has no runtime deps.
  DEPENDS:=@(aarch64||x86_64) @!SMALL_FLASH \
	+kmod-veth +kmod-nft-core +kmod-nft-nat +kmod-nft-fib \
	+kmod-nf-conntrack +kmod-nf-nat +firewall4 +ca-bundle +libgcc1 \
	+ucode +ucode-mod-uci +ucode-mod-fs \
	+docker
endef

define Package/kiri/config
  source "$(SOURCE)/Config.in"
endef

define Package/kiri/description
  Kiri is a small Docker Engine API compatible container runtime.  On
  Linux it runs containers directly on the host kernel with namespaces,
  cgroup v2 and overlayfs; there is no VM, dockerd, containerd or runc.
  This package provides the kiri daemon, the kiri-init agent, the procd
  service and the fw4 chain-pre rules needed for container networking.
endef

define Package/kiri/conffiles
/etc/config/kiri
endef

define Build/Prepare
	$(call Build/Prepare/Default)
	# Upstream builds from a checkout say 0.0.0; the release tag is the
	# version.  Cargo will refresh Cargo.lock for the workspace members.
	# No $$ escaping here: the pattern must not contain a literal $ — $(SED)
	# already expands to "sed -i -e", and a $$ inside the single-quoted s///
	# expression gets eaten by Make, producing an unterminated s command.
	# The line-start anchor ^ is enough: Cargo.toml's workspace version is
	# exactly 'version = "0.0.0"'.
	$(SED) 's/^version = "0.0.0"/version = "$(PKG_VERSION)"/' \
		$(PKG_BUILD_DIR)/Cargo.toml
	# Guard: a silent no-op sed would ship a 0.0.0 engine.
	grep -q '^version = "$(PKG_VERSION)"' $(PKG_BUILD_DIR)/Cargo.toml || { \
		echo "ERROR: workspace version injection failed (upstream Cargo.toml changed?)"; exit 1; }
endef

define Build/Compile
	# cargo resolves the workspace from the cwd; Make runs Build/Compile in
	# the package dir (/feed/kiri), so cd to the unpacked build dir first.
	cd $(PKG_BUILD_DIR) && \
	$(CARGO_PKG_VARS) \
	CC_$(RUSTC_TARGET_UPPER)=$(TARGET_CC_NOCACHE) \
	AR_$(RUSTC_TARGET_UPPER)=$(TARGET_AR) \
	RANLIB_$(RUSTC_TARGET_UPPER)=$(TARGET_RANLIB) \
	CFLAGS_$(RUSTC_TARGET_UPPER)="$(TARGET_CFLAGS)" \
	cargo build --release -p kiri -p kiri-init
endef

define Package/kiri/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/target/$(RUSTC_TARGET_ARCH)/release/kiri $(1)/usr/bin/kiri
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/target/$(RUSTC_TARGET_ARCH)/release/kiri-init $(1)/usr/bin/kiri-init

	$(INSTALL_DIR) $(1)/etc/config $(1)/etc/init.d $(1)/etc/uci-defaults
	$(INSTALL_CONF) ./files/kiri.config $(1)/etc/config/kiri
	$(INSTALL_BIN) ./files/kiri.init $(1)/etc/init.d/kiri
	$(INSTALL_BIN) ./files/kiri.uci-defaults $(1)/etc/uci-defaults/90-kiri

	$(INSTALL_DIR) $(1)/usr/share/kiri
	$(INSTALL_DATA) ./files/usr/share/kiri/regen_daemon_json.uc \
		$(1)/usr/share/kiri/regen_daemon_json.uc

	$(INSTALL_DIR) $(1)/usr/share/nftables.d/chain-pre/forward
	$(INSTALL_DATA) ./files/nftables/chain-pre/forward/10-kiri.nft \
		$(1)/usr/share/nftables.d/chain-pre/forward/10-kiri.nft
	$(INSTALL_DIR) $(1)/usr/share/nftables.d/chain-pre/input
	$(INSTALL_DATA) ./files/nftables/chain-pre/input/10-kiri-dns.nft \
		$(1)/usr/share/nftables.d/chain-pre/input/10-kiri-dns.nft

	$(INSTALL_DIR) $(1)/usr/share/licenses/kiri
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/LICENSE $(1)/usr/share/licenses/kiri/LICENSE
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/NOTICE $(1)/usr/share/licenses/kiri/NOTICE
endef

$(eval $(call BuildPackage,kiri))
