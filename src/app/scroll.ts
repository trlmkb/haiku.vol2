import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/** Smooth scrolling via GSAP ScrollSmoother (faithful to the reference). */
export default class Scroll {
  private smoother: ScrollSmoother | null = null;

  constructor() {
    window.scrollTo(0, 0);
    this.smoother = ScrollSmoother.create({
      smooth: 1,
      normalizeScroll: true,
      wrapper: document.getElementById('app') as HTMLElement,
      content: document.getElementById('smooth-content') as HTMLElement,
    });
    ScrollTrigger.refresh();
  }

  getScroll(): number {
    return this.smoother?.scrollTop() ?? 0;
  }
}
