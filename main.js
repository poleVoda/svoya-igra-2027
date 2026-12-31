/*
  Вопросы лежат в round.json. Формат строки: "номер": ["код", "вопрос", "ответ", "подпись"]
  Номер 34 = третья тема, вопрос за 400. Сколько тем в "row", столько строк на табло. Номера 1-4 – суперигра, у них подпись – это название темы.
  Код 1: вопрос текст, ответ текст
  Код 2: вопрос картинка (имя файла), ответ текст
  Код 3: вопрос текст, ответ картинка (имя файла)
  Код 4: вопрос текст, ответ музыка (имя файла), подпись показывается вместе с музыкой

  В конце строки можно добавить медиа, в любом сочетании:
  {"фото": "a.jpg", "песня": "b.mp3", "фото_ответа": "c.jpg", "песня_ответа": "d.mp3"}

  Клавиши: A – ответ, T – 30 секунд, N – закрыть вопрос, F – суперигра и обратно,
  1-4 – убрать или вернуть тему в суперигре, W – праздничный финал (из суперигры)
*/
(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const THEME = 'rockin-around.mp3'; // играет в начале игры и во время таймера
    const SAVE = 'svoya-igra-2027-v3';
    const audio = new Audio();
    const preloaded = [];
    const songs = {};

    let round = null;       // вопросы из round.json
    let state = null;       // команды, счёт, сыгранные клетки
    let current = null;     // номер вопроса, за который сейчас дают очки
    let answered = false;   // ответ уже показан
    let opening = false;    // клетка мигает, вопрос вот-вот откроется
    let timer = 0;
    let bellCtx = null;

    /* ---------- звук ---------- */
    function play(file) {
        audio.onended = null;
        audio.src = songs[file] || file;
        audio.title = file;
        audio.play().catch(() => {});
    }
    function stopAudio() {
        audio.onended = null;
        audio.pause();
    }
    // песни скачиваются заранее по одной, чтобы музыка не зависела от Wi-Fi
    async function preloadSongs(files) {
        for (const file of files) {
            try {
                const r = await fetch(file);
                if (r.ok) songs[file] = URL.createObjectURL(await r.blob());
            } catch (e) {}
        }
    }

    /* ---------- сохранение, чтобы обновление страницы не стирало игру ---------- */
    function save() {
        try { localStorage.setItem(SAVE, JSON.stringify(state)); } catch (e) {}
    }
    function load() {
        try { return JSON.parse(localStorage.getItem(SAVE)); } catch (e) { return null; }
    }

    /* ---------- запуск ---------- */
    document.querySelectorAll('.logo').forEach(el => {
        for (const letter of 'СВОЯИГРА') {
            const tile = document.createElement('span');
            tile.textContent = letter;
            el.append(tile);
        }
    });

    fetch('round.json', {cache: 'no-cache'})
        .then(r => { if (!r.ok) throw new Error('файл не найден'); return r.json(); })
        .then(data => {
            round = data;
            // фото загружаются заранее, чтобы на вопросе появляться сразу
            Object.values(data).forEach(q => {
                const media = q[4] || {};
                [media['фото'], media['фото_ответа'], q[0] === '2' && q[1], q[0] === '3' && q[2]].forEach(src => {
                    if (src) (preloaded[preloaded.length] = new Image()).src = src;
                });
            });
            preloadSongs(new Set([THEME, 'incorrect.mp3', 'super.mp3',
                ...Object.values(data).flatMap(q => [(q[4] || {})['песня'], (q[4] || {})['песня_ответа'], q[0] === '4' && q[2]]).filter(Boolean)]));
            const saved = load();
            $('btn_resume').hidden = !(saved && saved.teams && saved.played.length);
        })
        .catch(e => {
            $('load_error').textContent = 'Не удалось прочитать вопросы из round.json: ' + e.message;
            $('load_error').hidden = false;
        });

    $('btn_start').onclick = () => {
        if (!round) return;
        $('start').hidden = true;
        $('hello').hidden = false;
        document.querySelector('.input_com_name').focus();
        play(THEME);
    };
    $('btn_resume').onclick = () => {
        state = load();
        $('start').hidden = true;
        startGame();
    };
    $('teams_form').onsubmit = e => {
        e.preventDefault();
        const names = [...document.querySelectorAll('.input_com_name')].map((el, i) => el.value.trim() || 'Команда ' + (i + 1));
        state = {teams: names.map(name => ({name, score: 0})), played: [], removed: [], final: false};
        save();
        $('hello').hidden = true;
        startGame();
    };

    function startGame() {
        drawScore();
        drawBoard();
        drawFinal();
        $('final').hidden = !state.final;
        $('game').hidden = false;
        setPoints();
    }

    /* ---------- табло ---------- */
    function drawBoard() {
        $('board').textContent = '';
        round.row.forEach((title, r) => {
            const theme = document.createElement('div');
            theme.className = 'theme';
            theme.textContent = title;
            $('board').append(theme);
            for (let c = 1; c <= 7; c++) {
                const id = String((r + 1) * 10 + c);
                const cell = document.createElement('button');
                cell.className = 'cell';
                cell.dataset.id = id;
                cell.setAttribute('aria-label', title + ', ' + c * 100);
                cell.textContent = c * 100;
                if (state.played.includes(id)) markPlayed(cell);
                cell.onclick = () => openQuestion(id, [theme, cell]);
                $('board').append(cell);
            }
        });
    }
    function markPlayed(cell) {
        cell.classList.add('played');
        cell.textContent = '❄\uFE0E';
    }
    function drawFinal() {
        $('final').textContent = '';
        for (const id of ['1', '2', '3', '4']) {
            const el = document.createElement('button');
            el.className = 'final_theme';
            el.textContent = round[id][3];
            el.classList.toggle('removed', state.removed.includes(id));
            el.onclick = () => openQuestion(id, [el]);
            $('final').append(el);
        }
    }
    function toggleFinal() {
        if (!$('qst_sect').hidden) return;
        state.final = !state.final;
        $('final').hidden = !state.final;
        current = null;
        setPoints();
        save();
        if (state.final) play('super.mp3'); else stopAudio();
    }
    function toggleTheme(id) {
        state.removed = state.removed.includes(id) ? state.removed.filter(x => x !== id) : [...state.removed, id];
        drawFinal();
        save();
    }

    /* ---------- вопрос ---------- */
    function openQuestion(id, blink) {
        if (opening) return;
        opening = true;
        stopAudio();
        let n = 0;
        const flash = setInterval(() => {
            blink.forEach(el => el.classList.toggle('flash', n % 2 === 0 && n < 6));
            if (n++ < 6) return;
            clearInterval(flash);
            opening = false;
            current = id;
            if (id.length === 2) {
                if (!state.played.includes(id)) state.played.push(id);
                markPlayed(blink[1]);
                save();
            }
            document.activeElement.blur();
            showQuestion();
        }, 100);
    }
    function showQuestion() {
        const [code, question, , title] = round[current];
        $('qst_theme').textContent = current.length === 2 ? round.row[current[0] - 1] + ', ' + current[1] * 100 : title;
        $('qst_sect').hidden = false;
        stopTimer();
        setPoints();
        const media = round[current][4] || {};
        answered = false;
        fill(code === '2' ? image(question) : withMedia(question, media['фото'], media['песня']), false);
        if (media['песня']) play(media['песня']);
    }
    function showAnswer() {
        if ($('qst_sect').hidden) return;
        const [code, , answer, note] = round[current];
        const media = round[current][4] || {};
        answered = true;
        stopTimer();
        // если у ответа нет своей песни, песня из вопроса продолжает играть
        if (!media['песня'] || media['песня_ответа']) stopAudio();
        if (media['песня_ответа']) play(media['песня_ответа']);
        if (code === '3') fill(image(answer), true);
        else if (code === '4') { fill('<span class="note_icon">🎵</span>' + (note || ''), true); play(answer); }
        else fill(withMedia(answer, media['фото_ответа']), true);
    }
    function closeQuestion() {
        $('qst_sect').hidden = true;
        stopTimer();
        stopAudio();
    }
    function image(file) {
        return '<img alt="" src="' + encodeURI(file) + '">';
    }
    function withMedia(text, photo, song) {
        if (song) text = '<span class="note_icon">🎵</span>' + text;
        return photo ? '<div class="with_photo">' + image(photo) + '<div>' + text + '</div></div>' : text;
    }
    // вставить текст и подобрать размер, чтобы он целиком влез в окно
    function fill(html, isAnswer) {
        $('qst').className = isAnswer ? 'answer' : '';
        $('qst').innerHTML = html;
        fit();
    }
    function fit() {
        const box = $('qst_box'), text = $('qst'), css = getComputedStyle(box);
        const room = box.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
        let size = Math.min(innerHeight * .075, innerWidth * .045);
        do { text.style.fontSize = size + 'px'; size -= 1; }
        while (size > 12 && (text.scrollHeight > room || text.scrollWidth > text.clientWidth));
    }
    addEventListener('resize', () => { if (!$('qst_sect').hidden) fit(); });

    /* ---------- таймер ---------- */
    function startTimer() {
        if ($('qst_sect').hidden) return;
        stopTimer();
        const end = Date.now() + 30000;
        const tick = () => {
            const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
            $('qst_timer').textContent = left;
            $('qst_timer').classList.toggle('hurry', left <= 5);
            if (!left) { clearInterval(timer); bell(); }
        };
        tick();
        timer = setInterval(tick, 200);
        play(THEME);
    }
    // время вышло: короткий звон поверх песни
    function bell() {
        try {
            bellCtx = bellCtx || new AudioContext();
            bellCtx.resume();
            [0, .28, .56].forEach(at => [1568, 3136, 4390].forEach((hz, k) => {
                const osc = bellCtx.createOscillator(), vol = bellCtx.createGain(), t = bellCtx.currentTime + at;
                osc.frequency.value = hz;
                vol.gain.setValueAtTime([.45, .2, .1][k], t);
                vol.gain.exponentialRampToValueAtTime(.001, t + .9);
                osc.connect(vol).connect(bellCtx.destination);
                osc.start(t);
                osc.stop(t + .9);
            }));
        } catch (e) {}
    }
    function stopTimer() {
        clearInterval(timer);
        $('qst_timer').textContent = '';
    }

    /* ---------- счёт ---------- */
    function drawScore() {
        $('score').textContent = '';
        state.teams.forEach((team, i) => {
            const el = document.createElement('div');
            el.className = 'team';
            el.innerHTML = '<button class="score_btn minus"></button><div><div class="team_name"></div><div class="team_score"></div>' +
                '<input class="stake" type="number" min="0" step="100" placeholder="ставка" aria-label="Ставка" hidden></div><button class="score_btn plus"></button>';
            el.querySelector('.team_name').textContent = team.name;
            el.querySelector('.team_score').textContent = team.score;
            el.querySelector('.minus').onclick = () => changeScore(i, -1);
            el.querySelector('.plus').onclick = () => changeScore(i, 1);
            el.querySelector('.stake').oninput = setPoints;
            $('score').append(el);
        });
    }
    // сколько очков сейчас на кону: номинал вопроса, а в суперигре – ставка команды
    function points(i) {
        if (state.final) return Math.abs(parseInt($('score').children[i].querySelector('.stake').value, 10)) || 0;
        return current ? current[1] * 100 : 0;
    }
    function setPoints() {
        [...$('score').children].forEach((el, i) => {
            el.querySelector('.stake').hidden = !state.final;
            $('btn_winners').hidden = !state.final;
            const p = points(i), minus = el.querySelector('.minus'), plus = el.querySelector('.plus');
            minus.textContent = '−' + (p || '');
            plus.textContent = '+' + (p || '');
            minus.setAttribute('aria-label', state.teams[i].name + ', минус ' + p);
            plus.setAttribute('aria-label', state.teams[i].name + ', плюс ' + p);
            minus.disabled = plus.disabled = !p;
        });
    }
    function changeScore(i, sign) {
        const el = $('score').children[i];
        state.teams[i].score += sign * points(i);
        el.querySelector('.team_score').textContent = state.teams[i].score;
        el.classList.remove('up', 'down');
        void el.offsetWidth;
        el.classList.add(sign > 0 ? 'up' : 'down');
        document.activeElement.blur();
        save();
        // верный ответ сразу открывает правильный ответ с музыкой, на табло возвращает N
        if (sign < 0) {
            stopTimer();
            if (!answered) play('incorrect.mp3');
        } else if (!state.final && !answered) showAnswer();
    }

    /* ---------- праздничный финал ---------- */
    const PARTY = ['happy-new-year.mp3', 'mariah-carey.mp3', 'steklovata.mp3', 'last-christmas.mp3', 'wonderful-christmastime.mp3'];
    let show = 0;       // номер показа: старые анимации по нему понимают, что пора остановиться
    let party = false;  // салют начался

    function glass(i) {
        const bubbles = [40, 52, 60, 68, 80].map((x, k) =>
            `<circle class="bubble" cx="${x}" cy="${165 - Math.abs(60 - x)}" r="${1.6 + k % 3 * .6}" style="animation-delay:-${(k * .53).toFixed(2)}s"/>`).join('');
        return `<svg viewBox="0 0 120 252" aria-hidden="true">
            <defs><linearGradient id="wine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#f0b63e"/></linearGradient>
            <clipPath id="bowl${i}"><path d="M22 10C22 112 32 166 60 174C88 166 98 112 98 10Z"/></clipPath>
            <clipPath id="fill${i}"><rect class="level" x="0" y="174" width="120" height="164"/></clipPath></defs>
            <g clip-path="url(#bowl${i})"><g clip-path="url(#fill${i})"><rect class="wine" width="120" height="180"/>${bubbles}</g></g>
            <path class="glass" d="M22 10C22 112 32 166 60 174C88 166 98 112 98 10"/>
            <path class="stem" d="M60 175V240M34 244H86"/>
            <path class="foam" d="M18 14C10 2 24 -8 34 -4C38 -18 58 -20 64 -8C74 -18 92 -12 90 -2C106 -6 110 10 102 16C104 30 100 44 96 44C91 44 94 28 90 20C76 24 40 24 30 20C28 28 30 60 24 60C17 60 20 30 18 14Z"/></svg>
            <div class="toast_name"></div><div class="toast_score">0</div><div class="toast_note"></div>`;
    }
    function showWinners() {
        const id = ++show, [a, b] = state.teams, best = Math.max(a.score, b.score), draw = a.score === b.score;
        const sides = [$('toast_left'), $('toast_right')];
        party = false;
        $('winners').className = '';
        $('winners').hidden = false;
        $('verdict_top').textContent = 'Поднимаем бокалы!';
        $('verdict_name').textContent = '';
        sides.forEach((el, i) => {
            el.className = 'toast';
            el.innerHTML = glass(i);
            el.querySelector('.toast_name').textContent = state.teams[i].name;
        });
        play('super.mp3');
        // бокалы наполняются с одной скоростью: у кого очков меньше, тот останавливается раньше
        const start = performance.now(), length = 6000;
        const pour = now => {
            if (id !== show) return;
            const t = Math.min(1, Math.max(0, now - start) / length);
            sides.forEach((el, i) => {
                const score = state.teams[i].score;
                const goal = best > 0 ? Math.max(.06, score / best) : score === best ? 1 : .3;
                const level = Math.min(goal, t);
                el.querySelector('.level').setAttribute('y', 174 - level * 156);
                el.querySelector('.toast_score').textContent = level >= goal ? score : Math.round(score * level / goal);
            });
            if (t < 1) requestAnimationFrame(pour);
            else setTimeout(() => { if (id === show) celebrate(draw, a.score > b.score ? 0 : 1, sides); }, 500);
        };
        requestAnimationFrame(pour);
        fireworks(id);
    }
    function celebrate(draw, winner, sides) {
        party = true;
        $('winners').className = 'done';
        $('verdict_top').textContent = draw ? 'Ничья!' : 'Победила команда';
        const name = $('verdict_name');
        name.textContent = draw ? 'Победила дружба' : state.teams[winner].name;
        let size = innerHeight * .1;
        do { name.style.fontSize = size + 'px'; size -= 2; }
        while (size > 18 && (name.scrollWidth > name.clientWidth || name.offsetHeight > innerHeight * .34));
        sides.forEach((el, i) => {
            const won = draw || i === winner;
            el.classList.toggle('win', won);
            el.querySelector('.toast_note').textContent = draw ? 'Посуду моют все вместе' : won ? 'Сегодня не моют посуду' : 'Зато первые в очереди за оливье';
        });
        let n = 0;
        const next = () => { play(PARTY[n++ % PARTY.length]); audio.onended = next; };
        next();
    }
    function closeWinners() {
        show++;
        $('winners').hidden = true;
        stopAudio();
    }
    $('btn_back').onclick = closeWinners;

    function fireworks(id) {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const canvas = $('sky'), ctx = canvas.getContext('2d');
        const W = canvas.width = innerWidth, H = canvas.height = innerHeight, u = H / 900;
        const colors = ['#ffd98a', '#ff5a5f', '#7db8ff', '#5fe3a1', '#ff9ad5', '#ffffff'];
        const gifts = ['🍊', '🐐', '🥂', '🎄', '🎁'];
        const pick = list => list[Math.random() * list.length | 0];
        let sparks = [], falling = [], nextShot = 0, nextYear = 0, last = performance.now();

        // точки, из которых складывается «2027»
        const mask = document.createElement('canvas'), m = mask.getContext('2d', {willReadFrequently: true}), dots = [];
        mask.width = 260; mask.height = 80;
        m.font = '700 74px Unbounded, Arial, sans-serif'; m.textAlign = 'center'; m.textBaseline = 'middle';
        m.fillText('2027', 130, 42, 250);
        const px = m.getImageData(0, 0, 260, 80).data;
        for (let y = 0; y < 80; y += 4) for (let x = 0; x < 260; x += 4) if (px[(y * 260 + x) * 4 + 3] > 120) dots.push([x - 130, y - 40]);

        const burst = (x, y) => {
            const color = pick(colors), power = (190 + Math.random() * 190) * u;
            for (let k = 0; k < 70; k++) {
                const angle = Math.random() * 6.283, v = power * Math.sqrt(Math.random());
                sparks.push({x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life: 1.5 + Math.random() * .6, age: 0, color, r: 2.6 * u});
            }
        };
        const year = () => {
            const cx = W / 2, cy = H * .2, k = Math.min(W / 700, H / 420);
            for (const [x, y] of dots) sparks.push({x: cx, y: cy, tx: cx + x * k, ty: cy + y * k, vx: (Math.random() - .5) * 90, vy: 20, life: 4.6, age: 0, color: '#ffd98a', r: 2.9 * u});
        };
        const frame = now => {
            if (id !== show) return;
            const dt = Math.min(.05, Math.max(0, now - last) / 1000);
            last = now;
            ctx.clearRect(0, 0, W, H);
            if (party) {
                if (now > nextYear) { year(); nextYear = now + 11000; nextShot = Math.max(nextShot, now + 700); }
                if (now > nextShot) { burst(W * (.06 + Math.random() * .88), H * (.1 + Math.random() * .4)); nextShot = now + 380 + Math.random() * 650; }
                if (falling.length < 26 && Math.random() < dt * 5) falling.push({x: Math.random() * W, y: -40, v: (70 + Math.random() * 90) * u, a: Math.random() * 6, s: (Math.random() - .5) * 3, size: (24 + Math.random() * 22) * u, t: pick(gifts)});
            }
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
            falling = falling.filter(f => f.y < H + 50);
            for (const f of falling) {
                f.y += f.v * dt; f.a += f.s * dt;
                ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a); ctx.font = f.size + 'px sans-serif'; ctx.fillText(f.t, 0, 0); ctx.restore();
            }
            sparks = sparks.filter(s => s.age < s.life);
            for (const s of sparks) {
                s.age += dt;
                if (s.tx !== undefined && s.age < 3.2) { s.x += (s.tx - s.x) * Math.min(1, dt * 5); s.y += (s.ty - s.y) * Math.min(1, dt * 5); }
                else { s.vy += 130 * u * dt; s.vx *= 1 - 1.1 * dt; s.vy *= 1 - .7 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
                ctx.globalAlpha = Math.min(1, (s.life - s.age) * 1.4);
                ctx.strokeStyle = ctx.fillStyle = s.color;
                if (s.tx === undefined) {
                    ctx.lineWidth = s.r; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * .05, s.y - s.vy * .05); ctx.stroke();
                } else { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); }
            }
            ctx.globalAlpha = 1;
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    }

    /* ---------- клавиши (работают и в русской раскладке) ---------- */
    function press(code) {
        if (!state || $('game').hidden || opening) return;
        if (!$('winners').hidden) {
            if (['KeyW', 'KeyN', 'Escape'].includes(code)) closeWinners();
            return;
        }
        if (code === 'KeyA') showAnswer();
        else if (code === 'KeyN' || code === 'Escape') closeQuestion();
        else if (code === 'KeyT') startTimer();
        else if (code === 'KeyF') toggleFinal();
        else if (code === 'KeyW' && state.final && $('qst_sect').hidden) showWinners();
        else if (/^Digit[1-4]$/.test(code) && state.final && $('qst_sect').hidden) toggleTheme(code[5]);
    }
    document.addEventListener('keydown', e => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return;
        press(e.code);
    });
    document.querySelectorAll('#keys button').forEach(b => {
        b.onclick = () => { b.blur(); press(b.dataset.key); };
    });

    /* ---------- гирлянда и снег ---------- */
    function drawGarland() {
        const w = innerWidth, h = innerHeight * .06, arcs = Math.max(3, Math.round(w / 260)), step = w / arcs;
        const colors = ['#ff5a5f', '#ffd98a', '#5fe3a1', '#7db8ff'];
        let wire = 'M0 0', bulbs = '';
        for (let a = 0; a < arcs; a++) {
            wire += ` Q${(a + .5) * step} ${h * 1.1} ${(a + 1) * step} 0`;
            for (let k = 1; k <= 5; k++) {
                const t = k / 6, x = (a + t) * step, y = 2 * t * (1 - t) * h * 1.1, r = h * .13;
                bulbs += `<ellipse class="bulb" cx="${x}" cy="${y + r}" rx="${r * .8}" ry="${r * 1.2}" fill="${colors[(a * 5 + k) % 4]}"/>`;
            }
        }
        $('garland').innerHTML = `<svg viewBox="0 0 ${w} ${h}"><path d="${wire}" fill="none" stroke="#3f7a5c" stroke-width="2"/>${bulbs}</svg>`;
    }
    drawGarland();
    addEventListener('resize', drawGarland);

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const canvas = $('snow'), ctx = canvas.getContext('2d');
        const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
        size();
        addEventListener('resize', size);
        const flakes = Array.from({length: 90}, () => ({x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, p: Math.random() * 6}));
        let last = performance.now();
        (function fall(now) {
            const dt = Math.min(.05, Math.max(0, now - last) / 1000);
            last = now;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#ffffffb0';
            for (const f of flakes) {
                f.y += dt * f.r * .018;
                if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
                ctx.beginPath();
                ctx.arc((f.x + Math.sin(now / 2500 + f.p) * .01) * canvas.width, f.y * canvas.height, f.r, 0, 7);
                ctx.fill();
            }
            requestAnimationFrame(fall);
        })(last);
    }
})();
