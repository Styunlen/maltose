"use client";

import * as React from "react";

import { useMcAvatarVisibility } from "@/hooks/useMcAvatarVisibility";
import {
  MC_AVATAR_VISIBILITY_STORAGE_KEY,
  MC_AVATAR_VISIBLE_VALUE,
} from "@/lib/mc-avatar-visibility";

const Live2DAvatar = React.lazy(() => import("@/components/Live2DAvatar"));

// 低端设备判定：CPU 核心数少、内存小或开启省流量模式，任一满足即视为低端。
// 低端设备默认不自动挂载 3D 看板娘（省电、省主线程），用户显式打开仍会显示。
function isLowEndDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const cores = navigator.hardwareConcurrency;
  if (typeof cores === "number" && cores <= 4) return true;
  const memory = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;
  if (typeof memory === "number" && memory <= 4) return true;
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  if (connection?.saveData === true) return true;
  return false;
}

// 用户是否在设置里显式选择了「显示」（localStorage 写入 "visible"）。
function readExplicitVisible(): boolean {
  try {
    return (
      localStorage.getItem(MC_AVATAR_VISIBILITY_STORAGE_KEY) ===
      MC_AVATAR_VISIBLE_VALUE
    );
  } catch (error) {
    void error;
    return false;
  }
}

export default function LazyLive2DAvatar() {
  const [mounted, setMounted] = React.useState(false);
  const [visible] = useMcAvatarVisibility();
  const [isDesktop, setIsDesktop] = React.useState(false);
  // 初始 true：低端设备在判定完成前不渲染，避免挂载后立刻卸载的浪费。
  const [skipForLowEnd, setSkipForLowEnd] = React.useState(true);

  React.useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const update = () => setIsDesktop(desktop.matches);
    update();
    desktop.addEventListener("change", update);

    return () => desktop.removeEventListener("change", update);
  }, []);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  // 可见性变化时重新评估：低端设备只有在用户显式选择「visible」时才挂载。
  // 默认（无 localStorage 记录）保持 useMcAvatarVisibility 的 true 语义，
  // 但低端设备会被跳过。
  React.useEffect(() => {
    setSkipForLowEnd(isLowEndDevice() && !readExplicitVisible());
  }, [visible]);

  if (!mounted || !visible || !isDesktop || skipForLowEnd) return null;

  return (
    <React.Suspense fallback={null}>
      <Live2DAvatar />
    </React.Suspense>
  );
}
