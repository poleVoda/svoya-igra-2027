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
  1-4 – убрать или вернуть тему в суперигре
*/
(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const SAVE = 'svoya-igra-2027-v3';
    const audio = new Audio();
    const preloaded = [];

    let round = null;       // вопросы из round.json
    let state = null;       // команды, счёт, сыгранные клетки
    let current = null;     // номер вопроса, за который сейчас дают очки
    let answered = false;   // ответ уже показан
    let opening = false;    // клетка мигает, вопрос вот-вот откроется
    let timer = 0;

    /* ---------- звук ---------- */
    function play(file) {
        audio.src = file;
        audio.play().catch(() => {});
    }
    function stopAudio() {
        audio.pause();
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
        play('intro.mp3');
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
        play('categories.mp3');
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
            if (!left) clearInterval(timer);
        };
        tick();
        timer = setInterval(tick, 200);
        play('30.mp3');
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

    /* ---------- клавиши (работают и в русской раскладке) ---------- */
    function press(code) {
        if (!state || $('game').hidden || opening) return;
        if (code === 'KeyA') showAnswer();
        else if (code === 'KeyN' || code === 'Escape') closeQuestion();
        else if (code === 'KeyT') startTimer();
        else if (code === 'KeyF') toggleFinal();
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
