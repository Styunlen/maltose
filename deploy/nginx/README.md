# Maltose nginx 路径分流模板

> 这是通用模板，不是可直接运行的配置。把 `__PLACEHOLDER__` 替换为你自己的值；不要把替换后的文件提交到仓库。
>
> 宝塔面板用户看 [BT-PANEL.md](./BT-PANEL.md)；纯 nginx 用户看 [PLAIN-NGINX.md](./PLAIN-NGINX.md)。

## 占位符

| 占位符 | 含义 | 示例 |
|---|---|---|
| `__DOMAIN__` | 对外主域名 | `example.com` |
| `__WORDPRESS_ROOT__` | WordPress 安装根目录 | `/var/www/wordpress` |
| `__PHP_FPM_SOCK__` | PHP-FPM Unix socket | `/run/php/php-fpm.sock` |
| `__MALTOSE_NGINX_DIR__` | 存放本目录 include 文件的目录 | `/etc/nginx/snippets/maltose` |
| `__NGINX_CONF_DIR__` | nginx 配置目录（含 `pathinfo.conf`） | `/etc/nginx` |
| `__LOG_DIR__` | nginx 日志目录 | `/var/log/nginx` |
| `__CERT_FULLCHAIN__` | 测试 vhost 的证书链（可选） | `/etc/ssl/certs/example.pem` |
| `__CERT_KEY__` | 测试 vhost 的私钥（可选） | `/etc/ssl/private/example.key` |

## 结构

- 公共域名默认走 Astro（`127.0.0.1:8080`）。
- WordPress 后台/API/媒体/feed/sitemap 走内部 vhost（`127.0.0.1:8082`）。
- 内部 vhost 只监听 loopback，避免公共 vhost 代理回自身造成 HTTPS 重定向循环。
- `?preview*`、`?p=`、`?rest_route=`、`?maltose_head*`、`?photocrati_ajax`、`?nggallery` 等 query 入口走 WordPress。

## 文件

| 文件 | 用途 |
|---|---|
| `maltose-locations.conf` | 公共 server 内的路径分流 |
| `maltose-proxy-astro.conf` | Astro 代理头 |
| `maltose-proxy-wp.conf` | 内部 WordPress 代理头 |
| `maltose-fastcgi.conf` | 内部 WordPress 的 FastCGI 参数（强制 HTTPS） |
| `wordpress.internal.conf` | 内部 WordPress vhost |
| `wordpress.test-next.conf` | 可选的 loopback 测试 vhost |

## 渲染示例

```bash
sed \
  -e 's|__DOMAIN__|example.com|g' \
  -e 's|__WORDPRESS_ROOT__|/var/www/wordpress|g' \
  -e 's|__PHP_FPM_SOCK__|/run/php/php-fpm.sock|g' \
  -e 's|__MALTOSE_NGINX_DIR__|/etc/nginx/snippets/maltose|g' \
  -e 's|__NGINX_CONF_DIR__|/etc/nginx|g' \
  -e 's|__LOG_DIR__|/var/log/nginx|g' \
  deploy/nginx/maltose-locations.conf > /etc/nginx/snippets/maltose/maltose-locations.conf
```

其余文件同理。替换后先 `nginx -t`，再 reload。

## 安全提示

- 不要把替换后的配置、真实域名、服务器路径或证书路径提交到公开仓库。
- 内部 vhost 只监听 `127.0.0.1`，不要暴露到公网。
- `wordpress.test-next.conf` 仅用于本机 `curl --resolve` 测试，切流后删除。
