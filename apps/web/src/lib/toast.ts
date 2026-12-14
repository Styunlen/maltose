import { Toast } from "@animate-ui/react/primitives/base-ui/toast";

/**
 * Site-wide imperative toast API.
 *
 * The manager lives at module scope so Astro islands outside LayoutShell
 * (comments, auth, notification streams) can enqueue toasts into the single
 * <Toaster> mounted by LayoutShell.
 */
export const toastManager = Toast.createToastManager();

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  title: string;
  description?: string;
  type?: "success" | "error" | "info" | "warning" | "loading";
  timeout?: number;
  action?: ToastAction;
  priority?: "low" | "high";
}

type HelperOptions = Omit<ToastOptions, "title" | "type">;

export interface ToastFn {
  (options: ToastOptions): string;
  success: (
    title: string,
    description?: string,
    options?: HelperOptions,
  ) => string;
  error: (
    title: string,
    description?: string,
    options?: HelperOptions,
  ) => string;
  info: (
    title: string,
    description?: string,
    options?: HelperOptions,
  ) => string;
  warning: (
    title: string,
    description?: string,
    options?: HelperOptions,
  ) => string;
  dismiss: (id?: string) => void;
}

const toastFn = ((options: ToastOptions): string =>
  toastManager.add({
    title: options.title,
    description: options.description,
    type: options.type ?? "info",
    timeout: options.timeout ?? 5000,
    priority: options.priority ?? "low",
    actionProps: options.action
      ? {
          children: options.action.label,
          onClick: options.action.onClick,
        }
      : undefined,
  })) as ToastFn;

toastFn.success = (title, description, options = {}) =>
  toastFn({ ...options, title, description, type: "success" });
toastFn.error = (title, description, options = {}) =>
  toastFn({
    ...options,
    title,
    description,
    type: "error",
    timeout: options.timeout ?? 8000,
  });
toastFn.info = (title, description, options = {}) =>
  toastFn({ ...options, title, description, type: "info" });
toastFn.warning = (title, description, options = {}) =>
  toastFn({ ...options, title, description, type: "warning" });
toastFn.dismiss = (id?: string) => toastManager.close(id);

export const toast = toastFn;
