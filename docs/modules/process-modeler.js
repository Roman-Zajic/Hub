export const meta = { title: 'Process Modeler' };

/* Process Modeler — minimalistic business process creator.
   Persists WIP in App.Store (survives refresh) and syncs .json files to <working directory>/Process Modeler/. */

const FOLDER = 'Process Modeler';
const STATE_KEY = 'pm_active_doc';
const SNAP = 10;   // 20px dot grid + 10px midpoint between dots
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
    { type: 'pill',    label: 'Start/End', w: 120, h: 40, icon: '<rect x="2" y="5" width="16" height="10" rx="5"/>' },
    { type: 'rect',    label: 'Process',   w: 120, h: 60, icon: '<rect x="2" y="4" width="16" height="12" rx="2"/>' },
    { type: 'diamond', label: 'Decision',  w: 120, h: 80, icon: '<polygon points="10,2 18,10 10,18 2,10"/>' },
    { type: 'circle',  label: 'Event',     w: 60,  h: 60, icon: '<circle cx="10" cy="10" r="7"/>' },
    { type: 'para',    label: 'Data',      w: 120, h: 60, icon: '<polygon points="5,4 18,4 15,16 2,16"/>' }
];

const SIDES = ['T', 'R', 'B', 'L'];
const SIDE_VEC = { T: [0, -1], R: [1, 0], B: [0, 1], L: [-1, 0] };

