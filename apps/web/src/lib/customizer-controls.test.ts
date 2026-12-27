// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const sourcePath = [
  resolve(process.cwd(), "../../wordpress-theme/assets/customizer/customizer-controls.js"),
  resolve(process.cwd(), "wordpress-theme/assets/customizer/customizer-controls.js"),
].find((candidate) => existsSync(candidate));
if (!sourcePath) throw new Error("customizer-controls.js not found");
const source = readFileSync(sourcePath, "utf8");

interface MockSetting {
  id: string;
  get(): unknown;
  set(value: unknown): MockSetting;
  bind(fn: (value: unknown, previous: unknown) => void): MockSetting;
}

function createSetting(id: string, initial: unknown): MockSetting {
  let value = initial;
  const callbacks: Array<(value: unknown, previous: unknown) => void> = [];
  return {
    id,
    get: () => value,
    set(next) {
      const previous = value;
      value = next;
      callbacks.forEach((fn) => fn(next, previous));
      return this;
    },
    bind(fn) {
      callbacks.push(fn);
      return this;
    },
  };
}

function setup(initial: Record<string, unknown>) {
  const settings = new Map<string, MockSetting>();
  for (const [id, value] of Object.entries(initial)) {
    settings.set(id, createSetting(id, value));
  }
  const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
  const customize = Object.assign(
    (id: string) => settings.get(id),
    {
      each: (fn: (setting: MockSetting) => void) => {
        settings.forEach((setting) => fn(setting));
      },
      bind: (event: string, fn: (...args: unknown[]) => void) => {
        (listeners[event] ||= []).push(fn);
      },
      trigger: (event: string, ...args: unknown[]) => {
        (listeners[event] || []).forEach((fn) => fn(...args));
      },
      addSetting: (id: string, value: unknown) => {
        const setting = createSetting(id, value);
        settings.set(id, setting);
        (listeners.add || []).forEach((fn) => fn(setting));
        return setting;
      },
      control: { each: () => {}, bind: () => {} },
      previewer: null as any,
    },
  );

  const iframe = {
    src: "",
    contentWindow: { location: { href: "https://blog.test/" } },
  };
  const previewer = {
    preview: { iframe: { length: 1, get: () => iframe } },
  };
  customize.previewer = previewer;

  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  Object.defineProperty(window, "fetch", { value: fetchMock, configurable: true });
  Object.assign(window, {
    wp: { customize },
    maltoseCustomizerConfig: {
      restUrl: "https://wp.test/wp-json/maltose/v1",
      nonce: "test-nonce",
      previewToken: "preview_token_1234567890",
      i18n: {},
      builtinLabels: {},
      modulesDefault: { modules: [] },
    },
  });
  window.eval(source);
  customize.trigger("ready");
  return { customize, fetchMock, iframe, settings };
}

async function waitForFlush() {
  await new Promise((resolve) => setTimeout(resolve, 450));
  await new Promise((resolve) => setTimeout(resolve, 10));
}

function lastBody(fetchMock: ReturnType<typeof vi.fn>) {
  const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
  const call = calls[calls.length - 1];
  return JSON.parse(String(call?.[1]?.body ?? "{}")) as {
    token: string;
    values: Record<string, any>;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  // Keep each test isolated; jsdom reuses window across tests in a file.
  // @ts-expect-error test cleanup
  delete window.wp;
  // @ts-expect-error test cleanup
  delete window.maltoseCustomizerConfig;
});

function baseSettings() {
  return {
    maltose_nav_menu: "primary",
    "nav_menu_locations[primary]": 5,
    "nav_menu[5]": { name: "Main Menu" },
    "nav_menu[6]": { name: "Other Menu" },
    "nav_menu_item[11]": {
      title: "Home",
      original_title: "Home",
      url: "https://blog.test/",
      position: 1,
      nav_menu_term_id: 5,
    },
    "nav_menu_item[12]": {
      title: "",
      original_title: "About",
      url: "/about",
      position: 2,
      nav_menu_term_id: 5,
    },
    "nav_menu_item[66]": {
      title: "Other",
      original_title: "Other",
      url: "/other",
      position: 1,
      nav_menu_term_id: 6,
    },
  };
}

describe("customizer nav menu preview bridge", () => {
  it("posts hidden choice with an explicit null snapshot", async () => {
    const { customize, fetchMock, iframe } = setup(baseSettings());

    customize("maltose_nav_menu")!.set("0");
    await waitForFlush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = lastBody(fetchMock);
    expect(body.token).toBe("preview_token_1234567890");
    expect(body.values.nav_menu).toBe("0");
    expect(body.values.nav_menu_snapshot).toBeNull();
    expect(iframe.src).toContain("maltose_customize_preview=preview_token_1234567890");
  });

  it("collects selected menu items sorted by position and ignores unrelated menus", async () => {
    const { customize, fetchMock } = setup(baseSettings());

    customize("nav_menu_item[12]")!.set({
      title: "About Us",
      original_title: "About",
      url: "/about",
      position: 2,
      nav_menu_term_id: 5,
    });
    customize("nav_menu_item[11]")!.set({
      title: "Home",
      original_title: "Home",
      url: "https://blog.test/",
      position: 3,
      nav_menu_term_id: 5,
    });
    await waitForFlush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lastBody(fetchMock).values.nav_menu_snapshot).toEqual({
      id: 5,
      name: "Main Menu",
      items: [
        { label: "About Us", url: "/about", order: 2 },
        { label: "Home", url: "https://blog.test/", order: 3 },
      ],
    });

    (fetchMock as any).mockClear();
    customize("nav_menu_item[66]")!.set({
      title: "Changed Other",
      original_title: "Other",
      url: "/other",
      position: 1,
      nav_menu_term_id: 6,
    });
    customize("nav_menu[6]")!.set({ name: "Renamed Other" });
    await waitForFlush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tracks newly created menus assigned to the primary location", async () => {
    const { customize, fetchMock } = setup(baseSettings());

    customize.addSetting("nav_menu[-123]", { name: "Fresh Menu" });
    customize.addSetting("nav_menu_item[-1]", {
      title: "New Link",
      original_title: "New Link",
      url: "/new",
      position: 1,
      nav_menu_term_id: -123,
    });
    await waitForFlush();
    expect(fetchMock).not.toHaveBeenCalled();

    customize("nav_menu_locations[primary]")!.set(-123);
    await waitForFlush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lastBody(fetchMock).values.nav_menu_snapshot).toEqual({
      id: -123,
      name: "Fresh Menu",
      items: [{ label: "New Link", url: "/new", order: 1 }],
    });
  });

  it("uses an explicitly selected menu and hides when it is deleted", async () => {
    const { customize, fetchMock } = setup(baseSettings());

    customize("maltose_nav_menu")!.set("6");
    await waitForFlush();
    expect(lastBody(fetchMock).values.nav_menu_snapshot).toEqual({
      id: 6,
      name: "Other Menu",
      items: [{ label: "Other", url: "/other", order: 1 }],
    });

    (fetchMock as any).mockClear();
    customize("nav_menu[6]")!.set(false);
    await waitForFlush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lastBody(fetchMock).values.nav_menu_snapshot).toBeNull();
  });
});
