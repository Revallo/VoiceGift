// SMOKE TEST model (to be replaced): a box and a ball per voice.
export function model({ THREE, root }) {
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), new THREE.MeshPhysicalMaterial({ color: '#E8484F', roughness: 0.4, clearcoat: 0.6 }));
  box.position.y = 0.55; box.castShadow = true; root.add(box);
  let balls = [];
  return {
    view: { fov: 30, position: [0, 2.6, 6.2], target: [0, 0.8, 0] },
    set() {},
    items(n, o) {
      balls.forEach((b) => root.remove(b)); balls = [];
      const total = Math.max(n, o.spots || 0);
      for (let i = 0; i < total; i++) { const a = (i / total) * Math.PI * 2; const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), new THREE.MeshStandardMaterial({ color: '#444' })); b.position.set(Math.sin(a) * 1.6, 0.16, Math.cos(a) * 1.6); b.castShadow = true; root.add(b); balls.push(b); }
      return balls;
    },
    sync(states) { states.forEach((s, i) => { const b = balls[i]; if (b) b.material.color.set(s.lit ? '#F6C445' : '#444'); }); },
    tick(t) { root.rotation.y = Math.sin(t * 0.5) * 0.3; return true; }
  };
}
