/* The eight lights. Each one is a beat: four for the click, four for the silent bar.
   Everything is drawn in one WebGL pass and only when a light changes. */
(function (global) {
    'use strict';

    var COUNT = 12; /* 8 lights, plus the 4 glass tubes left behind when a tap lands off the beat */
    var LIME = 0, WHITE = 1, RED = 2;

    var VERT = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
    var FRAG = [
        'precision highp float;',
        'uniform vec2 size;',
        'uniform float dpr;',
        'uniform float spill;', /* less light on the wall when the tubes stand close together */
        'uniform vec4 geo;', /* top, bottom, floor, tube width */
        'uniform vec4 lamps[' + COUNT + '];', /* x, brightness, color, glass */
        'float noise(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
        'void main() {',
        '  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / dpr;',
        '  float depth = max(p.y - geo.z, 0.0);',
        '  float onFloor = step(0.001, depth);',
        '  float y = mix(p.y, geo.z - depth, onFloor);',
        '  float blur = depth * 0.16;',
        '  float mirror = mix(1.0, 0.34 * exp(-depth / 74.0), onFloor);',
        '  float r = geo.w * 0.5;',
        '  vec3 sum = vec3(0.0);',
        '  for (int i = 0; i < ' + COUNT + '; i++) {',
        '    vec4 l = lamps[i];',
        '    float dx = abs(p.x - l.x);',
        '    float dy = max(max(geo.x + r - y, y - geo.y + r), 0.0);',
        '    float d = length(vec2(dx, dy));',
        '    float sharp = clamp((r - d) * dpr + 0.5, 0.0, 1.0);',
        '    float soft = (1.0 - smoothstep(max(r - blur, 0.0), r + blur + 0.6, d)) * r / (r + blur * 0.6);',
        '    float tube = mix(sharp, soft, onFloor);',
        '    vec3 light = l.z < 0.5 ? vec3(0.50, 0.92, 0.0) : l.z < 1.5 ? vec3(0.78, 0.84, 0.80) : vec3(1.0, 0.13, 0.10);',
        '    vec3 core = l.z < 0.5 ? vec3(1.55, 2.9, 0.42) : l.z < 1.5 ? vec3(2.7) : vec3(2.7, 0.52, 0.46);',
        '    float near = 0.34 / (1.0 + d * d / 90.0);',
        '    float wall = spill * 0.085 / (1.0 + d * d / 5200.0);',
        '    sum += l.y * (core * tube + light * (near + wall) * (1.0 - tube));',
        '    sum += vec3(0.075) * tube * l.w * (1.0 - min(l.y, 1.0));',
        '  }',
        '  vec3 c = 1.0 - exp(-sum * mirror);',
        '  c += (noise(gl_FragCoord.xy) + noise(gl_FragCoord.xy + 91.7) - 1.0) * 1.5 / 255.0;',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
    ].join('\n');

    function Stage(canvas, hero, row, top) {
        this.hang = top;
        this.canvas = canvas;
        this.hero = hero;
        this.row = row;
        this.lamps = [];
        for (var i = 0; i < COUNT; i++) {
            this.lamps.push({ x: 0, shift: 0, a: 0, rest: 0, fade: 0.2, color: LIME, glass: i < 8 ? 1 : 0 });
        }
        this.last = 0;
        this.frame = 0;
        this.setup();
        var self = this;
        new ResizeObserver(function () { self.layout(); }).observe(hero);
        canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
        canvas.addEventListener('webglcontextrestored', function () { self.setup(); self.layout(); });
    }

    Stage.LIME = LIME;
    Stage.WHITE = WHITE;
    Stage.RED = RED;

    var proto = Stage.prototype;

    proto.setup = function () {
        var gl = this.gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
        if (!gl) { this.flat = this.canvas.getContext('2d'); return; }
        var program = gl.createProgram();
        [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (s) {
            var shader = gl.createShader(s[0]);
            gl.shaderSource(shader, s[1]);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
            gl.attachShader(program, shader);
        });
        gl.linkProgram(program);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var a = gl.getAttribLocation(program, 'a');
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        this.u = {};
        ['size', 'dpr', 'spill', 'geo', 'lamps'].forEach(function (n) { this.u[n] = gl.getUniformLocation(program, n); }, this);
    };

    /* the beat numbers under the lights are real text, so they decide where the lights stand */
    proto.layout = function () {
        var box = this.hero.getBoundingClientRect();
        var row = this.row.getBoundingClientRect();
        var dpr = Math.min(global.devicePixelRatio || 1, 2);
        this.dpr = dpr;
        this.w = Math.round(box.width);
        this.h = Math.round(box.height);
        this.canvas.width = Math.round(this.w * dpr);
        this.canvas.height = Math.round(this.h * dpr);
        this.floor = Math.round(row.top - box.top);
        this.top = this.hang !== undefined ? this.hang : this.w < 700 ? 84 : 112;
        this.tube = this.w < 700 ? 4 : 6;
        this.step = row.width / 7;
        for (var i = 0; i < 8; i++) this.lamps[i].x = Math.round(row.left - box.left + i * this.step);
        for (var j = 0; j < 4; j++) this.lamps[8 + j].x = this.lamps[4 + j].x;
        this.draw();
    };

    /* light one lamp now, then let it settle to `rest` */
    proto.set = function (i, opts) {
        var l = this.lamps[i];
        if (opts.color !== undefined) l.color = opts.color;
        if (opts.shift !== undefined) l.shift = opts.shift;
        if (opts.glass !== undefined) l.glass = opts.glass;
        if (opts.a !== undefined) l.a = opts.a;
        if (opts.rest !== undefined) l.rest = opts.rest;
        l.fade = opts.fade || 0.2;
        this.run();
    };

    proto.run = function () {
        if (this.frame) return;
        var self = this;
        this.last = performance.now();
        this.frame = requestAnimationFrame(function tick(now) {
            var dt = Math.min(0.1, Math.max(0, (now - self.last) / 1000));
            self.last = now;
            var moving = false;
            self.lamps.forEach(function (l) {
                l.a += (l.rest - l.a) * (1 - Math.exp(-dt / l.fade));
                if (Math.abs(l.rest - l.a) > 0.002) moving = true; else l.a = l.rest;
            });
            self.draw();
            self.frame = moving ? requestAnimationFrame(tick) : 0;
        });
    };

    proto.draw = function () {
        if (!this.w) return;
        var gl = this.gl;
        if (!gl) return this.drawFlat();
        var data = new Float32Array(COUNT * 4);
        this.lamps.forEach(function (l, i) { data.set([l.x + l.shift, l.a, l.color, l.glass], i * 4); });
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.uniform2f(this.u.size, this.canvas.width, this.canvas.height);
        gl.uniform1f(this.u.dpr, this.dpr);
        gl.uniform1f(this.u.spill, Math.max(0.3, Math.min(1, this.step / 150)));
        gl.uniform4f(this.u.geo, this.top, this.floor - 14, this.floor, this.tube);
        gl.uniform4fv(this.u.lamps, data);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    /* no WebGL: plain bars, same meaning */
    proto.drawFlat = function () {
        var c = this.flat, self = this;
        if (!c) return;
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        c.fillStyle = '#000';
        c.fillRect(0, 0, this.w, this.h);
        this.lamps.forEach(function (l) {
            var x = Math.round(l.x + l.shift - self.tube / 2), tall = self.floor - 14 - self.top;
            c.globalAlpha = 1;
            if (l.glass) { c.fillStyle = '#161616'; c.fillRect(x, self.top, self.tube, tall); }
            c.globalAlpha = Math.min(1, l.a);
            c.fillStyle = ['#a2ff00', '#f2f2f2', '#ff453a'][l.color];
            c.fillRect(x, self.top, self.tube, tall);
        });
    };

    global.Stage = Stage;
})(window);
