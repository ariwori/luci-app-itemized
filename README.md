# luci-app-itemized

给 ImmortalWrt / OpenWrt 的 LuCI 添加一个简单的 **Itemized 服务管理页**。

这个页面只管理系统服务并下载本地 HTTPS 根证书，不提供库存、分类、价格、标签等 Itemized 业务界面。

冰箱看板已拆分到独立插件：[luci-app-itemized-kindle](https://github.com/ariwori/luci-app-itemized-kindle)。

从包含看板的旧版本升级时，请先更新本插件到当前服务管理版本，再安装看板插件。

![Itemized 服务管理](screenshots/itemized-service.png)

## 功能

- 查看服务运行状态和进程 PID
- 查看开机自启状态
- 启动、停止、重启服务
- 启用、禁用开机自启
- 显示服务环境变量中的 `BASE_URL`，可一键打开 Itemized Web 界面
- 下载 Itemized 本地 HTTPS 根证书，便于手机、平板或电脑信任 HTTPS 地址
- 状态每 10 秒自动刷新

## 前提

- 路由器上已经部署 Itemized，并有可用的 `/etc/init.d/itemized`
- 路由器的 Itemized HTTPS 站点使用本地 CA，根证书位于 `/etc/nginx/certs/itemized-ca.crt`
- 已安装 LuCI，使用 JS 视图（在 ImmortalWrt 25.12.2 / LuCI 上测试）

## 安装

### 直接复制文件

在本仓库根目录执行（把 `root@192.168.50.2` 换成你的路由器地址）：

```sh
tar -C htdocs -cf - luci-static | ssh root@192.168.50.2 'tar -xf - -C /www'
tar -C root -cf - usr | ssh root@192.168.50.2 'tar -xf - -C /'
ssh root@192.168.50.2 'chown root:root /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json; chmod 644 /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json; rm -f /tmp/luci-indexcache*; /etc/init.d/rpcd reload'
```

也可以直接运行仓库里的安装脚本：

```sh
./install.sh root@192.168.50.2
```

然后刷新 LuCI，菜单应该会出现在 **服务 → Itemized**。

如果菜单没有出现，请退出 LuCI 后重新登录一次。新 ACL 需要重新登录才会进入当前会话。

如果通过浏览器访问的是 HTTPS 版本的 LuCI，`fs.exec` 仍由后端执行，无需额外配置。

### 通过 OpenWrt SDK 构建

把本仓库放到 OpenWrt/ImmortalWrt 的 `package/` 目录下，例如：

```sh
cd openwrt/package
git clone https://github.com/ariwori/luci-app-itemized.git
cd ..
make menuconfig   # 选中 LuCI -> Applications -> luci-app-itemized
make package/luci-app-itemized/compile V=s
```

## 根证书下载

管理页的“HTTPS 根证书”区域提供“下载根证书”按钮，读取并下载：

`/etc/nginx/certs/itemized-ca.crt`

页面只读取这一份公开根证书，不会读取同目录下的私钥。下载后可在设备上按系统提示安装并启用信任，例如：

- iPhone / iPad：在“设置 → 已下载描述文件”中安装，再到“设置 → 通用 → 关于本机 → 证书信任设置”开启完全信任。
- Android：在“设置 → 安全 → 加密与凭据 → 安装证书 → CA 证书”中选择 `itemized-ca.crt`。
- Windows / macOS：导入“受信任的根证书颁发机构”或“系统”钥匙串，并设为信任。

根证书路径在页面脚本和 ACL 中固定；如果部署时使用其他路径，需要同时修改这两处并重新登录 LuCI。

## 工作方式

- 页面通过 ubus 查询 `service list` 获取 Itemized 的运行状态
- 通过 `/etc/init.d/itemized` 执行服务操作
- 通过 LuCI 文件接口读取 `/etc/nginx/certs/itemized-ca.crt` 提供根证书下载
- ACL 文件声明了对 `/etc/init.d/itemized` 各动作的最小执行权限，以及根证书的单文件读取权限

服务本身仍由 `/etc/init.d/itemized` 管理；本应用不修改 Itemized 的配置、数据库或二进制文件。

## 许可

MIT
