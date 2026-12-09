import { useLayoutEffect, useRef, useState } from "react";
import { useLocale } from "./i18n";

const durationMs = 560;

export default function AnimatedMoney({ cents }: { cents: number }) {
  const { money } = useLocale();
  const current = useRef(cents);
  const [displayed, setDisplayed] = useState(cents);

  useLayoutEffect(() => {
    const from = current.current;
    if (from === cents) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    let frame: number | undefined;
    function tick(now: number) {
      const progress = motion.matches ? 1 : Math.min(1, Math.max(0, (now - start) / durationMs));
      current.current = cents + Math.round((from - cents) * (1 - progress) ** 3);
      setDisplayed(current.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    }
    tick(start);
    return () => { if (frame !== undefined) cancelAnimationFrame(frame); };
  }, [cents]);

  if (displayed === cents) return money(cents);
  return <><span className="sr-only">{money(cents)}</span><span aria-hidden="true">{money(displayed)}</span></>;
}
