import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { SplitText } from 'gsap/SplitText';
import Canvas from './canvas';
import Scroll from './scroll';
import TextAnimation from './text-animation';

// Passthrough color so the photos keep their true tones (a raw ShaderMaterial
// doesn't decode the texture, and we don't want the renderer to re-encode it).
THREE.ColorManagement.enabled = false;
gsap.registerPlugin(ScrollTrigger, ScrollSmoother, SplitText);

class App {
  private canvas: Canvas | null = null;
  private scroll: Scroll | null = null;
  private readonly textAnimation = new TextAnimation();

  constructor() {
    const canvasEl = document.getElementById('webgl');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Fallback: no canvas, reduced motion, or no WebGL → show the static images.
    if (!(canvasEl instanceof HTMLCanvasElement) || reducedMotion || !this.webglSupported()) {
      this.revealStaticImages();
      return;
    }

    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

    try {
      this.scroll = new Scroll();
      this.canvas = new Canvas(canvasEl);
    } catch (err) {
      console.warn('Haiku: WebGL init failed, showing static images.', err);
      this.revealStaticImages();
      return;
    }

    this.render = this.render.bind(this);
    window.addEventListener('resize', () => this.onResize());
    void this.start();
  }

  private webglSupported(): boolean {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }

  private revealStaticImages(): void {
    document.documentElement.classList.add('no-webgl');
  }

  private async start(): Promise<void> {
    await document.fonts.ready;
    // Wait for the (eager) images so the grid layout is fully settled before we
    // measure plane boxes and compute the scroll-dissolve triggers. The timeout
    // inside loadImages guarantees this can never hang, even on a stuck image.
    await this.loadImages();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    this.canvas?.createMedias();
    this.textAnimation.init();
    this.textAnimation.animateIn();
    ScrollTrigger.refresh();
    gsap.ticker.add(this.render);
  }

  private loadImages(): Promise<void> {
    const images = Array.from(document.querySelectorAll<HTMLImageElement>('img[data-webgl]'));
    return new Promise((resolve) => {
      if (images.length === 0) {
        resolve();
        return;
      }
      let done = 0;
      const tick = (): void => {
        done += 1;
        if (done >= images.length) resolve();
      };
      images.forEach((img) => {
        if (img.complete) tick();
        else {
          img.addEventListener('load', tick);
          img.addEventListener('error', tick);
        }
      });
      // Safety net: never block the gallery for more than 4s on a stuck image.
      window.setTimeout(resolve, 4000);
    });
  }

  private onResize(): void {
    this.textAnimation.onResize();
    this.canvas?.onResize();
  }

  private render(): void {
    this.canvas?.render(this.scroll?.getScroll() ?? 0);
  }
}

new App();
