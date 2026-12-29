// FILE: ar_solar_panel.js — Mini Projek #27: AR Simulasi Panel Surya & Arah Matahari
// Mahasiswa: Kaka Fatir Nurfiqi (42240193) | Kelas 5A-2024 | STMIK IKMI Cirebon
var ArSolarPanel = pc.createScript('arSolarPanel');

ArSolarPanel.attributes.add('namaMahasiswa', { type: 'string', default: 'Kaka Fatir Nurfiqi' });
ArSolarPanel.attributes.add('nimMahasiswa', { type: 'string', default: '42240193' });
ArSolarPanel.attributes.add('cloudUrl', {
    type: 'string',
    default: 'https://raw.githubusercontent.com/El-lang983/AR_Lanjut_42240193_Kaka_Fatir_Nurfiqi/main/solar_status.json'
});
ArSolarPanel.attributes.add('sunLightEntity', { type: 'entity', title: 'Directional Light' });
ArSolarPanel.attributes.add('cameraEntity', { type: 'entity', title: 'Camera' });

ArSolarPanel.prototype.initialize = function () {
    // State simulasi & telemetri
    this.lokasi = 'Cirebon';
    this.keterangan = 'Siap simulasi (06:00-18:00)';
    this.maxWatt = 100;
    this.efficiency = 0.20;
    this.weatherFactor = 0.90;
    this.panelTiltDeg = 20;
    this.currentHour = 12.0;
    this.autoPlay = false;
    this.orbitMode = false;
    this.offlineFallback = false;
    this.syncCount = 0;
    this.lastLatencyMs = 0;

    // Kontrol Orbit / Drag sentuh
    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.yaw = 20;
    this.pitch = -18;
    this.distance = 2.2;

    // FPS counter
    this.deltaAvg = 0.016;
    this.fpsMin = 60;
    this.hudTimer = 0;

    // Stream kamera WebRTC
    this.videoEl = null;
    this.mediaStream = null;

    // Pastikan canvas transparan
    if (this.cameraEntity && this.cameraEntity.camera) {
        this.cameraEntity.camera.clearColor = new pc.Color(0, 0, 0, 0);
    }

    this.buildSolarPrimitives();
    this.buildUiOverlay();
    this.startCameraAR();
    this.applyPanelTilt();
    this.updateSunAndPower();
    this.syncCloud();
};

ArSolarPanel.prototype.buildSolarPrimitives = function () {
    this.rig = new pc.Entity('SolarPanelRig');
    this.rig.setPosition(0, 0, 0);
    this.app.root.addChild(this.rig);

    // Alas
    var baseMat = new pc.StandardMaterial();
    baseMat.diffuse = new pc.Color(0.28, 0.32, 0.38);
    baseMat.update();
    var base = new pc.Entity('Alas');
    base.addComponent('render', { type: 'box', material: baseMat, castShadows: true, receiveShadows: true });
    base.setLocalScale(0.55, 0.04, 0.55);
    base.setLocalPosition(0, 0.02, 0);
    this.rig.addChild(base);

    // Tiang
    var poleMat = new pc.StandardMaterial();
    poleMat.diffuse = new pc.Color(0.75, 0.78, 0.82);
    poleMat.metalness = 0.6;
    poleMat.gloss = 0.5;
    poleMat.update();
    var pole = new pc.Entity('Tiang');
    pole.addComponent('render', { type: 'cylinder', material: poleMat, castShadows: true });
    pole.setLocalScale(0.08, 0.55, 0.08);
    pole.setLocalPosition(0, 0.28, 0);
    this.rig.addChild(pole);

    // Pivot panel miring
    this.panelPivot = new pc.Entity('PanelPivot');
    this.panelPivot.setLocalPosition(0, 0.56, 0);
    this.rig.addChild(this.panelPivot);

    // Bingkai panel
    var frameMat = new pc.StandardMaterial();
    frameMat.diffuse = new pc.Color(0.82, 0.85, 0.88);
    frameMat.update();
    var frame = new pc.Entity('Frame');
    frame.addComponent('render', { type: 'box', material: frameMat, castShadows: true });
    frame.setLocalScale(1.05, 0.04, 0.72);
    this.panelPivot.addChild(frame);

    // Permukaan sel surya biru tua mengkilap
    var cellMat = new pc.StandardMaterial();
    cellMat.diffuse = new pc.Color(0.05, 0.22, 0.62);
    cellMat.metalness = 0.5;
    cellMat.gloss = 0.75;
    cellMat.update();
    var cell = new pc.Entity('SolarCells');
    cell.addComponent('render', { type: 'box', material: cellMat, castShadows: true });
    cell.setLocalScale(0.96, 0.02, 0.64);
    cell.setLocalPosition(0, 0.025, 0);
    this.panelPivot.addChild(cell);

    // Indikator bola matahari kecil
    var sunMat = new pc.StandardMaterial();
    sunMat.diffuse = new pc.Color(1, 0.88, 0.35);
    sunMat.emissive = new pc.Color(1, 0.78, 0.15);
    sunMat.update();
    this.sunBall = new pc.Entity('SunIndicator');
    this.sunBall.addComponent('render', { type: 'sphere', material: sunMat, castShadows: false });
    this.sunBall.setLocalScale(0.16, 0.16, 0.16);
    this.app.root.addChild(this.sunBall);

    // Lantai meja virtual (muncul hanya saat Mode 3D Orbit aktif)
    var floorMat = new pc.StandardMaterial();
    floorMat.diffuse = new pc.Color(0.16, 0.20, 0.28);
    floorMat.update();
    this.orbitFloor = new pc.Entity('OrbitFloor');
    this.orbitFloor.addComponent('render', { type: 'plane', material: floorMat, receiveShadows: true });
    this.orbitFloor.setLocalScale(3.5, 1, 3.5);
    this.orbitFloor.setLocalPosition(0, 0, 0);
    this.orbitFloor.enabled = false;
    this.app.root.addChild(this.orbitFloor);
};

