'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import s from './landing.module.css';

/** Keep the artwork server rendered. Only the landing page observes when to play it. */
export function IllustratedLanding({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!root.current || !('IntersectionObserver' in window)) return;
    const scenes = root.current.querySelectorAll<SVGSVGElement>('svg[data-scene]');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.intersectionRatio < 0.15) continue;
          entry.target.setAttribute('data-entered', '');
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.15 },
    );
    const controller = new AbortController();
    const options = { signal: controller.signal };
    for (const scene of scenes) {
      observer.observe(scene);
      const replay = () => {
        const animations = scene.getAnimations({ subtree: true });
        if (animations.every((animation) => animation.playState === 'finished')) {
          for (const animation of animations) animation.play();
        }
      };
      // Decorative SVGs stay out of the tab order. The surrounding links provide keyboard feedback.
      const region = scene.parentElement;
      if (!region) continue;
      region.addEventListener(
        'pointerenter',
        (event) => {
          if (event.pointerType === 'mouse') replay();
        },
        options,
      );
      region.addEventListener('click', replay, options);
      region.addEventListener('focusin', replay, options);
    }
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, []);
  return (
    <div
      ref={root}
      className={s.page}
      data-workspace=""
      data-theme="sage"
      data-style="soft"
      id="top"
    >
      {children}
    </div>
  );
}
