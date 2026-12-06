"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react";
import { hasSeenTour, rememberTour, type TourOutcome } from "@/lib/tour/storage";
import { cn } from "@/lib/cn";

export type TourStep = {
  id: string;
  title: string;
  body: string;
  /** Page to open before showing this step. */
  route?: string;
  /** Value of the data-tour attribute to highlight. Omit for a centred card. */
  target?: string;
};

type TourContextValue = { start: () => void; active: boolean };
const TourContext = createContext<TourContextValue>({ start: () => {}, active: false });

/** Start or check the guided tour from anywhere inside the app frame. */
export const useTour = () => useContext(TourContext);

const PAD = 6;
const CARD_WIDTH = 360;
const GAP = 14;

type Rect = { top: number; left: number; width: number; height: number };

/** The first visible element for a target (the sidebar exists twice: desktop and mobile). */
function findTarget(target: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(target)}"]`);
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return node;
  }
  return null;
}

function cardPosition(rect: Rect | null, cardHeight: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_WIDTH, vw - 24);
  if (!rect || vw < 640)
    return rect && vw < 640
      ? {
          left: (vw - width) / 2,
          top: rect.top + rect.height + GAP + cardHeight < vh ? rect.top + rect.height + GAP : 12,
          width,
        }
      : { left: (vw - width) / 2, top: Math.max(12, (vh - cardHeight) / 2), width };
  const clampTop = (top: number) => Math.min(Math.max(12, top), vh - cardHeight - 12);
  const clampLeft = (left: number) => Math.min(Math.max(12, left), vw - width - 12);
  // Right of the element (sidebar items), then below, then above, then left.
  if (rect.left + rect.width + GAP + width < vw - 12)
    return { left: rect.left + rect.width + GAP, top: clampTop(rect.top - 8), width };
  if (rect.top + rect.height + GAP + cardHeight < vh - 12)
    return {
      left: clampLeft(rect.left + rect.width - width),
      top: rect.top + rect.height + GAP,
      width,
    };
  if (rect.top - GAP - cardHeight > 12)
    return { left: clampLeft(rect.left), top: rect.top - GAP - cardHeight, width };
  return { left: clampLeft(rect.left - GAP - width), top: clampTop(rect.top), width };
}

