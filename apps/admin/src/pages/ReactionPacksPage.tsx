import * as React from "react";
import { ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  Button,
  Card,
  Field,
  PageHeader,
  Switch,
  TextInput,
} from "../components";
import { toast } from "../lib/toast";
import {
  adminApi,
  type ReactionEmojiPack,
  type ReactionPackEmoji,
} from "../lib/api";
import { tAdmin as t } from "../lib/i18n";

type EmojiDraft = {
  id: number | null;
  packId: number;
  name: string;
  keywords: string;
  attachmentId: number;
  attachmentUrl: string;
  customId: string;
  enabled: boolean;
  sortOrder: number;
};

function pickMediaImage(): Promise<{ id: number; url: string } | null> {
  return new Promise((resolve) => {
    const wp = (window as unknown as { wp?: any }).wp;
    if (!wp || typeof wp.media !== "function") {
      toast.error(t("reaction.mediaMissing"));
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (value: { id: number; url: string } | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const frame = wp.media({
      title: t("reaction.chooseImageTitle"),
      button: { text: t("reaction.useImage") },
      library: { type: "image" },
      multiple: false,
    });
    // Kadence Blocks injects a higher-priority Pexels tab into the Select
    // frame's router. If that tab becomes active on open, the WordPress media
    // library grid and its confirm toolbar are hidden; always land on the
    // built-in library so the confirm button is visible.
    frame.on("open", () => {
      try {
        const root = (frame.$el?.[0] ?? document) as ParentNode;
        const browseTab = root.querySelector?.(
          ".media-router #menu-item-browse",
        ) as HTMLElement | null;
        if (browseTab && !browseTab.classList.contains("active")) {
          browseTab.click();
        }
      } catch {
        // Best-effort tab switch; the library grid remains usable manually.
      }
    });
    frame.on("select", () => {
      const attachment = frame.state().get("selection").first()?.toJSON();
      if (attachment?.id) {
        finish({
          id: Number(attachment.id),
          url: String(
            attachment.sizes?.thumbnail?.url ||
              attachment.sizes?.medium?.url ||
              attachment.url ||
              "",
          ),
        });
      } else {
        finish(null);
      }
    });
    frame.on("close", () => {
      // WordPress fires `close` before `select` when the toolbar confirm
      // button is clicked; defer the cancel path so a selection can win.
      window.setTimeout(() => finish(null), 0);
    });
    frame.open();
  });
}

function PackCard({
  pack,
  onChanged,
  onEditEmoji,
  onAddEmoji,
}: {
  pack: ReactionEmojiPack;
  onChanged: () => void;
  onEditEmoji: (pack: ReactionEmojiPack, emoji: ReactionPackEmoji) => void;
  onAddEmoji: (pack: ReactionEmojiPack) => void;
}) {
  const [name, setName] = React.useState(pack.name);
  const [sort, setSort] = React.useState(String(pack.sortOrder));
  const [pickerScale, setPickerScale] = React.useState(
    String(pack.pickerScale ?? 100),
  );
  const [pickerSizePx, setPickerSizePx] = React.useState(
    pack.pickerSizePx == null ? "" : String(pack.pickerSizePx),
  );
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setName(pack.name);
    setSort(String(pack.sortOrder));
    setPickerScale(String(pack.pickerScale ?? 100));
    setPickerSizePx(
      pack.pickerSizePx == null ? "" : String(pack.pickerSizePx),
    );
  }, [pack.name, pack.sortOrder, pack.pickerScale, pack.pickerSizePx]);

  const savePack = async (payload: {
    name?: string;
    enabled?: boolean;
    sortOrder?: number;
    pickerScale?: number;
    pickerSizePx?: number | null;
  }) => {
    setBusy(true);
    try {
      await adminApi.updateReactionPack(pack.id, payload);
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reaction.saveError"));
      setName(pack.name);
      setSort(String(pack.sortOrder));
      setPickerScale(String(pack.pickerScale ?? 100));
      setPickerSizePx(
        pack.pickerSizePx == null ? "" : String(pack.pickerSizePx),
      );
    } finally {
      setBusy(false);
    }
  };

  const commitPickerScale = () => {
    const raw = Number(pickerScale);
    if (!Number.isFinite(raw)) {
      setPickerScale(String(pack.pickerScale ?? 100));
      return;
    }
    const value = Math.min(400, Math.max(80, Math.round(raw)));
    setPickerScale(String(value));
    if (value === (pack.pickerScale ?? 100)) return;
    void savePack({ pickerScale: value });
  };

  const commitPickerSizePx = () => {
    const trimmed = pickerSizePx.trim();
    if (trimmed === "") {
      setPickerSizePx("");
      if (pack.pickerSizePx == null) return;
      void savePack({ pickerSizePx: null });
      return;
    }
    const raw = Number(trimmed);
    if (!Number.isFinite(raw)) {
      setPickerSizePx(
        pack.pickerSizePx == null ? "" : String(pack.pickerSizePx),
      );
      return;
    }
    const value = Math.min(200, Math.max(16, Math.round(raw)));
    setPickerSizePx(String(value));
    if (value === pack.pickerSizePx) return;
    void savePack({ pickerSizePx: value });
  };

  const commitName = () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === pack.name) {
      setName(pack.name);
      return;
    }
    void savePack({ name: trimmed });
  };

  const commitSort = () => {
    const value = Number(sort);
    if (!Number.isFinite(value) || value === pack.sortOrder) {
      setSort(String(pack.sortOrder));
      return;
    }
    void savePack({ sortOrder: Math.trunc(value) });
  };

  const removePack = async () => {
    if (!window.confirm(t("reaction.deletePack", { name: pack.name }))) return;
    try {
      await adminApi.deleteReactionPack(pack.id);
      toast.success(t("reaction.deleted"));
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reaction.deleteError"));
    }
  };

  const removeEmoji = async (emoji: ReactionPackEmoji) => {
    if (!window.confirm(t("reaction.deleteEmoji", { name: emoji.name }))) return;
    try {
      await adminApi.deleteReactionEmoji(emoji.id);
      toast.success(t("reaction.emojiDeleted"));
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reaction.deleteError"));
    }
  };

  const toggleEmoji = async (emoji: ReactionPackEmoji, enabled: boolean) => {
    try {
      await adminApi.updateReactionEmoji(emoji.id, { enabled });
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reaction.saveError"));
    }
  };

  return (
    <Card className="mb-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <TextInput
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            }
          }}
          disabled={busy}
          className="max-w-xs font-semibold"
          aria-label={t("表情包名称")}
        />
        <label className="flex items-center gap-2 text-xs text-muted-foreground">

          {t("排序")}
          <TextInput
            type="number"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            onBlur={commitSort}
            disabled={busy}
            className="w-20"
            aria-label={t("表情包排序")}
          />
        </label>
        <label
          className="flex items-center gap-2 text-xs text-muted-foreground"
          title={t("控制表情选择器网格密度（每列最小宽度）；未填固定像素时也联动图片大小；范围 80–400%")}
        >

          {t("网格缩放")}
          <TextInput
            type="number"
            min={80}
            max={400}
            step={5}
            value={pickerScale}
            onChange={(event) => setPickerScale(event.target.value)}
            onBlur={commitPickerScale}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
            }}
            disabled={busy}
            className="w-20"
            aria-label={t("表情包网格缩放百分比")}
          />
          <span>%</span>
        </label>
        <label
          className="flex items-center gap-2 text-xs text-muted-foreground"
          title={t("固定表情选择器内图片的显示尺寸；范围 16–200 px，留空则跟随网格缩放；图片大于网格单元时会自动撑开网格")}
        >

          {t("表情像素")}
          <TextInput
            type="number"
            min={16}
            max={200}
            step={4}
            placeholder={t("跟随缩放")}
            value={pickerSizePx}
            onChange={(event) => setPickerSizePx(event.target.value)}
            onBlur={commitPickerSizePx}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
            }}
            disabled={busy}
            className="w-24"
            aria-label={t("表情包固定像素大小")}
          />
          <span>px</span>
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">

          {t("启用")}
          <Switch
            checked={pack.enabled}
            label={t("reaction.enableLabel", { name: pack.name })}
            onChange={(value) => void savePack({ enabled: value })}
          />
        </label>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" onClick={removePack} title={t("删除表情包")}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <div className="mb-4 rounded-lg bg-muted/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">{t("网格缩放")}</span>{" "}

        {t("调整表情选择器网格密度与列数（80–400%）；")}{" "}
        <span className="font-medium text-foreground">{t("表情像素")}</span>{" "}

        {t("固定图片显示大小（16–200 px，留空跟随缩放）；图片大于网格单元时会自动撑开网格。")}
      </div>

      {pack.emojis.length === 0 ? (
        <p className="py-3 text-xs text-muted-foreground">

          {t("这个表情包还没有表情。")}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {pack.emojis.map((emoji) => (
            <div
              key={emoji.id}
              className="flex items-center gap-3 rounded-lg border border-border p-3"
            >
              <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted">
                {emoji.url ? (
                  <img
                    src={emoji.url}
                    alt={emoji.name}
                    className="size-9 object-contain"
                    loading="lazy"
                  />
                ) : (
                  <span className="text-[10px] text-muted-foreground">{t("无图")}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">
                  {emoji.name || t("（未命名）")}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {emoji.key}
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <Switch
                    checked={emoji.enabled}
                    label={t("reaction.enableLabel", { name: emoji.name })}
                    onChange={(value) => void toggleEmoji(emoji, value)}
                  />
                  <button
                    type="button"
                    className="ml-auto inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    title={t("编辑")}
                    aria-label={t("编辑表情")}
                    onClick={() => onEditEmoji(pack, emoji)}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                    title={t("删除")}
                    aria-label={t("删除表情")}
                    onClick={() => void removeEmoji(emoji)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4">
        <Button variant="secondary" onClick={() => onAddEmoji(pack)}>
          <Plus className="size-4" />

          {t("添加表情")}
        </Button>
      </div>
    </Card>
  );
}

export function ReactionPacksPage() {
  const [packs, setPacks] = React.useState<ReactionEmojiPack[] | null>(null);
  const [creatingPack, setCreatingPack] = React.useState(false);
  const [packName, setPackName] = React.useState("");
  const [savingPack, setSavingPack] = React.useState(false);
  const [draft, setDraft] = React.useState<EmojiDraft | null>(null);
  const [savingEmoji, setSavingEmoji] = React.useState(false);

  const load = React.useCallback(() => {
    adminApi
      .listReactionPacks()
      .then(({ packs: list }) => setPacks(list))
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : t("reaction.loadError")),
      );
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const createPack = async () => {
    const name = packName.trim();
    if (!name) {
      toast.error(t("reaction.nameRequired"));
      return;
    }
    setSavingPack(true);
    try {
      await adminApi.createReactionPack({ name, enabled: true });
      toast.success(t("reaction.created"));
      setPackName("");
      setCreatingPack(false);
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reaction.createError"));
    } finally {
      setSavingPack(false);
    }
  };

  const openAddEmoji = (pack: ReactionEmojiPack) => {
    setDraft({
      id: null,
      packId: pack.id,
      name: "",
      keywords: "",
      attachmentId: 0,
      attachmentUrl: "",
      customId: "",
      enabled: true,
      sortOrder: 0,
    });
  };

  const openEditEmoji = (
    pack: ReactionEmojiPack,
    emoji: ReactionPackEmoji,
  ) => {
    setDraft({
      id: emoji.id,
      packId: emoji.packId || pack.id,
      name: emoji.name,
      keywords: emoji.keywords,
      attachmentId: emoji.attachmentId,
      attachmentUrl: emoji.url,
      customId: emoji.emojiKey,
      enabled: emoji.enabled,
      sortOrder: emoji.sortOrder,
    });
  };

  const patchDraft = (next: Partial<EmojiDraft>) =>
    setDraft((prev) => (prev ? { ...prev, ...next } : prev));

  const chooseImage = async () => {
    const picked = await pickMediaImage();
    if (picked) {
      patchDraft({ attachmentId: picked.id, attachmentUrl: picked.url });
    }
  };

  const saveEmoji = async () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.error(t("reaction.emojiNameRequired"));
      return;
    }
    if (!draft.attachmentId) {
      toast.error(t("reaction.emojiImageRequired"));
      return;
    }
    setSavingEmoji(true);
    try {
      const payload = {
        name: draft.name.trim(),
        keywords: draft.keywords.trim(),
        attachmentId: draft.attachmentId,
        enabled: draft.enabled,
        sortOrder: draft.sortOrder,
        ...(draft.id === null && draft.customId.trim()
          ? { customId: draft.customId.trim() }
          : {}),
      };
      if (draft.id === null) {
        await adminApi.createReactionEmoji(draft.packId, payload);
        toast.success(t("reaction.emojiAdded"));
      } else {
        await adminApi.updateReactionEmoji(draft.id, payload);
        toast.success(t("reaction.emojiSaved"));
      }
      setDraft(null);
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reaction.saveError"));
    } finally {
      setSavingEmoji(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("互动表情")}
        description={t("管理自定义 reaction 表情包：前台按表情包分组展示，支持后台增删改、启停与排序。每个表情包可分别设置选择器网格缩放（80–400%）与可选固定像素大小（16–200 px），不影响 reaction 胶囊。")}
        actions={
          <Button onClick={() => setCreatingPack(true)} disabled={creatingPack}>
            <Plus className="size-4" />

            {t("新建表情包")}
          </Button>
        }
      />

      {creatingPack && (
        <Card className="mb-4">
          <div className="mb-3 text-sm font-semibold">{t("新建表情包")}</div>
          <Field label={t("表情包名称")}>
            <TextInput
              value={packName}
              onChange={(event) => setPackName(event.target.value)}
              placeholder={t("例如：日常、猫咪、摸鱼")}
              maxLength={80}
              autoFocus
            />
          </Field>
          <div className="mt-2 flex gap-2">
            <Button onClick={createPack} disabled={savingPack}>
              {savingPack ? t("创建中…") : t("创建")}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setCreatingPack(false);
                setPackName("");
              }}
            >

              {t("取消")}
            </Button>
          </div>
        </Card>
      )}

      {packs === null && (
        <Card>
          <p className="py-2 text-sm text-muted-foreground">{t("加载中…")}</p>
        </Card>
      )}
      {packs && packs.length === 0 && (
        <Card>
          <p className="py-2 text-sm text-muted-foreground">

            {t("还没有自定义表情包，点击右上角「新建表情包」开始添加。")}
          </p>
        </Card>
      )}
      {packs?.map((pack) => (
        <PackCard
          key={pack.id}
          pack={pack}
          onChanged={load}
          onEditEmoji={openEditEmoji}
          onAddEmoji={openAddEmoji}
        />
      ))}

      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-semibold">
                {draft.id === null ? t("添加表情") : t("编辑表情")}
              </div>
              <button
                type="button"
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() => setDraft(null)}
                aria-label={t("关闭")}
              >
                <X className="size-4" />
              </button>
            </div>

            <Field label={t("表情图片")}>
              <div className="flex items-center gap-3">
                <div className="flex size-16 items-center justify-center rounded-lg border border-border bg-muted">
                  {draft.attachmentUrl ? (
                    <img
                      src={draft.attachmentUrl}
                      alt={t("表情预览")}
                      className="size-14 object-contain"
                    />
                  ) : (
                    <ImagePlus className="size-5 text-muted-foreground" />
                  )}
                </div>
                <Button variant="secondary" onClick={() => void chooseImage()}>

                  {t("从媒体库选择")}
                </Button>
              </div>
            </Field>
            <Field label={t("名称")} description={t("显示在提示与搜索中。")}>
              <TextInput
                value={draft.name}
                onChange={(event) => patchDraft({ name: event.target.value })}
                maxLength={80}
                placeholder={t("例如：猫猫点赞")}
              />
            </Field>
            <Field
              label={t("关键词")}
              description={t("空格或逗号分隔，用于表情选择器搜索。")}
            >
              <TextInput
                value={draft.keywords}
                onChange={(event) =>
                  patchDraft({ keywords: event.target.value })
                }
                maxLength={160}
                placeholder="cat good ok"
              />
            </Field>
            <Field
              label={t("自定义 ID")}
              description={
                draft.id === null
                  ? t("可选，留空则使用媒体库附件 ID；创建后不可修改。")
                  : t("reaction.customIdEditHelp", { value: draft.customId || t("reaction.currentAttachmentId") })
              }
            >
              <TextInput
                value={draft.customId}
                onChange={(event) =>
                  patchDraft({ customId: event.target.value })
                }
                disabled={draft.id !== null}
                placeholder={t("留空使用附件 ID")}
                maxLength={64}
                spellCheck={false}
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label={t("启用")}>
                <Switch
                  checked={draft.enabled}
                  label={t("启用表情")}
                  onChange={(value) => patchDraft({ enabled: value })}
                />
              </Field>
              <Field label={t("排序")}>
                <TextInput
                  type="number"
                  value={String(draft.sortOrder)}
                  onChange={(event) =>
                    patchDraft({ sortOrder: Number(event.target.value) || 0 })
                  }
                />
              </Field>
            </div>
            <div className="mt-2 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDraft(null)}>

                {t("取消")}
              </Button>
              <Button onClick={saveEmoji} disabled={savingEmoji}>
                {savingEmoji ? t("保存中…") : t("保存")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
