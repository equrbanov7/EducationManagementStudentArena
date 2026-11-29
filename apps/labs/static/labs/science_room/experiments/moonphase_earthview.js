// Ayın fazaları — «Yerdən baxış» rejimi: kamera müşahidəçinin gözündədir (yerli üfüq müstəvisi),
// səma günbəzi Günəşin hündürlüyünə görə rənglənir (gündüz mavi, alaqaranlıq narıncı, gecə şəffaf → ulduzlar).
const DEG = Math.PI / 180;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createEarthView(THREE, scene) {
    const groundMat = new THREE.MeshBasicMaterial({color: 0x10261a});
    const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 64), groundMat);
    const uniforms = {
        up: {value: new THREE.Vector3(0, 1, 0)}, sunD: {value: new THREE.Vector3(1, 0, 0)},
        zen: {value: new THREE.Color()}, hor: {value: new THREE.Color()}, day: {value: 1}, glow: {value: 0},
    };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), new THREE.ShaderMaterial({
        uniforms, side: THREE.BackSide, transparent: true, depthWrite: false,
        vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: `uniform vec3 up; uniform vec3 sunD; uniform vec3 zen; uniform vec3 hor; uniform float day; uniform float glow; varying vec3 vW;
void main(){ vec3 d = normalize(vW - cameraPosition); float h = clamp(dot(d, up), 0.0, 1.0);
  vec3 col = mix(hor, zen, pow(h, 0.45));
  float s = max(dot(d, sunD), 0.0);
  col += vec3(1.0, 0.75, 0.45) * (pow(s, 10.0) * 0.55 * glow + pow(s, 200.0) * 0.6);
  gl_FragColor = vec4(col, day);
  #include <colorspace_fragment>
}`,
    }));
    dome.renderOrder = -1;
    ground.visible = dome.visible = false;
    scene.add(ground, dome);
    const zenDay = new THREE.Color(0x2c68b8), zenTw = new THREE.Color(0x1f2d5c), horDay = new THREE.Color(0xa7cdee), horTw = new THREE.Color(0xf09a5c);
    const tmp = new THREE.Vector3(), dir = new THREE.Vector3();
    const gNight = new THREE.Color(0.04, 0.09, 0.06), gDay = new THREE.Color(0.2, 0.36, 0.2);

    const names = [["Şimal", 0], ["Şərq", 90], ["Cənub", 180], ["Qərb", 270]];
    return {
        setActive(on) { ground.visible = dome.visible = on; },
        /** Üfüqdəki istiqamət nişanları (dünya koordinatlarında nöqtələr). */
        cardinals(v) {
            return names.map(([label, a]) => ({label, pos: v.obsN.clone().multiplyScalar(1.003)
                .addScaledVector(v.north, 3 * Math.cos(a * DEG)).addScaledVector(v.east, 3 * Math.sin(a * DEG))}));
        },
        /** v: {moonDir, obsN, east, north}, info: {moonAlt, sunAlt}; yaw — istifadəçinin başını çevirməsi (rad). */
        update(camera, v, info, yaw) {
            const d = v.moonDir;
            const az = Math.atan2(d.dot(v.east), d.dot(v.north)) + yaw;
            const pitch = Math.max(8, Math.min(27, info.moonAlt - 14)) * DEG;   // üfüq həmişə kadrda qalsın
            dir.set(0, 0, 0).addScaledVector(v.north, Math.cos(pitch) * Math.cos(az)).addScaledVector(v.east, Math.cos(pitch) * Math.sin(az)).addScaledVector(v.obsN, Math.sin(pitch));
            camera.position.copy(v.obsN).multiplyScalar(1.003);
            camera.up.copy(v.obsN);
            camera.lookAt(tmp.copy(camera.position).add(dir));
            ground.position.copy(v.obsN);
            ground.quaternion.setFromUnitVectors(tmp.set(0, 0, 1), v.obsN);
            dome.position.copy(camera.position);
            const s = info.sunAlt;
            uniforms.up.value.copy(v.obsN);
            uniforms.day.value = smooth(-13, -1, s);
            uniforms.glow.value = 1 - smooth(4, 20, s) * 0.6;
            uniforms.zen.value.copy(zenTw).lerp(zenDay, smooth(-4, 12, s));
            uniforms.hor.value.copy(horTw).lerp(horDay, smooth(0, 14, s));
            groundMat.color.copy(gNight).lerp(gDay, smooth(-6, 10, s));
            return 0x02040a;
        },
    };
}
