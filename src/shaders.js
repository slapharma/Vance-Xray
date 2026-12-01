// One shader pair for all meshes. uLook selects the result:
//   0 = glow  (X-ray: surfaces that turn away from the eye are bright)
//   1 = lit   (solid: simple diffuse light)
//   2 = veil  (flat dark colour that hides the real body)
// uInflame (0 to 1) mixes the colour toward the "inflamed" colour.
// uPatchy = 1 makes the inflamed colour appear in patches that are fixed to the body.

export const LOOK = { glow: 0, lit: 1, veil: 2 };

export const VERTEX_SHADER = /* glsl */ `
uniform mat4 uWorldToBody;
uniform float uFlatView;
varying vec3 vNormal;
varying vec3 vToEye;
varying vec3 vBody;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec4 eye = viewMatrix * world;
  vBody = (uWorldToBody * world).xyz;
  vNormal = normalMatrix * normal;
  vToEye = mix(-eye.xyz, vec3(0.0, 0.0, 1.0), uFlatView);
  gl_Position = projectionMatrix * eye;
}`;

export const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uGlowColor;
uniform vec3 uLitColor;
uniform vec3 uInflamedColor;
uniform float uLook;
uniform float uStrength;
uniform float uAlpha;
uniform float uInflame;
uniform float uPatchy;
varying vec3 vNormal;
varying vec3 vToEye;
varying vec3 vBody;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

// Smooth 3D value noise, 0 to 1.
float noise(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash(cell), hash(cell + vec3(1.0, 0.0, 0.0)), f.x),
                mix(hash(cell + vec3(0.0, 1.0, 0.0)), hash(cell + vec3(1.0, 1.0, 0.0)), f.x), f.y);
  float b = mix(mix(hash(cell + vec3(0.0, 0.0, 1.0)), hash(cell + vec3(1.0, 0.0, 1.0)), f.x),
                mix(hash(cell + vec3(0.0, 1.0, 1.0)), hash(cell + vec3(1.0, 1.0, 1.0)), f.x), f.y);
  return mix(a, b, f.z);
}

void main() {
  vec3 normal = normalize(vNormal);
  float facing = abs(dot(normal, normalize(vToEye)));

  // How much of this point is inflamed (0 to 1).
  float sick = uInflame;
  if (uPatchy > 0.5 && uInflame > 0.0) {
    float patches = noise(vBody * 0.55);            // one patch is about 2 cm
    float edge = 1.0 - uInflame * 0.75;              // a higher level makes more and larger patches
    sick = smoothstep(edge - 0.08, edge + 0.08, patches) * min(1.0, 0.55 + uInflame);
  }

  if (uLook > 1.5) {
    gl_FragColor = vec4(uGlowColor, uAlpha);
  } else if (uLook > 0.5) {
    vec3 towards = gl_FrontFacing ? normal : -normal;
    float diffuse = max(dot(towards, normalize(vec3(0.3, 0.6, 0.75))), 0.0);
    float rim = pow(1.0 - facing, 2.5);
    vec3 base = mix(uLitColor, uInflamedColor * 0.85, sick);
    gl_FragColor = vec4(base * (0.3 + 0.75 * diffuse) * uStrength + vec3(0.2) * rim, uAlpha);
  } else {
    float rim = pow(1.0 - facing, 2.0);
    vec3 base = mix(uGlowColor, uInflamedColor, sick);
    float glow = clamp((0.05 + 0.95 * rim + 0.25 * sick) * uStrength * uAlpha, 0.0, 1.0);
    gl_FragColor = vec4(base, glow);
  }
}`;
