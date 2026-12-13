import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card, Field, PageHeader, Switch, Toast } from "../components";
import { useSettingsForm } from "../lib/useSettingsForm";
import type { SocialLink } from "../lib/api";

function emptyLink(): SocialLink {
  return { label: "", url: "", iconType: "iconify", icon: "" };
}

export function SiteConfigPage() {
  const { form, users, saving, toast, setToast, set, save } = useSettingsForm();
  const [manualId, setManualId] = React.useState("");

  if (!form) {
    return (
      <PageHeader title="站点配置" description="作者卡、页面入口与评论设置" />
    );
  }

  const links = form.social_links;
  const ownerIds = form.owner_user_ids;
  const friendsPageUrl = form.friends_page_url ?? "";
  const aboutPageUrl = form.about_page_url ?? "";
  const navMenu = form.nav_menu ?? "primary";
  const htmlCacheMode = form.html_cache_mode ?? "swr";
  const htmlCacheMaxAge = form.html_cache_max_age ?? 30;
  const htmlCacheSwr = form.html_cache_swr ?? 120;
  const commentHistoryPublic = form.comment_history_public === 1;
  const groupTitlePresets = form.comment_group_title_presets ?? [];
  const knownUsers = new Map(users.map((user) => [user.id, user.name]));

  const updateLink = (index: number, patch: Partial<SocialLink>) => {
    const next = links.map((link, i) =>
      i === index ? { ...link, ...patch } : link,
    );
    set("social_links", next);
  };

  const removeLink = (index: number) => {
    set(
      "social_links",
      links.filter((_, i) => i !== index),
    );
  };

  const addLink = () => set("social_links", [...links, emptyLink()]);

  const toggleOwner = (id: number, checked: boolean) => {
    const next = checked
      ? Array.from(new Set([...ownerIds, id]))
      : ownerIds.filter((x) => x !== id);
    set("owner_user_ids", next);
  };

  return (
    <>
      <PageHeader
        title="站点配置"
        description="作者卡、页面入口与评论设置"
        actions={
          <Button
            onClick={() =>
              save({
                social_links: links,
                owner_user_ids: ownerIds,
                friends_page_url: friendsPageUrl,
                about_page_url: aboutPageUrl,
                nav_menu: navMenu,
                html_cache_mode: htmlCacheMode,
                html_cache_max_age: htmlCacheMaxAge,
                html_cache_swr: htmlCacheSwr,
                comment_history_public: commentHistoryPublic ? 1 : 0,
                comment_group_title: form.comment_group_title,
                comment_group_join_copy: form.comment_group_join_copy,
                comment_group_join_label: form.comment_group_join_label,
              })
            }
            disabled={saving}
          >
            {saving ? "保存中…" : "保存"}
          </Button>
        }
      />

      <Card className="mb-4">
        <div className="mb-1">
          <div className="text-sm font-semibold">顶部导航</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            选择前台顶部导航使用的菜单。默认使用主题的 primary 位置；选择「不显示」或该位置未绑定菜单时，前台不请求菜单。
          </div>
        </div>
        <Field
          label="导航菜单"
          description="菜单内容在「外观 → 菜单」中维护；这里只决定使用哪一个。"
        >
          <div className="flex items-center gap-2">
            <select
              value={navMenu}
              onChange={(e) => set("nav_menu", e.target.value)}
            >
              <option value="primary">默认（primary 位置）</option>
              <option value="0">不显示</option>
              {(form.nav_menus ?? []).map((menu) => (
                <option key={menu.id} value={String(menu.id)}>
                  {menu.name}
                </option>
              ))}
            </select>
            <a
              className="text-xs text-muted-foreground underline"
              href={`${window.location.origin}/wp-admin/nav-menus.php`}
              target="_blank"
              rel="noreferrer"
            >
              管理菜单
            </a>
          </div>
        </Field>
      </Card>

      <Card className="mb-4">
        <div className="mb-1">
          <div className="text-sm font-semibold">HTML 缓存策略</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            只影响公开内容页（文章/页面/归档/首页）；/me、/login、/search
            等用户页始终 no-cache。
          </div>
        </div>
        <Field
          label="策略"
          description="默认短 TTL + SWR，兼顾 CDN 加速与编辑可见性。"
        >
          <select
            value={htmlCacheMode}
            onChange={(e) =>
              set("html_cache_mode", e.target.value as "swr" | "no-cache")
            }
          >
            <option value="swr">短 TTL + SWR（推荐）</option>
            <option value="no-cache">no-cache（每次回源）</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="CDN 缓存秒数 (s-maxage)"
            description="默认 30；范围 1–3600。"
          >
            <input
              type="number"
              min={1}
              max={3600}
              value={htmlCacheMaxAge}
              disabled={htmlCacheMode === "no-cache"}
              onChange={(e) => set("html_cache_max_age", Number(e.target.value))}
            />
          </Field>
          <Field
            label="SWR 秒数"
            description="默认 120；0 表示不启用；范围 0–86400。"
          >
            <input
              type="number"
              min={0}
              max={86400}
              value={htmlCacheSwr}
              disabled={htmlCacheMode === "no-cache"}
              onChange={(e) => set("html_cache_swr", Number(e.target.value))}
            />
          </Field>
        </div>
        <div className="mt-2 rounded-lg border border-border p-3 text-xs text-muted-foreground">
          <p>
            <b>短 TTL + SWR</b>：CDN 缓存 N 秒；过期后先返回旧页并在后台刷新，最多再旧
            M 秒。编辑后通常 N 秒 + origin 60s SWR 窗口内可见；流量大时 origin
            压力最小。
          </p>
          <p className="mt-1">
            <b>no-cache</b>：CDN 可以存但每次使用前必须回源校验；EdgeOne 实测为
            MISS，编辑相对更及时；origin 每次 SSR（约 300–500ms），且
            ArticleBundle 仍有 60s SWR 窗口，绝对实时需另加保存失效。
          </p>
        </div>
      </Card>

      <Card className="mb-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">社交链接</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              图标类型选「图片 URL」时填写完整图片地址（https://…，建议正方形约
              48×48）；选「iconify 代号」时填写 Iconify 图标名（如
              mdi:github、simple-icons:bilibili），前台将渲染对应矢量图标。
            </div>
          </div>
          <Button variant="secondary" onClick={addLink}>
            <Plus className="size-4" />
            添加
          </Button>
        </div>

        {links.length === 0 && (
          <p className="py-4 text-sm text-muted-foreground">
            还没有社交链接，点击「添加」创建。
          </p>
        )}

        <div className="flex flex-col gap-3">
          {links.map((link, index) => (
            <div
              key={index}
              className="grid grid-cols-[repeat(4,minmax(0,1fr))_auto] items-end gap-2 rounded-lg border border-border p-3"
            >
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">平台名</span>
                <input
                  value={link.label}
                  placeholder="GitHub"
                  onChange={(e) => updateLink(index, { label: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">链接</span>
                <input
                  value={link.url}
                  placeholder="https://github.com/you"
                  onChange={(e) => updateLink(index, { url: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">图标类型</span>
                <select
                  value={link.iconType}
                  onChange={(e) =>
                    updateLink(index, {
                      iconType: e.target.value as SocialLink["iconType"],
                    })
                  }
                >
                  <option value="iconify">iconify 代号</option>
                  <option value="url">图片 URL</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">图标值</span>
                <input
                  value={link.icon}
                  placeholder={
                    link.iconType === "url"
                      ? "https://…/icon.png"
                      : "mdi:github"
                  }
                  onChange={(e) => updateLink(index, { icon: e.target.value })}
                />
              </label>
              <Button
                variant="ghost"
                onClick={() => removeLink(index)}
                aria-label={`删除 ${link.label || "该链接"}`}
                title="删除"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <Field
          label="博主账号"
          description="选中的用户将作为站点博主：前台侧栏作者卡展示其头像/昵称/简介，评论中显示「博主」徽章。可多选；也可手动添加 ID（即使该用户当前不存在）。"
        >
          <div className="flex flex-col gap-3">
            {ownerIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {ownerIds.map((id) => {
                  const name = knownUsers.get(id);
                  return (
                    <span
                      key={id}
                      className={
                        name
                          ? "inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary"
                          : "inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive"
                      }
                    >
                      #{id} {name ?? "用户不存在"}
                      <button
                        type="button"
                        onClick={() => toggleOwner(id, false)}
                        aria-label={`移除 ${id}`}
                        className="cursor-pointer opacity-70 hover:opacity-100"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="flex items-end gap-2">
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                手动添加用户 ID
                <input
                  type="number"
                  min={1}
                  value={manualId}
                  placeholder="例如 1"
                  className="w-32"
                  onChange={(e) => setManualId(e.target.value)}
                />
              </label>
              <Button
                variant="secondary"
                onClick={() => {
                  const id = Number.parseInt(manualId, 10);
                  if (!Number.isFinite(id) || id <= 0) {
                    setToast({ kind: "error", message: "请输入有效的用户 ID" });
                    return;
                  }
                  toggleOwner(id, true);
                  setManualId("");
                }}
              >
                添加 ID
              </Button>
            </div>

            <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto pr-1">
              {users.map((user) => (
                <label
                  key={user.id}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={ownerIds.includes(user.id)}
                    onChange={(e) => toggleOwner(user.id, e.target.checked)}
                  />
                  <span>{user.name}</span>
                  <span className="text-xs text-muted-foreground">
                    #{user.id}
                  </span>
                </label>
              ))}
              {users.length === 0 && (
                <span className="text-sm text-muted-foreground">
                  没有可选的用户。
                </span>
              )}
            </div>
          </div>
        </Field>
      </Card>

      <Card>
        <div className="mb-1">
          <div className="text-sm font-semibold">页面入口</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            移动端「我的」页的友链 / 关于入口。可填站内路径（以
            <code>/</code> 开头）或 http(s) 完整地址；留空使用默认
            <code> /warp-gate</code> 与 <code> /me-comments</code>。
          </div>
        </div>
        <Field
          label="友链页面地址"
          description="默认 /warp-gate（友链传送门页面，经 [...uri].astro 渲染）。"
        >
          <input
            value={friendsPageUrl}
            placeholder="/warp-gate"
            onChange={(e) => set("friends_page_url", e.target.value)}
          />
        </Field>
        <Field
          label="关于页面地址"
          description="默认 /me-comments（关于＆留言页面，经 [...uri].astro 渲染）。"
        >
          <input
            value={aboutPageUrl}
            placeholder="/me-comments"
            onChange={(e) => set("about_page_url", e.target.value)}
          />
        </Field>
      </Card>

      <Card className="mb-4">
        <div className="mb-3">
          <div className="text-sm font-semibold">评论区群聊文案</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            标题 / OTP 副句 / 加入按钮文案均可配置；留空由后端回退默认值。
            ReadingTools 入口仍使用「评论」文案。
          </div>
        </div>
        <Field
          label="群聊标题"
          description="用于群聊头部主标与相关 aria 文案，可从预设中选择或直接输入自定义标题。"
        >
          <input
            value={form.comment_group_title}
            list="comment-group-title-presets"
            placeholder="群聊"
            onChange={(e) => set("comment_group_title", e.target.value)}
          />
          <datalist id="comment-group-title-presets">
            {groupTitlePresets.map((preset) => (
              <option key={preset} value={preset} />
            ))}
          </datalist>
        </Field>
        <Field
          label="OTP 副句"
          description="未登录内嵌 OTP 加入卡的副句，默认「用邮箱验证码加入，和大家一起吐槽这篇」。"
        >
          <textarea
            value={form.comment_group_join_copy}
            rows={2}
            onChange={(e) => set("comment_group_join_copy", e.target.value)}
          />
        </Field>
        <Field
          label="加入按钮文案"
          description="登录未评论时发送按钮文案，默认「加入群聊」。"
        >
          <input
            value={form.comment_group_join_label}
            onChange={(e) => set("comment_group_join_label", e.target.value)}
          />
        </Field>
        <Field
          label="评论嵌套层数"
          description="来自 WordPress「设置 → 讨论」的 thread_comments_depth；此处只读，修改请到 WP 原生设置。"
        >
          <span className="inline-flex h-9 items-center text-sm text-muted-foreground">
            {form.thread_comments_depth}
          </span>
        </Field>
      </Card>

      <Card>
        <Field
          label="编辑历史默认公开"
          description="开启后，所有读者都能查看评论的编辑历史；关闭时仅评论作者与博主/管理员可见。评论作者仍可在自己的历史弹窗中逐条覆盖此默认值（跟随站点 / 公开 / 私密）。"
        >
          <Switch
            checked={commentHistoryPublic}
            onChange={(v) => set("comment_history_public", v ? 1 : 0)}
            label="编辑历史默认公开"
          />
        </Field>
      </Card>

      {toast && (
        <Toast
          kind={toast.kind}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}
    </>
  );
}
