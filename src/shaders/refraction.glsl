// ---------------------------------------------------------------------------
// refraction.glsl — fondo procedural que el cristal refracta.
// Sin texturas externas: cuatro manchas saturadas, bandas suaves y viñeta.
// Se dibuja en un plano a pantalla completa, así que gl_FragCoord manda.
// ---------------------------------------------------------------------------

uniform float uTime;
uniform vec2 uResolution;
uniform float uProgress;

varying vec2 vUv;

float blob(vec2 point, vec2 center, float radius) {
  return smoothstep(radius, 0.0, length(point - center));
}

void main() {
  vec2 point = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
  float t = uTime * 0.055 + uProgress * 0.35;
  vec3 color = mix(vec3(0.23, 0.16, 0.42), vec3(0.09, 0.07, 0.26), vUv.y);

  vec2 pinkCenter = vec2(-0.68 + 0.09 * sin(t * 1.7), 0.24 + 0.1 * cos(t * 1.3));
  vec2 violetCenter = vec2(0.42 + 0.12 * cos(t * 1.1), 0.34 + 0.08 * sin(t * 1.6));
  vec2 cyanCenter = vec2(0.52 + 0.1 * sin(t * 1.4), -0.42 + 0.1 * cos(t * 1.9));
  vec2 amberCenter = vec2(-0.46 + 0.08 * cos(t * 1.8), -0.52 + 0.07 * sin(t * 1.2));

  color = mix(color, vec3(1.0, 0.18, 0.53), blob(point, pinkCenter, 1.02) * 0.94);
  color = mix(color, vec3(0.48, 0.17, 1.0), blob(point, violetCenter, 1.18) * 0.92);
  color = mix(color, vec3(0.0, 0.79, 1.0), blob(point, cyanCenter, 0.92) * 0.88);
  color = mix(color, vec3(1.0, 0.7, 0.16), blob(point, amberCenter, 0.68) * 0.74);

  float bands = smoothstep(0.46, 0.5, fract(vUv.x * 1.45 + vUv.y * 0.65 + t * 0.3));
  color += bands * 0.028;

  float glow = smoothstep(0.9, 0.0, length(point - vec2(0.1, 0.15)));
  color += glow * 0.05;

  color *= 1.0 - 0.34 * smoothstep(0.52, 1.22, length(point));
  color = mix(color, color.gbr, 0.18 * uProgress);

  gl_FragColor = vec4(color, 1.0);
}
