import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';

interface SplitAnim {
  element: HTMLElement;
  split: SplitText;
  inDuration: number;
  inStagger: number;
  inDelay: number;
}

interface FadeAnim {
  element: HTMLElement;
  inDuration: number;
  inDelay: number;
}

const num = (el: HTMLElement, attr: string, fallback: number): number => {
  const v = el.getAttribute(attr);
  return v === null ? fallback : parseFloat(v);
};

/**
 * Masked line-by-line reveals for [data-text-animation] elements, triggered as
 * they enter the viewport. Split variants stagger their lines up; the rest fade.
 * Faithful (trimmed) port of the Codrops demo's text animation.
 */
export default class TextAnimation {
  private splitAnimations: SplitAnim[] = [];
  private fadeAnimations: FadeAnim[] = [];
  private tweens: gsap.core.Tween[] = [];

  init(): void {
    this.splitAnimations = [];
    this.fadeAnimations = [];

    const elements = document.querySelectorAll<HTMLElement>('[data-text-animation]');
    elements.forEach((el) => {
      const inDuration = num(el, 'data-text-animation-in-duration', 0.6);
      const inDelay = num(el, 'data-text-animation-in-delay', 0);

      if (el.hasAttribute('data-text-animation-split')) {
        const split = SplitText.create(el, { type: 'lines', mask: 'lines' });
        const inStagger = num(el, 'data-text-animation-in-stagger', 0.06);
        split.lines.forEach((line) => gsap.set(line, { yPercent: 100 }));
        gsap.set(el, { autoAlpha: 1, visibility: 'visible' });
        this.splitAnimations.push({ element: el, split, inDuration, inStagger, inDelay });
      } else {
        gsap.set(el, { autoAlpha: 0, visibility: 'hidden' });
        this.fadeAnimations.push({ element: el, inDuration, inDelay });
      }
    });
  }

  animateIn({ delay = 0 } = {}): void {
    this.splitAnimations.forEach(({ element, split, inDuration, inStagger, inDelay }) => {
      this.tweens.push(
        gsap.to(split.lines, {
          yPercent: 0,
          stagger: inStagger,
          scrollTrigger: {
            trigger: element,
            start: 'top bottom',
            end: 'bottom top',
            toggleActions: 'play reset restart reset',
          },
          ease: 'expo',
          duration: inDuration,
          delay: inDelay + delay,
        }),
      );
    });

    this.fadeAnimations.forEach(({ element, inDuration, inDelay }) => {
      this.tweens.push(
        gsap.to(element, {
          autoAlpha: 1,
          scrollTrigger: {
            trigger: element,
            start: 'top bottom',
            end: 'bottom top',
            toggleActions: 'play reset restart reset',
          },
          ease: 'power2.out',
          duration: inDuration,
          delay: inDelay + delay,
        }),
      );
    });
  }

  private destroy(): void {
    this.tweens.forEach((t) => {
      t.scrollTrigger?.kill();
      t.kill();
    });
    this.splitAnimations.forEach(({ split }) => split.revert());
    this.tweens = [];
  }

  onResize(): void {
    this.destroy();
    this.init();
    this.animateIn();
  }
}
