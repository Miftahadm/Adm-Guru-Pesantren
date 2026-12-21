import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavTab } from '../types';

export interface GlassyNavTabItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface GlassyNavTabsProps {
  items: GlassyNavTabItem[];
  activeId: NavTab;
  onSelect: (id: NavTab) => void;
  variant: 'desktop' | 'mobile';
  ariaLabel: string;
  className?: string;
}

interface PillRect {
  x: number;
  width: number;
  ready: boolean;
}

export const GlassyNavTabs: React.FC<GlassyNavTabsProps> = ({
  items,
  activeId,
  onSelect,
  variant,
  ariaLabel,
  className = '',
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Partial<Record<NavTab, HTMLButtonElement | null>>>({});
  const [pill, setPill] = useState<PillRect>({ x: 0, width: 0, ready: false });

  const measureActive = useCallback(() => {
    const track = trackRef.current;
    const activeBtn = btnRefs.current[activeId];
    if (!track || !activeBtn) {
      setPill((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const x = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    setPill((prev) =>
      prev.ready && Math.abs(prev.x - x) < 0.5 && Math.abs(prev.width - width) < 0.5
        ? prev
        : { x, width, ready: width > 0 }
    );
  }, [activeId]);

  useLayoutEffect(() => {
    measureActive();
  }, [measureActive, items]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const handleResize = () => measureActive();
    window.addEventListener('resize', handleResize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => measureActive());
      observer.observe(track);
      Object.values(btnRefs.current).forEach((el) => {
        if (el) observer?.observe(el);
      });
    }

    // Re-measure after webfont load to eliminate tiny width drift
    let cancelled = false;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measureActive();
      });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [measureActive, items]);

  // Keep active tab scrolled into view on narrow horizontal containers
  useEffect(() => {
    if (variant !== 'desktop') return;
    const activeBtn = btnRefs.current[activeId];
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeId, variant]);

  if (variant === 'mobile') {
    return (
      <nav
        aria-label={ariaLabel}
        className={`lg:hidden fixed left-3 right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 print:hidden ${className}`}
      >
        <div className="glass-nav-v5-shell rounded-[26px] p-1.5 max-w-lg mx-auto">
          <div
            ref={trackRef}
            role="tablist"
            aria-label={ariaLabel}
            className="relative grid"
            style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
          >
            {/* Sliding liquid-glass bubble indicator */}
            <div
              aria-hidden="true"
              className="glass-nav-v5-pill-mobile absolute top-0 bottom-0 left-0 rounded-[20px] pointer-events-none"
              style={{
                width: `${pill.width}px`,
                transform: `translate3d(${pill.x}px, 0, 0)`,
                opacity: pill.ready ? 1 : 0,
              }}
            />

            {items.map((tab) => {
              const Icon = tab.icon;
              const active = activeId === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    btnRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelect(tab.id)}
                  className={`relative z-10 h-[54px] flex flex-col items-center justify-center gap-0.5 rounded-[20px] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 ${
                    active
                      ? 'text-emerald-900 dark:text-emerald-200 glass:text-emerald-950'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 glass:text-slate-700'
                  }`}
                >
                  <span className="relative inline-flex items-center justify-center">
                    <Icon
                      className={`w-[19px] h-[19px] transition-transform duration-300 ${
                        active ? 'stroke-[2.25] -translate-y-[1px] scale-105' : 'stroke-[1.75]'
                      }`}
                    />
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-bold flex items-center justify-center leading-none">
                        {tab.badge > 9 ? '9+' : tab.badge}
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-[10px] leading-tight transition-all duration-200 ${
                      active ? 'font-bold tracking-[0.01em]' : 'font-medium'
                    }`}
                  >
                    {tab.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`w-1 h-1 rounded-full bg-emerald-700 dark:bg-emerald-300 transition-all duration-300 ${
                      active ? 'opacity-100 scale-100' : 'opacity-0 scale-0'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    );
  }

  return (
    <div
      className={`hidden lg:flex justify-center w-full print:hidden ${className}`}
    >
      <div className="glass-nav-v5-shell rounded-full p-1.5 max-w-full overflow-x-auto glass-nav-v5-scroll">
        <div
          ref={trackRef}
          role="tablist"
          aria-label={ariaLabel}
          className="relative flex items-center gap-0.5 min-w-max"
        >
          {/* Sliding liquid-glass capsule pill */}
          <div
            aria-hidden="true"
            className="glass-nav-v5-pill absolute top-0 bottom-0 left-0 rounded-full pointer-events-none"
            style={{
              width: `${pill.width}px`,
              transform: `translate3d(${pill.x}px, 0, 0)`,
              opacity: pill.ready ? 1 : 0,
            }}
          />

          {items.map((tab) => {
            const Icon = tab.icon;
            const active = activeId === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  btnRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(tab.id)}
                className={`relative z-10 h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs whitespace-nowrap transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 ${
                  active
                    ? 'text-white font-semibold'
                    : 'text-slate-600 dark:text-slate-300 glass:text-slate-800 hover:text-slate-950 dark:hover:text-white hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] glass:hover:bg-white/40 font-medium'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-300 ${
                    active ? 'stroke-[2.2] scale-105' : 'stroke-[1.8]'
                  }`}
                />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center leading-none ${
                      active
                        ? 'bg-amber-300 text-slate-950'
                        : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/70 dark:text-emerald-200'
                    }`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
