include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-itemized
PKG_VERSION:=0.2.0
PKG_RELEASE:=1
PKG_LICENSE:=MIT
PKG_MAINTAINER:=ariwori

LUCI_TITLE:=LuCI service management for Itemized
LUCI_DESCRIPTION:=Status and control for the Itemized service and its Kindle fridge dashboard
LUCI_DEPENDS:=+luci-base
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
