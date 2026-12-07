# SPDX-License-Identifier: Apache-2.0
#
# luci-app-kiri - LuCI frontend for the Kiri container engine.
#
# Pure JS/ucode payload; the architecture constraint comes from +kiri.
# The rpcd backend talks to /var/run/kiri/docker.sock through
# ucode-mod-socket, so no docker CLI is required.

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-kiri
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

LUCI_TITLE:=LuCI for the Kiri container engine
LUCI_DESCRIPTION:=Manage Kiri containers, images, networks, volumes, logs and engine settings
LUCI_DEPENDS:=+kiri +luci-base +ucode +ucode-mod-socket +ucode-mod-fs +ucode-mod-uci
LUCI_PKGARCH:=all
# 未声明则 .po 不会生成 luci-i18n-kiri-zh-cn 包（luci.mk 行为）
LUCI_LANGUAGES:=zh_Hans en

PKG_LICENSE:=Apache-2.0
PKG_MAINTAINER:=OpenWrt Kiri maintainers

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