const DEFAULT_DOC = () => ({
    version: 1,
    name: 'Business Process',
    savedName: '',
    shapes: [
        { id: 's1', type: 'pill',    x: 120, y: 180, w: 120, h: 40, color: 'dark',  label: 'Start',          textDir: 'h', z: 1 },
        { id: 's2', type: 'rect',    x: 320, y: 180, w: 120, h: 60, color: 'teal',  label: 'Review Request', textDir: 'h', z: 2 },
        { id: 's3', type: 'diamond', x: 520, y: 180, w: 120, h: 80, color: 'amber', label: 'Approved?',      textDir: 'h', z: 3 },
        { id: 's4', type: 'pill',    x: 720, y: 180, w: 120, h: 40, color: 'mint',  label: 'Complete',       textDir: 'h', z: 4 }
    ],
    arrows: [
        { id: 'a1', from: 's1', to: 's2', fromSide: 'R', toSide: 'L', style: 'solid', label: '',    points: [], textDir: 'h', z: 5 },
        { id: 'a2', from: 's2', to: 's3', fromSide: 'R', toSide: 'L', style: 'solid', label: '',    points: [], textDir: 'h', z: 6 },
        { id: 'a3', from: 's3', to: 's4', fromSide: 'R', toSide: 'L', style: 'solid', label: 'Yes', points: [], textDir: 'h', z: 7 }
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
    const snap20 = v => Math.round(v / 20) * 20;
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
                <div class="toolbar-group">
                    <span class="toolbar-label">Color</span>
                    ${PALETTE.map(c => `<button type="button" class="pm-swatch" data-color="${c.id}" title="${c.label}" style="background:${c.fill};border-color:${c.stroke}"></button>`).join('')}
                </div>
                <div class="toolbar-sep"></div>
                <div class="toolbar-group">
                    <button class="btn btn-outline btn-sm" id="pm-edit-text" title="Edit text on selected shape or arrow (or double-click / Enter)" disabled>Text</button>
                    <div class="seg" role="group" aria-label="Text orientation" title="Text orientation">
                        <button type="button" data-tdir="h" class="on">H</button><button type="button" data-tdir="v">V</button>
                    </div>
                    <button class="btn btn-outline btn-sm" id="pm-front" title="Bring to front" disabled>Front</button>
                    <button class="btn btn-outline btn-sm" id="pm-back" title="Send to back" disabled>Back</button>
                </div>
                <div class="toolbar-sep"></div>
                <div class="toolbar-group">
                    <button class="btn btn-outline btn-sm" id="pm-undo" title="Undo (Ctrl+Z)" disabled>Undo</button>
                    <button class="btn btn-outline btn-sm" id="pm-redo" title="Redo (Ctrl+Y)" disabled>Redo</button>
                    <button class="btn btn-outline btn-sm" id="pm-fit" title="Fit diagram to view">Fit</button>
                    <button type="button" class="btn-icon danger" id="pm-del" title="Delete selected (Del)" disabled>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                    </button>
                </div>
            </div>

            <div class="pm-canvas-wrap" id="pm-wrap">
                <svg class="pm-svg" id="pm-svg">
                    <defs>
                        <pattern id="pm-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                            <circle cx="0" cy="0" r="1.4" fill="#8ECAC7"/>
                            <circle cx="20" cy="0" r="1.4" fill="#8ECAC7"/>
                            <circle cx="0" cy="20" r="1.4" fill="#8ECAC7"/>
                            <circle cx="20" cy="20" r="1.4" fill="#8ECAC7"/>
                        </pattern>
                        <marker id="pm-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#005A5A"/>
                        </marker>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#pm-grid)" style="pointer-events:none"/>
                    <g id="pm-viewport">
                        <g id="pm-items"></g>
                        <g id="pm-overlay"></g>
                    </g>
                </svg>
            </div>
        </div>
    `;

    const $ = s => root.querySelector(s);
    const el = {
        wrap: $('#pm-wrap'), svg: $('#pm-svg'), gridPat: $('#pm-grid'), vp: $('#pm-viewport'),
        itemsG: $('#pm-items'), overlayG: $('#pm-overlay'),
        titleView: $('#pm-title-view'), titleIn: $('#pm-title-input'), files: $('#pm-files'),
        allow: $('#pm-allow'), status: $('#pm-status'), connect: $('#pm-connect'),
        editTextBtn: $('#pm-edit-text'), front: $('#pm-front'), back: $('#pm-back'),
        undo: $('#pm-undo'), redo: $('#pm-redo'), del: $('#pm-del'), fileIn: $('#pm-file-in')
    };

    // ── State ────────────────────────────────────────────────────────────
    let doc = (await App.Store.get(STATE_KEY)) || DEFAULT_DOC();
    function normalizeDoc(d) {
        d.shapes = (d.shapes || []).map((s, i) => ({
            ...s,
            x: snap(s.x), y: snap(s.y),
            w: Math.max(40, snap20(s.w)), h: Math.max(40, snap20(s.h)),
            textDir: s.textDir || 'h', z: s.z ?? i + 1
        }));
        const base = d.shapes.length + 1;
        d.arrows = (d.arrows || []).map((a, i) => ({
            ...a,
            points: (a.points || []).map(p => ({ x: snap(p.x), y: snap(p.y) })),
            textDir: a.textDir || 'h', z: a.z ?? base + i
        }));
        return d;
    }
    doc = normalizeDoc(doc);

    let selected = null;       // { type: 'shape'|'arrow', id }
    let hoveredId = null;
    let activeColor = 'teal';
    let arrowStyle = 'solid';
    let connectMode = false;
    let connectFrom = null;
    let drag = null;
    let pan = { x: 0, y: 0, zoom: 1 };
    let lastTap = { kind: '', id: '', t: 0 };
    const undoStack = [], redoStack = [];

    const snapState = () => JSON.stringify({ shapes: doc.shapes, arrows: doc.arrows });
    function syncHistoryBtns() {
        el.undo.disabled = !undoStack.length;
        el.redo.disabled = !redoStack.length;
    }
    function pushUndo() {
        undoStack.push(snapState());
        if (undoStack.length > 25) undoStack.shift();
        redoStack.length = 0;
        syncHistoryBtns();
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

    // ── Geometry & orthogonal routing ────────────────────────────────────
    const shapeById = id => doc.shapes.find(s => s.id === id);
    const arrowById = id => doc.arrows.find(a => a.id === id);
    const selectedItem = () => !selected ? null : (selected.type === 'shape' ? shapeById(selected.id) : arrowById(selected.id));

    function edgePoint(s, tx, ty) {
        const dx = tx - s.x, dy = ty - s.y;
        if (!dx && !dy) return { x: s.x, y: s.y };
        const hw = s.w / 2, hh = s.h / 2;
        if (s.type === 'circle') {
            const k = 1 / Math.hypot(dx / hw, dy / hh);
            return { x: snap(s.x + dx * k), y: snap(s.y + dy * k) };
        }
        if (s.type === 'diamond') {
            const k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
            return { x: snap(s.x + dx * k), y: snap(s.y + dy * k) };
        }
        if (s.type === 'para') {
            const sk = Math.min(20, snap(s.w * 0.18));
            const pts = [[-hw + sk, -hh], [hw, -hh], [hw - sk, hh], [-hw, hh]];
            let best = Infinity;
            for (let i = 0; i < 4; i++) {
                const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % 4];
                const sx = bx - ax, sy = by - ay, den = dx * sy - dy * sx;
                if (Math.abs(den) < 1e-6) continue;
                const t = (ax * sy - ay * sx) / den, u = (ax * dy - ay * dx) / den;
                if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
            }
            return Number.isFinite(best) ? { x: snap(s.x + dx * best), y: snap(s.y + dy * best) } : { x: s.x, y: s.y };
        }
        const k = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
        return { x: snap(s.x + dx * k), y: snap(s.y + dy * k) };
    }

    function anchorSide(s, tx, ty) {
        const dx = tx - s.x, dy = ty - s.y;
        if (Math.abs(dx) / Math.max(1, s.w) >= Math.abs(dy) / Math.max(1, s.h)) return dx >= 0 ? 'R' : 'L';
        return dy >= 0 ? 'B' : 'T';
    }

    function cardinalAnchor(s, side) {
        const hw = s.w / 2, hh = s.h / 2;
        if (side === 'R') return edgePoint(s, s.x + hw + 100, s.y);
        if (side === 'L') return edgePoint(s, s.x - hw - 100, s.y);
        if (side === 'B') return edgePoint(s, s.x, s.y + hh + 100);
        return edgePoint(s, s.x, s.y - hh - 100);
    }

    function nearestPort(s, pt) {
        let best = 'T', bestD = Infinity;
        for (const side of SIDES) {
            const p = cardinalAnchor(s, side);
            const d = Math.hypot(pt.x - p.x, pt.y - p.y);
            if (d < bestD) { bestD = d; best = side; }
        }
        return best;
    }

    // Orthogonal routing between two shapes, or from a shape port to a free cursor point during drag
    function buildOrthoPoints(s1, side1, p1, s2, side2, p2, userPts, hasOpp) {
        if (hasOpp && !userPts.length) {
            if (side1 === 'L' || side1 === 'R') { const off = side1 === 'R' ? -10 : 10; p1 = { x: p1.x, y: p1.y + off }; p2 = { x: p2.x, y: p2.y + off }; }
            else { const off = side1 === 'B' ? 10 : -10; p1 = { x: p1.x + off, y: p1.y }; p2 = { x: p2.x + off, y: p2.y }; }
        }

        const raw = [{ x: p1.x, y: p1.y, userIdx: -1, insertAt: 0 }];
        const pushElbow = (ax, ay, bx, by, hFirst, insertAt) => {
            if (ax === bx || ay === by) return;
            raw.push(hFirst ? { x: bx, y: ay, userIdx: -1, insertAt } : { x: ax, y: by, userIdx: -1, insertAt });
        };

        if (!userPts.length) {
            const [ex1, ey1] = SIDE_VEC[side1], [ex2, ey2] = SIDE_VEC[side2];
            const horiz1 = ex1 !== 0, horiz2 = ex2 !== 0;
            const GAP = 20;
            const e1 = { x: p1.x + ex1 * GAP, y: p1.y + ey1 * GAP };
            const e2 = { x: p2.x + ex2 * GAP, y: p2.y + ey2 * GAP };

            if (side1 === side2) {
                if (horiz1) {
                    const xOut = ex1 > 0 ? Math.max(e1.x, e2.x) : Math.min(e1.x, e2.x);
                    raw.push({ x: xOut, y: p1.y, userIdx: -1, insertAt: 0 }, { x: xOut, y: p2.y, userIdx: -1, insertAt: 0 });
                } else {
                    const yOut = ey1 > 0 ? Math.max(e1.y, e2.y) : Math.min(e1.y, e2.y);
                    raw.push({ x: p1.x, y: yOut, userIdx: -1, insertAt: 0 }, { x: p2.x, y: yOut, userIdx: -1, insertAt: 0 });
                }
            } else if (horiz1 && horiz2) {
                if ((p2.x - p1.x) * ex1 >= 20) {
                    if (p1.y !== p2.y) {
                        const mx = snap((p1.x + p2.x) / 2);
                        raw.push({ x: mx, y: p1.y, userIdx: -1, insertAt: 0 }, { x: mx, y: p2.y, userIdx: -1, insertAt: 0 });
                    }
                } else {
                    const my = s2 ? (Math.abs(s2.y - s1.y) >= (s1.h + s2.h) / 2 + 20 ? snap((s1.y + s2.y) / 2) : Math.min(s1.y - s1.h / 2, s2.y - s2.h / 2) - 20)
                                  : snap((p1.y + p2.y) / 2);
                    raw.push({ x: e1.x, y: p1.y, userIdx: -1, insertAt: 0 }, { x: e1.x, y: my, userIdx: -1, insertAt: 0 }, { x: e2.x, y: my, userIdx: -1, insertAt: 0 }, { x: e2.x, y: p2.y, userIdx: -1, insertAt: 0 });
                }
            } else if (!horiz1 && !horiz2) {
                if ((p2.y - p1.y) * ey1 >= 20) {
                    if (p1.x !== p2.x) {
                        const my = snap((p1.y + p2.y) / 2);
                        raw.push({ x: p1.x, y: my, userIdx: -1, insertAt: 0 }, { x: p2.x, y: my, userIdx: -1, insertAt: 0 });
                    }
                } else {
                    const mx = s2 ? (Math.abs(s2.x - s1.x) >= (s1.w + s2.w) / 2 + 20 ? snap((s1.x + s2.x) / 2) : Math.min(s1.x - s1.w / 2, s2.x - s2.w / 2) - 20)
                                  : snap((p1.x + p2.x) / 2);
                    raw.push({ x: p1.x, y: e1.y, userIdx: -1, insertAt: 0 }, { x: mx, y: e1.y, userIdx: -1, insertAt: 0 }, { x: mx, y: e2.y, userIdx: -1, insertAt: 0 }, { x: p2.x, y: e2.y, userIdx: -1, insertAt: 0 });
                }
            } else if (horiz1 && !horiz2) {
                if ((p2.x - p1.x) * ex1 >= 0 && (p1.y - p2.y) * ey2 >= 0) {
                    pushElbow(p1.x, p1.y, p2.x, p2.y, true, 0);
                } else {
                    raw.push({ x: e1.x, y: p1.y, userIdx: -1, insertAt: 0 }, { x: e1.x, y: e2.y, userIdx: -1, insertAt: 0 }, { x: p2.x, y: e2.y, userIdx: -1, insertAt: 0 });
                }
            } else {
                if ((p2.y - p1.y) * ey1 >= 0 && (p1.x - p2.x) * ex2 >= 0) {
                    pushElbow(p1.x, p1.y, p2.x, p2.y, false, 0);
                } else {
                    raw.push({ x: p1.x, y: e1.y, userIdx: -1, insertAt: 0 }, { x: e2.x, y: e1.y, userIdx: -1, insertAt: 0 }, { x: e2.x, y: p2.y, userIdx: -1, insertAt: 0 });
                }
            }
        } else {
            let prev = raw[0];
            userPts.forEach((pt, idx) => {
                const hFirst = idx === 0 ? (side1 === 'L' || side1 === 'R') : Math.abs(pt.x - prev.x) >= Math.abs(pt.y - prev.y);
                pushElbow(prev.x, prev.y, pt.x, pt.y, hFirst, idx);
                raw.push(pt);
                prev = pt;
            });
            const horizEnd = side2 === 'L' || side2 === 'R';
            pushElbow(prev.x, prev.y, p2.x, p2.y, !horizEnd, userPts.length);
        }
        raw.push({ x: p2.x, y: p2.y, userIdx: -1, insertAt: userPts.length });

        const pts = [];
        for (const p of raw) {
            const last = pts.at(-1);
            if (!last || last.x !== p.x || last.y !== p.y) pts.push(p);
            else if (p.userIdx >= 0) last.userIdx = p.userIdx;
        }

        let total = 0;
        const segLens = [];
        for (let i = 0; i < pts.length - 1; i++) {
            const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
            segLens.push(l); total += l;
        }
        let mx = pts[0].x, my = pts[0].y, half = total / 2;
        for (let i = 0; i < segLens.length; i++) {
            if (half <= segLens[i] || i === segLens.length - 1) {
                const t = segLens[i] ? half / segLens[i] : 0;
                mx = pts[i].x + (pts[i + 1].x - pts[i].x) * t;
                my = pts[i].y + (pts[i + 1].y - pts[i].y) * t;
                break;
            }
            half -= segLens[i];
        }
        return { pts, mx, my };
    }

    function arrowRoute(a) {
        const s1 = shapeById(a.from), s2 = shapeById(a.to);
        if (!s1 || !s2) return null;
        const userPts = (a.points || []).map((p, i) => ({ x: snap(p.x), y: snap(p.y), userIdx: i, insertAt: i }));
        const hasOpp = doc.arrows.some(o => o.id !== a.id && o.from === a.to && o.to === a.from);

        const firstTarget = userPts[0] || s2;
        const lastSource = userPts.at(-1) || s1;
        const side1 = a.fromSide || anchorSide(s1, firstTarget.x, firstTarget.y);
        const side2 = a.toSide || anchorSide(s2, lastSource.x, lastSource.y);
        const p1 = cardinalAnchor(s1, side1);
        const p2 = cardinalAnchor(s2, side2);
        return buildOrthoPoints(s1, side1, p1, s2, side2, p2, userPts, hasOpp);
    }

    function wrapLines(text, maxW, fs = 13) {
        const maxChars = Math.max(4, Math.floor(maxW / (fs * 0.56)));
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
            const sk = Math.min(20, snap(s.w * 0.18));
            geom = `<polygon points="${s.x - hw + sk},${s.y - hh} ${s.x + hw},${s.y - hh} ${s.x + hw - sk},${s.y + hh} ${s.x - hw},${s.y + hh}" ${attrs}/>`;
        } else geom = `<rect x="${s.x - hw}" y="${s.y - hh}" width="${s.w}" height="${s.h}" rx="6" ${attrs}/>`;

        const vert = s.textDir === 'v';
        const avail = (vert ? s.h : s.w) * (s.type === 'diamond' ? 0.62 : 0.82);
        const lines = s.label ? wrapLines(s.label, avail) : [];
        const lh = 16, y0 = s.y - ((lines.length - 1) * lh) / 2 + 4;
        const rot = vert ? ` transform="rotate(-90 ${s.x} ${s.y})"` : '';
        const textSvg = lines.length
            ? `<text x="${s.x}" y="${y0}" text-anchor="middle" fill="${c.text}" font-family="${esc(font)}" font-size="13" font-weight="600"${rot} style="pointer-events:none">${lines.map((l, i) => `<tspan x="${s.x}" dy="${i ? lh : 0}">${esc(l)}</tspan>`).join('')}</text>`
            : '';
        return geom + textSvg;
    }

    function arrowStyleSvg(pts, style, sel, label, textDir, font, mx, my) {
        const pointsAttr = pts.map(p => `${p.x},${p.y}`).join(' ');
        const dash = style === 'dashed' ? 'stroke-dasharray="7,5"' : style === 'dotted' ? 'stroke-dasharray="2,5" stroke-linecap="round"' : '';
        const stroke = sel ? '#E1A01E' : '#005A5A';
        const hit = `<polyline points="${pointsAttr}" fill="none" stroke="transparent" stroke-width="14" stroke-linejoin="round"/>`;
        const line = `<polyline points="${pointsAttr}" fill="none" stroke="${stroke}" stroke-width="${sel ? 2.5 : 2}" stroke-linejoin="round" ${dash} marker-end="url(#pm-ah)"/>`;
        let lbl = '';
        if (label) {
            const w = Math.max(28, label.length * 7.5 + 14);
            const rot = textDir === 'v' ? ` transform="rotate(-90 ${mx} ${my})"` : '';
            lbl = `<g${rot}>` +
                  `<rect x="${mx - w / 2}" y="${my - 10}" width="${w}" height="20" rx="10" fill="#FFFFFF" stroke="${sel ? '#E1A01E' : '#D0ECEB'}" stroke-width="1.2"/>` +
                  `<text x="${mx}" y="${my + 4}" text-anchor="middle" fill="#012D2C" font-family="${esc(font)}" font-size="11" font-weight="600" style="pointer-events:none">${esc(label)}</text>` +
                  `</g>`;
        }
        return hit + line + lbl;
    }

    function arrowMarkup(a, font, sel) {
        const route = arrowRoute(a);
        if (!route) return '';
        return arrowStyleSvg(route.pts, a.style, sel, a.label, a.textDir, font, route.mx, route.my);
    }

    // ── Canvas rendering ─────────────────────────────────────────────────
    function orderedItems() {
        const all = [
            ...doc.shapes.map(s => ({ kind: 'shape', item: s, z: s.z ?? 0 })),
            ...doc.arrows.map(a => ({ kind: 'arrow', item: a, z: a.z ?? 0 }))
        ];
        all.sort((a, b) => a.z - b.z);
        return all;
    }

    function draw() {
        el.vp.setAttribute('transform', `translate(${pan.x},${pan.y}) scale(${pan.zoom})`);
        el.gridPat.setAttribute('patternTransform', `translate(${pan.x} ${pan.y}) scale(${pan.zoom})`);

        el.itemsG.innerHTML = orderedItems().map(({ kind, item }) => {
            if (kind === 'arrow') return `<g class="pm-arrow" data-arrow="${item.id}">${arrowMarkup(item, FONT, selected?.type === 'arrow' && selected.id === item.id)}</g>`;
            return `<g class="pm-shape" data-shape="${item.id}">${shapeMarkup(item, FONT)}</g>`;
        }).join('');

        let ov = '';
        const selShape = selected?.type === 'shape' ? shapeById(selected.id) : null;
        if (selShape && drag?.mode !== 'connect') {
            const x = selShape.x - selShape.w / 2 - 4, y = selShape.y - selShape.h / 2 - 4;
            const w = selShape.w + 8, h = selShape.h + 8;
            ov += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="none" stroke="#008282" stroke-width="1.5" stroke-dasharray="4,3" style="pointer-events:none"/>`;
            [
                ['tl', x,     y,     'nwse-resize'],
                ['tr', x + w, y,     'nesw-resize'],
                ['bl', x,     y + h, 'nesw-resize'],
                ['br', x + w, y + h, 'nwse-resize']
            ].forEach(([c, hx, hy, cur]) => {
                ov += `<rect data-resize="${c}" x="${hx - 5}" y="${hy - 5}" width="10" height="10" rx="2" fill="#008282" stroke="#FFFFFF" stroke-width="1.5" style="cursor:${cur}"/>`;
            });
        }
        const selArrow = selected?.type === 'arrow' ? arrowById(selected.id) : null;
        if (selArrow) {
            const route = arrowRoute(selArrow);
            if (route) {
                const { pts } = route;
                for (let i = 0; i < pts.length - 1; i++) {
                    const a = pts[i], b = pts[i + 1];
                    if (Math.hypot(b.x - a.x, b.y - a.y) < 22) continue;
                    const hx = (a.x + b.x) / 2, hy = (a.y + b.y) / 2;
                    ov += `<circle class="pm-seg" data-seg="${i}" cx="${hx}" cy="${hy}" r="4.5" fill="#FFFFFF" stroke="#E1A01E" stroke-width="1.8" title="Drag segment or click to add bend point"/>`;
                }
                (selArrow.points || []).forEach((p, idx) => {
                    ov += `<circle class="pm-pt" data-pt="${idx}" cx="${p.x}" cy="${p.y}" r="5.5" fill="#008282" stroke="#FFFFFF" stroke-width="1.8" title="Drag to move · Double-click or right-click to remove"/>`;
                });
            }
        }

        // Live preview arrow while dragging from a port
        if (drag?.mode === 'connect') {
            const s1 = shapeById(drag.from);
            const s2 = drag.targetId ? shapeById(drag.targetId) : null;
            if (s1) {
                const p1 = cardinalAnchor(s1, drag.fromSide);
                let route;
                if (s2 && drag.toSide) {
                    const p2 = cardinalAnchor(s2, drag.toSide);
                    const hasOpp = doc.arrows.some(o => o.from === s2.id && o.to === s1.id);
                    route = buildOrthoPoints(s1, drag.fromSide, p1, s2, drag.toSide, p2, [], hasOpp);
                } else {
                    const [ex1] = SIDE_VEC[drag.fromSide];
                    const side2 = ex1 !== 0
                        ? (Math.abs(drag.x2 - p1.x) >= 20 ? (drag.x2 >= p1.x ? 'L' : 'R') : (drag.y2 >= p1.y ? 'T' : 'B'))
                        : (Math.abs(drag.y2 - p1.y) >= 20 ? (drag.y2 >= p1.y ? 'T' : 'B') : (drag.x2 >= p1.x ? 'L' : 'R'));
                    route = buildOrthoPoints(s1, drag.fromSide, p1, null, side2, { x: drag.x2, y: drag.y2 }, [], false);
                }
                ov += `<g style="pointer-events:none;opacity:0.88">${arrowStyleSvg(route.pts, arrowStyle, false, '', 'h', FONT, route.mx, route.my)}</g>`;
            }
        }

        // Connection ports: show on selected/hovered shape, and on both source & destination shapes while connecting
        const portTargets = new Map();
        const addPortShape = (s, activeSide) => { if (s) portTargets.set(s.id, { s, activeSide }); };
        if (drag?.mode === 'connect') {
            addPortShape(shapeById(drag.from), drag.fromSide);
            if (drag.targetId) addPortShape(shapeById(drag.targetId), drag.toSide);
        } else {
            addPortShape(selShape, null);
            if (hoveredId) addPortShape(shapeById(hoveredId), null);
            if (connectFrom) addPortShape(shapeById(connectFrom), null);
        }
        portTargets.forEach(({ s, activeSide }) => {
            SIDES.forEach(side => {
                const p = cardinalAnchor(s, side);
                const act = side === activeSide;
                ov += `<circle class="pm-port" data-port="${s.id}" data-side="${side}" cx="${p.x}" cy="${p.y}" r="${act ? 6.5 : 5}" fill="${act ? '#E1A01E' : '#FFFFFF'}" stroke="${act ? '#012D2C' : '#008282'}" stroke-width="2"${drag?.mode === 'connect' ? ' style="pointer-events:none"' : ''}/>`;
            });
        });

        el.overlayG.innerHTML = ov;
        syncToolbar();
    }

    function syncToolbar() {
        const title = (doc.name || '').trim();
        el.titleView.textContent = title || 'Untitled Process';
        el.titleView.classList.toggle('placeholder', !title);
        const item = selectedItem();
        el.del.disabled = !item;
        el.editTextBtn.disabled = !item;
        el.front.disabled = !item;
        el.back.disabled = !item;
        el.connect.classList.toggle('btn-primary', connectMode);
        el.connect.classList.toggle('btn-outline', !connectMode);

        const selShape = selected?.type === 'shape' ? item : null;
        const selArrow = selected?.type === 'arrow' ? item : null;
        const curCol = selShape ? selShape.color : activeColor;
        const curStyle = selArrow ? selArrow.style : arrowStyle;
        const curDir = item?.textDir || 'h';
        root.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('on', b.dataset.color === curCol));
        root.querySelectorAll('[data-astyle]').forEach(b => b.classList.toggle('on', b.dataset.astyle === curStyle));
        root.querySelectorAll('[data-tdir]').forEach(b => b.classList.toggle('on', b.dataset.tdir === curDir));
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
            x = s.x; y = s.y; w = Math.max(120, s.w * pan.zoom); h = Math.max(38, s.h * 0.65 * pan.zoom);
            val = s.label || '';
            commit = v => { if (v !== s.label) { pushUndo(); s.label = v; scheduleSave(); } };
        } else {
            const a = arrowById(id); if (!a) return;
            const route = arrowRoute(a); if (!route) return;
            x = route.mx; y = route.my; w = 140; h = 28;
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
    function addArrow(fromId, toId, fromSide = '', toSide = '') {
        if (!fromId || !toId || fromId === toId) return;
        if (doc.arrows.some(a => a.from === fromId && a.to === toId && (a.fromSide || '') === fromSide && (a.toSide || '') === toSide)) {
            return toast('Those connecting points are already linked.', true);
        }
        pushUndo();
        const maxZ = Math.max(0, ...orderedItems().map(x => x.z));
        const a = { id: uid('a'), from: fromId, to: toId, fromSide, toSide, style: arrowStyle, label: '', points: [], textDir: 'h', z: maxZ + 1 };
        doc.arrows.push(a);
        selected = { type: 'arrow', id: a.id };
        scheduleSave(); draw();
    }

    el.svg.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        try { el.svg.setPointerCapture(e.pointerId); } catch {}
        const pt = toWorld(e);
        const ptEl = e.target.closest('[data-pt]');
        const segEl = e.target.closest('[data-seg]');
        const portEl = e.target.closest('[data-port]');
        const resEl = e.target.closest('[data-resize]');
        const shEl = e.target.closest('[data-shape]');
        const arEl = e.target.closest('[data-arrow]');

        if (ptEl && selected?.type === 'arrow') {
            const idx = parseInt(ptEl.dataset.pt, 10);
            const now = Date.now();
            if (lastTap.kind === 'pt' && lastTap.id === `${selected.id}:${idx}` && now - lastTap.t < 350) {
                lastTap = { kind: '', id: '', t: 0 };
                const a = arrowById(selected.id);
                if (a) { pushUndo(); a.points.splice(idx, 1); scheduleSave(); draw(); }
                return;
            }
            lastTap = { kind: 'pt', id: `${selected.id}:${idx}`, t: now };
            drag = { mode: 'arrowPt', id: selected.id, idx, moved: false };
            return;
        }
        if (segEl && selected?.type === 'arrow') {
            const segIdx = parseInt(segEl.dataset.seg, 10);
            const a = arrowById(selected.id);
            const route = a && arrowRoute(a);
            if (!route) return;
            const pA = route.pts[segIdx], pB = route.pts[segIdx + 1];
            drag = { mode: 'arrowSeg', id: selected.id, segIdx, horiz: pA.y === pB.y, pA, pB, startX: pt.x, startY: pt.y, moved: false };
            return;
        }
        if (portEl) {
            const s = shapeById(portEl.dataset.port);
            if (!s) return;
            const fromSide = portEl.dataset.side || anchorSide(s, pt.x, pt.y);
            const p1 = cardinalAnchor(s, fromSide);
            drag = { mode: 'connect', from: s.id, fromSide, x1: p1.x, y1: p1.y, x2: p1.x, y2: p1.y, targetId: null, toSide: null };
            draw(); return;
        }
        if (resEl && selected?.type === 'shape') {
            const s = shapeById(selected.id);
            if (!s) return;
            const corner = resEl.dataset.resize;
            const origLeft = s.x - s.w / 2, origRight = s.x + s.w / 2;
            const origTop = s.y - s.h / 2, origBottom = s.y + s.h / 2;
            drag = {
                mode: 'resize', id: s.id, corner, moved: false,
                fixedX: (corner === 'tl' || corner === 'bl') ? origRight : origLeft,
                fixedY: (corner === 'tl' || corner === 'tr') ? origBottom : origTop
            };
            return;
        }
        if (shEl) {
            const id = shEl.dataset.shape;
            if (connectMode) {
                if (!connectFrom) { connectFrom = id; selected = { type: 'shape', id }; draw(); }
                else if (connectFrom !== id) { addArrow(connectFrom, id); connectFrom = null; connectMode = false; draw(); }
                return;
            }
            const now = Date.now();
            if (lastTap.kind === 'shape' && lastTap.id === id && now - lastTap.t < 350) {
                lastTap = { kind: '', id: '', t: 0 };
                selected = { type: 'shape', id };
                draw(); editText('shape', id);
                return;
            }
            lastTap = { kind: 'shape', id, t: now };
            const s = shapeById(id);
            const changed = selected?.type !== 'shape' || selected.id !== id;
            selected = { type: 'shape', id };
            drag = { mode: 'move', id, startX: pt.x, startY: pt.y, origX: s.x, origY: s.y, moved: false };
            if (changed) draw();
            return;
        }
        if (arEl) {
            const id = arEl.dataset.arrow;
            const now = Date.now();
            if (lastTap.kind === 'arrow' && lastTap.id === id && now - lastTap.t < 350) {
                lastTap = { kind: '', id: '', t: 0 };
                selected = { type: 'arrow', id };
                draw(); editText('arrow', id);
                return;
            }
            lastTap = { kind: 'arrow', id, t: now };
            const changed = selected?.type !== 'arrow' || selected.id !== id;
            selected = { type: 'arrow', id };
            if (changed) draw();
            return;
        }
        selected = null; connectFrom = null;
        drag = { mode: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
        draw();
    });

    el.svg.addEventListener('contextmenu', e => {
        const ptEl = e.target.closest('[data-pt]');
        if (ptEl && selected?.type === 'arrow') {
            e.preventDefault();
            const idx = parseInt(ptEl.dataset.pt, 10);
            const a = arrowById(selected.id);
            if (a) { pushUndo(); a.points.splice(idx, 1); scheduleSave(); draw(); }
        }
    });

    function findTargetShape(pt, excludeId) {
        let best = null, bestD = Infinity;
        for (const s of doc.shapes) {
            if (s.id === excludeId) continue;
            if (Math.abs(pt.x - s.x) <= s.w / 2 + 16 && Math.abs(pt.y - s.y) <= s.h / 2 + 16) {
                const d = Math.hypot(pt.x - s.x, pt.y - s.y);
                if (d < bestD) { bestD = d; best = s; }
            }
        }
        return best;
    }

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
            const nx = snap(drag.origX + pt.x - drag.startX);
            const ny = snap(drag.origY + pt.y - drag.startY);
            if (nx !== s.x || ny !== s.y) {
                if (!drag.moved) { pushUndo(); drag.moved = true; }
                s.x = nx; s.y = ny;
                draw();
            }
        } else if (drag.mode === 'resize') {
            const s = shapeById(drag.id);
            if (!s) return;
            const leftSide = drag.corner === 'tl' || drag.corner === 'bl';
            const topSide = drag.corner === 'tl' || drag.corner === 'tr';
            const rawW = leftSide ? (drag.fixedX - pt.x) : (pt.x - drag.fixedX);
            const rawH = topSide ? (drag.fixedY - pt.y) : (pt.y - drag.fixedY);
            const nw = Math.max(40, snap20(rawW));
            const nh = Math.max(40, snap20(rawH));
            if (nw !== s.w || nh !== s.h) {
                if (!drag.moved) { pushUndo(); drag.moved = true; }
                s.w = nw; s.h = nh;
                s.x = leftSide ? drag.fixedX - nw / 2 : drag.fixedX + nw / 2;
                s.y = topSide ? drag.fixedY - nh / 2 : drag.fixedY + nh / 2;
                draw();
            }
        } else if (drag.mode === 'connect') {
            const target = findTargetShape(pt, drag.from);
            if (target) {
                drag.targetId = target.id;
                drag.toSide = nearestPort(target, pt);
                const tp = cardinalAnchor(target, drag.toSide);
                drag.x2 = tp.x; drag.y2 = tp.y;
            } else {
                drag.targetId = null; drag.toSide = null;
                drag.x2 = snap(pt.x); drag.y2 = snap(pt.y);
            }
            draw();
        } else if (drag.mode === 'arrowPt') {
            const a = arrowById(drag.id);
            if (!a || !a.points[drag.idx]) return;
            const nx = snap(pt.x), ny = snap(pt.y);
            if (nx !== a.points[drag.idx].x || ny !== a.points[drag.idx].y) {
                if (!drag.moved) { pushUndo(); drag.moved = true; }
                a.points[drag.idx].x = nx;
                a.points[drag.idx].y = ny;
                draw();
            }
        } else if (drag.mode === 'arrowSeg') {
            const a = arrowById(drag.id);
            if (!a) return;
            if (!drag.moved && (Math.abs(pt.x - drag.startX) > 4 || Math.abs(pt.y - drag.startY) > 4)) {
                pushUndo(); drag.moved = true;
                if (drag.pA.userIdx >= 0 && drag.pB.userIdx >= 0) {
                    drag.idxA = drag.pA.userIdx; drag.idxB = drag.pB.userIdx;
                } else {
                    const route = arrowRoute(a);
                    const ins = drag.pA.userIdx >= 0 ? drag.pA.userIdx + 1 : drag.pA.insertAt;
                    const p1 = { x: snap(drag.pA.x), y: snap(drag.pA.y) };
                    const p2 = { x: snap(drag.pB.x), y: snap(drag.pB.y) };
                    if (drag.pA.userIdx >= 0 && drag.pB.userIdx < 0) {
                        a.points.splice(ins, 0, p2);
                        drag.idxA = drag.pA.userIdx; drag.idxB = ins;
                    } else if (drag.pA.userIdx < 0 && drag.pB.userIdx >= 0) {
                        a.points.splice(drag.pB.userIdx, 0, p1);
                        drag.idxA = drag.pB.userIdx; drag.idxB = drag.pB.userIdx + 1;
                    } else if (route && route.pts.length > 2 && drag.segIdx > 0 && drag.segIdx < route.pts.length - 2) {
                        a.points = route.pts.slice(1, -1).map(p => ({ x: snap(p.x), y: snap(p.y) }));
                        drag.idxA = drag.segIdx - 1; drag.idxB = drag.segIdx;
                    } else {
                        a.points.splice(ins, 0, p1, p2);
                        drag.idxA = ins; drag.idxB = ins + 1;
                    }
                }
            }
            if (drag.moved && a.points[drag.idxA] && a.points[drag.idxB]) {
                if (drag.horiz) {
                    const ny = snap(pt.y);
                    a.points[drag.idxA].y = ny; a.points[drag.idxB].y = ny;
                } else {
                    const nx = snap(pt.x);
                    a.points[drag.idxA].x = nx; a.points[drag.idxB].x = nx;
                }
                draw();
            }
        }
    };

    const onUp = e => {
        try { if (e?.pointerId != null && el.svg.hasPointerCapture?.(e.pointerId)) el.svg.releasePointerCapture(e.pointerId); } catch {}
        if (!drag) return;
        const d = drag; drag = null;
        if ((d.mode === 'move' || d.mode === 'resize' || d.mode === 'arrowPt' || d.mode === 'arrowSeg') && d.moved) scheduleSave();
        else if (d.mode === 'arrowSeg' && !d.moved) {
            const a = arrowById(d.id);
            if (a) {
                pushUndo();
                a.points = a.points || [];
                const ins = d.pA.userIdx >= 0 ? d.pA.userIdx + 1 : d.pA.insertAt;
                a.points.splice(ins, 0, { x: snap((d.pA.x + d.pB.x) / 2), y: snap((d.pA.y + d.pB.y) / 2) });
                scheduleSave(); draw();
            }
        } else if (d.mode === 'connect') {
            if (d.targetId && d.toSide) addArrow(d.from, d.targetId, d.fromSide, d.toSide);
            else draw();
        }
    };

    el.svg.addEventListener('pointermove', onMove);
    el.svg.addEventListener('pointerup', onUp);
    el.svg.addEventListener('pointercancel', onUp);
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
            const cx = snap20((r.width / 2 - pan.x) / pan.zoom + (doc.shapes.length % 5 - 2) * 20);
            const cy = snap20((r.height / 2 - pan.y) / pan.zoom + (doc.shapes.length % 3 - 1) * 20);
            const maxZ = Math.max(0, ...orderedItems().map(x => x.z));
            const s = { id: uid('s'), type: spec.type, x: cx, y: cy, w: spec.w, h: spec.h, color: activeColor, label: spec.label, textDir: 'h', z: maxZ + 1 };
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
                const a = arrowById(selected.id);
                if (a && a.style !== arrowStyle) { pushUndo(); a.style = arrowStyle; scheduleSave(); }
            }
            draw(); return;
        }
        const dirBtn = e.target.closest('[data-tdir]');
        if (dirBtn) {
            const item = selectedItem();
            if (item && item.textDir !== dirBtn.dataset.tdir) {
                pushUndo(); item.textDir = dirBtn.dataset.tdir; scheduleSave(); draw();
            }
        }
    });

    el.connect.onclick = () => { connectMode = !connectMode; connectFrom = null; draw(); };
    el.editTextBtn.onclick = () => { if (selected) editText(selected.type, selected.id); };

    function reorder(dir) {
        const item = selectedItem();
        if (!item) return;
        pushUndo();
        const all = orderedItems();
        if (dir === 'front') item.z = (all.at(-1)?.z ?? 0) + 1;
        else item.z = (all[0]?.z ?? 0) - 1;
        orderedItems().forEach((entry, i) => { entry.item.z = i + 1; });
        scheduleSave(); draw();
    }
    el.front.onclick = () => reorder('front');
    el.back.onclick = () => reorder('back');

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
        redoStack.push(snapState());
        const prev = JSON.parse(undoStack.pop());
        doc.shapes = prev.shapes; doc.arrows = prev.arrows;
        selected = null;
        syncHistoryBtns();
        scheduleSave(); draw();
    }
    function doRedo() {
        if (!redoStack.length) return;
        undoStack.push(snapState());
        const next = JSON.parse(redoStack.pop());
        doc.shapes = next.shapes; doc.arrows = next.arrows;
        selected = null;
        syncHistoryBtns();
        scheduleSave(); draw();
    }
    el.undo.onclick = doUndo;
    el.redo.onclick = doRedo;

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
        selected = null; undoStack.length = 0; redoStack.length = 0; syncHistoryBtns();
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
            doc = normalizeDoc({ version: 1, name: data.name || fname.replace(/\.json$/i, ''), savedName: fname, shapes: data.shapes, arrows: data.arrows });
            selected = null; undoStack.length = 0; redoStack.length = 0; syncHistoryBtns();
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
        doc.arrows.forEach(a => (a.points || []).forEach(p => { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }));
        if (!doc.shapes.length) { x1 = 0; y1 = 0; x2 = 400; y2 = 300; }
        const pad = 32, vx = x1 - pad, vy = y1 - pad, vw = Math.max(120, x2 - x1 + pad * 2), vh = Math.max(120, y2 - y1 + pad * 2);
        const defs = '<defs><marker id="pm-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#005A5A"/></marker></defs>';
        const bg = `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#FFFFFF"/>`;
        const body = orderedItems().map(({ kind, item }) =>
            kind === 'arrow' ? arrowMarkup(item, 'Arial, Helvetica, sans-serif', false) : shapeMarkup(item, 'Arial, Helvetica, sans-serif')
        ).join('');
        return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">${defs}${bg}${body}</svg>`, w: vw, h: vh };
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
            doc = normalizeDoc({ version: 1, name: data.name || f.name.replace(/\.json$/i, ''), savedName: '', shapes: data.shapes, arrows: data.arrows });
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
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.shiftKey) { e.preventDefault(); doRedo(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(true); }
        else if (e.key === 'Delete' || e.key === 'Backspace') { if (selected) { e.preventDefault(); deleteSelected(); } }
        else if (e.key === 'Enter' && selected) { e.preventDefault(); editText(selected.type, selected.id); }
        else if (e.key === 'Escape') { connectMode = false; connectFrom = null; selected = null; draw(); }
    };
    document.addEventListener('keydown', onKey);

    const prevFlush = flushWork;
    flushWork = async () => {
        document.removeEventListener('keydown', onKey);
        el.svg.removeEventListener('pointermove', onMove);
        el.svg.removeEventListener('pointerup', onUp);
        el.svg.removeEventListener('pointercancel', onUp);
        window.removeEventListener('pointerup', onUp);
        await prevFlush?.();
    };

    draw();
    refreshFileList(false);
}
