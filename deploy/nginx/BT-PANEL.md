# 宝塔面板配置 Maltose 路径分流（通用版）

> 本文不包含任何具体服务器信息。请把 `<...>` 和 `__PLACEHOLDER__` 换成你自己的值。
>
> 目标：主域名默认走 Astro，WordPress 继续提供后台、REST/GraphQL、媒体、feed/sitemap 和插件端点。

## 0. 先备份

1. 宝塔 → 网站 → 你的站点 → 设置 → **伪静态**：把当前规则完整复制保存。
2. 备份站点配置文件（路径以宝塔面板显示为准）。
3. 记录当前 `nginx -t` 结果。

## 1. 准备 include 文件

在宝塔的 nginx vhost 目录下建一个子目录，例如：

```text
/www/server/panel/vhost/nginx/maltose/
```

把模板目录里的这些文件放进去（替换占位符后）：

- `maltose-locations.conf`
- `maltose-proxy-astro.conf`
- `maltose-proxy-wp.conf`
- `maltose-fastcgi.conf`

其中 `__MALTOSE_NGINX_DIR__` 就填这个目录。

## 2. 新建内部 WordPress vhost

在宝塔的 nginx vhost 目录下新建一个文件，例如：

```text
/www/server/panel/vhost/nginx/wordpress.internal.conf
```

内容用模板 `wordpress.internal.conf`，替换：

- `__DOMAIN__`：你的主域名
- `__WORDPRESS_ROOT__`：宝塔站点根目录
- `__PHP_FPM_SOCK__`：站点配置里 `fastcgi_pass` 的 socket
- `__MALTOSE_NGINX_DIR__`：第 1 步的目录
- `__NGINX_CONF_DIR__`：宝塔 nginx 配置目录
- `__LOG_DIR__`：宝塔日志目录

说明：

- 它只监听 `127.0.0.1:8082`，公网访问不到。
- 宝塔主配置通常已有 `include /www/server/panel/vhost/nginx/*.conf;`，这个文件会自动加载；**不要**再把它加到站点配置里。
- 它让 WordPress 认为请求是 HTTPS，避免公共 vhost 代理回自身产生 301 循环。

加完后先测试并重载：

```bash
nginx -t && systemctl reload nginx
```

此时公网主域名仍然完全由 WordPress 提供，没有切流。

## 3. 新建测试 vhost（建议）

在同一个 vhost 目录下新建：

```text
/www/server/panel/vhost/nginx/wordpress.test-next.conf
```

内容用模板 `wordpress.test-next.conf`，替换 `__DOMAIN__`、证书路径、`__MALTOSE_NGINX_DIR__`、`__LOG_DIR__`。它只监听 `127.0.0.1:8443`，不需要 DNS 或 CDN 改动。

重载后在本机测试（把 `next.example.com` 换成你的测试名）：

```bash
curl -k --resolve next.example.com:8443:127.0.0.1 \
  https://next.example.com:8443/

curl -k --resolve next.example.com:8443:127.0.0.1 \
  'https://next.example.com:8443/?maltose_head=1'

curl -k --resolve next.example.com:8443:127.0.0.1 \
  https://next.example.com:8443/wp-login.php
```

`?maltose_head=1` 只是示例，请换成你环境中真实存在的文章/页面 ID；它必须返回 JSON，而不是 Astro HTML。如果返回 Astro 页面，先不要切公网。

## 4. 切换公网：只改伪静态

> 公共 `server {}` 块**不需要改**：保留原来的 `#REWRITE-START` include，只改它指向的伪静态内容。这样宝塔保存站点配置时不会把你的 vhost 覆盖回 WordPress。

宝塔 → 网站 → 你的站点 → 设置 → **伪静态** → **自定义**，内容替换为一行：

```nginx
include __MALTOSE_NGINX_DIR__/maltose-locations.conf;
```

把 `__MALTOSE_NGINX_DIR__` 换成第 1 步的目录。

保存后：

```bash
nginx -t && systemctl reload nginx
```

**不要选 WordPress 预设**：它会重新生成 `location / { try_files ... }`，与 include 里的 `location /` 冲突，`nginx -t` 会报 duplicate location。

## 5. 公网验证

```bash
curl -I https://example.com/
curl -I https://example.com/archives/post-1.html
curl -I https://example.com/wp-login.php
curl -s 'https://example.com/?maltose_head=1' | head -c 200
```

重点看：

- 首页/文章是 Astro；
- `/wp-login.php` 是 WordPress；
- `?maltose_head=1` 返回 JSON；
- 页面 CSS/JS 无 404。

## 6. 回滚

宝塔 → 网站 → 你的站点 → 设置 → 伪静态，恢复第 0 步保存的规则（或 WordPress 预设），保存并重载。

回滚后公网立即回到 WordPress。内部 vhost 和测试 vhost 可以保留，不影响线上；确认稳定后再删除测试 vhost。

## 7. 注意事项

- 同一站点配置里的其他域名会一起走 Astro；如不希望，需要单独拆 server block。
- `www` 的 301 规则保持不变。
- `/feed`、`/robots.txt`、`/wp-sitemap*` 先交给 WordPress；以后要 Astro 接管时再删对应 location。
- 宝塔以后重新保存伪静态会重写伪静态文件；如果再次选择 WordPress 预设，需要重新替换成上面的 include。
- 真实 IP：公共 vhost 应保留 CDN 的 realip 配置；内部 vhost 通过 `X-Real-IP` 还原 `REMOTE_ADDR`，评论 geo/限流仍用 `X-Forwarded-For`。
- 如果宝塔的“伪静态”不允许 `include`，退回到文件方式：把 `maltose-locations.conf` 的内容直接粘贴到自定义伪静态里，仍然不要保留 WordPress 的 `location /`。