function TourOverlay({
  steps,
  onClose,
}: {
  steps: TourStep[];
  onClose: (outcome: TourOutcome) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  const [measured, setMeasured] = useState<Rect | null>(null);
  // The step whose target lookup has finished (found, or given up and shown centred).
  const [located, setLocated] = useState<string | null>(null);
  const [cardHeight, setCardHeight] = useState(220);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const step = steps[index];
  const onRoute = !step.route || pathname === step.route;
  const searching = !onRoute || (Boolean(step.target) && located !== step.id);
  const rect = step.target && !searching ? measured : null;
  const last = index === steps.length - 1;
  const first = index === 0;

  // Open the step's page, then wait for its target to appear.
  useEffect(() => {
    if (step.route && pathname !== step.route) {
      router.push(step.route);
      return;
    }
    if (!step.target) return;
    let cancelled = false;
    let timer = 0;
    const started = Date.now();
    const look = () => {
      if (cancelled) return;
      const node = findTarget(step.target!);
      if (node) {
        const box = node.getBoundingClientRect();
        if (box.top < 64 || box.bottom > window.innerHeight - 24)
          node.scrollIntoView({ block: "center", behavior: "smooth" });
        setMeasured(null);
        setLocated(step.id);
        return;
      }
      const hiddenOnly = document.querySelector(`[data-tour="${CSS.escape(step.target!)}"]`);
      if (hiddenOnly || Date.now() - started > 4000) {
        // Present but hidden (e.g. the sidebar on mobile), or never appeared: show a centred card.
        setMeasured(null);
        setLocated(step.id);
        return;
      }
      timer = window.setTimeout(look, 100);
    };
    timer = window.setTimeout(look, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [step, pathname, router]);

  // Follow the target as the page scrolls, resizes or animates.
  useEffect(() => {
    if (searching || !step.target) return;
    let frame = 0;
    const measure = () => {
      const node = findTarget(step.target!);
      if (node) {
        const box = node.getBoundingClientRect();
        setMeasured((current) =>
          current &&
          Math.abs(current.top - box.top) < 0.5 &&
          Math.abs(current.left - box.left) < 0.5 &&
          Math.abs(current.width - box.width) < 0.5 &&
          Math.abs(current.height - box.height) < 0.5
            ? current
            : { top: box.top, left: box.left, width: box.width, height: box.height },
        );
      } else setMeasured(null);
      frame = window.requestAnimationFrame(measure);
    };
    measure();
    return () => window.cancelAnimationFrame(frame);
  }, [searching, step]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight);
  }, [index, searching]);

  useEffect(() => {
    if (!searching) primaryRef.current?.focus({ preventScroll: true });
  }, [searching, index]);

  const next = useCallback(() => {
    if (last) onClose("completed");
    else setIndex((i) => i + 1);
  }, [last, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose("skipped");
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back, onClose]);

  const position = typeof window === "undefined" ? null : cardPosition(rect, cardHeight);
  const spotlight = rect && {
    top: rect.top - PAD,
    left: rect.left - PAD,
    width: rect.width + PAD * 2,
    height: rect.height + PAD * 2,
  };

  return (
    <div className="fixed inset-0 z-[80]" aria-live="polite">
      {/* Blocks clicks on the page while the tour is open. */}
      <div className="absolute inset-0" onMouseDown={(e) => e.preventDefault()} />
      <AnimatePresence>
        {spotlight ? (
          <motion.div
            key="spot"
            className="pointer-events-none absolute rounded-2xl ring-2 ring-brand/80"
            initial={false}
            animate={spotlight}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
            style={{ boxShadow: "0 0 0 9999px rgba(6, 6, 10, 0.62)" }}
          />
        ) : (
          <motion.div
            key="dim"
            className="absolute inset-0 bg-[rgba(6,6,10,0.62)] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
        )}
      </AnimatePresence>

      {position && !searching && (
        <motion.div
          key={step.id}
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="absolute overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lift)]"
          style={{ top: position.top, left: position.left, width: position.width }}
        >
          <div className="h-1 w-full bg-surface-2">
            <motion.div
              className="bg-gradient-brand h-full"
              initial={false}
              animate={{ width: `${((index + 1) / steps.length) * 100}%` }}
            />
          </div>
          <div className="p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-ink">
                <Sparkles className="size-3.5" />
                {first ? "Welcome" : `Step ${index} of ${steps.length - 1}`}
              </p>
              <button
                type="button"
                onClick={() => onClose("skipped")}
                aria-label="Skip tour"
                className="-m-1 rounded-lg p-1 text-fg-subtle transition hover:bg-surface-2 hover:text-fg"
              >
                <X className="size-4" />
              </button>
            </div>
            <h2 id={titleId} className="mt-2 text-lg font-semibold leading-snug text-fg">
              {step.title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{step.body}</p>
            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onClose("skipped")}
                className="text-sm font-medium text-fg-subtle transition hover:text-fg"
              >
                Skip tour
              </button>
              <div className="flex gap-2">
                {!first && (
                  <button
                    type="button"
                    onClick={back}
                    className="flex h-9 items-center gap-1 rounded-xl border border-line-strong px-3 text-sm font-medium text-fg transition hover:bg-surface-2"
                  >
                    <ArrowLeft className="size-4" /> Back
                  </button>
                )}
                <button
                  ref={primaryRef}
                  type="button"
                  onClick={next}
                  className="flex h-9 items-center gap-1 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-fg shadow-[var(--shadow-glow)] transition hover:bg-brand-hover"
                >
                  {first ? "Start the tour" : last ? "Finish" : "Next"}
                  {!last && <ArrowRight className="size-4" />}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}

/**
 * Runs a guided tour the first time a user opens the app, and on demand through useTour().
 */
export function TourProvider({
  tourId,
  steps,
  children,
}: {
  tourId: string;
  steps: TourStep[];
  children: ReactNode;
}) {
  const [active, setActive] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setMounted(true);
      void hasSeenTour(tourId)
        .then((seen) => {
          if (!cancelled && !seen) setActive(true);
        })
        .catch(() => {});
    }, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tourId]);

  const close = useCallback(
    (outcome: TourOutcome) => {
      setActive(false);
      void rememberTour(tourId, outcome).catch(() => {});
    },
    [tourId],
  );

  const start = useCallback(() => {
    setMounted(true);
    setActive(true);
  }, []);

  return (
    <TourContext.Provider value={{ start, active }}>
      {children}
      {mounted &&
        active &&
        createPortal(<TourOverlay steps={steps} onClose={close} />, document.body)}
    </TourContext.Provider>
  );
}

/** Small helper for menu items and buttons that restart the tour. */
export function TakeTourButton({
  className,
  children,
  onClick,
}: {
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  const { start } = useTour();
  return (
    <button
      type="button"
      onClick={() => {
        onClick?.();
        start();
      }}
      className={cn(className)}
    >
      {children}
    </button>
  );
}
