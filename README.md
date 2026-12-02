# Liquid Glass Lab

Hero con un panel de cristal real sobre una escena WebGL y un scroll corto que revela tres
variantes del mismo material físico. Todo ocurre en el cliente: no hay backend, ni serverless,
ni variables de entorno, ni API keys, ni base de datos, ni `localStorage`.

Demo publicada: <https://caikgit577.github.io/demo-liquid-glass/>

## Stack

- Vite 6 + JavaScript vanilla (sin React, Next ni Tailwind).
- `three@0.186.0` para la escena.
- `gsap@3.13` + `ScrollTrigger` desde npm, con un único `scrub: 1`.
- `vite.config.js` compila a `dist/` con `base: '/demo-liquid-glass/'`.

## Archivos

```
index.html                  estructura, texto real, filtro SVG de refracción
src/main.js                 variantes, secuencia ScrollTrigger, carga diferida del 3D
src/style.css               cristal, layout, scroll-driven, view transitions, a11y
src/glass.js                preferencias de transparencia, respaldo manual, filtro SVG
src/scene.js                escena three.js: una malla, entorno procedural, control de coste
src/shaders/refraction.glsl fondo procedural que el cristal refracta
vite.config.js              base de GitHub Pages
.github/workflows/deploy.yml  compila dist/ y lo publica en Pages
```

## El cristal

Cada `.glass` combina tres capas, sin `border` plano en ningún sitio:

1. `background` con un degradado de `rgba(255,255,255, …)`.
2. `-webkit-backdrop-filter` + `backdrop-filter: blur(16px) saturate(160%)`.
3. Borde de luz con `box-shadow` interiores: `inset 0 1px 0` blanco arriba, `inset 0 -1px 0`
   oscuro abajo, más un `inset` inferior amplio que hace de canto y dos sombras exteriores.

Detrás hay contenido de verdad, o el efecto no se vería: un degradado saturado en CSS
(`.backdrop`, que también es el respaldo sin WebGL) y la escena 3D del canvas, ambas por debajo
del contenido. La refracción con `feDisplacementMap` vive en `.glass__refract` y solo se activa
dentro de `@supports (backdrop-filter: url("#lg-refraction"))`. Si el navegador ignora ese
filtro, la capa queda transparente y el cristal CSS sigue siendo la única vía visual: nunca es
imprescindible. `glass.js` ajusta el `scale` del desplazamiento al tamaño del panel.

## La escena 3D

- Una sola malla: `TorusKnotGeometry` + `MeshPhysicalMaterial` con `transmission`, `ior`,
  `roughness`, `thickness`, `dispersion`, `iridescence`, `clearcoat` y `attenuation`.
- `envMap` procedural: un canvas 2:1 con manchas saturadas se convierte en entorno PBR con
  `PMREMGenerator`. Cero texturas descargadas.
- Dos draw calls: el fondo (plano con `ShaderMaterial` a pantalla completa) y el nudo.
- Las tres variantes mantienen `iridescence`, `clearcoat`, `dispersion` y `thickness` por encima
  de cero a propósito: los `defines` del shader no cambian y la secuencia nunca recompila.
- `renderer.transmissionResolutionScale = 0.5` abarata el paso de transmisión.

## Movimiento

- **Secuencia principal**: un único `ScrollTrigger` con `scrub: 1` sobre `#lab` mueve un objeto
  proxy; de ahí salen el morph continuo del material y el cambio de tarjeta.
- **Ligero, en CSS**: la barra superior usa `animation-timeline: scroll(root block)` y el panel
  del hero se retira con `animation-timeline: view()`, ambos bajo `@supports`.
- **View Transitions**: al pulsar una pestaña, el cambio de tarjeta se envuelve en
  `document.startViewTransition` si existe y no hay `prefers-reduced-motion`.
- Solo se animan `transform` y `opacity`.

## Accesibilidad

- `prefers-reduced-motion: reduce` → la escena dibuja un único frame (frame 0), sin bucle, sin
  `ScrollTrigger`, sin view transitions y con las tres variantes visibles.
- `prefers-reduced-transparency: reduce` → cristal opaco (`--glass-bg` sólido y sin blur).
- Safari no implementa esa media query (`matchMedia(...).media === 'not all'`), así que
  `glass.js` añade la clase `.no-glass` en `<html>` y muestra un botón real de 44 px para pedir
  el cristal opaco o volver a activarlo. No se guarda ninguna preferencia.
- Texto real en HTML, contraste mínimo 4.5:1 (tinta `#08090f` / `#232838` sobre cristal claro),
  foco visible con `outline` de 3 px, objetivos táctiles de 44 px y `canvas` con `aria-hidden`.
- Enlaces de salto, `aria-pressed` en las pestañas y `aria-current="step"` en la variante activa.

## Rendimiento

Presupuesto y medidas del build (`npm run build`, vite 6.4.6):

| Recurso | Tamaño | gzip |
| --- | --- | --- |
| `index.html` | 7.70 kB | 2.33 kB |
| CSS | 11.13 kB | 3.20 kB |
| JS inicial (`main`) | 119.81 kB | 47.60 kB |
| JS diferido (`scene` + three) | 526.85 kB | 132.27 kB |

Total ≈ 185 kB gzip, por debajo de los 200 kB. La ruta crítica (HTML + CSS + JS inicial) son
≈ 53 kB gzip; three se carga con `import()` dinámico en tiempo de inactividad, después del
primer pintado, para no competir con el LCP.

Otras decisiones: `devicePixelRatio` limitado a 1.5, bucle que se pausa con la pestaña oculta,
degradación automática (baja el pixel ratio y luego limita a 30 fps) si el coste medio de frame
supera los 11 ms, y pausa del render cuando no hay WebGL2.

El LCP y el p95 de frame con CPU 4× se comprueban en DevTools → Performance; no se han medido en
un dispositivo real desde este repositorio.

## Desarrollo y despliegue

```bash
npm install
npm run dev      # http://localhost:5173/demo-liquid-glass/
npm run build    # genera dist/
npm run preview  # sirve dist/ en http://localhost:4173/demo-liquid-glass/
```

### GitHub Pages

El repositorio ya incluye `.github/workflows/deploy.yml`: en cada push a `main` instala las
dependencias, ejecuta `npm run build` y publica el contenido de `dist/` como artefacto de
Pages. El `base` ya apunta a `/demo-liquid-glass/`, así que el sitio queda en
`https://<usuario>.github.io/demo-liquid-glass/`. Hay una sola ruta y no se usan rutas SPA, por
lo que no hace falta `404.html`.

Para publicar a mano: `npm run build` y subir el contenido de `dist/` a la rama `gh-pages`
(por ejemplo con `npx gh-pages -d dist`).
