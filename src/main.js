import './style.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initGlass } from './glass.js';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

/* ---------------------------------------------------------------------------
   Estado de la pieza
   ------------------------------------------------------------------------- */

const root = document.documentElement;
const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const cards = Array.from(document.querySelectorAll('[data-variant]'));
const tabs = Array.from(document.querySelectorAll('[data-tab]'));
const readout = document.querySelector('.lab__foot .readout');
const specTargets = {
  transmission: document.querySelector('[data-spec="transmission"]'),
  ior: document.querySelector('[data-spec="ior"]'),
  roughness: document.querySelector('[data-spec="roughness"]'),
};
const meterFill = document.querySelector('.lab__meter-fill');

const sequence = { p: 0 };
const sceneRef = { current: null };
let activeIndex = -1;
let sequenceTween = null;

/* ---------------------------------------------------------------------------
   Cristal (CSS primero; el SVG es solo mejora progresiva)
   ------------------------------------------------------------------------- */

initGlass();

/* ---------------------------------------------------------------------------
   Variantes
   ------------------------------------------------------------------------- */

function pct(value) {
  return `${Math.round(Number(value) * 100)} %`;
}

function decimal(value) {
  return Number(value).toFixed(2);
}

function setActive(index, options = {}) {
  const { instant = false, force = false } = options;
  const next = Math.max(0, Math.min(cards.length - 1, index));
  if (next === activeIndex && !force) return;

  activeIndex = next;
  const card = cards[next];

  cards.forEach((item, i) => {
    item.classList.toggle('is-live', i === next);
    if (i === next) {
      item.setAttribute('aria-current', 'step');
    } else {
      item.removeAttribute('aria-current');
    }
  });

  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === next)));

  if (specTargets.transmission) {
    specTargets.transmission.textContent = pct(card.dataset.transmission);
  }
  if (specTargets.ior) {
    specTargets.ior.textContent = decimal(card.dataset.ior);
  }
  if (specTargets.roughness) {
    specTargets.roughness.textContent = decimal(card.dataset.roughness);
  }

  if (readout && card.dataset.readout) {
    readout.textContent = card.dataset.readout;
  }

  if (!instant) {
    sceneRef.current?.setVariant(next);
  }
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => {
    const apply = () => setActive(i);
    const canAnimate =
      !mqMotion.matches && typeof document.startViewTransition === 'function';

    if (canAnimate) {
      document.startViewTransition(apply);
    } else {
      apply();
    }
  });
});

/* ---------------------------------------------------------------------------
   Secuencia principal — único ScrollTrigger con scrub
   ------------------------------------------------------------------------- */

function onSequence() {
  const p = sequence.p;

  if (meterFill) {
    meterFill.style.transform = `scaleX(${p.toFixed(4)})`;
  }

  sceneRef.current?.setProgress(p);

  const index = p < 1 / 3 ? 0 : p < 2 / 3 ? 1 : 2;
  setActive(index, { instant: true });
}

const lab = document.getElementById('lab');

if (lab && !mqMotion.matches) {
  sequenceTween = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: lab,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 1,
      invalidateOnRefresh: true,
    },
  });

  sequenceTween.to(sequence, {
    p: 1,
    duration: 1,
    onUpdate: onSequence,
    onStart: onSequence,
  });
}

setActive(0, { instant: true, force: true });

/* ---------------------------------------------------------------------------
   Escena 3D (carga diferida: no compite con el LCP)
   ------------------------------------------------------------------------- */

function supportsWebGL2() {
  try {
    const probe = document.createElement('canvas');
    return Boolean(window.WebGL2RenderingContext && probe.getContext('webgl2'));
  } catch (error) {
    return false;
  }
}

async function bootScene() {
  if (!supportsWebGL2()) {
    root.classList.add('no-webgl');
    return;
  }

  try {
    const { createScene } = await import('./scene.js');
    const scene = createScene(document.getElementById('scene'), {
      frozen: mqMotion.matches,
    });

    sceneRef.current = scene;
    scene.setProgress(sequence.p);
    scene.setVariant(activeIndex < 0 ? 0 : activeIndex);

    let resizeTimer = 0;
    window.addEventListener(
      'resize',
      () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => scene.resize(), 150);
      },
      { passive: true }
    );

    mqMotion.addEventListener('change', (event) => {
      scene.setFrozen(event.matches);
      const trigger = sequenceTween && sequenceTween.scrollTrigger;
      if (!trigger) return;

      if (event.matches) {
        trigger.disable(true);
        sequence.p = 0;
        onSequence();
      } else {
        trigger.enable(false, true);
      }
    });
  } catch (error) {
    root.classList.add('no-webgl');
    console.warn('[liquid-glass] Sin WebGL: se usa el degradado CSS de respaldo.', error);
  }
}

function schedule(callback) {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(callback, { timeout: 1500 });
  } else {
    window.setTimeout(callback, 240);
  }
}

if (document.readyState === 'complete') {
  schedule(bootScene);
} else {
  window.addEventListener('load', () => schedule(bootScene), { once: true });
}
