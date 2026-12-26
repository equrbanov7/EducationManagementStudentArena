// Heykəl düzəltmə · material görünüşü: bir şeyder, beş material. Naxış həcmlidir (üçölçülü küy) — yonanda
// mərmərin damarı, ağacın illik halqası içəridə də davam edir. Şəkil faylı yoxdur, işıq mühiti də kodla qurulur.
const NOISE = `
uniform int uKind; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform float uBump;
varying vec3 vOP; varying float vCav;
float h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
const mat3 TW = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6);
float pore(vec3 p){ vec3 q = TW * p; q += .05 * vec3(vn(q * 13.), vn(q * 13. + 5.), vn(q * 13. + 11.)); return smoothstep(.68, .84, vn(q * 27.)); }
float fbm(vec3 p){ p = TW * p; float a = .5, s = 0.; for (int i = 0; i < OCT; i++) { s += a * vn(p); p = TW * p * 2.03 + 7.1; a *= .5; } return s; }
float rings(vec3 p){ vec3 q = p + .13 * (vec3(vn(p * 1.7), 0., vn(p * 1.7 + 9.)) - .5); return length(q.xz - vec2(.35, -.5)) * 11. + p.y * .35; }
float relief(vec3 p0){ vec3 p = uKind == 4 ? p0 : TW * p0;
  if (uKind == 0) return vn(p * 17.) * .7 + vn(p * 46.) * .3;
  if (uKind == 1) return vn(p * 13.) * .6 + vn(p * 60.) * .15;
  if (uKind == 3) return .8 * vn(p * 34.) - 1.1 * pore(p0) + .4 * vn(p * 80.);
  if (uKind == 4) return .35 * smoothstep(.3, 1., fract(rings(p))) + .5 * vn(p * vec3(70., 5., 70.));
  return 0.; }
`;
const COLOR = `
float cavity = clamp(vCav, 0., 1.), ridge = clamp(-vCav, 0., 1.), rough0 = .8, metal0 = 0.;
{ vec3 p = vOP; float f = fbm(p * 3.1), t; vec3 c = uA;
  if (uKind == 0) { c = mix(uA, uB, smoothstep(.25, .75, f)); c = mix(c, uC, .22 * smoothstep(.7, .95, vn(p * 40.))); rough0 = .74 + .16 * f; }
  else if (uKind == 1) { t = smoothstep(.04, .4, cavity + (f - .5) * .5); c = mix(uA, uB, smoothstep(.0, .35, ridge) * .8); c = mix(c, uC, t * .8); metal0 = 1. - t * .85; rough0 = .3 + .4 * t + .12 * f; }
  else if (uKind == 2) { float v = abs(sin(p.x * 1.6 + p.y * 2.3 - p.z * 1.1 + fbm(p * 1.9) * 7.)); c = mix(uB, uA, smoothstep(.0, .22, v) * .75 + .25); c = mix(c, uC, .35 * f * f); rough0 = .3 + .1 * f; }
  else if (uKind == 3) { c = mix(uA, uB, smoothstep(.3, .75, vn(vec3(p.x * .8, p.y * 9. + f * 2., p.z * .8)))); c = mix(c, uC, pore(p) * .6); rough0 = .95; }
  else { float r = fract(rings(p)); c = mix(uA, uB, smoothstep(.15, .95, r) * (1. - smoothstep(.95, 1., r))); c = mix(c, uC, .45 * vn(p * vec3(60., 4., 60.))); rough0 = .5 + .15 * f; }
  c *= 1. - .5 * smoothstep(.0, .55, cavity); c *= 1. + .25 * ridge;
  diffuseColor.rgb = c; }
`;
const BUMP = `
if (uBump > 0.) { float e = .004, h0 = relief(vOP);
  vec3 gr = vec3(relief(vOP + vec3(e,0,0)) - h0, relief(vOP + vec3(0,e,0)) - h0, relief(vOP + vec3(0,0,e)) - h0) / e;
  vec3 gv = (viewMatrix * vec4(mat3(uModel) * gr, 0.)).xyz; normal = normalize(normal - uBump * (gv - dot(gv, normal) * normal)); }
`;
const SKIN = {
    clay: {k: 0, c: ["#b9775c", "#9d5f48", "#d9a58a"], bump: 0.011, dust: "#a5674f"}, bronze: {k: 1, c: ["#7d5230", "#d9a25f", "#4c8f7e"], bump: 0.003, dust: "#c08a4e"},
    marble: {k: 2, c: ["#e4e0d8", "#868c94", "#cfc7ba"], bump: 0, dust: "#ffffff"}, limestone: {k: 3, c: ["#d8c49b", "#c0a679", "#8d7650"], bump: 0.013, dust: "#dfcfa9"},
    wood: {k: 4, c: ["#8f6240", "#4d2f1c", "#6b4329"], bump: 0.006, dust: "#a9794f"},
};

