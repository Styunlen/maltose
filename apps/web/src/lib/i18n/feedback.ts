import { defineMessages } from "../i18n";

export const messages = {
  timeout: ["请求超时，请稍后重试", "The request timed out. Try again later."],
  network: ["网络异常，请检查网络连接", "Check your internet connection and try again."],
  request: ["请求失败 (HTTP {status})", "Request failed (HTTP {status})"],
  parse: ["响应解析失败", "Could not read the server response."],
  graphql: ["GraphQL 请求失败", "GraphQL request failed."],
  save: ["保存失败", "Could not save changes."],
  invalidEmoji: ["无效的表情", "Invalid emoji."],
  favorites: ["收藏保存失败", "Could not save favorites."],
  reaction: ["表情操作失败", "Could not update the reaction."],
  previewPack: ["指定的预览装饰包不存在", "This decoration pack is not available."],
  previewTime: ["模拟时间格式无效", "Invalid preview time format."],
  previewRange: ["模拟时间不在支持范围", "Preview time is out of range."],
} as const;

export const feedback = defineMessages(messages);
