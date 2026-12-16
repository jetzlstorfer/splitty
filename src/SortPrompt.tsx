import { Tags, X } from "lucide-react";
import { useLocale } from "./i18n";

export default function SortPrompt({ count, total, onSort, onDismiss }: {
  count: number; total: number; onSort: () => void; onDismiss?: () => void;
}) {
  const { t, number, money } = useLocale();
  return <div className="sort-prompt">
    <span className="sort-prompt-icon" aria-hidden="true"><Tags size={22} /></span>
    <div className="sort-prompt-text">
      <strong>{count === 1 ? t("1 expense needs a category") : t("{count} expenses need a category", { count: number(count) })}</strong>
      <small>{t("Largest first · {amount} in total", { amount: money(total) })}</small>
      <button className="pill-button" onClick={onSort}>{t("Sort expenses")}</button>
    </div>
    {onDismiss && <button className="icon-button sort-prompt-dismiss" aria-label={t("Hide for 30 days")} onClick={onDismiss}><X size={20} /></button>}
  </div>;
}
