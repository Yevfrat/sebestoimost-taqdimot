/* 3D-сцены (three.js r149). Один общий рендерер переезжает в активный слайд. */
const Scenes = (() => {
  'use strict';

  let renderer = null;
  let current = null;
  let raf = 0;
  let last = 0;
  let scale = 1;
  const cache = new Map();

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
  const easeBack = k => { k = clamp(k, 0, 1); const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  const toward = (from, to, dt, speed = 6) => from + (to - from) * (1 - Math.exp(-dt * speed));

  /* ---------- материалы и свет ---------- */
  const std = (color, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .6, metalness: 0 }, extra));
  let M = null;
  function materials() {
    M = {
      marble: std(0xf3ecdc), stone: std(0xdfd1b2), gold: std(0xcfa540, { roughness: .35, metalness: .3 }),
      terra: std(0xbd6138), aegean: std(0x2e6f9e), deep: std(0x1d4c74), olive: std(0x6d8d45),
      wood: std(0x8a6641), dark: std(0x2f241f), purple: std(0x8a6a9e), raw: std(0xa38f7b)
    };
  }

  function baseScene(fov, camPos, look) {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc4ad82, .72));
    const sun = new THREE.DirectionalLight(0xfff0d2, .62);
    sun.position.set(4, 8, 6);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(fov, 1, .1, 100);
    camera.position.set(...camPos);
    const target = new THREE.Vector3(...look);
    camera.lookAt(target);
    return { scene, camera, target, labels: [] };
  }

  let shadowTex = null;
  function shadow(scene, x, z, rx, rz, y = .005) {
    if (!shadowTex) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      grad.addColorStop(0, 'rgba(90,65,25,.34)');
      grad.addColorStop(1, 'rgba(90,65,25,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      shadowTex = new THREE.CanvasTexture(c);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  }

  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const cyl = (rt, rb, h, mat, x, y, z, seg = 40) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);

  function tag(inst, holder, html, pos) {
    const el = document.createElement('div');
    el.className = 'tag';
    el.innerHTML = html;
    holder.appendChild(el);
    const label = { el, pos: pos instanceof THREE.Vector3 ? pos : new THREE.Vector3(...pos) };
    inst.labels.push(label);
    return label;
  }
  const show = (label, on) => label.el.classList.toggle('off', !on);

  /* ---------- колонна с каннелюрами ---------- */
  function fluted(rTop, rBottom, h, mat, flutes = 18) {
    const geo = new THREE.CylinderGeometry(rTop, rBottom, h, flutes * 6, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      if (Math.hypot(x, z) < 1e-4) continue;
      const k = 1 - .085 * Math.abs(Math.sin(Math.atan2(z, x) * flutes / 2));
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }

  function column(h = 2.5) {
    const g = new THREE.Group();
    g.add(cyl(.34, .37, .12, M.stone, 0, .06, 0));
    const shaft = fluted(.235, .3, h, M.marble);
    shaft.position.y = .12 + h / 2;
    g.add(shaft);
    g.add(cyl(.38, .24, .15, M.marble, 0, .12 + h + .075, 0));
    g.add(box(.82, .13, .82, M.stone, 0, .12 + h + .215, 0));
    return g;
  }

  function prism(w, h, d, mat) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, h);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    return new THREE.Mesh(geo, mat);
  }

  /* ---------- амфора ---------- */
  const PROFILE = [[0, .34], [.08, .4], [.17, .27], [.3, .36], [.7, .72], [1.2, .93], [1.55, .95], [1.95, .78], [2.25, .45], [2.42, .31], [2.75, .3], [2.9, .36], [3.0, .5], [3.06, .45]];
  const HEIGHT = 3.06;
  let dense = null;
  function radiusAt(y) {
    if (!dense) dense = new THREE.SplineCurve(PROFILE.map(([py, r]) => new THREE.Vector2(r, py))).getPoints(600);
    for (let i = 1; i < dense.length; i++) {
      if (dense[i].y >= y) {
        const a = dense[i - 1], b = dense[i];
        const k = b.y === a.y ? 0 : clamp((y - a.y) / (b.y - a.y), 0, 1);
        return a.x + (b.x - a.x) * k;
      }
    }
    return dense[dense.length - 1].x;
  }
  function lathe(y0, y1, k, mat, relative) {
    const pts = [];
    const n = Math.max(8, Math.round((y1 - y0) * 30));
    for (let i = 0; i <= n; i++) {
      const y = y0 + (y1 - y0) * i / n;
      pts.push(new THREE.Vector2(radiusAt(y) * k, relative ? y - y0 : y));
    }
    return new THREE.Mesh(new THREE.LatheGeometry(pts, 56), mat);
  }

  const texCache = {};
  function amphoraTexture(kind) {
    if (texCache[kind]) return texCache[kind];
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const g = c.getContext('2d');
    const Y = v => (1 - v) * 512;
    const band = (v0, v1, color) => { g.fillStyle = color; g.fillRect(0, Y(v1), 1024, Y(v0) - Y(v1)); };
    band(0, 1, kind === 'raw' ? '#ab9784' : '#c0643a');
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${i % 2 ? '255,230,200' : '70,35,20'},.07)`;
      g.fillRect((i * 137.5) % 1024, (i * 71.3) % 512, 5, 3);
    }
    if (kind === 'painted') {
      const ink = '#2a1d18';
      band(0, .07, ink);
      band(.23, .27, ink);
      band(.77, .8, ink);
      band(.93, 1, ink);
      /* меандр на плечиках */
      band(.6, .69, ink);
      g.strokeStyle = '#d98a58';
      g.lineWidth = 6;
      const top = Y(.675), bot = Y(.615), u = 64;
      for (let x = 0; x < 1024; x += u) {
        g.beginPath();
        g.moveTo(x, bot);
        g.lineTo(x + 8, bot);
        g.lineTo(x + 8, top);
        g.lineTo(x + 52, top);
        g.lineTo(x + 52, bot - 14);
        g.lineTo(x + 28, bot - 14);
        g.lineTo(x + 28, top + 14);
        g.moveTo(x + 8, bot);
        g.lineTo(x + u, bot);
        g.stroke();
      }
      /* оливковая ветвь */
      g.strokeStyle = ink;
      g.fillStyle = ink;
      g.lineWidth = 6;
      g.beginPath();
      for (let x = 0; x <= 1024; x += 8) {
        const y = Y(.43) + Math.sin(x / 1024 * Math.PI * 8) * 24;
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
      for (let i = 0; i < 32; i++) {
        const x = i * 32 + 16;
        const y = Y(.43) + Math.sin(x / 1024 * Math.PI * 8) * 24;
        const up = i % 2 ? 1 : -1;
        g.beginPath();
        g.ellipse(x, y + up * 25, 9, 25, up * .5, 0, Math.PI * 2);
        g.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    texCache[kind] = t;
    return t;
  }

  function amphora(kind = 'painted', handles = true) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: amphoraTexture(kind), roughness: .52, side: THREE.DoubleSide });
    g.add(lathe(0, HEIGHT, 1, mat));
    g.add(cyl(.34, .34, .03, M.dark, 0, .015, 0));
    if (handles) {
      const hm = kind === 'raw' ? M.raw : M.terra;
      [1, -1].forEach(s => {
        const curve = new THREE.CatmullRomCurve3([[.29, 2.7], [.62, 2.8], [.88, 2.52], [.86, 2.18], [.66, 1.98]].map(([x, y]) => new THREE.Vector3(x * s, y, 0)));
        g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, .072, 10, false), hm));
      });
    }
    return g;
  }

  const coinGeo = () => new THREE.CylinderGeometry(.19, .19, .065, 24);

  /* =============== СЦЕНЫ =============== */
  const builders = {};

  /* Храм: титул и итог */
  builders.temple = (holder, slide) => {
    const finale = slide.dataset.sec === '7';
    const s = baseScene(finale ? 30 : 31, [0, 3.1, 11.6], [0, 2.05, 0]);
    const { scene } = s;
    shadow(scene, 0, .2, 6.6, 2.6, -.58);
    [[9.3, -.49, 2.3], [8.85, -.31, 2.0], [8.4, -.13, 1.7]].forEach(([w, y, d], i) => scene.add(box(w, .18, d, i === 2 ? M.marble : M.stone, 0, y, 0)));

    const cols = [];
    for (let i = 0; i < 6; i++) {
      const c = column(2.5);
      c.position.set(-3.5 + i * 1.4, -.04, .2);
      scene.add(c);
      cols.push(c);
    }

    const roof = new THREE.Group();
    roof.add(box(8.1, .3, 1.15, M.marble, 0, 3.0, .2));
    roof.add(box(8.05, .36, 1.05, M.stone, 0, 3.33, .2));
    for (let i = 0; i < 13; i++) {
      const x = -3.9 + i * .65;
      const tri = new THREE.Group();
      for (let j = -1; j <= 1; j++) tri.add(box(.06, .3, .06, M.aegean, j * .09, 0, 0));
      tri.position.set(x, 3.33, .75);
      roof.add(tri);
    }
    roof.add(box(8.6, .13, 1.35, M.marble, 0, 3.575, .2));
    scene.add(roof);

    const top = new THREE.Group();
    const ped = prism(8.6, 1.25, 1.1, M.marble);
    top.add(ped);
    const inner = prism(7.2, .94, .08, M.terra);
    inner.position.set(0, .1, .57);
    top.add(inner);
    const wreath = new THREE.Group();
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * Math.PI * 1.75 - Math.PI * 1.375;
      const leaf = mesh(new THREE.SphereGeometry(.075, 10, 8), M.gold, Math.cos(a) * .32, Math.sin(a) * .32, 0);
      leaf.scale.set(.55, 1.4, .4);
      leaf.rotation.z = a;
      wreath.add(leaf);
    }
    wreath.add(mesh(new THREE.SphereGeometry(.11, 20, 14), M.gold));
    wreath.position.set(0, .47, .66);
    top.add(wreath);
    const acro = (x, y) => { const a = mesh(new THREE.ConeGeometry(.17, .42, 5), M.gold, x, y, .2); top.add(a); };
    acro(-4.15, .2);
    acro(4.15, .2);
    acro(0, 1.42);
    top.position.set(0, 3.64, .0);
    scene.add(top);

    [-1, 1].forEach(side => {
      const a = amphora('painted');
      a.scale.setScalar(.48);
      a.position.set(side * 5.0, -.58, 1.0);
      scene.add(a);
      shadow(scene, side * 5.0, 1.0, .7, .5, -.57);
      const tree = new THREE.Group();
      tree.add(cyl(.09, .15, 1.6, M.wood, 0, .8, 0, 10));
      [[0, 1.9, 0, .66], [-.42, 1.55, .1, .45], [.45, 1.6, -.05, .5], [.08, 2.35, 0, .4]].forEach(([x, y, z, r]) => {
        const b = mesh(new THREE.IcosahedronGeometry(r, 1), std(0x7f9a55, { flatShading: true }), x, y, z);
        b.scale.y = .82;
        tree.add(b);
      });
      tree.position.set(side * 6.35, -.58, -.6);
      scene.add(tree);
      s['tree' + side] = tree;
    });

    const marks = [];
    const spot = mesh(new THREE.RingGeometry(.4, .55, 40), new THREE.MeshBasicMaterial({ color: 0xd9a92c, transparent: true, opacity: .9, side: THREE.DoubleSide }));
    spot.rotation.x = -Math.PI / 2;
    spot.visible = finale;
    scene.add(spot);
    if (finale) {
      ['I', 'II', 'III', 'IV', 'V', 'VI'].forEach((n, i) => marks.push(tag(s, holder, `<b>${n}</b>`, [-3.5 + i * 1.4, 1.45, .7])));
    }

    s.update = (t, dt, local) => {
      cols.forEach((c, i) => {
        const k = easeBack((local - .15 - i * .17) / .8);
        c.scale.y = Math.max(.001, k);
        c.visible = local > .15 + i * .17;
      });
      const r = ease((local - 1.3) / .8);
      roof.position.y = (1 - r) * 4;
      roof.visible = local > 1.3;
      const p = ease((local - 1.85) / .9);
      top.position.y = 3.64 + (1 - p) * 4;
      top.visible = local > 1.85;
      if (finale) {
        const i = Math.floor(t * .8) % 6;
        spot.position.set(-3.5 + i * 1.4, .0, .2);
        marks.forEach((m, j) => { show(m, local > 1.5); m.el.style.borderBottomColor = i === j ? '#1d5f93' : ''; });
      }
      s.camera.position.x = Math.sin(t * .23) * 2.1;
      s.camera.lookAt(s.target);
      s['tree-1'].rotation.z = Math.sin(t * .9) * .015;
      s.tree1.rotation.z = Math.sin(t * .9 + 2) * .015;
    };
    return s;
  };

  /* Затраты → себестоимость → расходы */
  builders.amphora = holder => {
    const s = baseScene(35, [0, 3.6, 10.2], [0, 1.65, 0]);
    const { scene } = s;
    const pot = amphora('painted');
    const potGroup = new THREE.Group();
    potGroup.add(pot);
    potGroup.position.set(.55, 0, 0);
    scene.add(potGroup);
    const potShadow = shadow(scene, .55, 0, 1.3, 1);

    const sources = [['Глина', -2.25, 2.3], ['Труд', -2.25, 1.15], ['Общие расходы', -2.25, 0]];
    const coins = [];
    shadow(scene, -2.25, 0, 1.1, .8);
    sources.forEach(([name, x, y], n) => {
      scene.add(box(1.3, .12, .8, M.marble, x, y, 0));
      for (let i = 0; i < 4; i++) scene.add(mesh(coinGeo(), M.gold, x + (i % 2) * .03, y + .1 + i * .075, 0));
      tag(s, holder, name, [x, y + .66, 0]);
      for (let i = 0; i < 3; i++) {
        const c = mesh(coinGeo(), M.gold);
        c.scale.setScalar(1.25);
        scene.add(c);
        coins.push({ c, from: new THREE.Vector3(x + .3, y + .35, 0), offset: n * .23 + i * .7 });
      }
    });
    const cost = tag(s, holder, '<b>Себестоимость</b>всё это теперь внутри', [.55, 3.75, 0]);
    const sold = tag(s, holder, '<b>Продана → расход</b>уменьшает прибыль', [1.7, 3.75, 0]);
    let step = 0;
    s.onStep = n => { step = n; };
    const to = new THREE.Vector3();
    s.update = (t, dt) => {
      const x = step >= 2 ? 1.7 : .55;
      potGroup.position.x = toward(potGroup.position.x, x, dt, 3);
      potShadow.position.x = potGroup.position.x;
      pot.rotation.y += dt * .45;
      to.set(potGroup.position.x, 3.05, 0);
      coins.forEach(o => {
        const k = ((t * .5 + o.offset) % 2.1) / 1.5;
        o.c.visible = step < 2 && k < 1;
        o.c.position.lerpVectors(o.from, to, clamp(k, 0, 1));
        o.c.position.y += Math.sin(clamp(k, 0, 1) * Math.PI) * 1.5;
        o.c.rotation.x = k * 7;
        o.c.rotation.z = k * 3;
      });
      show(cost, step === 1);
      show(sold, step >= 2);
    };
    return s;
  };

  /* Колонна из пяти экономических элементов */
  builders.drums = holder => {
    const s = baseScene(34, [0, 4.4, 10.6], [0, 2.15, 0]);
    const { scene } = s;
    const X = -.95;
    shadow(scene, X, 0, 2, 1.6, -.2);
    scene.add(box(2.6, .2, 2.6, M.stone, X, -.1, 0));
    const data = [
      [1.5, M.terra, 'Материалы · 5 700'], [1.22, M.aegean, 'Труд · 4 625'], [.48, M.gold, 'Соцналог · 555'],
      [.48, M.olive, 'Амортизация · 500'], [.52, M.purple, 'Прочие · 500']
    ];
    let y = 0;
    const drums = data.map(([h, mat, name]) => {
      const d = fluted(.9, .9, h - .04, mat, 22);
      const target = y + h / 2;
      d.position.set(X, target + 4, 0);
      d.visible = false;
      scene.add(d);
      const label = tag(s, holder, `<b>${name}</b>`, [X + 2.15, target, .4]);
      y += h;
      return { d, target, label };
    });
    const cap = new THREE.Group();
    cap.add(cyl(1.15, .9, .25, M.marble, 0, .12, 0));
    cap.add(box(2.45, .22, 2.45, M.marble, 0, .36, 0));
    cap.position.set(X, y + 4, 0);
    scene.add(cap);
    let step = 0;
    s.onStep = n => { step = n; };
    s.update = (t, dt) => {
      drums.forEach((o, i) => {
        const on = step > i;
        if (on && !o.d.visible) o.d.position.y = o.target + 3;
        o.d.visible = on;
        o.d.position.y = toward(o.d.position.y, o.target, dt, 7);
        o.d.rotation.y = Math.sin(t * .5) * .25;
        show(o.label, on);
      });
      const done = step >= 6;
      if (done && !cap.visible) cap.position.y = y + 3;
      cap.visible = done;
      cap.position.y = toward(cap.position.y, y, dt, 7);
    };
    return s;
  };

  /* Три мастерские и потоки между ними */
  function miniTemple(w, roofMat, n) {
    const g = new THREE.Group();
    g.add(box(w + .35, .16, w * .72 + .3, M.stone, 0, .08, 0));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + .16 + i * (w - .32) / (n - 1);
      [w * .28, -w * .28].forEach(z => {
        const c = fluted(.085, .1, 1.0, M.marble, 12);
        c.position.set(x, .66, z);
        g.add(c);
      });
    }
    g.add(box(w + .1, .2, w * .72, M.marble, 0, 1.26, 0));
    const r = prism(w + .3, w * .22, w * .8, roofMat);
    r.position.y = 1.36;
    g.add(r);
    return g;
  }

  builders.workshops = holder => {
    const s = baseScene(33, [0, 6.2, 10.4], [0, .7, .6]);
    const { scene } = s;
    const main = miniTemple(2.7, M.terra, 5);
    main.position.set(-.35, 0, -.4);
    const aux = miniTemple(1.65, M.aegean, 3);
    aux.position.set(-3.75, 0, .5);
    const per = miniTemple(1.65, M.olive, 3);
    per.position.set(3.45, 0, -.9);
    scene.add(main, aux, per);
    shadow(scene, -.35, -.4, 2.3, 1.7);
    shadow(scene, -3.75, .5, 1.5, 1.2);
    shadow(scene, 3.45, -.9, 1.5, 1.2);

    /* склад сырья */
    [[-1.9, 2.3], [-1.45, 2.45], [-1.7, 2.0]].forEach(([x, z], i) => scene.add(box(.42, .32, .42, M.terra, x, .16 + (i === 2 ? .02 : 0), z)));
    /* сундук финансового результата */
    const chest = new THREE.Group();
    chest.add(box(1.1, .55, .7, M.wood, 0, .28, 0));
    const lid = cyl(.35, .35, 1.1, M.wood, 0, .55, 0, 20);
    lid.rotation.z = Math.PI / 2;
    chest.add(lid);
    [-.38, .38].forEach(x => chest.add(box(.09, .92, .75, M.gold, x, .45, 0)));
    chest.position.set(3.9, 0, 1.6);
    scene.add(chest);
    shadow(scene, 3.9, 1.6, 1, .8);
    const a = amphora('painted');
    a.scale.setScalar(.34);
    a.position.set(1.05, 0, 1.9);
    scene.add(a);

    function flow(from, mid, to, mat) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to));
      const path = mesh(new THREE.TubeGeometry(curve, 40, .025, 8, false), new THREE.MeshBasicMaterial({ color: mat.color, transparent: true, opacity: .45 }));
      scene.add(path);
      const balls = [0, 1, 2, 3, 4].map(() => { const b = mesh(new THREE.SphereGeometry(.13, 16, 12), mat); scene.add(b); return b; });
      return { curve, path, balls };
    }
    const flows = [
      { step: 1, ...flow([-1.7, .5, 2.2], [-1.5, 2.0, 1.2], [-.6, 1.0, .7], M.terra) },
      { step: 1, ...flow([.3, .9, .7], [.7, 1.9, 1.3], [1.05, 1.1, 1.9], M.terra) },
      { step: 2, ...flow([-3.3, 1.7, .5], [-2.2, 3.1, 0], [-1.2, 1.8, -.1], M.aegean) },
      { step: 3, ...flow([3.7, 1.6, -.6], [5.0, 2.6, .4], [3.95, .95, 1.6], M.olive) }
    ];
    const tags = [
      { step: 1, l: tag(s, holder, '<b>2010 Основное</b>амфоры и чаши', [-.35, 2.65, -.4]) },
      { step: 1, l: tag(s, holder, 'материалы и труд', [-1.85, .0, 3.0]) },
      { step: 1, l: tag(s, holder, 'готовая амфора', [1.0, -.1, 2.7]) },
      { step: 2, l: tag(s, holder, '<b>2310 Вспомогательное</b>транспорт, ремонт', [-3.85, 2.35, .5]) },
      { step: 3, l: tag(s, holder, '<b>94xx Расходы периода</b>доставка, управление', [3.35, 2.35, -.9]) },
      { step: 3, l: tag(s, holder, '<b>9910</b>финансовый результат', [3.95, -.1, 2.45]) }
    ];
    let step = 0;
    s.onStep = n => { step = n; };
    s.update = t => {
      flows.forEach(f => {
        const on = step >= f.step;
        f.path.visible = on;
        f.balls.forEach((b, i) => {
          b.visible = on;
          b.position.copy(f.curve.getPoint((t * .32 + i / 5) % 1));
        });
      });
      tags.forEach(o => show(o.l, step >= o.step));
      s.camera.position.x = Math.sin(t * .2) * .8;
      s.camera.lookAt(s.target);
    };
    return s;
  };

  /* Блоки глины: ФИФО и средневзвешенная */
  builders.clay = holder => {
    const s = baseScene(30, [0, 4.6, 8.0], [-.25, .1, .9]);
    const { scene } = s;
    shadow(scene, 0, .9, 4.6, 2.6, -.2);
    scene.add(box(6.3, .18, 1.2, M.stone, 0, -.1, 0));
    scene.add(box(6.3, .18, 1.2, std(0xe9c9a8), 0, -.1, 2.1));

    const face = (text, color, sub) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = color;
      g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(255,240,215,.65)';
      g.lineWidth = 6;
      g.strokeRect(5, 5, 118, 118);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = 'bold 50px Georgia';
      g.fillText(text, 64, 66);
      g.font = '24px Segoe UI, Arial';
      g.fillText(sub, 64, 104);
      return new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), roughness: .7 });
    };
    const faces = { 2: face('2 др', '#cf9358', '50 кг'), 3: face('3 др', '#ab5c36', '50 кг'), 4: face('4 др', '#6f3a28', '50 кг'), avg: face('3 др', '#4f7690', 'средняя') };
    const prices = [2, 2, 3, 3, 3, 3, 4, 4];
    const blocks = prices.map((p, i) => {
      const x = -2.6 + i * .743;
      const b = box(.62, .72, .72, faces[p], x, .36, 0);
      scene.add(b);
      return { b, p, x, delay: 0, z: 0 };
    });
    tag(s, holder, '← куплена раньше', [-2.2, 1.45, 0]);
    tag(s, holder, 'куплена позже →', [2.2, 1.45, 0]);
    const store = tag(s, holder, '<b>Склад</b>400 кг', [-3.9, .25, .1]);
    const work = tag(s, holder, '<b>В работу</b>250 кг', [-3.9, .25, 2.1]);

    let mode = 'start', since = 99;
    s.setMode = m => { mode = m; since = 0; };
    const pickAvg = [1, 3, 4, 6, 7];
    s.update = (t, dt) => {
      since += dt;
      let fifoSlot = 0, avgSlot = 0;
      blocks.forEach((o, i) => {
        let tx = o.x, tz = 0, ty = .36;
        o.b.material = mode === 'avg' && since > .25 + i * .07 ? faces.avg : faces[o.p];
        const fifo = mode === 'fifo' && i < 5;
        const avg = mode === 'avg' && pickAvg.includes(i);
        if (fifo && since > .2 + fifoSlot * .16) { tx = -1.6 + fifoSlot * .743; tz = 2.1; }
        if (avg && since > 1.3 + avgSlot * .16) { tx = -1.6 + avgSlot * .743; tz = 2.1; }
        if (fifo) fifoSlot++;
        if (avg) avgSlot++;
        const moving = Math.abs(o.b.position.z - tz) / 2.1;
        o.b.position.x = toward(o.b.position.x, tx, dt, 5);
        o.b.position.z = toward(o.b.position.z, tz, dt, 5);
        o.b.position.y = ty + Math.sin(clamp(moving, 0, 1) * Math.PI) * .9;
      });
      work.el.innerHTML = mode === 'start' ? '<b>В работу</b>пока пусто' : '<b>В работу</b>250 кг';
      store.el.innerHTML = mode === 'start' ? '<b>Склад</b>400 кг' : '<b>Остаток</b>150 кг';
    };
    return s;
  };

  /* Солнечные часы (повременная) и гончарный круг (сдельная) */
  builders.labor = holder => {
    const s = baseScene(31, [0, 5.2, 8.7], [0, .85, 0]);
    const { scene } = s;
    /* часы */
    const LX = -1.85;
    shadow(scene, LX, 0, 1.9, 1.6);
    scene.add(cyl(.55, .8, .7, M.stone, LX, .35, 0));
    scene.add(cyl(1.35, 1.35, .2, M.marble, LX, .8, 0, 64));
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const m = box(.07, .05, .22, M.deep, LX + Math.sin(a) * 1.1, .92, Math.cos(a) * 1.1);
      m.rotation.y = a;
      scene.add(m);
    }
    const gn = prism(.9, .75, .07, M.gold);
    gn.rotation.y = Math.PI / 2;
    gn.position.set(LX, .9, 0);
    scene.add(gn);
    const hand = new THREE.Group();
    const sh = box(.09, .012, 1.0, new THREE.MeshBasicMaterial({ color: 0x4a3a22, transparent: true, opacity: .55 }), 0, 0, .5);
    hand.add(sh);
    hand.position.set(LX, .912, 0);
    scene.add(hand);
    /* круг */
    const RX = 1.85;
    shadow(scene, RX, 0, 1.9, 1.6);
    scene.add(cyl(.2, .45, .8, M.wood, RX, .4, 0));
    const wheel = new THREE.Group();
    wheel.add(cyl(1.15, 1.15, .2, M.wood, 0, 0, 0, 48));
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      wheel.add(cyl(.07, .07, .22, M.gold, Math.cos(a) * .95, .01, Math.sin(a) * .95, 10));
    }
    wheel.position.set(RX, .9, 0);
    scene.add(wheel);
    const work = amphora('raw');
    work.position.set(RX, 1.0, 0);
    scene.add(work);
    const done = [];
    for (let i = 0; i < 5; i++) {
      const a = amphora('painted');
      a.scale.setScalar(.33);
      a.position.set(.55 + i * .65, 0, -2.0);
      a.visible = false;
      scene.add(a);
      done.push(a);
    }
    const time = tag(s, holder, '', [LX, 2.5, 0]);
    const piece = tag(s, holder, '', [RX, 2.75, 0]);
    s.update = (t, dt, local) => {
      const hours = (local * .9) % 9;
      const h = Math.min(8, Math.floor(hours));
      hand.rotation.y = -1.9 + hours / 8 * 3.8;
      time.el.innerHTML = `<b>Время: ${h} ч</b>${h} × 5 = ${h * 5} др.`;
      wheel.rotation.y += dt * 3.2;
      const cycle = local % 11;
      const n = Math.min(5, Math.floor(cycle / 1.8));
      const k = n < 5 ? (cycle % 1.8) / 1.8 : 0;
      work.visible = n < 5;
      work.scale.set(.42 * (.7 + .3 * ease(k)), .42 * Math.max(.06, ease(k)), .42 * (.7 + .3 * ease(k)));
      work.rotation.y += dt * 5;
      done.forEach((a, i) => { a.visible = i < n; });
      piece.el.innerHTML = `<b>Амфор: ${n}</b>${n} × 20 = ${n * 20} др.`;
    };
    return s;
  };

  /* Клепсидра: распределение накладных */
  builders.clepsydra = holder => {
    const s = baseScene(34, [0, 4.3, 11], [0, 2.05, 0]);
    const { scene } = s;
    const glass = new THREE.MeshPhongMaterial({ color: 0x9cc4e0, transparent: true, opacity: .2, side: THREE.DoubleSide, depthWrite: false, shininess: 90 });
    const water = new THREE.MeshStandardMaterial({ color: 0x2f86c1, transparent: true, opacity: .86, roughness: .2 });
    function vessel(x, y, r, h) {
      scene.add(cyl(r + .12, r + .16, .14, M.marble, x, y - .07, 0, 48));
      const g = mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, true), glass, x, y + h / 2, 0);
      g.renderOrder = 2;
      scene.add(g);
      const rim = mesh(new THREE.TorusGeometry(r, .045, 10, 60), M.gold, x, y + h, 0);
      rim.rotation.x = Math.PI / 2;
      scene.add(rim);
      const w = cyl(r * .94, r * .94, 1, water, x, y, 0, 48);
      scene.add(w);
      return level => {
        w.visible = level > .01;
        w.scale.y = Math.max(.001, level * h * .96);
        w.position.y = y + .01 + level * h * .48;
      };
    }
    const setTop = vessel(0, 3.1, .95, 1.15);
    const setA = vessel(-1.95, 0, .85, 2.2);
    const setC = vessel(1.95, 0, .85, 2.2);
    shadow(scene, -1.95, 0, 1.4, 1.2, -.15);
    shadow(scene, 1.95, 0, 1.4, 1.2, -.15);
    scene.add(box(.14, 3.1, .14, M.stone, 0, 1.55, -.9));
    const streams = [-1, 1].map(side => {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(side * .35, 3.02, 0), new THREE.Vector3(side * 1.8, 3.05, 0), new THREE.Vector3(side * 1.95, 2.0, 0));
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, .06, 10, false), M.gold));
      const drops = Array.from({ length: 9 }, () => { const d = mesh(new THREE.SphereGeometry(.085, 10, 8), water); scene.add(d); return d; });
      return { curve, drops };
    });
    const a = amphora('painted');
    a.scale.setScalar(.36);
    a.position.set(-3.45, -.1, .7);
    scene.add(a);
    const cup = new THREE.Group();
    cup.add(cyl(.22, .3, .08, M.terra, 0, .04, 0));
    cup.add(cyl(.07, .1, .35, M.terra, 0, .24, 0));
    cup.add(cyl(.55, .16, .28, M.terra, 0, .55, 0));
    cup.add(cyl(.56, .56, .05, M.dark, 0, .7, 0));
    cup.position.set(3.4, -.1, .7);
    scene.add(cup);

    const topTag = tag(s, holder, '<b>Накладные: 2 400 др.</b>', [0, 4.85, 0]);
    const tA = tag(s, holder, '', [-1.95, -.6, .9]);
    const tC = tag(s, holder, '', [1.95, -.6, .9]);
    let share = .5, since = 0;
    const fmt = v => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    s.setShare = v => { share = v; since = 0; };
    s.update = (t, dt) => {
      since += dt;
      const k = ease((since - .25) / 2.4);
      setTop(1 - k);
      setA(share * k);
      setC((1 - share) * k);
      topTag.el.style.opacity = 1;
      tA.el.innerHTML = `<b>Амфоры: ${fmt(2400 * share * k)} др.</b>${Math.round(share * 100)}% · 100 штук`;
      tC.el.innerHTML = `<b>Чаши: ${fmt(2400 * (1 - share) * k)} др.</b>${Math.round((1 - share) * 100)}% · 200 штук`;
      const flowing = since > .25 && k < .985;
      streams.forEach(st => st.drops.forEach((d, i) => {
        d.visible = flowing;
        d.position.copy(st.curve.getPoint((t * 1.3 + i / 9) % 1));
      }));
    };
    return s;
  };

  /* Амфора наполняется статьями калькуляции */
  builders.fill = holder => {
    const s = baseScene(34, [0, 3.0, 8.8], [0, 1.6, 0]);
    const { scene } = s;
    const X = -.75;
    shadow(scene, X, 0, 1.5, 1.2);
    const shell = new THREE.Group();
    const glass = new THREE.MeshPhongMaterial({ color: 0xe8cfae, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false, shininess: 100 });
    const skin = lathe(0, HEIGHT, 1.02, glass);
    skin.renderOrder = 3;
    shell.add(skin);
    [1, -1].forEach(side => {
      const curve = new THREE.CatmullRomCurve3([[.29, 2.7], [.62, 2.8], [.88, 2.52], [.86, 2.18], [.66, 1.98]].map(([x, y]) => new THREE.Vector3(x * side, y, 0)));
      shell.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, .07, 10, false), M.terra));
    });
    [.02, 2.42, 3.04].forEach(y => {
      const ring = mesh(new THREE.TorusGeometry(radiusAt(y) * 1.03, .035, 8, 60), M.terra, 0, y, 0);
      ring.rotation.x = Math.PI / 2;
      shell.add(ring);
    });
    shell.position.x = X;
    scene.add(shell);

    const parts = [[1.05, M.terra, 'Материалы 30,00'], [.7, M.aegean, 'Зарплата 20,00'], [.16, M.gold, 'Соцналог 2,40'], [.42, M.purple, 'Накладные 12,00']];
    let y = .1;
    const layers = parts.map(([h, mat, name]) => {
      const m = lathe(y, y + h, .95, new THREE.MeshStandardMaterial({ color: mat.color, roughness: .55, side: THREE.DoubleSide }), true);
      m.position.set(X, y, 0);
      m.scale.y = .001;
      m.visible = false;
      scene.add(m);
      const lid = mesh(new THREE.CircleGeometry(radiusAt(y + h) * .95, 56), m.material, X, y + h, 0);
      lid.rotation.x = -Math.PI / 2;
      lid.visible = false;
      scene.add(lid);
      const label = tag(s, holder, `<b>${name}</b>`, [X + 2.15, y + h / 2 + (name.startsWith('Соц') ? .03 : name.startsWith('Накл') ? .14 : 0), .4]);
      y += h;
      return { m, lid, label, h };
    });
    const total = tag(s, holder, '<b>Итого 64,40</b>', [X, 3.55, 0]);
    const outside = new THREE.Group();
    for (let i = 0; i < 9; i++) outside.add(mesh(coinGeo(), M.olive, (i % 3) * .34 - .34, .05 + Math.floor(i / 3) * .08, (i % 2) * .1));
    outside.position.set(1.55, 0, .6);
    scene.add(outside);
    const period = tag(s, holder, '<b>Расходы периода</b>не в амфоре', [1.55, -.25, .9]);

    let step = 0;
    s.onStep = n => { step = n; };
    s.update = (t, dt) => {
      layers.forEach((o, i) => {
        const on = step > i;
        o.m.scale.y = toward(o.m.scale.y, on ? 1 : .001, dt, 5);
        o.m.visible = o.m.scale.y > .02;
        o.lid.visible = on && o.m.scale.y > .97 && !(step > i + 1);
        show(o.label, on);
      });
      show(total, step >= 5);
      outside.visible = step >= 6;
      show(period, step >= 6);
      s.camera.position.x = Math.sin(t * .35) * .5;
      s.camera.lookAt(s.target);
    };
    return s;
  };

  /* Четыре стадии (передела) */
  builders.stages = holder => {
    const s = baseScene(16, [0, 4.6, 14], [0, .66, 0]);
    const { scene } = s;
    const xs = [-4.8, -1.6, 1.6, 4.8];
    const items = [];
    xs.forEach((x, i) => {
      shadow(scene, x, 0, 1.5, 1);
      scene.add(cyl(.85, .95, .4, M.marble, x, .2, 0, 48));
      let item;
      if (i === 0) {
        item = new THREE.Group();
        const geo = new THREE.IcosahedronGeometry(.55, 2);
        const p = geo.attributes.position;
        for (let j = 0; j < p.count; j++) {
          const k = 1 + .14 * Math.sin(p.getX(j) * 9) * Math.cos(p.getY(j) * 7 + p.getZ(j) * 5);
          p.setXYZ(j, p.getX(j) * k, p.getY(j) * k * .72, p.getZ(j) * k);
        }
        geo.computeVertexNormals();
        item.add(mesh(geo, M.raw, -.12, .4, 0));
        item.add(cyl(.17, .14, .3, M.dark, .52, .15, .25));
      } else {
        item = amphora(['', 'raw', 'fired', 'painted'][i]);
        item.scale.setScalar(.55);
      }
      item.position.set(x, .4, 0);
      scene.add(item);
      items.push(item);
      if (i < 3) {
        scene.add(box(1.0, .08, .2, M.gold, x + 1.55, .2, 0));
        const head = mesh(new THREE.ConeGeometry(.19, .38, 16), M.gold, x + 2.2, .2, 0);
        head.rotation.z = -Math.PI / 2;
        scene.add(head);
      }
    });
    const flames = [-1, 1].map(side => {
      const f = mesh(new THREE.ConeGeometry(.16, .55, 12), std(0xf59a23, { emissive: 0xb4512d }), xs[2] + side * .62, .66, .3);
      scene.add(f);
      return f;
    });
    const ring = mesh(new THREE.TorusGeometry(1.08, .07, 10, 60), new THREE.MeshBasicMaterial({ color: 0x1d5f93 }), xs[0], .1, 0);
    ring.rotation.x = Math.PI / 2;
    scene.add(ring);
    const names = ['1. Материалы<b>30,00</b>', '2. Формовка: +14<b>44,00</b>', '3. Обжиг: +12<b>56,00</b>', '4. Роспись: +8,40<b>64,40</b>'];
    const tags = names.map((n, i) => tag(s, holder, n, [xs[i], -.35, 1.1]));
    let step = 0;
    s.onStep = n => { step = n; };
    s.update = (t, dt) => {
      const active = clamp(step, 0, 3);
      ring.position.x = toward(ring.position.x, xs[active], dt, 6);
      items.forEach((it, i) => {
        it.rotation.y += dt * (i === active ? 1.3 : .15);
        it.position.y = toward(it.position.y, i === active ? .62 : .4, dt, 6);
      });
      flames.forEach((f, i) => f.scale.set(1, .8 + .35 * Math.abs(Math.sin(t * 7 + i * 2)), 1));
      tags.forEach((l, i) => { l.el.style.borderBottomColor = i === active ? '#1d5f93' : ''; l.el.style.opacity = i <= active ? 1 : .45; });
    };
    return s;
  };

  /* Весы Фемиды: таргет-костинг */
  builders.scales = holder => {
    const s = baseScene(34, [0, 3.7, 10.8], [0, 1.95, 0]);
    const { scene } = s;
    shadow(scene, 0, 0, 2.2, 1.5);
    scene.add(cyl(.95, 1.1, .25, M.stone, 0, .12, 0));
    const post = fluted(.16, .24, 3.4, M.marble, 12);
    post.position.y = 1.95;
    scene.add(post);
    scene.add(mesh(new THREE.SphereGeometry(.22, 24, 18), M.gold, 0, 3.8, 0));
    const P = 3.6, L = 2.35;
    const beam = box(L * 2, .12, .16, M.gold, 0, P, .2);
    scene.add(beam);
    const pans = [-1, 1].map(() => {
      const g = new THREE.Group();
      [-.75, .75].forEach(x => {
        const chain = cyl(.018, .018, 2.02, M.dark, x / 2, -.95, 0, 6);
        chain.rotation.z = x > 0 ? .39 : -.39;
        g.add(chain);
      });
      g.add(cyl(.95, .78, .14, M.gold, 0, -1.9, 0));
      scene.add(g);
      return g;
    });
    const block = (mat, parent) => {
      const b = box(.95, 1, .8, mat, 0, 0, 0);
      parent.add(b);
      return { b, h: 0 };
    };
    const price = block(M.aegean, pans[0]);
    const cost = block(M.terra, pans[1]);
    const profit = block(M.olive, pans[1]);
    const lTag = tag(s, holder, '', [0, 0, 0]);
    const rTag = tag(s, holder, '', [0, 0, 0]);
    let step = 0, angle = 0;
    s.onStep = n => { step = n; };
    s.update = (t, dt) => {
      const L80 = step >= 1 ? 80 : 0;
      const C = step >= 3 ? 60 : step >= 2 ? 64.4 : 0;
      const G = step >= 2 ? 20 : 0;
      const target = -clamp((C + G - L80) * .045, -.2, .2);
      angle = toward(angle, target, dt, 2.6);
      beam.rotation.z = angle;
      const set = (o, value, base) => {
        o.h = toward(o.h, value / 75, dt, 5);
        o.b.visible = o.h > .02;
        o.b.scale.y = Math.max(.001, o.h);
        o.b.position.y = base + o.h / 2;
        return base + o.h;
      };
      set(price, L80, -1.83);
      set(profit, G, set(cost, C, -1.83));
      pans.forEach((g, i) => {
        const side = i ? 1 : -1;
        g.position.set(side * L * Math.cos(angle), P + side * L * Math.sin(angle), .2);
      });
      lTag.pos.set(pans[0].position.x, pans[0].position.y - 2.4, .8);
      rTag.pos.set(pans[1].position.x, pans[1].position.y - 2.4, .8);
      lTag.el.innerHTML = '<b>Цена рынка: 80</b>';
      rTag.el.innerHTML = step >= 3 ? '<b>60 + 20 = 80</b>равновесие!' : '<b>64,40 + 20 = 84,40</b>себестоимость + прибыль';
      show(lTag, step >= 1);
      show(rTag, step >= 2);
    };
    return s;
  };

  /* =============== движок =============== */
  function init() {
    if (typeof THREE === 'undefined') return false;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) {
      console.warn('WebGL недоступен:', e);
      return false;
    }
    materials();
    return true;
  }

  const v = () => new THREE.Vector3();
  let tmp = null;

  function fit() {
    if (!current) return;
    const w = current.holder.clientWidth, h = current.holder.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min((window.devicePixelRatio || 1) * scale, 2);
    if (current.w === w && current.h === h && current.ratio === ratio) return;
    current.w = w;
    current.h = h;
    current.ratio = ratio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    current.camera.aspect = w / h;
    current.camera.updateProjectionMatrix();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!current) return;
    const dt = Math.min(.25, (now - last) / 1000 || .016);
    last = now;
    current.local += dt;
    fit();
    current.update(now / 1000, dt, current.local);
    draw();
  }

  /* прокрутить время вперёд и нарисовать один кадр (когда вкладка в фоне или для печати) */
  function settle(seconds = 4) {
    if (!current) return;
    fit();
    const from = performance.now() / 1000;
    for (let t = 0; t < seconds; t += .05) {
      current.local += .05;
      current.update(from + t, .05, current.local);
    }
    draw();
  }

  function draw() {
    renderer.render(current.scene, current.camera);
    tmp = tmp || v();
    current.camera.updateMatrixWorld();
    for (const l of current.labels) {
      tmp.copy(l.pos).project(current.camera);
      const half = l.el.offsetWidth / 2 + 2;
      const x = clamp((tmp.x + 1) / 2 * current.w, half, Math.max(half, current.w - half));
      const y = clamp((1 - tmp.y) / 2 * current.h, l.el.offsetHeight / 2, current.h - l.el.offsetHeight / 2);
      l.el.style.left = x + 'px';
      l.el.style.top = y + 'px';
    }
  }

  return {
    init,
    enter(slide, step) {
      const holder = slide.querySelector('[data-holder]');
      if (!renderer || !slide.dataset.scene || !holder) {
        current = null;
        return;
      }
      let inst = cache.get(slide);
      if (!inst) {
        inst = builders[slide.dataset.scene](holder, slide);
        inst.holder = holder;
        cache.set(slide, inst);
      }
      current = inst;
      current.local = 0;
      current.w = 0;
      holder.prepend(renderer.domElement);
      if (current.onStep) current.onStep(step);
      last = performance.now();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    step(n) { if (current && current.onStep) current.onStep(n); },
    call(method, arg) { if (current && current[method]) current[method](arg); },
    setScale(v) { scale = v; },
    settle
  };
})();
