export const meta = { title: 'Process Modeler' };

/* Process Modeler — minimalistic business process creator.
   Persists WIP in App.Store (survives refresh) and syncs .json files to <working directory>/Process Modeler/. */

const FOLDER = 'Process Modeler';
const STATE_KEY = 'pm_active_doc';
const SNAP = 10;
const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

// 5-color palette derived from styles.css branding
const PALETTE = [
    { id: 'teal',  label: 'Teal (Default)', fill: '#F0FAFA', stroke: '#008282', text: '#012D2C' },
    { id: 'mint',  label: 'Mint',           fill: '#95DFDB', stroke: '#005A5A', text: '#012D2C' },
    { id: 'dark',  label: 'Deep Teal',      fill: '#005A5A', stroke: '#012D2C', text: '#FFFFFF' },
    { id: 'amber', label: 'Amber',          fill: '#FDF3DC', stroke: '#E1A01E', text: '#012D2C' },
    { id: 'red',   label: 'Crimson',        fill: '#FCECEF', stroke: '#C41E3A', text: '#012D2C' }
];
const colorOf = id => PALETTE.find(c => c.id === id) || PALETTE[0];

const SHAPES = [
    { type: 'pill',    label: 'Start/End', w: 120, h: 48,  icon: '<rect x="2" y="5" width="16" height="10" rx="5"/>' },
    { type: 'rect',    label: 'Process',   w: 130, h: 60,  icon: '<rect x="2" y="4" width="16" height="12" rx="2"/>' },
    { type: 'diamond', label: 'Decision',  w: 110, h: 76,  icon: '<polygon points="10,2 18,10 10,18 2,10"/>' },
    { type: 'circle',  label: 'Event',     w: 64,  h: 64,  icon: '<circle cx="10" cy="10" r="7"/>' },
    { type: 'para',    label: 'Data',      w: 130, h: 56,  icon: '<polygon points="5,4 18,4 15,16 2,16"/>' }
];

const DEFAULT_DOC = () => ({
    version: 1,
    name: 'Business Process',
    savedName: '',
    shapes: [
        { id: 's1', type: 'pill',    x: 130, y: 180, w: 120, h: 48, color: 'dark',  label: 'Start' },
        { id: 's2', type: 'rect',    x: 330, y: 180, w: 130, h: 60, color: 'teal',  label: 'Review Request' },
        { id: 's3', type: 'diamond', x: 530, y: 180, w: 110, h: 76, color: 'amber', label: 'Approved?' },
        { id: 's4', type: 'pill',    x: 730, y: 180, w: 120, h: 48, color: 'mint',  label: 'Complete' }
    ],
    arrows: [
        { id: 'a1', from: 's1', to: 's2', style: 'solid',  label: '' },
        { id: 'a2', from: 's2', to: 's3', style: 'solid',  label: '' },
        { id: 'a3', from: 's3', to: 's4', style: 'solid',  label: 'Yes' }
    ]
});

let flushWork = null;
export async function unmount() {
    const f = flushWork; flushWork = null;
    await f?.();
}

