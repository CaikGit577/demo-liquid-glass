/* ---------------------------------------------------------------------------
   Cristal: preferencias del sistema + respaldo manual + ajuste del filtro SVG
   ------------------------------------------------------------------------- */

const REFRACT_FILTER_ID = 'lg-refraction';

/**
 * Safari no implementa `prefers-reduced-transparency`, así que su media query
 * devuelve "not all". Cuando eso ocurre mostramos un interruptor real: es el
 * respaldo accesible para pedir el cristal opaco. Nunca hay localStorage.
 */
export function initGlass() {
  const root = document.documentElement;
  const toggle = document.getElementById('glass-toggle');
  const toggleLabel = toggle ? toggle.querySelector('span') : null;
  const mqTransparency = window.matchMedia('(prefers-reduced-transparency: reduce)');
  const supportsTransparencyQuery = mqTransparency.media !== 'not all';

  let manual = null; // null = sigue al sistema · 'off' = opaco · 'on' = cristal

  const wantsOpaque = () =>
    manual === 'off' || (manual === null && supportsTransparencyQuery && mqTransparency.matches);

  function paint() {
    const opaque = wantsOpaque();
    root.classList.toggle('no-glass', opaque);
    root.classList.toggle('glass-forced', manual === 'on');

    if (toggle) {
      toggle.setAttribute('aria-pressed', String(!opaque));
      if (toggleLabel) toggleLabel.textContent = opaque ? 'opaco' : 'activado';
      toggle.setAttribute(
        'title',
        opaque ? 'Activar el cristal translúcido' : 'Usar el cristal opaco'
      );
    }
  }

  if (toggle) {
    toggle.hidden = supportsTransparencyQuery;
    toggle.addEventListener('click', () => {
      manual = wantsOpaque() ? 'on' : 'off';
      paint();
    });
  }

  if (typeof mqTransparency.addEventListener === 'function') {
    mqTransparency.addEventListener('change', () => {
      if (manual === null) paint();
    });
  }

  paint();

  /* El desplazamiento del filtro crece con el panel: en pantallas grandes el
     cristal necesita más recorrido para que la refracción se note. */
  const filter = document.getElementById(REFRACT_FILTER_ID);
  const displacement = filter ? filter.querySelector('feDisplacementMap') : null;
  const panel = document.querySelector('.panel');

  function sizeDisplacement() {
    if (!displacement || !panel) return;
    const rect = panel.getBoundingClientRect();
    const shortest = Math.min(rect.width, rect.height) || 480;
    const scale = Math.round(Math.min(26, Math.max(8, shortest / 26)));
    displacement.setAttribute('scale', String(scale));
  }

  sizeDisplacement();
  window.addEventListener('resize', sizeDisplacement, { passive: true });

  return { sizeDisplacement };
}