ArSolarPanel.prototype.buildUiOverlay = function () {
    var self = this;

    // Video WebRTC di belakang canvas
    this.videoEl = document.createElement('video');
    this.videoEl.setAttribute('playsinline', '');
    this.videoEl.setAttribute('autoplay', '');
    this.videoEl.muted = true;
    this.videoEl.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1;background:#0f172a;';
    document.body.insertBefore(this.videoEl, document.body.firstChild);

    // HUD Atas
    this.hudEl = document.createElement('div');
    this.hudEl.style.cssText =
        'position:fixed;top:10px;left:10px;right:10px;z-index:20;' +
        'background:rgba(15,23,42,0.82);color:#fff;padding:10px 12px;' +
        'border-radius:10px;font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;' +
        'backdrop-filter:blur(6px);pointer-events:none;border:1px solid rgba(255,255,255,0.18);';
    document.body.appendChild(this.hudEl);

    // Thumb Zone Bawah
    var panel = document.createElement('div');
    panel.style.cssText =
        'position:fixed;bottom:10px;left:10px;right:10px;z-index:20;' +
        'background:rgba(15,23,42,0.85);padding:10px;border-radius:12px;' +
        'font-family:system-ui,sans-serif;color:#fff;border:1px solid rgba(255,255,255,0.18);';

    // Slider jam 06:00 - 18:00
    var sliderRow = document.createElement('div');
    sliderRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:12px;';
    sliderRow.innerHTML = '<span>06:00</span>';
    this.sliderEl = document.createElement('input');
    this.sliderEl.type = 'range';
    this.sliderEl.min = '6';
    this.sliderEl.max = '18';
    this.sliderEl.step = '0.1';
    this.sliderEl.value = String(this.currentHour);
    this.sliderEl.style.cssText = 'flex:1;accent-color:#facc15;';
    this.sliderEl.oninput = function () {
        self.currentHour = parseFloat(self.sliderEl.value);
        self.autoPlay = false;
        self.updateSunAndPower();
        self.refreshHud(1 / self.deltaAvg);
    };
    sliderRow.appendChild(this.sliderEl);
    var endLbl = document.createElement('span');
    endLbl.textContent = '18:00';
    sliderRow.appendChild(endLbl);
    panel.appendChild(sliderRow);

    // Grid 4 tombol Thumb Zone
    var btnGrid = document.createElement('div');
    btnGrid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px;';

    function makeBtn(label, bg, onClick) {
        var b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'padding:10px 6px;border:none;border-radius:8px;color:#fff;font-weight:600;font-size:12px;cursor:pointer;background:' + bg + ';';
        b.onclick = onClick;
        btnGrid.appendChild(b);
        return b;
    }

    makeBtn('Sync Cloud', '#2563eb', function () { self.syncCloud(); });
    makeBtn('Auto Matahari', '#d97706', function () {
        self.autoPlay = !self.autoPlay;
        self.keterangan = self.autoPlay ? 'Auto Matahari AKTIF' : 'Auto Matahari dijeda';
    });
    makeBtn('Ubah Tilt Panel', '#0891b2', function () {
        if (self.panelTiltDeg < 15) self.panelTiltDeg = 20;
        else if (self.panelTiltDeg < 30) self.panelTiltDeg = 35;
        else self.panelTiltDeg = 10;
        self.applyPanelTilt();
        self.updateSunAndPower();
        self.keterangan = 'Kemiringan panel: ' + self.panelTiltDeg + '°';
    });
    this.orbitBtn = makeBtn('Mode 3D Orbit', '#7c3aed', function () { self.toggleOrbitMode(); });

    panel.appendChild(btnGrid);
    document.body.appendChild(panel);

    // Drag sentuh / mouse untuk putar objek
    var canvas = this.app.graphicsDevice.canvas;
    var startDrag = function (x, y) { self.isDragging = true; self.lastX = x; self.lastY = y; };
    var moveDrag = function (x, y) {
        if (!self.isDragging) return;
        var dx = x - self.lastX;
        var dy = y - self.lastY;
        self.lastX = x;
        self.lastY = y;
        self.yaw -= dx * 0.45;
        self.pitch = Math.max(-75, Math.min(-5, self.pitch - dy * 0.35));
    };
    var endDrag = function () { self.isDragging = false; };

    canvas.addEventListener('mousedown', function (e) { startDrag(e.clientX, e.clientY); });
    window.addEventListener('mousemove', function (e) { moveDrag(e.clientX, e.clientY); });
    window.addEventListener('mouseup', endDrag);
    canvas.addEventListener('touchstart', function (e) {
        if (e.touches.length === 1) startDrag(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    canvas.addEventListener('touchmove', function (e) {
        if (e.touches.length === 1) moveDrag(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    canvas.addEventListener('touchend', endDrag);
};

ArSolarPanel.prototype.startCameraAR = function () {
    var self = this;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.orbitMode = true;
        this.orbitFloor.enabled = true;
        this.keterangan = 'Kamera tidak tersedia -> Mode 3D Orbit';
        return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        .then(function (stream) {
            if (self.orbitMode) {
                stream.getTracks().forEach(function (t) { t.stop(); });
                return;
            }
            self.mediaStream = stream;
            self.videoEl.srcObject = stream;
            self.videoEl.style.display = 'block';
        })
        .catch(function () {
            self.orbitMode = true;
            self.orbitFloor.enabled = true;
            if (self.orbitBtn) self.orbitBtn.textContent = 'Kembali AR Kamera';
            self.keterangan = 'Fallback Mode 3D Orbit (tanpa izin kamera)';
        });
};

ArSolarPanel.prototype.stopCameraAR = function () {
    if (this.mediaStream) {
        this.mediaStream.getTracks().forEach(function (t) { t.stop(); });
        this.mediaStream = null;
    }
    if (this.videoEl) {
        this.videoEl.srcObject = null;
        this.videoEl.style.display = 'none';
    }
};

ArSolarPanel.prototype.toggleOrbitMode = function () {
    this.orbitMode = !this.orbitMode;
    if (this.orbitMode) {
        this.stopCameraAR(); // Wajib matikan video track saat Orbit aktif
        this.orbitFloor.enabled = true;
        this.orbitBtn.textContent = 'Kembali AR Kamera';
        this.keterangan = 'Mode 3D Orbit AKTIF (kamera mati)';
    } else {
        this.orbitFloor.enabled = false;
        this.orbitBtn.textContent = 'Mode 3D Orbit';
        this.keterangan = 'Mode AR Kamera Live';
        this.startCameraAR();
    }
};

ArSolarPanel.prototype.applyPanelTilt = function () {
    if (this.panelPivot) {
        this.panelPivot.setLocalEulerAngles(-this.panelTiltDeg, 0, 0);
    }
};

ArSolarPanel.prototype.updateSunAndPower = function () {
    var t = (this.currentHour - 6) / 12; // 0 = 06:00, 1 = 18:00
    var angleRad = t * Math.PI;
    var elevDeg = t * 180;

    // Posisi indikator bola matahari (melengkung timur -> atas -> barat)
    var r = 1.65;
    var sx = -Math.cos(angleRad) * r;
    var sy = 0.25 + Math.sin(angleRad) * r;
    var sz = -0.35;
    this.sunBall.setPosition(sx, sy, sz);

    // Rotasi, warna & intensitas Directional Light
    var heightNorm = Math.sin(angleRad);
    if (this.sunLightEntity && this.sunLightEntity.light) {
        this.sunLightEntity.setEulerAngles(25 + elevDeg * 0.65, -90 + elevDeg * 0.5, 0);
        this.sunLightEntity.light.intensity = 0.4 + heightNorm * 1.15;
        this.sunLightEntity.light.color = new pc.Color(
            1.0,
            0.72 + 0.28 * heightNorm,
            0.42 + 0.58 * heightNorm
        );
    }

    // Estimasi daya (Lambertian cosine law)
    var sunDir = new pc.Vec3(sx, sy - 0.56, sz).normalize();
    var panelUp = this.panelPivot.up.clone().normalize();
    var cosTheta = Math.max(0, panelUp.dot(sunDir));
    this.lastElevDeg = elevDeg;
    this.lastWatt = this.maxWatt * this.weatherFactor * cosTheta;
};

ArSolarPanel.prototype.syncCloud = function () {
    var self = this;
    var t0 = performance.now();
    this.keterangan = 'Menyinkronkan JSON...';

    fetch(this.cloudUrl + '?t=' + Date.now(), { cache: 'no-store' })
        .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        })
        .then(function (d) {
            self.lastLatencyMs = Math.round(performance.now() - t0);
            self.offlineFallback = false;
            self.syncCount++;
            if (d.lokasi) self.lokasi = d.lokasi;
            if (d.panel_max_watt) self.maxWatt = Number(d.panel_max_watt);
            if (d.panel_efficiency) self.efficiency = Number(d.panel_efficiency);
            if (d.weather_factor !== undefined) self.weatherFactor = Number(d.weather_factor);
            if (d.default_tilt_deg !== undefined) self.panelTiltDeg = Number(d.default_tilt_deg);
            if (d.keterangan) self.keterangan = d.keterangan;
            self.applyPanelTilt();
            self.updateSunAndPower();
        })
        .catch(function () {
            self.lastLatencyMs = Math.round(performance.now() - t0);
            self.offlineFallback = true;
            self.keterangan = 'Offline Cache aktif - koneksi/akses ditolak';
        });
};

ArSolarPanel.prototype.update = function (dt) {
    // Hitung FPS
    this.deltaAvg += (dt - this.deltaAvg) * 0.1;
    var fpsNow = this.deltaAvg > 0.0001 ? Math.min(60, 1 / this.deltaAvg) : 60;
    if (fpsNow > 1 && fpsNow < this.fpsMin) this.fpsMin = fpsNow;

    // Auto matahari
    if (this.autoPlay) {
        this.currentHour += dt * 1.2;
        if (this.currentHour > 18) this.currentHour = 6;
        if (this.sliderEl) this.sliderEl.value = String(this.currentHour);
        this.updateSunAndPower();
    }

    // Update posisi kamera Orbit mengelilingi panel surya
    if (this.cameraEntity) {
        var yr = this.yaw * pc.math.DEG_TO_RAD;
        var pr = this.pitch * pc.math.DEG_TO_RAD;
        var cx = this.distance * Math.cos(pr) * Math.sin(yr);
        var cy = 0.55 + this.distance * -Math.sin(pr);
        var cz = this.distance * Math.cos(pr) * Math.cos(yr);
        this.cameraEntity.setPosition(cx, cy, cz);
        this.cameraEntity.lookAt(0, 0.42, 0);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
        this.hudTimer = 0;
        this.refreshHud(fpsNow);
    }
};

ArSolarPanel.prototype.refreshHud = function (fpsNow) {
    if (!this.hudEl) return;
    var hh = Math.floor(this.currentHour);
    var mm = Math.floor((this.currentHour - hh) * 60);
    var jamStr = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    var cloudTag = this.offlineFallback ? 'OFFLINE CACHE' : ('SYNC #' + this.syncCount + ' (' + this.lastLatencyMs + ' ms)');
    var modeTag = this.orbitMode ? '3D ORBIT' : 'AR KAMERA';

    this.hudEl.innerHTML =
        '<b>#27 AR PANEL SURYA</b> | ' + this.namaMahasiswa + ' (' + this.nimMahasiswa + ')<br>' +
        'Jam: <b>' + jamStr + '</b> | Matahari: ' + Math.round(this.lastElevDeg || 0) + '° | Tilt: ' + this.panelTiltDeg + '° | FPS: ' + Math.round(fpsNow) + ' (Min ' + Math.round(this.fpsMin) + ')<br>' +
        'Daya: <b>' + (this.lastWatt || 0).toFixed(1) + ' W</b> (Maks ' + this.maxWatt + ' W, Eff ' + Math.round(this.efficiency * 100) + '%) | ' + modeTag + '<br>' +
        this.lokasi + ' | ' + cloudTag + ' | ' + this.keterangan;
};