export function createLook(THREE, {phone}) {
    const u = {uKind: {value: 0}, uA: {value: new THREE.Color()}, uB: {value: new THREE.Color()}, uC: {value: new THREE.Color()}, uBump: {value: 0}, uModel: {value: new THREE.Matrix4()}};
    const material = new THREE.MeshStandardMaterial({roughness: 1, metalness: 1, envMapIntensity: 1});
    material.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aCav; varying vec3 vOP; varying float vCav;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOP = position; vCav = aCav;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n#define OCT ${phone ? 3 : 4}\nuniform mat4 uModel;${NOISE}`)
            .replace("#include <color_fragment>", COLOR).replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough0;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal0;")
            .replace("#include <normal_fragment_maps>", BUMP);
    };
    const ghost = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, uniforms: {col: {value: new THREE.Color("#2f7fd0")}},
        vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }",
        fragmentShader: "uniform vec3 col; varying vec3 vN; varying vec3 vV; void main(){ float f = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(col, .07 + .75 * pow(f, 3.)); \n#include <colorspace_fragment>\n }",
    });
    return {
        material, ghost, uniforms: u, dust: k => SKIN[k].dust,
        set(kind) { const s = SKIN[kind]; u.uKind.value = s.k; u.uA.value.set(s.c[0]); u.uB.value.set(s.c[1]); u.uC.value.set(s.c[2]); u.uBump.value = s.bump; material.envMapIntensity = kind === "bronze" ? 2 : kind === "marble" ? 0.8 : 0.7; },
        dispose() { material.dispose(); ghost.dispose(); },
    };
}

/** Emalatxana mühiti: yumşaq pəncərə işıqları (bürüncdə əks olunur). → WebGLRenderTarget */
export function studioEnv(THREE, renderer) {
    const scene = new THREE.Scene(), geo = new THREE.BoxGeometry(1, 1, 1), mats = [];
    const add = (color, power, pos, size, side) => { const m = new THREE.MeshBasicMaterial({color, side: side ?? THREE.FrontSide}); m.color.multiplyScalar(power); mats.push(m); const o = new THREE.Mesh(geo, m); o.position.set(...pos); o.scale.set(...size); scene.add(o); };
    add("#a39a8c", 0.9, [0, 0, 0], [20, 12, 20], THREE.BackSide);
    add("#fff4e2", 9, [-9, 3, 2], [0.2, 5, 5]); add("#dcebff", 5, [9, 2, 4], [0.2, 6, 3]); add("#ffffff", 5, [0, 5.8, 0], [7, 0.1, 5]); add("#fff0dc", 4, [2, 1, -9.5], [3, 7, 0.2]); add("#8a6f58", 1.3, [0, -5.9, 0], [20, 0.1, 20]);
    const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(scene, 0.03); pm.dispose(); geo.dispose(); mats.forEach(m => m.dispose());
    return rt;
}
