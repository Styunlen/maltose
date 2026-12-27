"use client";

import { Button } from "@/components/ui/button";
import { getLang, switchLanguage } from "@/lib/i18n";
import { t } from "@/lib/i18n/chrome";

export default function LanguageSwitch({ className }: { className?: string }) {
  const lang = getLang();
  const target = lang === "zh" ? "en" : "zh";
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={`size-8 rounded-xl text-[0.68rem] font-bold tracking-wide hover:bg-primary/20 hover:text-primary transition-all duration-200 ${className ?? ""}`}
      aria-label={t(target === "en" ? "chrome.languageToEnglish" : "chrome.languageToChinese")}
      title={t(target === "en" ? "chrome.languageToEnglish" : "chrome.languageToChinese")}
      onClick={() => switchLanguage(target)}
    >
      {target === "en" ? "EN" : "中"}
    </Button>
  );
}