export async function render(root, App) {
    await unmount();
    const { esc, toast } = App;
    const snap = v => Math.round(v / SNAP) * SNAP;
    const uid = p => p + Math.random().toString(36).slice(2, 8);
    const cleanFile = s => (s || '').trim().replace(/[\\:*?"<>|]/g, '-').replace(/[. ]+$/, '') || 'Process';

    root.innerHTML = `
        <div class="editor-panel fill">
            <div class="banner">
                <div class="banner-main" style="display:flex;align-items:center;gap:10px;min-width:0">
                    <span id="pm-title-view" class="banner-title" title="Click to rename"></span>
                    <input type="text" id="pm-title-input" class="banner-title-input" style="display:none;max-width:260px" spellcheck="false" placeholder="Process name">
                    <select id="pm-files" class="input pm-file-sel" title="Saved diagrams in working directory" hidden></select>
                    <button class="btn btn-outline btn-sm" id="pm-new" title="New blank diagram">+ New</button>
                    <button class="btn btn-outline btn-sm" id="pm-allow" title="Allow access to working directory" hidden>Link folder</button>
                </div>
                <div class="banner-actions">
                    <span class="banner-status" id="pm-status"></span>
                    <button class="btn btn-outline btn-sm" id="pm-import">Import JSON</button>
                    <input type="file" id="pm-file-in" accept=".json,application/json" hidden>
                    <button class="btn btn-outline btn-sm" id="pm-exp-json">JSON</button>
                    <button class="btn btn-outline btn-sm" id="pm-exp-svg">SVG</button>
                    <button class="btn btn-primary btn-sm" id="pm-exp-png">PNG</button>
                </div>
            </div>

            <div class="toolbar">
                <div class="toolbar-group">
                    <span class="toolbar-label">Shapes</span>
                    ${SHAPES.map(s => `<button class="btn btn-outline btn-sm" data-add="${s.type}" title="Add ${s.label}"><svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8">${s.icon}</svg>${s.label}</button>`).join('')}
                </div>
                <div class="toolbar-sep"></div>
                <div class="toolbar-group">
                    <button class="btn btn-outline btn-sm" id="pm-connect" title="Connect two shapes (or drag from a shape's edge port)">Connect</button>
                    <div class="seg" role="group" aria-label="Arrow style">
                        <button type="button" data-astyle="solid" class="on">Solid</button><button type="button" data-astyle="dashed">Dashed</button><button type="button" data-astyle="dotted">Dotted</button>
                    </div>
                </div>
                <div class="toolbar-sep"></div>
                <div class="toolbar-group" style="align-items:center">
                    <span class="toolbar-label">Color</span>
                    ${PALETTE.map(c => `<button type="button" class="pm-swatch" data-color="${c.id}" title="${c.label}" style="background:${c.fill};border-color:${c.stroke}"></button>`).join('')}
                </div>
                <div class="toolbar-sep"></div>
                <div class="toolbar-group">
                    <button class="btn btn-outline btn-sm" id="pm-undo" title="Undo (Ctrl+Z)" disabled>Undo</button>
                    <button class="btn btn-outline btn-sm" id="pm-fit" title="Fit diagram to view">Fit</button>
                    <button type="button" class="btn-icon danger" id="pm-del" title="Delete selected (Del)" disabled>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                    </button>
                </div>
            </div>

            <div class="pm-canvas-wrap" id="pm-wrap">
                <svg class="pm-svg" id="pm-svg">
                    <defs>
                        <marker id="pm-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#005A5A"/>
                        </marker>
                    </defs>
                    <g id="pm-viewport">
                        <g id="pm-arrows"></g>
                        <g id="pm-shapes"></g>
                        <g id="pm-overlay"></g>
                    </g>
                </svg>
            </div>
        </div>
    `;

    const $ = s => root.querySelector(s);
    const el = {
        wrap: $('#pm-wrap'), svg: $('#pm-svg'), vp: $('#pm-viewport'),
        arrowsG: $('#pm-arrows'), shapesG: $('#pm-shapes'), overlayG: $('#pm-overlay'),
        titleView: $('#pm-title-view'), titleIn: $('#pm-title-input'), files: $('#pm-files'),
        allow: $('#pm-allow'), status: $('#pm-status'), connect: $('#pm-connect'),
        undo: $('#pm-undo'), del: $('#pm-del'), fileIn: $('#pm-file-in')
    };

    // ── State ────────────────────────────────────────────────────────────
    let doc = (await App.Store.get(STATE_KEY)) || DEFAULT_DOC();
    let selected = null;       // { type: 'shape'|'arrow', id }
    let hoveredId = null;
    let activeColor = 'teal';
    let arrowStyle = 'solid';
    let connectMode = false;
    let connectFrom = null;
    let drag = null;           // active pointer drag state
    let pan = { x: 0, y: 0, zoom: 1 };
    const undoStack = [];

    function pushUndo() {
        undoStack.push(JSON.stringify({ shapes: doc.shapes, arrows: doc.arrows }));
        if (undoStack.length > 25) undoStack.shift();
        el.undo.disabled = false;
    }

    // ── Persistence (App.Store + <working directory>/Process Modeler/) ──
    let saveTimer = null, statusTimer = null;
    async function writeDisk(interactive = false) {
        try {
            const dir = await App.Storage.Local.dir(FOLDER, interactive);
            const fname = cleanFile(doc.name) + '.json';
            if (doc.savedName && doc.savedName !== fname) {
                try { await dir.removeEntry(doc.savedName); } catch { /* ignore */ }
            }
            const fh = await dir.getFileHandle(fname, { create: true });
            const w = await fh.createWritable();
            await w.write(JSON.stringify({ version: 1, name: doc.name, shapes: doc.shapes, arrows: doc.arrows }, null, 2));
            await w.close();
            doc.savedName = fname;
            await App.Store.set(STATE_KEY, doc);
            el.allow.hidden = true;
            await refreshFileList(false);
            return 'Saved to folder';
        } catch (e) {
            if (e.message === 'NEEDS_PERMISSION') el.allow.hidden = false;
            return e.message === 'NO_FOLDER' || e.message === 'NEEDS_PERMISSION' ? 'Saved locally' : 'Save error';
        }
    }

    async function saveNow(interactive = false) {
        clearTimeout(saveTimer); saveTimer = null;
        await App.Store.set(STATE_KEY, doc);
        const msg = await writeDisk(interactive);
        el.status.textContent = msg;
        clearTimeout(statusTimer);
        statusTimer = setTimeout(() => { if (el.status.textContent === msg) el.status.textContent = ''; }, 2000);
    }

    function scheduleSave() {
        clearTimeout(saveTimer);
        el.status.textContent = 'Saving…';
        saveTimer = setTimeout(() => saveNow(false), 450);
    }
    flushWork = async () => { if (saveTimer) await saveNow(false); };

    async function refreshFileList(interactive = false) {
        try {
            const dir = await App.Storage.Local.dir(FOLDER, interactive);
            const files = [];
            for await (const entry of dir.values()) {
                if (entry.kind === 'file' && /\.json$/i.test(entry.name)) files.push(entry.name);
            }
            files.sort((a, b) => a.localeCompare(b));
            el.allow.hidden = true;
            if (!files.length) { el.files.hidden = true; return; }
            const cur = cleanFile(doc.name) + '.json';
            el.files.innerHTML = '<option value="">Saved diagrams…</option>' +
                files.map(f => `<option value="${esc(f)}"${f === cur ? ' selected' : ''}>${esc(f.replace(/\.json$/i, ''))}</option>`).join('');
            el.files.hidden = false;
        } catch (e) {
            if (e.message === 'NEEDS_PERMISSION') el.allow.hidden = false;
            el.files.hidden = true;
        }
    }

    // ── Geometry helpers ─────────────────────────────────────────────────
    const shapeById = id => doc.shapes.find(s => s.id === id);

    function edgePoint(s, tx, ty) {
        const dx = tx - s.x, dy = ty - s.y;
        if (!dx && !dy) return { x: s.x, y: s.y };
        const hw = s.w / 2, hh = s.h / 2;
        if (s.type === 'circle') {
            const k = 1 / Math.hypot(dx / hw, dy / hh);
            return { x: s.x + dx * k, y: s.y + dy * k };
        }
        if (s.type === 'diamond') {
            const k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
            return { x: s.x + dx * k, y: s.y + dy * k };
        }
        if (s.type === 'para') {
            const sk = Math.min(18, s.w * 0.18);
            const pts = [[-hw + sk, -hh], [hw, -hh], [hw - sk, hh], [-hw, hh]];
            let best = Infinity;
            for (let i = 0; i < 4; i++) {
                const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % 4];
                const sx = bx - ax, sy = by - ay, den = dx * sy - dy * sx;
                if (Math.abs(den) < 1e-6) continue;
                const t = (ax * sy - ay * sx) / den, u = (ax * dy - ay * dx) / den;
                if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
            }
            return Number.isFinite(best) ? { x: s.x + dx * best, y: s.y + dy * best } : { x: s.x, y: s.y };
        }
        const k = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
        return { x: s.x + dx * k, y: s.y + dy * k };
    }

    function arrowCoords(a) {
        const s1 = shapeById(a.from), s2 = shapeById(a.to);
        if (!s1 || !s2) return null;
        let p1 = edgePoint(s1, s2.x, s2.y);
        let p2 = edgePoint(s2, s1.x, s1.y);
        const hasOpp = doc.arrows.some(o => o.id !== a.id && o.from === a.to && o.to === a.from);
        if (hasOpp) {
            const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
            const ox = (-dy / len) * 9, oy = (dx / len) * 9;
            p1 = { x: p1.x + ox, y: p1.y + oy };
            p2 = { x: p2.x + ox, y: p2.y + oy };
        }
        return { p1, p2, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 };
    }

    function wrapLines(text, maxW, fs = 13) {
        const maxChars = Math.max(5, Math.floor(maxW / (fs * 0.56)));
        const lines = [];
        for (const para of String(text || '').split('\n')) {
            const words = para.split(/\s+/).filter(Boolean);
            if (!words.length) { lines.push(''); continue; }
            let cur = words[0];
            for (let i = 1; i < words.length; i++) {
                if ((cur + ' ' + words[i]).length <= maxChars) cur += ' ' + words[i];
                else { lines.push(cur); cur = words[i]; }
            }
            lines.push(cur);
        }
        return lines;
    }

    function shapeMarkup(s, font) {
        const c = colorOf(s.color);
        const hw = s.w / 2, hh = s.h / 2;
        const attrs = `fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"`;
        let geom = '';
        if (s.type === 'pill') geom = `<rect x="${s.x - hw}" y="${s.y - hh}" width="${s.w}" height="${s.h}" rx="${hh}" ${attrs}/>`;
        else if (s.type === 'circle') geom = `<ellipse cx="${s.x}" cy="${s.y}" rx="${hw}" ry="${hh}" ${attrs}/>`;
        else if (s.type === 'diamond') geom = `<polygon points="${s.x},${s.y - hh} ${s.x + hw},${s.y} ${s.x},${s.y + hh} ${s.x - hw},${s.y}" ${attrs}/>`;
        else if (s.type === 'para') {
            const sk = Math.min(18, s.w * 0.18);
            geom = `<polygon points="${s.x - hw + sk},${s.y - hh} ${s.x + hw},${s.y - hh} ${s.x + hw - sk},${s.y + hh} ${s.x - hw},${s.y + hh}" ${attrs}/>`;
        } else geom = `<rect x="${s.x - hw}" y="${s.y - hh}" width="${s.w}" height="${s.h}" rx="6" ${attrs}/>`;

        const lines = s.label ? wrapLines(s.label, s.w * (s.type === 'diamond' ? 0.62 : 0.82)) : [];
        const lh = 16, y0 = s.y - ((lines.length - 1) * lh) / 2 + 4;
        const textSvg = lines.length
            ? `<text x="${s.x}" y="${y0}" text-anchor="middle" fill="${c.text}" font-family="${esc(font)}" font-size="13" font-weight="600" style="pointer-events:none">${lines.map((l, i) => `<tspan x="${s.x}" dy="${i ? lh : 0}">${esc(l)}</tspan>`).join('')}</text>`
            : '';
        return geom + textSvg;
    }

    function arrowMarkup(a, font, sel) {
        const pts = arrowCoords(a);
        if (!pts) return '';
        const { p1, p2, mx, my } = pts;
        const dash = a.style === 'dashed' ? 'stroke-dasharray="7,5"' : a.style === 'dotted' ? 'stroke-dasharray="2,5" stroke-linecap="round"' : '';
        const stroke = sel ? '#E1A01E' : '#005A5A';
        const hit = `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="transparent" stroke-width="14"/>`;
        const line = `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${stroke}" stroke-width="${sel ? 2.5 : 2}" ${dash} marker-end="url(#pm-ah)"/>`;
        let lbl = '';
        if (a.label) {
            const w = Math.max(28, a.label.length * 7.5 + 14);
            lbl = `<rect x="${mx - w / 2}" y="${my - 10}" width="${w}" height="20" rx="10" fill="#FFFFFF" stroke="${sel ? '#E1A01E' : '#D0ECEB'}" stroke-width="1.2"/>` +
                  `<text x="${mx}" y="${my + 4}" text-anchor="middle" fill="#012D2C" font-family="${esc(font)}" font-size="11" font-weight="600" style="pointer-events:none">${esc(a.label)}</text>`;
        }
        return hit + line + lbl;
    }

    // ── Canvas rendering ─────────────────────────────────────────────────
    function draw() {
        el.vp.setAttribute('transform', `translate(${pan.x},${pan.y}) scale(${pan.zoom})`);
        el.arrowsG.innerHTML = doc.arrows.map(a => `<g class="pm-arrow" data-arrow="${a.id}">${arrowMarkup(a, FONT, selected?.type === 'arrow' && selected.id === a.id)}</g>`).join('');
        el.shapesG.innerHTML = doc.shapes.map(s => `<g class="pm-shape" data-shape="${s.id}">${shapeMarkup(s, FONT)}</g>`).join('');

        let ov = '';
        const selShape = selected?.type === 'shape' ? shapeById(selected.id) : null;
        if (selShape) {
            const x = selShape.x - selShape.w / 2 - 4, y = selShape.y - selShape.h / 2 - 4;
            ov += `<rect x="${x}" y="${y}" width="${selShape.w + 8}" height="${selShape.h + 8}" rx="4" fill="none" stroke="#008282" stroke-width="1.5" stroke-dasharray="4,3" style="pointer-events:none"/>`;
            ov += `<rect data-resize="${selShape.id}" x="${selShape.x + selShape.w / 2 - 1}" y="${selShape.y + selShape.h / 2 - 1}" width="10" height="10" rx="2" fill="#008282" stroke="#FFFFFF" stroke-width="1.5" style="cursor:nwse-resize"/>`;
        }
        const portShape = selShape || (hoveredId ? shapeById(hoveredId) : null) || (connectFrom ? shapeById(connectFrom) : null);
        if (portShape) {
            [[0, -portShape.h / 2], [portShape.w / 2, 0], [0, portShape.h / 2], [-portShape.w / 2, 0]].forEach(([ox, oy]) => {
                ov += `<circle class="pm-port" data-port="${portShape.id}" cx="${portShape.x + ox}" cy="${portShape.y + oy}" r="5" fill="#FFFFFF" stroke="#008282" stroke-width="2"/>`;
            });
        }
        if (drag?.mode === 'connect') {
            ov += `<line x1="${drag.x1}" y1="${drag.y1}" x2="${drag.x2}" y2="${drag.y2}" stroke="#008282" stroke-width="2" stroke-dasharray="5,4" marker-end="url(#pm-ah)" style="pointer-events:none"/>`;
        }
        el.overlayG.innerHTML = ov;
        syncToolbar();
    }

    function syncToolbar() {
        const title = (doc.name || '').trim();
        el.titleView.textContent = title || 'Untitled Process';
        el.titleView.classList.toggle('placeholder', !title);
        el.del.disabled = !selected;
        el.connect.classList.toggle('btn-primary', connectMode);
        el.connect.classList.toggle('btn-outline', !connectMode);

        const selShape = selected?.type === 'shape' ? shapeById(selected.id) : null;
        const selArrow = selected?.type === 'arrow' ? doc.arrows.find(a => a.id === selected.id) : null;
        const curCol = selShape ? selShape.color : activeColor;
        const curStyle = selArrow ? selArrow.style : arrowStyle;
        root.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('on', b.dataset.color === curCol));
        root.querySelectorAll('[data-astyle]').forEach(b => b.classList.toggle('on', b.dataset.astyle === curStyle));
    }

    const toWorld = e => {
        const r = el.svg.getBoundingClientRect();
        return { x: (e.clientX - r.left - pan.x) / pan.zoom, y: (e.clientY - r.top - pan.y) / pan.zoom };
    };

    // ── Inline text editor (shapes & arrows) ─────────────────────────────
    function editText(kind, id) {
        root.querySelector('.pm-inline-edit')?.remove();
        let x, y, w, h, val, commit;
        if (kind === 'shape') {
            const s = shapeById(id); if (!s) return;
            x = s.x; y = s.y; w = Math.max(110, s.w * pan.zoom); h = Math.max(36, s.h * 0.65 * pan.zoom);
            val = s.label || '';
            commit = v => { if (v !== s.label) { pushUndo(); s.label = v; scheduleSave(); } };
        } else {
            const a = doc.arrows.find(ar => ar.id === id); if (!a) return;
            const pts = arrowCoords(a); if (!pts) return;
            x = pts.mx; y = pts.my; w = 130; h = 28;
            val = a.label || '';
            commit = v => { if (v !== a.label) { pushUndo(); a.label = v; scheduleSave(); } };
        }
        const sx = x * pan.zoom + pan.x, sy = y * pan.zoom + pan.y;
        const inp = document.createElement(kind === 'shape' ? 'textarea' : 'input');
        inp.className = 'pm-inline-edit';
        inp.value = val;
        inp.style.left = `${Math.max(8, sx - w / 2)}px`;
        inp.style.top = `${Math.max(8, sy - h / 2)}px`;
        inp.style.width = `${w}px`;
        inp.style.height = `${h}px`;
        el.wrap.appendChild(inp);
        inp.focus(); inp.select();

        let done = false;
        const finish = save => {
            if (done) return; done = true;
            if (save) commit(inp.value.trim());
            inp.remove(); draw();
        };
        inp.onblur = () => finish(true);
        inp.onkeydown = e => {
            if (e.key === 'Escape') { e.preventDefault(); finish(false); }
            else if (e.key === 'Enter' && (kind === 'arrow' || !e.shiftKey)) { e.preventDefault(); finish(true); }
        };
    }

    // ── Canvas pointer events ────────────────────────────────────────────
    function addArrow(fromId, toId) {
        if (!fromId || !toId || fromId === toId) return;
        if (doc.arrows.some(a => a.from === fromId && a.to === toId)) return toast('Those shapes are already connected.', true);
        pushUndo();
        const a = { id: uid('a'), from: fromId, to: toId, style: arrowStyle, label: '' };
        doc.arrows.push(a);
        selected = { type: 'arrow', id: a.id };
        scheduleSave(); draw();
    }

    el.svg.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        const pt = toWorld(e);
        const portEl = e.target.closest('[data-port]');
        const resEl = e.target.closest('[data-resize]');
        const shEl = e.target.closest('[data-shape]');
        const arEl = e.target.closest('[data-arrow]');

        if (portEl) {
            const s = shapeById(portEl.dataset.port);
            if (!s) return;
            drag = { mode: 'connect', from: s.id, x1: s.x, y1: s.y, x2: pt.x, y2: pt.y };
            draw(); return;
        }
        if (resEl) {
            const s = shapeById(resEl.dataset.resize);
            if (!s) return;
            pushUndo();
            drag = { mode: 'resize', id: s.id, startX: pt.x, startY: pt.y, origW: s.w, origH: s.h };
            return;
        }
        if (shEl) {
            const id = shEl.dataset.shape;
            if (connectMode) {
                if (!connectFrom) { connectFrom = id; selected = { type: 'shape', id }; draw(); }
                else if (connectFrom !== id) { addArrow(connectFrom, id); connectFrom = null; connectMode = false; draw(); }
                return;
            }
            const s = shapeById(id);
            selected = { type: 'shape', id };
            drag = { mode: 'move', id, startX: pt.x, startY: pt.y, origX: s.x, origY: s.y, moved: false };
            draw(); return;
        }
        if (arEl) {
            selected = { type: 'arrow', id: arEl.dataset.arrow };
            draw(); return;
        }
        selected = null; connectFrom = null;
        drag = { mode: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
        draw();
    });

    el.svg.addEventListener('dblclick', e => {
        const shEl = e.target.closest('[data-shape]');
        const arEl = e.target.closest('[data-arrow]');
        if (shEl) editText('shape', shEl.dataset.shape);
        else if (arEl) editText('arrow', arEl.dataset.arrow);
    });

    const onMove = e => {
        if (!root.isConnected) return;
        if (!drag) {
            const sh = e.target.closest?.('[data-shape]')?.dataset.shape || e.target.closest?.('[data-port]')?.dataset.port || null;
            if (sh !== hoveredId) { hoveredId = sh; draw(); }
            return;
        }
        if (drag.mode === 'pan') {
            pan.x = drag.origX + (e.clientX - drag.startX);
            pan.y = drag.origY + (e.clientY - drag.startY);
            draw(); return;
        }
        const pt = toWorld(e);
        if (drag.mode === 'move') {
            const s = shapeById(drag.id);
            if (!s) return;
            if (!drag.moved && (Math.abs(pt.x - drag.startX) > 3 || Math.abs(pt.y - drag.startY) > 3)) {
                pushUndo(); drag.moved = true;
            }
            if (drag.moved) {
                s.x = snap(drag.origX + pt.x - drag.startX);
                s.y = snap(drag.origY + pt.y - drag.startY);
                draw();
            }
        } else if (drag.mode === 'resize') {
            const s = shapeById(drag.id);
            if (!s) return;
            s.w = Math.max(60, snap(drag.origW + (pt.x - drag.startX) * 2));
            s.h = Math.max(40, snap(drag.origH + (pt.y - drag.startY) * 2));
            draw();
        } else if (drag.mode === 'connect') {
            drag.x2 = pt.x; drag.y2 = pt.y;
            draw();
        }
    };

    const onUp = e => {
        if (!drag) return;
        const d = drag; drag = null;
        if (d.mode === 'move' && d.moved) scheduleSave();
        else if (d.mode === 'resize') scheduleSave();
        else if (d.mode === 'connect') {
            const pt = toWorld(e);
            const target = doc.shapes.find(s => s.id !== d.from && Math.abs(pt.x - s.x) <= s.w / 2 + 10 && Math.abs(pt.y - s.y) <= s.h / 2 + 10);
            if (target) addArrow(d.from, target.id);
            else draw();
        }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    el.svg.addEventListener('wheel', e => {
        e.preventDefault();
        const r = el.svg.getBoundingClientRect();
        const mx = e.clientX - r.left, my = e.clientY - r.top;
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        const nz = Math.min(3, Math.max(0.3, pan.zoom * factor));
        pan.x = mx - (mx - pan.x) * (nz / pan.zoom);
        pan.y = my - (my - pan.y) * (nz / pan.zoom);
        pan.zoom = nz;
        draw();
    }, { passive: false });

    // ── Toolbar & banner actions ─────────────────────────────────────────
    root.addEventListener('click', e => {
        const addBtn = e.target.closest('[data-add]');
        if (addBtn) {
            const spec = SHAPES.find(s => s.type === addBtn.dataset.add);
            if (!spec) return;
            pushUndo();
            const r = el.svg.getBoundingClientRect();
            const cx = snap((r.width / 2 - pan.x) / pan.zoom) + (doc.shapes.length % 5 - 2) * 20;
            const cy = snap((r.height / 2 - pan.y) / pan.zoom) + (doc.shapes.length % 3 - 1) * 20;
            const s = { id: uid('s'), type: spec.type, x: cx, y: cy, w: spec.w, h: spec.h, color: activeColor, label: spec.label };
            doc.shapes.push(s);
            selected = { type: 'shape', id: s.id };
            scheduleSave(); draw();
            return;
        }
        const colBtn = e.target.closest('[data-color]');
        if (colBtn) {
            activeColor = colBtn.dataset.color;
            if (selected?.type === 'shape') {
                const s = shapeById(selected.id);
                if (s && s.color !== activeColor) { pushUndo(); s.color = activeColor; scheduleSave(); }
            }
            draw(); return;
        }
        const stBtn = e.target.closest('[data-astyle]');
        if (stBtn) {
            arrowStyle = stBtn.dataset.astyle;
            if (selected?.type === 'arrow') {
                const a = doc.arrows.find(ar => ar.id === selected.id);
                if (a && a.style !== arrowStyle) { pushUndo(); a.style = arrowStyle; scheduleSave(); }
            }
            draw();
        }
    });

    el.connect.onclick = () => { connectMode = !connectMode; connectFrom = null; draw(); };

    function deleteSelected() {
        if (!selected) return;
        pushUndo();
        if (selected.type === 'shape') {
            doc.shapes = doc.shapes.filter(s => s.id !== selected.id);
            doc.arrows = doc.arrows.filter(a => a.from !== selected.id && a.to !== selected.id);
        } else {
            doc.arrows = doc.arrows.filter(a => a.id !== selected.id);
        }
        selected = null;
        scheduleSave(); draw();
    }
    el.del.onclick = deleteSelected;

    function doUndo() {
        if (!undoStack.length) return;
        const prev = JSON.parse(undoStack.pop());
        doc.shapes = prev.shapes; doc.arrows = prev.arrows;
        selected = null;
        el.undo.disabled = !undoStack.length;
        scheduleSave(); draw();
    }
    el.undo.onclick = doUndo;

    function fitView() {
        const r = el.svg.getBoundingClientRect();
        if (!doc.shapes.length || !r.width) { pan = { x: 0, y: 0, zoom: 1 }; draw(); return; }
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        doc.shapes.forEach(s => { x1 = Math.min(x1, s.x - s.w / 2); y1 = Math.min(y1, s.y - s.h / 2); x2 = Math.max(x2, s.x + s.w / 2); y2 = Math.max(y2, s.y + s.h / 2); });
        const pad = 60, w = x2 - x1 + pad * 2, h = y2 - y1 + pad * 2;
        const z = Math.min(1.2, Math.max(0.3, Math.min(r.width / w, r.height / h)));
        pan = { zoom: z, x: r.width / 2 - ((x1 + x2) / 2) * z, y: r.height / 2 - ((y1 + y2) / 2) * z };
        draw();
    }
    $('#pm-fit').onclick = fitView;

    // Title rename (matches notes.js)
    let cancelTitle = false;
    el.titleView.onclick = () => {
        el.titleIn.value = doc.name || '';
        el.titleView.style.display = 'none';
        el.titleIn.style.display = 'block';
        el.titleIn.focus(); el.titleIn.select();
    };
    el.titleIn.onblur = () => {
        el.titleIn.style.display = 'none';
        el.titleView.style.display = '';
        if (!cancelTitle) {
            const next = el.titleIn.value.trim() || 'Untitled Process';
            if (next !== doc.name) { doc.name = next; saveNow(false); }
        }
        cancelTitle = false;
        syncToolbar();
    };
    el.titleIn.onkeydown = e => {
        if (e.key === 'Enter') { e.preventDefault(); el.titleIn.blur(); }
        else if (e.key === 'Escape') { cancelTitle = true; el.titleIn.blur(); }
    };

    // File operations (New, Open from working directory, Allow folder)
    $('#pm-new').onclick = async () => {
        await flushWork();
        doc = { version: 1, name: 'Untitled Process', savedName: '', shapes: [], arrows: [] };
        selected = null; undoStack.length = 0; el.undo.disabled = true;
        pan = { x: 0, y: 0, zoom: 1 };
        await saveNow(false); draw();
    };
    el.allow.onclick = () => saveNow(true);
    el.files.onchange = async () => {
        const fname = el.files.value;
        if (!fname) return;
        try {
            await flushWork();
            const dir = await App.Storage.Local.dir(FOLDER, true);
            const fh = await dir.getFileHandle(fname);
            const data = JSON.parse(await (await fh.getFile()).text());
            if (!Array.isArray(data.shapes) || !Array.isArray(data.arrows)) throw new Error('Invalid process file.');
            doc = { version: 1, name: data.name || fname.replace(/\.json$/i, ''), savedName: fname, shapes: data.shapes, arrows: data.arrows };
            selected = null; undoStack.length = 0; el.undo.disabled = true;
            await App.Store.set(STATE_KEY, doc);
            fitView();
        } catch (e) { toast(e.message || 'Could not open file.', true); }
    };

    // ── Import / Export (JSON, SVG, PNG) ─────────────────────────────────
    function downloadBlob(blob, filename) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }

    function buildExportSvg() {
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        doc.shapes.forEach(s => { x1 = Math.min(x1, s.x - s.w / 2); y1 = Math.min(y1, s.y - s.h / 2); x2 = Math.max(x2, s.x + s.w / 2); y2 = Math.max(y2, s.y + s.h / 2); });
        if (!doc.shapes.length) { x1 = 0; y1 = 0; x2 = 400; y2 = 300; }
        const pad = 32, vx = x1 - pad, vy = y1 - pad, vw = Math.max(120, x2 - x1 + pad * 2), vh = Math.max(120, y2 - y1 + pad * 2);
        const defs = '<defs><marker id="pm-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#005A5A"/></marker></defs>';
        const bg = `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#FFFFFF"/>`;
        const arrows = doc.arrows.map(a => arrowMarkup(a, 'Arial, Helvetica, sans-serif', false)).join('');
        const shapes = doc.shapes.map(s => shapeMarkup(s, 'Arial, Helvetica, sans-serif')).join('');
        return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">${defs}${bg}${arrows}${shapes}</svg>`, w: vw, h: vh };
    }

    $('#pm-exp-json').onclick = () => {
        const json = JSON.stringify({ version: 1, name: doc.name, shapes: doc.shapes, arrows: doc.arrows }, null, 2);
        downloadBlob(new Blob([json], { type: 'application/json' }), cleanFile(doc.name) + '.json');
    };
    $('#pm-exp-svg').onclick = () => {
        const { svg } = buildExportSvg();
        downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), cleanFile(doc.name) + '.svg');
    };
    $('#pm-exp-png').onclick = () => {
        const { svg, w, h } = buildExportSvg();
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
        const img = new Image();
        img.onload = () => {
            const scale = 2, c = document.createElement('canvas');
            c.width = Math.round(w * scale); c.height = Math.round(h * scale);
            const ctx = c.getContext('2d');
            ctx.scale(scale, scale); ctx.drawImage(img, 0, 0, w, h);
            URL.revokeObjectURL(url);
            c.toBlob(b => b && downloadBlob(b, cleanFile(doc.name) + '.png'), 'image/png');
        };
        img.onerror = () => { URL.revokeObjectURL(url); toast('PNG export failed.', true); };
        img.src = url;
    };

    $('#pm-import').onclick = () => el.fileIn.click();
    el.fileIn.onchange = async () => {
        const f = el.fileIn.files?.[0];
        el.fileIn.value = '';
        if (!f) return;
        try {
            const data = JSON.parse(await f.text());
            if (!Array.isArray(data.shapes) || !Array.isArray(data.arrows)) throw new Error('Invalid process JSON.');
            pushUndo();
            doc = { version: 1, name: data.name || f.name.replace(/\.json$/i, ''), savedName: '', shapes: data.shapes, arrows: data.arrows };
            selected = null;
            await saveNow(false);
            fitView();
            toast('Process imported.');
        } catch (e) { toast(e.message || 'Could not import JSON.', true); }
    };

    // Keyboard shortcuts
    const onKey = e => {
        if (!root.isConnected) return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(true); }
        else if (e.key === 'Delete' || e.key === 'Backspace') { if (selected) { e.preventDefault(); deleteSelected(); } }
        else if (e.key === 'Enter' && selected) { e.preventDefault(); editText(selected.type, selected.id); }
        else if (e.key === 'Escape') { connectMode = false; connectFrom = null; selected = null; draw(); }
    };
    document.addEventListener('keydown', onKey);

    const prevFlush = flushWork;
    flushWork = async () => {
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        await prevFlush?.();
    };

    draw();
    refreshFileList(false);
}