"use client";

import * as React from "react";
import { Toast } from "@animate-ui/react/primitives/base-ui/toast";
import { toastManager } from "@/lib/toast";
import Toaster from "@/components/Toaster";

/**
 * One provider for the whole site. The manager is module-scoped so any Astro
 * island can enqueue without receiving the React context.
 */
export default function ToastProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Toast.Provider toastManager={toastManager} limit={3} timeout={5000}>
      {children}
      <Toaster />
    </Toast.Provider>
  );
}
