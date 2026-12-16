import { Tags } from "lucide-react";
import { useLocale } from "./i18n";

export default function SortPrompt({ count, total, onSort }: { count: number; total: number; onSort: () => void }) {
  const { t, number, money } = useLocale();
  return <div className="sort-prompt">
    <span className="sort-prompt-icon" aria-hidden="true"><Tags size={22} /></span>
    <div className="sort-prompt-text">
      <strong>{count === 1 ? t("1 expense needs a category") : t("{count} expenses need a category", { count: number(count) })}</strong>
      <small>{t("Largest first · {amount} in total", { amount: money(total) })}</small>
    </div>
    <button className="pill-button" onClick={onSort}>{t("Sort expenses")}</button>
  </div>;
}
