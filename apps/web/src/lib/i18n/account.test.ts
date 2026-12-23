import { describe, expect, it } from "vitest";
import { accountMessages, messages } from "./account";
import { languageRequest } from "../i18n-request";

describe("account i18n dictionary", () => {
  it("provides non-empty Chinese and English text for every account key", () => {
    expect(Object.keys(accountMessages).length).toBeGreaterThan(0);
    for (const [key, translations] of Object.entries(accountMessages)) {
      expect(translations[0], `${key} Chinese`).toBeTruthy();
      expect(translations[1], `${key} English`).toBeTruthy();
    }
  });

  it("interpolates variables supplied by account UI", () => {
    expect(messages("account.lastLogin", { date: "Jan 1" })).toContain("Jan 1");
    expect(messages("account.codeSent", { minutes: 10 }, "en")).toContain(
      "10 minutes",
    );
    expect(
      messages("account.unsubscribed", { type: "reply emails" }, "en"),
    ).toContain("reply emails");
  });

  it("uses the current request language when no language is passed", () => {
    expect(
      languageRequest.run(
        { lang: "en", origin: "https://blog.example" },
        () => messages("account.login"),
      ),
    ).toBe("Sign in");
    expect(
      languageRequest.run(
        { lang: "zh", origin: "https://blog.example" },
        () => messages("account.login"),
      ),
    ).toBe("登录");
  });
});
