import { useEffect, useRef } from "react";
import { FileSpreadsheet, Landmark, Plus } from "lucide-react";
import { useLocale } from "./i18n";

type Props = {
  open: boolean;
  setOpen: (open: boolean) => void;
  importFile: () => void;
  importBank: () => void;
};

/** Floating action button that fans out the two import actions (Android speed-dial pattern). */
export default function ImportSpeedDial({ open, setOpen, importFile, importBank }: Props) {
  const { t } = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, setOpen]);

  useEffect(() => () => setOpen(false), [setOpen]);

  // Focus the toggle first: the sheet remembers the focused element and restores it on close.
  const choose = (action: () => void) => () => { toggle.current?.focus(); setOpen(false); action(); };
  const first = useRef<HTMLButtonElement>(null);
  // Move into the actions when the dial opens: they precede the toggle in DOM order,
  // so Tab from the toggle would otherwise skip them.
  useEffect(() => { if (open) first.current?.focus(); }, [open]);

  return <>
    {open && <div className="speed-dial-scrim" aria-hidden="true" />}
    <div ref={root} className={`speed-dial${open ? " open" : ""}`}
      onBlur={(event) => {
        // Close when focus leaves the dial so covered page controls cannot take keyboard input.
        const next = event.relatedTarget as Node | null;
        if (open && next && !event.currentTarget.contains(next)) setOpen(false);
      }}>
      <div className="speed-dial-actions" id="import-speed-dial" hidden={!open}>
        <button ref={first} type="button" className="speed-dial-action" onClick={choose(importBank)}>
          <span className="speed-dial-label">{t("Bank statement")}</span>
          <span className="speed-dial-icon"><Landmark size={20} /></span>
        </button>
        <button type="button" className="speed-dial-action" onClick={choose(importFile)}>
          <span className="speed-dial-label">{t("Import")}</span>
          <span className="speed-dial-icon"><FileSpreadsheet size={20} /></span>
        </button>
      </div>
      <button ref={toggle} type="button" className="add-button speed-dial-toggle" aria-label={t("Import")}
        aria-expanded={open} aria-controls="import-speed-dial" onClick={() => setOpen(!open)}>
        <Plus size={26} />
      </button>
    </div>
  </>;
}
