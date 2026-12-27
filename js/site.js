/* Home page: the playable lights, the patterns you can hear, and the screens. */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };

    /* ---------- the lights ---------- */
    var hero = $('test');
    var beats = $('beats');
    var labels = beats.children;
    var stage = new Stage($('stage'), hero, beats);
    var engine = new GhostEngine({ bpm: 100, onBars: 1, offBars: 1 });
    var panes = hero.querySelectorAll('.pane');

    function show(name) {
        hero.dataset.state = name;
        each(panes, function (p) { p.inert = p.dataset.pane !== name; });
        document.documentElement.classList.toggle('dark-room', name === 'play');
    }

    function relabel(lit) {
        each(labels, function (el, i) {
            el.textContent = i % 4 + 1;
            el.className = lit && i < 4 ? 'on' : '';
        });
    }

    function rest() {
        for (var i = 0; i < 8; i++) stage.set(i, { rest: i < 4 ? 0.9 : 0, color: Stage.LIME, shift: 0, glass: 1, fade: 0.25 });
        for (var j = 8; j < 12; j++) stage.set(j, { a: 0, rest: 0, glass: 0 });
        relabel(true);
    }

    function lightsOut(fade) {
        for (var i = 0; i < 8; i++) stage.set(i, { rest: 0, color: Stage.LIME, shift: 0, glass: 1, fade: fade });
        for (var j = 8; j < 12; j++) stage.set(j, { a: 0, rest: 0, glass: 0 });
        relabel(false);
    }

    function openTest() {
        stopPattern();
        lightsOut(0.18);
        show('ready');
        $('start').focus({ preventScroll: true, focusVisible: false });
    }

    function closeTest() {
        engine.cancel();
        rest();
        show('idle');
        $('try').focus({ preventScroll: true, focusVisible: false });
    }

    function startRound() {
        stopPattern();
        lightsOut(0.12);
        show('play');
        $('say').textContent = 'Listen.';
        $('hint').textContent = 'Four clicks set the tempo.';
        engine.start();
        $('stop').focus({ preventScroll: true, focusVisible: false });
    }

    each(document.querySelectorAll('[data-bpm]'), function (b) {
        b.addEventListener('click', function () {
            engine.set({ bpm: Number(b.dataset.bpm) });
            each(document.querySelectorAll('[data-bpm]'), function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        });
    });

    $('try').addEventListener('click', openTest);
    $('back').addEventListener('click', closeTest);
    $('stop').addEventListener('click', closeTest);
    $('leave').addEventListener('click', function () { if (!stillTapping()) closeTest(); });
    $('start').addEventListener('click', startRound);
    $('again').addEventListener('click', function () { if (!stillTapping()) startRound(); });

    hero.addEventListener('pointerdown', function (e) {
        if (!engine.running || e.button > 0 || e.target.closest('button, a')) return;
        e.preventDefault();
        engine.tap();
    });
    addEventListener('keydown', function (e) {
        if (e.code === 'Space' && (engine.running || stillTapping())) {
            e.preventDefault();
            if (engine.running && !e.repeat) engine.tap();
        } else if (e.key === 'Escape' && hero.dataset.state !== 'idle') {
            closeTest();
        }
    });
    /* people keep tapping for a beat after the round, which must not press the new buttons */
    var endedAt = -1e9;
    function stillTapping() { return performance.now() - endedAt < 900; }
    addEventListener('keyup', function (e) {
        if (e.code === 'Space' && (engine.running || stillTapping())) e.preventDefault();
    });

    engine.on('beat', function (e) {
        stage.set(e.index, { a: e.accent ? 1.5 : 1.2, rest: 0.42, fade: 0.16 });
        labels[e.index].className = 'on';
    });

    engine.on('phase', function (e) {
        if (e.phase !== 'ghost') return;
        for (var i = 0; i < 4; i++) stage.set(i, { rest: 0, fade: 0.28 });
        each(labels, function (el) { el.className = ''; });
        $('say').textContent = 'Now you.';
        $('hint').textContent = 'Tap the next four beats.';
    });

    engine.on('tap', function (e) {
        if (e.kind === 'early') { $('hint').textContent = 'Not yet. Wait for the lights to go out.'; return; }
        if (e.index === undefined) return;
        stage.set(4 + e.index, { a: 1.3, rest: 0.55, color: Stage.WHITE, fade: 0.2 });
    });

    engine.on('result', function (r) {
        endedAt = performance.now();
        for (var i = 0; i < 4; i++) {
            stage.set(i, { rest: 0.9, fade: 0.3 });
            labels[i].className = 'on';
            var dev = r.devs[i], label = labels[4 + i], n = 4 + i;
            if (dev === null) {
                stage.set(n, { rest: 0, fade: 0.2 });
                label.textContent = 'missed';
                label.className = 'told';
                continue;
            }
            var off = Math.abs(dev);
            stage.set(n, {
                a: 1.2, rest: 0.9, fade: 0.3, glass: 0,
                shift: Math.round(dev / r.interval * stage.step),
                color: off <= 50 ? Stage.LIME : off <= 90 ? Stage.WHITE : Stage.RED
            });
            stage.set(8 + i, { glass: 1 });
            label.textContent = off < 1 ? 'exact' : off + ' ms ' + (dev < 0 ? 'early' : 'late');
            label.className = 'told';
        }
        $('grade').textContent = r.hits ? r.grade : 'No taps';
        $('grade').classList.toggle('words', !r.hits);
        $('gradeSay').textContent = r.hits ? {
            S: 'You barely moved without it.',
            A: 'You held it.',
            B: 'Close. A few more quiet bars would do it.',
            C: 'You drifted once the click left.',
            D: 'The click was doing the work.'
        }[r.grade] : 'Tap anywhere up here, or use the space bar.';
        $('detail').textContent = !r.hits ? 'The lights stay off until you tap.'
            : 'You hit ' + r.hits + ' of 4 and landed ' + r.avg + ' ms off on average' +
              (r.tendency === 'centered' ? ', with no lean either way.' : r.tendency === 'rushing' ? ', mostly early.' : ', mostly late.');
        show('done');
        $('again').focus({ preventScroll: true, focusVisible: false });
    });

    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) return;
        if (engine.running) closeTest();
        stopPattern();
    });

    for (var i = 0; i < 4; i++) stage.lamps[i].a = stage.lamps[i].rest = 0.9;
    stage.layout();
    document.fonts.ready.then(function () { stage.layout(); });

    var calm = matchMedia('(prefers-reduced-motion: reduce)');

    /* ---------- the console: a small working version of the app's metronome ---------- */
    var PAGE = 32; /* beats on screen: eight bars of four */
    var playing = null;
    var deck = $('console'), display = $('display'), head = $('head'), bpm = $('bpm'), scale = $('scale'), where = $('where');
    var presets = deck.querySelectorAll('.presets button');
    var set = { on: 2, off: 1, mute: false };
    var dice = [], cells = [], ticks = [];

    /* the pattern runs on past the eight bars you can see, so any mix of bars stays right */
    function heard(n) {
        if (Math.floor(n / 4) % (set.on + set.off) >= set.on) return false;
        if (!set.mute || n === 0) return true;
        if (dice[n] === undefined) dice[n] = Math.random();
        return dice[n] >= 0.3;
    }

    function paint(page, now) {
        cells.forEach(function (cell, b) {
            var bar = page * 8 + b, quiet = true;
            for (var k = 0; k < 4; k++) {
                var n = bar * 4 + k, on = heard(n);
                if (on) quiet = false;
                ticks[b * 4 + k].className = (on ? 'on' : '') + (now === undefined ? '' : n === now ? ' now' : n < now ? ' past' : ' next');
            }
            cell.firstChild.textContent = bar + 1;
            cell.classList.toggle('quiet', quiet);
        });
    }

    function idleText() {
        var match = null;
        each(presets, function (b) {
            var same = Number(b.dataset.on) === set.on && Number(b.dataset.off) === set.off && !!b.dataset.mute === set.mute;
            b.setAttribute('aria-pressed', String(same));
            if (same) match = b;
        });
        return match ? match.dataset.say : 'Your own pattern';
    }

    function change() {
        $('onOut').textContent = set.on;
        $('offOut').textContent = set.off;
        each(deck.querySelectorAll('[data-step]'), function (b) {
            var v = set[b.dataset.step] + Number(b.dataset.by);
            b.disabled = v > 8 || v < (b.dataset.step === 'on' ? 1 : 0);
        });
        var say = idleText();
        if (playing) paint(playing.page, playing.beat); else { where.textContent = say; paint(0); }
    }

    function stopPattern() {
        if (!playing) return;
        var p = playing;
        playing = null;
        cancelAnimationFrame(p.frame);
        clearInterval(p.timer);
        p.out.gain.value = 0;
        p.out.disconnect();
        deck.classList.remove('playing');
        $('play').setAttribute('aria-label', 'Play');
        change();
    }

    /* clicks are booked just ahead of the audio clock, so everything can change mid-bar */
    function playPattern() {
        if (hero.dataset.state !== 'idle') { engine.cancel(); rest(); show('idle'); }
        var ctx = engine.ctx = engine.ctx || new (window.AudioContext || window.webkitAudioContext)();
        ctx.resume();
        dice = [];
        var out = ctx.createGain();
        out.connect(ctx.destination);
        var p = playing = { out: out, frame: 0, timer: 0, page: 0, beat: -1 };
        var due = ctx.currentTime + 0.15, count = 0, booked = [], current = null;
        function book() {
            while (due < ctx.currentTime + 0.12) {
                var gap = 60 / bpm.value;
                if (heard(count)) GhostEngine.click(ctx, Math.max(due, ctx.currentTime), count % 4 === 0, out);
                booked.push({ n: count++, at: due, gap: gap });
                due += gap;
            }
        }
        p.timer = setInterval(book, 25);
        deck.classList.add('playing');
        $('play').setAttribute('aria-label', 'Stop');
        where.textContent = 'Bar 1';
        paint(0, -1);
        head.style.transform = 'translateX(0)';
        var wide = display.clientWidth;
        new ResizeObserver(function (e, ro) { if (playing !== p) return ro.disconnect(); wide = display.clientWidth; }).observe(display);
        (function follow() {
            if (playing !== p) return;
            var now = ctx.currentTime - (ctx.outputLatency || 0), fresh = false;
            while (booked.length && booked[0].at <= now) { current = booked.shift(); fresh = true; }
            if (current) {
                /* each beat sits in the middle of its slot, so the line crosses it exactly on the click */
                var at = current.n + 0.5 + Math.min(1, (now - current.at) / current.gap);
                var page = Math.floor(at / PAGE);
                if (fresh || page !== p.page) {
                    p.page = page;
                    p.beat = current.n;
                    paint(page, current.n);
                    var bar = Math.floor(current.n / 4);
                    where.textContent = 'Bar ' + (bar + 1) + (bar % (set.on + set.off) >= set.on ? ', silent' : '');
                }
                head.style.transform = 'translateX(' + (at % PAGE / PAGE * wide).toFixed(1) + 'px)';
            }
            p.frame = requestAnimationFrame(follow);
        })();
    }

    for (var b = 0; b < 8; b++) {
        var cell = document.createElement('div');
        cell.className = 'cell';
        cell.appendChild(document.createElement('b'));
        var beatRow = cell.appendChild(document.createElement('div'));
        for (var k = 0; k < 4; k++) ticks.push(beatRow.appendChild(document.createElement('i')));
        display.insertBefore(cell, head);
        cells.push(cell);
    }
    each(presets, function (el) {
        el.addEventListener('click', function () {
            set = { on: Number(el.dataset.on), off: Number(el.dataset.off), mute: !!el.dataset.mute };
            change();
        });
    });
    each(deck.querySelectorAll('[data-step]'), function (el) {
        el.addEventListener('click', function () { set[el.dataset.step] += Number(el.dataset.by); change(); });
    });
    $('play').addEventListener('click', function () { if (playing) stopPattern(); else playPattern(); });
    change();

    for (var t = 40; t <= 200; t += 10) {
        var mark = scale.appendChild(document.createElement('span'));
        if (t % 40 === 0) mark.textContent = t;
    }
    function showTempo() {
        $('bpmOut').textContent = bpm.value;
        each(scale.children, function (el, i) { el.classList.toggle('in', 40 + i * 10 <= bpm.value); });
    }
    bpm.addEventListener('input', showTempo);
    showTempo();

    new IntersectionObserver(function (e) {
        if (!e[e.length - 1].isIntersecting) stopPattern();
    }, { rootMargin: '-64px 0px 0px' }).observe(deck);

    /* the header comes back once the lights are out of view */
    new IntersectionObserver(function (e) {
        document.documentElement.classList.toggle('past', !e[e.length - 1].isIntersecting);
    }).observe(hero);

    /* ---------- app screens: the list and the row of phones drive each other ---------- */
    var reel = $('reel'), screens = reel.children, names = [], shown = -1;

    each(screens, function (li, i) {
        var item = document.createElement('div');
        var name = item.appendChild(document.createElement('h3')).appendChild(document.createElement('button'));
        name.type = 'button';
        name.textContent = li.querySelector('h3').textContent;
        var more = item.appendChild(document.createElement('div'));
        more.appendChild(li.querySelector('p').cloneNode(true));
        name.addEventListener('click', function () {
            reel.scrollTo({ left: middle(li), behavior: calm.matches ? 'auto' : 'smooth' });
        });
        $('tour').appendChild(item);
        names.push(item);
    });
    function middle(li) { return li.offsetLeft - (reel.clientWidth - li.offsetWidth) / 2; }
    function follow() {
        var best = 0, near = Infinity;
        each(screens, function (li, i) {
            var d = Math.abs(middle(li) - reel.scrollLeft);
            if (d < near) { near = d; best = i; }
        });
        if (best === shown) return;
        shown = best;
        each(screens, function (li, i) { li.classList.toggle('shown', i === best); });
        names.forEach(function (el, i) {
            el.classList.toggle('shown', i === best);
            el.querySelector('button').setAttribute('aria-expanded', String(i === best));
        });
    }
    reel.addEventListener('scroll', follow, { passive: true });
    new ResizeObserver(follow).observe(reel);

    /* ---------- start on sound: a quiet input, your hits, then the click ---------- */
    var wave = $('wave'), ink = wave.querySelector('canvas'), pen = ink.getContext('2d');
    var drawn = calm.matches ? 1 : 0;

    function drawWave() {
        var w = wave.clientWidth, h = ink.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
        if (ink.width !== Math.round(w * dpr)) ink.width = Math.round(w * dpr);
        if (ink.height !== Math.round(h * dpr)) ink.height = Math.round(h * dpr);
        pen.setTransform(dpr, 0, 0, dpr, 0, 0);
        pen.clearRect(0, 0, w, h);
        var step = Math.round(w / Math.min(14, Math.max(8, Math.floor(w / 110))));
        var first = Math.round(step * (w < 700 ? 1.5 : 2.5)), join = first + step * 3, upto = w * drawn, mid = Math.round(h / 2);
        for (var x = 0; x < upto; x += 4) {
            var seed = Math.sin(x * 12.9898) * 43758.5453, rough = seed - Math.floor(seed);
            var since = x - first, level = 0.012 + rough * 0.012;
            if (since >= 0) {
                var beat = Math.floor(since / step), into = (since % step) / step;
                var hit = [0.8, 0.62, 0.92, 0.7, 0.84, 0.58, 0.9][beat % 7];
                level += hit * Math.exp(-into * 6.5) * (0.5 + rough * 0.5);
            }
            var tall = Math.max(2, Math.round(level * h * 0.36) * 2);
            pen.fillStyle = since >= 0 ? '#c9c9c5' : '#5a5a57';
            pen.fillRect(x, mid - tall / 2, 2, tall);
        }
        pen.fillStyle = '#a2ff00';
        for (var c = join; c < upto; c += step) pen.fillRect(c - 2, 0, 3, h);
        $('waveHit').style.left = first + 'px';
        $('waveClick').style.left = join - 2 + 'px';
        $('waveHit').style.opacity = upto > first ? 1 : 0;
        $('waveClick').style.opacity = upto > join ? 1 : 0;
    }
    new ResizeObserver(drawWave).observe(wave);
    once(wave, function () {
        if (drawn === 1) return;
        var from = performance.now();
        requestAnimationFrame(function run(now) {
            drawn = Math.min(1, Math.max(0, (now - from) / 2600));
            drawWave();
            if (drawn < 1) requestAnimationFrame(run);
        });
    });

    /* ---------- the end: the click comes back ---------- */
    var last = new Stage($('stage2'), $('end'), $('beats2'), -40);
    function relight(i) {
        last.set(i, { a: 1.4, rest: 0.9, fade: 0.25 });
        $('beats2').children[i].className = 'on';
    }
    once($('beats2'), function () {
        for (var i = 4; i < 8; i++) calm.matches ? relight(i) : setTimeout(relight, (i - 4) * 600, i);
    });
    document.fonts.ready.then(function () { last.layout(); });

    function once(el, fn) {
        new IntersectionObserver(function (e, io) {
            if (e[e.length - 1].isIntersecting) { io.disconnect(); fn(); }
        }, { threshold: 0.35 }).observe(el);
    }
})();
