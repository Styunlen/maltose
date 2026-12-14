import { Toast } from "@animate-ui/react/primitives/base-ui/toast";

/**
 * App-wide imperative toast API for the admin app.
 *
 * The manager lives at module scope so any page/hook (which are rendered far
 * below the provider) can enqueue toasts into the single <Toaster> mounted by
 * App.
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

const addToast = (options: ToastOptions): string =>
  toastManager.add({
    title: options.title,
    description: options.description,
    type: options.type ?? "info",
    timeout: options.timeout ?? 4000,
    priority: options.priority ?? "low",
    actionProps: options.action
      ? {
          children: options.action.label,
          onClick: options.action.onClick,
        }
      : undefined,
  });

export const toast: ToastFn = Object.assign(addToast, {
  success: (title: string, description?: string, options: HelperOptions = {}) =>
    addToast({ ...options, title, description, type: "success" }),
  error: (title: string, description?: string, options: HelperOptions = {}) =>
    addToast({
      ...options,
      title,
      description,
      type: "error",
      timeout: options.timeout ?? 8000,
    }),
  info: (title: string, description?: string, options: HelperOptions = {}) =>
    addToast({ ...options, title, description, type: "info" }),
  warning: (title: string, description?: string, options: HelperOptions = {}) =>
    addToast({ ...options, title, description, type: "warning" }),
  dismiss: (id?: string) => {
    toastManager.close(id);
  },
});
