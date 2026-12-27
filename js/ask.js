/* The question box. Answers come from faq-kb.js and are matched in the browser. */
import KB from './faq-kb.js?v=4';
import { createAsker, MODEL } from './faq-ask.js';

/* Transformers.js runs the matching model in the browser.
   Nothing downloads until someone starts asking. */
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.0/dist/transformers.min.js';
const LOAD_TIMEOUT = 45000;
const EMAIL = 'support@ghostbeat.cc';

const asker = createAsker(KB);
const form = document.getElementById('askForm');
const input = document.getElementById('askInput');
const send = document.getElementById('askSend');
const answer = document.getElementById('askAnswer');
const note = document.getElementById('askNote');
const NOTE = note.textContent;

let model = null;
let latest = 0;

function loadModel() {
    if (model) return model;
    const files = {};
    const progress = (e) => {
        if (e.status !== 'progress' || !e.total) return;
        files[e.file] = e;
        let loaded = 0, total = 0;
        Object.values(files).forEach((f) => { loaded += f.loaded; total += f.total; });
        /* the config files come first and are tiny, so wait for the real download */
        if (total > 1048576) note.textContent = 'Getting the matching model, ' + Math.round(loaded / 1048576) + ' of ' + Math.round(total / 1048576) + ' MB. This happens once.';
    };
    const load = (async () => {
        const { pipeline } = await import(TJS);
        await asker.useModel(await pipeline('feature-extraction', MODEL.id, { dtype: 'q8', device: 'wasm', progress_callback: progress }), MODEL);
    })();
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT));
    model = Promise.race([load, timeout]).then(() => { note.textContent = NOTE; }, (err) => {
        console.warn('Ask: using keyword matching.', err);
        note.textContent = 'The matching model didn’t load, so answers go by keywords. Your question still stays in your browser.';
    });
    return model;
}

function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
}

function paragraph(text) {
    const p = el('p');
    text.split(EMAIL).forEach((part, i) => {
        if (i) {
            const a = el('a', '', EMAIL);
            a.href = 'mailto:' + EMAIL;
            p.append(a);
        }
        p.append(part);
    });
    return p;
}

function render(question, r) {
    const out = [el('h3', '', question)];
    if (r.status === 'not_covered') {
        out.push(paragraph('There’s no answer to that here yet. Email ' + EMAIL + ' and you’ll get one.'));
    } else {
        if (r.status === 'closest') out.push(el('p', 'near', 'This is the closest answer.'));
        r.matches.forEach((m) => out.push(paragraph(m.entry.a)));
        const src = r.matches[0].entry.src;
        if (src.href !== '#faq' && src.href !== '#test') {
            const a = el('a', 'more', src.label);
            a.href = src.href;
            out.push(a);
        }
    }
    r.related.slice(0, 2).forEach((entry) => {
        const b = el('button', 'also', entry.q[0]);
        b.type = 'button';
        b.addEventListener('click', () => ask(entry.q[0]));
        out.push(b);
    });
    answer.replaceChildren(...out);
}

async function ask(question) {
    question = question.trim();
    if (!question) return;
    const id = ++latest;
    input.value = question;
    answer.replaceChildren(el('h3', '', question), el('p', 'near', 'Looking'));
    await loadModel();
    let r;
    try { r = await asker.ask(question); } catch (err) {
        console.warn('Ask failed', err);
        r = { status: 'not_covered', matches: [], related: [] };
    }
    if (id === latest) render(question, r);
}

input.addEventListener('focus', loadModel, { once: true });
input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
send.disabled = !input.value.trim();
