# Kiri on OpenWrt 25.12

将 [libracoder/kiri](https://github.com/libracoder/kiri)（轻量 Docker 引擎兼容运行时）适配到 OpenWrt 25.12 的两个编译包：

- **`kiri`** — 引擎本体（Rust 交叉编译 + procd 服务 + fw4 放行规则）
- **`luci-app-kiri`** — LuCI 2 前端（JS 视图 + rpcd ucode 后端）

上游 Apache-2.0；本仓库仅含包装层与一个包内补丁（fw4 识别）。

## 目录结构

```
openwrt-kiri/
├── kiri/                          # 引擎包
│   ├── Makefile                   # rust/host 交叉编译
│   ├── Config.in                  # select KERNEL_*（namespaces/cgroup/seccomp）
│   ├── patches/
│   │   ├── 001-fw4-include-aware-forward-check.patch  # kiri-init 识别 fw4 的 4 条 include 规则
│   │   └── 002-cgroup-controller-chain.patch          # 从 kiri 向上逐级启用 cgroup 控制器
│   └── files/
│       ├── kiri.init              # procd 服务（数据盘 fs 白名单 + 启动前 regen daemon.json）
│       ├── kiri.config             # /etc/config/kiri 默认值
│       ├── usr/share/kiri/regen_daemon_json.uc  # daemon.json 幂等生成器（UCI → 引擎）
│       └── nftables/
│           ├── chain-pre/forward/10-kiri.nft    # fw4 forward 放行（4 条，comment "kiri"）
│           └── chain-pre/input/10-kiri-dns.nft  # 网关 DNS 53 放行
├── luci-app-kiri/                 # LuCI 前端（JS 视图 + rpcd ucode）
│   ├── Makefile
│   ├── ucode/                     # 安装到 /usr/share/ucode/luci/
│   │   ├── kiri_http.uc           # unix socket HTTP/1.1 客户端（chunked + 8 字节 demux）
│   │   └── kiri_api.uc            # 领域层：校验、端口绑定、审计
│   ├── root/usr/share/rpcd/
│   │   ├── ucode/luci.kiri        # rpcd 入口（luci.kiri.* + 写方法 syslog 审计）
│   │   └── acl.d/luci-app-kiri.json
│   └── htdocs/luci-static/resources/
│       ├── kiri/api.js            # rpc 声明 + ok/error 解包
│       ├── kiri/ui.js             # 样式/组件工具
│       └── view/kiri/*.js         # overview/containers/images/networks/volumes/settings/diagnostics/compose
├── test/                          # 本地回归（fake Engine API + 39 用例）
└── .github/workflows/build-packages.yml  # OpenWrt SDK Docker 编译
```

## rpcd 方法一览

`luci.kiri.status / containers / container / logs / stats / create / action /
container_rename / update / images / image_pull / image_remove / image_prune / networks /
network_create / network_remove / volumes / volume_create / volume_remove /
volume_prune / df / settings_get / settings_set / doctor / service /
set_enabled / audit_list / compose_projects / compose_services / compose_up /
compose_down / compose_restart / compose_pull / compose_create / compose_read /
compose_save / archive_list / events_tail`

全部返回 `{ ok, data | error }`。写方法自动记 syslog 审计（tag `kiri-luci`），诊断页底部可查看最近 200 条。

## CI 编译（GitHub Actions）

`.github/workflows/build-packages.yml` 使用 **OpenWrt 官方 gh-action-sdk Action**（内部为 OpenWrt SDK Docker 镜像）编译，不构建固件。

- **镜像**：`ghcr.io/openwrt/sdk:x86_64-25.12.6` + `ghcr.io/openwrt/sdk:mediatek-filogic-25.12.6`
- **流程**：gh-action-sdk（`ARCH` / `PACKAGES` / `NO_REFRESH_CHECK=1`）→ feeds → defconfig → 包 check/compile
- **rust 适配**：CI 环境变量 unset（rust bootstrap 检测）+ `download-ci-llvm=false`（sed 修复 feeds 中的 rust Makefile）
- **产物**：`.apk`（25.12 命名用连字符），收集到 Artifacts（保留 14 天）
- **首轮**约 2.5h（rust/host 工具链在镜像内），后续 push 约 10-25 分钟

触发：push 到 `main`（包目录有改动）或手动 workflow_dispatch。

## 快速接入编译树

```sh
# 1. 复制两包到 OpenWrt 25.12 源码树
cp -r openwrt-kiri/kiri         <openwrt>/package/kiri
cp -r openwrt-kiri/luci-app-kiri <openwrt>/package/luci-app-kiri

# 2. 启用
echo 'CONFIG_PACKAGE_kiri=y' >> .config
echo 'CONFIG_PACKAGE_luci-app-kiri=y' >> .config
make defconfig

# 3. 编译（首次会拉起 rust/host，较慢）
make package/kiri/compile -j$(nproc) V=s
make package/luci-app-kiri/compile -j$(nproc) V=s
```

## 依赖与部署前提

- **目标**：aarch64 / x86_64，1GB+ RAM，数据盘为 ext4/xfs/f2fs/btrfs（`data_root` 默认 `/opt/kiri`，需先挂载数据盘）
- **默认 `enabled='0'`**：安装后需在 LuCI 设置页启用引擎
- `kiri` 包依赖：kmod-veth、kmod-nft-core、kmod-nft-nat、kmod-nft-fib、kmod-nf-conntrack、kmod-nf-nat、firewall4、ca-bundle、libgcc1、docker-cli
- `luci-app-kiri` 依赖：kiri、luci-base、ucode + ucode-mod-socket/fs/uci
- 版本冻结在 kiri v0.3.4（2026-12-14）

## CLI 使用

kiri 的命令行是 docker CLI 的薄封装（`DOCKER_HOST` 指向 kiri socket），与 LuCI/API 等价。`kiri` 包依赖 docker-cli（单二进制），未安装时 CLI 报错提示。

## 现场验收

```sh
# fw4 规则（应 ≥ 4）
nft list chain inet fw4 forward | grep -c 'comment "kiri"'

# 服务与 API
/etc/init.d/kiri start
curl --unix-socket /var/run/kiri/docker.sock http://d/_ping   # OK

# 容器冒烟
DOCKER_HOST=unix:///var/run/kiri/docker.sock docker run --rm alpine echo ok
```

## 上游版本跟进（kiri v0.3.4）

- **API 1.48**（Docker 28.0 兼容）；`kiri_http.uc` 前缀同步 `/v1.48`
- **容器重命名**：`POST /containers/{id}/rename` → LuCI 详情页「重命名」按钮
- **容器地址池**：`GET/PUT /kiri/addresses` → 设置页「容器地址池」字段（新网络网段范围，私有网段）
- 其余 v0.3.3/v0.3.4 更新（插件平台、CRI v1、镜像仓库分组、Compose 变量）为桌面 UI/平台特性，不适用于 OpenWrt 包

## 已知设计取舍

- **API socket 仅 Unix**，rpcd（root）是唯一入口；不开放 TCP
- **端口默认只绑 LAN**：创建表单绑定范围默认 `lan`，可切 `loopback`/`all`；LAN 地址读不到且未显式指定时创建被拒绝
- **数据目录必须真实文件系统**：`kiri.init` 启动前校验挂载类型，overlay/ubifs/jffs2/tmpfs 拒绝启动
- **daemon.json 是 UCI 的纯函数**：每次引擎启动由 `regen_daemon_json.uc` 幂等重建
- **privileged 默认关闭**：`allow_privileged=1` 才在创建表单中出现，且带警告文案

## 与上游的差异点

| 上游行为 | 本包处理 |
|---|---|
| daemon.json 在 `~/.kiri/daemon.json` | 启动时由 `regen_daemon_json.uc` 从 UCI 幂等生成 `$data_root/daemon/.kiri/daemon.json` |
| socket 权限 0660, group=kiri 可选 | 未改动，默认 root-only；rpcd 走 root 执行 |
| 需要手动 `kiri daemon` | `kiri.init` 包装为 procd 单实例 + respawn |
| foreign forward 链有 "kiri" 规则即视为已放行 | **补丁 001**：fw4 的 forward 链要求 4 条规则齐全，不足时给出精确建议 |
| cgroup 控制器未沿链条下放 | **补丁 002**：从 kiri 向上逐级启用到 cgroup 根，修复容器内存/PIDs 统计为 0 |
