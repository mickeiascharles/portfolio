import { Directive, ElementRef, OnDestroy, OnInit, inject, input } from '@angular/core';

let observer: IntersectionObserver | undefined;
const pending = new Map<Element, () => void>();

export function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function firstInSession(key: string) {
  try {
    if (window.sessionStorage.getItem(key) === '1') return false;
    window.sessionStorage.setItem(key, '1');
  } catch {}
  return true;
}

@Directive({ selector: '[appReveal]' })
export class RevealDirective implements OnInit, OnDestroy {
  readonly appReveal = input<number | string>('');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  ngOnInit() {
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;
    const index = this.appReveal();
    this.element.classList.add('reveal');
    if (index !== '') this.element.style.setProperty('--i', String(index));
    observer ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          pending.get(entry.target)?.();
        }
      },
      { threshold: 0.15 },
    );
    pending.set(this.element, () => {
      this.element.classList.add('is-visible');
      this.release();
    });
    observer.observe(this.element);
  }

  ngOnDestroy() {
    this.release();
  }

  private release() {
    pending.delete(this.element);
    observer?.unobserve(this.element);
  }
}
