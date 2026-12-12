# 纯 nginx 配置 Maltose 路径分流（通用版）

> 本文不包含任何具体服务器信息。请替换 `<...>` 和 `__PLACEHOLDER__`。

## 1. 目录

把模板渲染后放到 nginx 的 snippets 目录，例如：

```bash
sudo mkdir -p /etc/nginx/snippets/maltose
# 把 maltose-locations.conf / maltose-proxy-*.conf / maltose-fastcgi.conf
# 替换占位符后复制进去
```

内部 WordPress vhost 放到 nginx 的 vhost 包含目录，例如：

```text
/etc/nginx/conf.d/wordpress.internal.conf
```

确保主配置 `http {}` 已包含该目录：

```nginx
include /etc/nginx/conf.d/*.conf;
```

## 2. 站点 server block

在主域名的 server block 里加一行：

```nginx
include /etc/nginx/snippets/maltose/maltose-locations.conf;
```

并删除/注释原有的 WordPress `location / { try_files ... }`，避免与 include 里的 `location /` 重复。

保留原有的 TLS、HTTP→HTTPS、静态文件、PHP 等配置。`maltose-locations.conf` 使用 `^~` 前缀，会覆盖 PHP/静态正则对 Astro 和 WordPress 路径的误匹配。

## 3. 内部 WordPress vhost

用模板 `wordpress.internal.conf`，替换：

- `__DOMAIN__`：主域名
- `__WORDPRESS_ROOT__`：WordPress 根目录
- `__PHP_FPM_SOCK__`：PHP-FPM socket
- `__MALTOSE_NGINX_DIR__`：snippets 目录
- `__NGINX_CONF_DIR__`：nginx 配置目录
- `__LOG_DIR__`：日志目录

它只监听 `127.0.0.1:8082`，不要暴露到公网。

## 4. 测试

```bash
sudo nginx -t
sudo systemctl reload nginx
```

先用测试 vhost 或 `curl --resolve` 验证：

```bash
curl -k --resolve next.example.com:8443:127.0.0.1 \
  https://next.example.com:8443/
curl -k --resolve next.example.com:8443:127.0.0.1 \
  'https://next.example.com:8443/?maltose_head=1'
```

`?maltose_head=1` 返回 JSON 才说明 query 分流正常。

## 5. 回滚

删除站点 server block 里的 `include .../maltose-locations.conf;`，恢复原来的 WordPress `location /`，`nginx -t && systemctl reload nginx`。

## 6. 注意

- 内部 vhost 只监听 loopback。
- 不要把替换后的真实域名/路径/证书提交到公开仓库。
- `www`、额外域名、feed/sitemap/robots 的去向需要按站点实际需求确认。
- CDN realip、`X-Forwarded-*` 和安全头保持在公共 server block。
