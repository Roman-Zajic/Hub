export const meta = { title: 'Video Studio' };

/* ─────────────────────────────────────────────────────────────────────────
   Video Studio — minimalistic 16:9 (1920x1080) timeline video creator in pure HTML5/JS.
   Supports images, videos, audio tracks, predefined canvas animations,
   transitions, Ken Burns, rounded frames, zoom highlights, Piper TTS (EN/ES/DE/PL), and 1080p MP4 export.
   ───────────────────────────────────────────────────────────────────────── */

const W = 1920, H = 1080;
const PX_PER_SEC = 48;
const BITRATE = 14_000_000;
const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const PIPER_URL = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web/+esm';
const ALLOWED_LANG = /^(en|es|de|pl)(?:[-_]|$)/i;

const DEFAULT_VOICES = [
    { key: 'en_US-hfc_female-medium',  label: 'English (US) · hfc_female (medium)' },
    { key: 'en_US-hfc_male-medium',    label: 'English (US) · hfc_male (medium)' },
    { key: 'en_US-libritts_r-medium',  label: 'English (US) · libritts_r (medium)' },
    { key: 'en_GB-alba-medium',        label: 'English (UK) · alba (medium)' },
    { key: 'es_ES-davefx-medium',      label: 'Español (ES) · davefx (medium)' },
    { key: 'es_MX-claude-high',        label: 'Español (MX) · claude (high)' },
    { key: 'de_DE-thorsten-high',      label: 'Deutsch · thorsten (high)' },
    { key: 'de_DE-thorsten-medium',    label: 'Deutsch · thorsten (medium)' },
    { key: 'pl_PL-gosia-medium',       label: 'Polski · gosia (medium)' },
    { key: 'pl_PL-darkman-medium',     label: 'Polski · darkman (medium)' }
];

const ANIMS = [
    {
        type: 'border',
        name: 'Highlight Border',
        duration: 4,
        params: 'w: 420\nh: 120\ncolor: #E1A01E\nwidth: 8\nradius: 14\nspeed: 0.6'
    },
    {
        type: 'label',
        name: 'Label Badge',
        duration: 4,
        params: 'text: Click Settings here\nbg: #005A5A\ncolor: #FFFFFF\nsize: 36\nradius: 12\nspeed: 0.4'
    },
    {
        type: 'list',
        name: 'Numbered List',
        duration: 6,
        params: 'items: Open Settings | Select Folder | Click Start | Render MP4\ndelay: 0.8\nbg: #005A5A\ncolor: #FFFFFF\naccent: #E1A01E\nsize: 34'
    },
    {
        type: 'spotlight',
        name: 'Spotlight',
        duration: 4,
        params: 'w: 460\nh: 160\nradius: 16\ndim: rgba(1,45,44,0.68)\nspeed: 0.4'
    },
    {
        type: 'blur',
        name: 'Blur / Redact',
        duration: 4,
        params: 'w: 380\nh: 90\nblur: 16\nradius: 10'
    },
    {
        type: 'arrow',
        name: 'Arrow Pointer',
        duration: 4,
        params: 'dir: left\nlength: 160\ncolor: #E1A01E\nwidth: 10\nripple: yes\nspeed: 0.5'
    },
    {
        type: 'lowerThird',
        name: 'Lower Third',
        duration: 5,
        x: 0.26,
        y: 0.86,
        params: 'title: Step 1 · Project Setup\nsubtitle: Configure your working directory\nbg: #005A5A\naccent: #E1A01E\ncolor: #FFFFFF\nspeed: 0.5'
    },
    {
        type: 'captions',
        name: 'Captions (TTS)',
        duration: 15,
        x: 0.5,
        y: 0.89,
        params: 'bg: rgba(1,45,44,0.86)\ncolor: #FFFFFF\nsize: 38\nradius: 12\nmaxw: 1400'
    }
];

const TRANSITIONS = [
    ['',       'None'],
    ['fade',   'Fade'],
    ['slideL', 'Slide Left'],
    ['slideU', 'Slide Up'],
    ['zoomIn', 'Zoom In']
];

const snapT = t => Math.max(0, Math.round(t * 10) / 10);
const ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const num = (v, fb) => { const n = parseFloat(v); return Number.isFinite(n) ? n : fb; };
const fmtTime = s => {
    s = Math.max(0, s);
    const m = Math.floor(s / 60), sec = Math.floor(s % 60), ds = Math.floor((s % 1) * 10);
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${ds}`;
};
const cleanFile = s => (s || '').trim().replace(/[\\:*?"<>|]/g, '-').replace(/[. ]+$/, '') || 'Video';

function parseParams(text) {
    const map = {};
    for (const line of String(text || '').split('\n')) {
        const idx = line.indexOf(':');
        if (idx <= 0) continue;
        const k = line.slice(0, idx).trim().toLowerCase();
        const v = line.slice(idx + 1).trim();
        if (k) map[k] = v;
    }
    return map;
}

function parseTtsScript(raw) {
    const cues = [];
    for (const line of String(raw || '').split('\n')) {
        const m = line.trim().match(/^\[?(?:(\d+):)?(\d+(?:\.\d+)?)\]?\s+(.+)$/);
        if (!m) continue;
        const mins = m[1] ? parseInt(m[1], 10) : 0;
        const time = mins * 60 + parseFloat(m[2]);
        const text = m[3].trim();
        if (Number.isFinite(time) && text) cues.push({ time, text });
    }
    cues.sort((a, b) => a.time - b.time);
    return cues;
}

function addRoundedRect(ctx, x, y, w, h, r) {
    r = Math.min(Math.max(0, r), w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    addRoundedRect(ctx, x, y, w, h, r);
}

function wrapText(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
        const next = cur + ' ' + words[i];
        if (ctx.measureText(next).width <= maxW) cur = next;
        else { lines.push(cur); cur = words[i]; }
    }
    lines.push(cur);
    return lines;
}

let piperMod = null;
const getPiper = () => piperMod ??= import(PIPER_URL);

let cleanupWork = null;
export async function unmount() {
    const f = cleanupWork; cleanupWork = null;
    await f?.();
}

export async function render(root, App) {
    await unmount();
    const { esc, toast } = App;
    const uid = p => p + Math.random().toString(36).slice(2, 8);

    root.innerHTML = `
        <div class="editor-panel fill">
            <div class="banner">
                <div class="banner-main" style="display:flex;align-items:center;gap:10px;min-width:0">
                    <span id="ve-title-view" class="banner-title" title="Click to rename">Training Video</span>
                    <input type="text" id="ve-title-input" class="banner-title-input" style="display:none;max-width:240px" spellcheck="false" placeholder="Video name">
                </div>
                <div class="banner-actions">
                    <span class="banner-status" id="ve-status"></span>
                    <button class="btn btn-outline btn-sm" id="ve-play" title="Play / Pause preview">Play</button>
                    <button class="btn btn-outline btn-sm" id="ve-stop" title="Stop and rewind to 0s">Stop</button>
                    <button class="btn btn-outline btn-sm" id="ve-fs" title="Preview in fullscreen">Fullscreen</button>
                    <button class="btn btn-primary btn-sm" id="ve-export" title="Render and download 1080p MP4">Render MP4</button>
                </div>
            </div>

            <div class="toolbar">
                <div class="toolbar-group">
                    <span class="toolbar-label">Clip</span>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Start <input type="number" id="ve-start" class="input" min="0" step="0.1" style="width:62px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Dur <input type="number" id="ve-dur" class="input" min="0.3" step="0.1" style="width:62px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Scale% <input type="number" id="ve-scale" class="input" min="5" max="400" step="5" style="width:60px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">X% <input type="number" id="ve-x" class="input" min="-50" max="150" step="1" style="width:54px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Y% <input type="number" id="ve-y" class="input" min="-50" max="150" step="1" style="width:54px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Trans <select id="ve-trans" class="input" style="width:auto;height:28px;padding:0 6px;font-size:.75rem" disabled>${TRANSITIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
                </div>
                <div class="toolbar-sep"></div>
                <div class="toolbar-group">
                    <button class="btn btn-outline btn-sm" id="ve-fit" style="height:28px" title="Fit clip to frame and center" disabled>Fit</button>
                    <button class="btn btn-outline btn-sm" id="ve-zoom" style="height:28px" title="Toggle smooth zoom-in highlight" disabled>Zoom</button>
                    <button class="btn btn-outline btn-sm" id="ve-kb" style="height:28px" title="Slow Ken Burns zoom across clip" disabled>Ken Burns</button>
                    <button class="btn btn-outline btn-sm" id="ve-frame" style="height:28px" title="Rounded corners and drop shadow" disabled>Frame</button>
                    <button class="btn btn-outline btn-sm" id="ve-mute" style="height:28px" title="Mute / unmute clip audio" disabled>Mute</button>
                    <button class="btn btn-outline btn-sm" id="ve-front" style="height:28px" title="Bring layer forward" disabled>Front</button>
                    <button class="btn btn-outline btn-sm" id="ve-back" style="height:28px" title="Send layer backward" disabled>Back</button>
                    <button type="button" class="btn-icon danger" id="ve-del" title="Remove clip from timeline (Del)" disabled>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                    </button>
                </div>
            </div>

            <div class="toolbar" id="ve-zoom-bar" hidden>
                <div class="toolbar-group">
                    <span class="toolbar-label">Zoom Highlight</span>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">At(s) <input type="number" id="ve-z-start" class="input" min="0" step="0.1" style="width:64px;height:28px;padding:0 6px;font-size:.75rem"></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Dur(s) <input type="number" id="ve-z-dur" class="input" min="0.5" step="0.1" style="width:64px;height:28px;padding:0 6px;font-size:.75rem"></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Zoom% <input type="number" id="ve-z-scale" class="input" min="110" max="400" step="10" style="width:66px;height:28px;padding:0 6px;font-size:.75rem"></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Target X% <input type="number" id="ve-z-x" class="input" min="0" max="100" step="1" style="width:58px;height:28px;padding:0 6px;font-size:.75rem"></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Target Y% <input type="number" id="ve-z-y" class="input" min="0" max="100" step="1" style="width:58px;height:28px;padding:0 6px;font-size:.75rem"></label>
                    <span class="hint" style="font-size:.7rem">Drag amber dot on canvas to aim</span>
                </div>
            </div>

            <div style="flex:1;min-height:0;display:grid;grid-template-columns:260px 1fr;gap:12px">
                <div class="file-panel" style="min-height:0">
                    <div class="panel-actions" style="display:flex;align-items:center">
                        <div class="seg" style="height:28px;width:100%;display:flex">
                            <button type="button" data-tab="media" class="on" style="flex:1;padding:0 6px;font-size:.7rem">Media</button><button type="button" data-tab="anim" style="flex:1;padding:0 6px;font-size:.7rem">Animations</button><button type="button" data-tab="voice" style="flex:1;padding:0 6px;font-size:.7rem">Voice</button>
                        </div>
                    </div>

                    <div id="ve-pane-media" style="flex:1;min-height:0;display:flex;flex-direction:column">
                        <div class="file-list" id="ve-assets"><div class="list-empty">Add images, videos, or audio below.</div></div>
                        <div class="action-row" style="border-top:1px solid var(--border)">
                            <button type="button" class="btn-dashed" id="ve-add-media">+ Add Media</button>
                            <input type="file" id="ve-file-in" accept="image/*,video/*,audio/*" multiple hidden>
                        </div>
                    </div>

                    <div id="ve-pane-anim" style="flex:1;min-height:0;display:flex;flex-direction:column" hidden>
                        <div class="file-list" id="ve-anims" style="flex:0 0 auto;max-height:175px">
                            ${ANIMS.map(a => `<div class="file-item" data-anim="${a.type}" title="Click to add ${esc(a.name)} at playhead">${esc(a.name)}</div>`).join('')}
                        </div>
                        <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:6px;padding:10px;border-top:1px solid var(--border)">
                            <span class="toolbar-label" id="ve-anim-lbl">Parameters</span>
                            <textarea id="ve-anim-params" class="editor-textarea" style="padding:10px;font-size:.75rem;line-height:1.45" spellcheck="false" placeholder="Click an animation above to add it, or select one on the timeline to edit its parameters." disabled></textarea>
                        </div>
                    </div>

                    <div id="ve-pane-voice" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;padding:10px" hidden>
                        <select id="ve-tts-voice" class="input" style="height:30px;font-size:.75rem;padding:0 6px" title="Piper neural voice (EN/ES/DE/PL)">
                            ${DEFAULT_VOICES.map(v => `<option value="${v.key}">${esc(v.label)}</option>`).join('')}
                        </select>
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                            <label class="hint" style="display:flex;align-items:center;gap:6px;font-size:.75rem">
                                <span>Speed</span>
                                <input type="number" id="ve-tts-rate" class="input" value="1" min="0.5" max="2" step="0.1" style="width:60px;height:28px;padding:0 6px;font-size:.75rem">
                            </label>
                            <button type="button" class="btn btn-outline btn-sm" id="ve-tts-gen" style="height:28px" title="Pre-generate voice audio">Generate</button>
                        </div>
                        <textarea id="ve-tts-script" class="editor-textarea" style="padding:10px;font-size:.75rem;line-height:1.45" spellcheck="false" placeholder="00:00 Welcome to the guide&#10;00:04.5 Click Settings here&#10;00:09 Save and close"></textarea>
                    </div>
                </div>

                <div id="ve-stage" style="display:flex;align-items:center;justify-content:center;min-height:0;min-width:0;padding:12px;background:var(--surface-card);border:1px solid var(--border);border-radius:var(--r);box-shadow:var(--shadow);overflow:hidden">
                    <canvas id="ve-canvas" width="${W}" height="${H}" style="max-width:100%;max-height:100%;aspect-ratio:16/9;background:#000;border-radius:4px;box-shadow:var(--shadow-md);touch-action:none;cursor:default"></canvas>
                </div>
            </div>

            <div style="height:170px;flex-shrink:0;display:flex;flex-direction:column;background:var(--surface-card);border:1px solid var(--border);border-radius:var(--r);box-shadow:var(--shadow);overflow:hidden">
                <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 12px;border-bottom:1px solid var(--border);background:var(--surface-in);flex-shrink:0">
                    <span class="toolbar-label">Timeline</span>
                    <span id="ve-time" style="font-size:.75rem;font-weight:700;color:var(--teal-900);font-variant-numeric:tabular-nums">00:00.0 / 00:00.0</span>
                </div>
                <div id="ve-tl-scroll" style="position:relative;flex:1;overflow:auto;user-select:none">
                    <div id="ve-tl-inner" style="position:relative;min-width:100%;min-height:100%">
                        <div id="ve-ruler" style="position:sticky;top:0;z-index:3;height:22px;background:var(--surface-in);border-bottom:1px solid var(--border);cursor:pointer"></div>
                        <div id="ve-tracks" style="position:relative;padding:6px 0;display:flex;flex-direction:column;gap:4px"></div>
                        <div id="ve-playhead" style="position:absolute;top:0;bottom:0;left:0;width:2px;background:var(--amber);pointer-events:none;z-index:4">
                            <div style="position:absolute;top:0;left:-5px;width:12px;height:10px;background:var(--amber);border-radius:2px 2px 6px 6px"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    const $ = s => root.querySelector(s);
    const el = {
        titleView: $('#ve-title-view'), titleIn: $('#ve-title-input'), status: $('#ve-status'),
        play: $('#ve-play'), stop: $('#ve-stop'), fs: $('#ve-fs'), exportBtn: $('#ve-export'),
        start: $('#ve-start'), dur: $('#ve-dur'), scale: $('#ve-scale'), x: $('#ve-x'), y: $('#ve-y'), trans: $('#ve-trans'),
        fit: $('#ve-fit'), zoomBtn: $('#ve-zoom'), kbBtn: $('#ve-kb'), frameBtn: $('#ve-frame'), mute: $('#ve-mute'), front: $('#ve-front'), back: $('#ve-back'), del: $('#ve-del'),
        zoomBar: $('#ve-zoom-bar'), zStart: $('#ve-z-start'), zDur: $('#ve-z-dur'), zScale: $('#ve-z-scale'), zX: $('#ve-z-x'), zY: $('#ve-z-y'),
        paneMedia: $('#ve-pane-media'), paneAnim: $('#ve-pane-anim'), paneVoice: $('#ve-pane-voice'),
        assets: $('#ve-assets'), addMedia: $('#ve-add-media'), fileIn: $('#ve-file-in'),
        anims: $('#ve-anims'), animLbl: $('#ve-anim-lbl'), animParams: $('#ve-anim-params'),
        ttsVoice: $('#ve-tts-voice'), ttsRate: $('#ve-tts-rate'), ttsGen: $('#ve-tts-gen'), ttsScript: $('#ve-tts-script'),
        stage: $('#ve-stage'), canvas: $('#ve-canvas'), time: $('#ve-time'),
        tlScroll: $('#ve-tl-scroll'), tlInner: $('#ve-tl-inner'), ruler: $('#ve-ruler'), tracks: $('#ve-tracks'), playhead: $('#ve-playhead')
    };
    const ctx = el.canvas.getContext('2d');

    // ── State ────────────────────────────────────────────────────────────
    let projectName = 'Training Video';
    const assets = [];   // { id, name, kind: 'image'|'video'|'audio', url, img, w, h, duration }
    let clips = [];      // { id, kind, assetId, animType, animName, paramsText, start, duration, x, y, scale, trans, kenBurns, frame, layer, muted, zoom, mediaEl, audioNode }
    let selectedId = null;
    let currentTime = 0;
    let playing = false, exporting = false, generatingTts = false, rafId = 0, playOrigin = 0;
    let canvasDrag = null, tlDrag = null;
    let audioCtx = null, speakerGain = null, exportDest = null, activeRecorder = null;

    let ttsCues = [], ttsPlayers = [];
    const wavCache = new Map();
    let piperCatalogLoaded = false;

    const assetOf = c => (c.assetId ? assets.find(a => a.id === c.assetId) : null);
    const selectedClip = () => clips.find(c => c.id === selectedId) || null;
    const clipKind = c => c.kind || assetOf(c)?.kind;
    const isMediaVisual = c => { const k = clipKind(c); return k === 'image' || k === 'video'; };
    const isVisual = c => isMediaVisual(c) || clipKind(c) === 'anim';
    const ttsRateVal = () => Math.min(2, Math.max(0.5, parseFloat(el.ttsRate.value) || 1));

    const contentEnd = () => {
        const clipMax = clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
        const rate = ttsRateVal();
        const vid = el.ttsVoice.value;
        const ttsMax = ttsCues.reduce((m, q) => {
            const wav = wavCache.get(`${vid}::${q.text}`);
            const dur = wav ? wav.duration / rate : Math.max(2, q.text.length * 0.08);
            return Math.max(m, q.time + dur);
        }, 0);
        return Math.max(clipMax, clips.length ? ttsMax : 0);
    };
    const timelineEnd = () => Math.max(15, Math.ceil(contentEnd() + 3));

    // ── Predefined animation measurement & rendering ─────────────────────
    function measureAnim(c) {
        const p = parseParams(c.paramsText);
        if (c.animType === 'border' || c.animType === 'spotlight' || c.animType === 'blur') {
            return {
                w: Math.max(40, num(p.w, c.animType === 'spotlight' ? 460 : c.animType === 'blur' ? 380 : 420)),
                h: Math.max(40, num(p.h, c.animType === 'spotlight' ? 160 : c.animType === 'blur' ? 90 : 120)),
                p
            };
        }
        if (c.animType === 'arrow') {
            const dir = (p.dir || 'left').toLowerCase();
            const len = Math.max(60, num(p.length, 160));
            const vert = dir === 'up' || dir === 'down';
            return { w: vert ? 90 : len, h: vert ? len : 90, p, dir };
        }
        if (c.animType === 'lowerThird') {
            const tStr = p.title || 'Title', sStr = p.subtitle || '';
            ctx.save();
            ctx.font = `700 34px ${FONT}`;
            const tw = ctx.measureText(tStr).width;
            ctx.font = `500 24px ${FONT}`;
            const sw = sStr ? ctx.measureText(sStr).width : 0;
            ctx.restore();
            return { w: Math.max(320, Math.max(tw, sw) + 84), h: sStr ? 116 : 74, p, tStr, sStr };
        }
        if (c.animType === 'captions') {
            const size = Math.max(18, num(p.size, 38));
            const maxw = Math.max(300, num(p.maxw, 1400));
            return { w: maxw, h: Math.round(size * 2.2), p, size, maxw };
        }
        if (c.animType === 'label') {
            const size = Math.max(14, num(p.size, 36));
            ctx.save();
            ctx.font = `600 ${size}px ${FONT}`;
            const tw = ctx.measureText(p.text || 'Label').width;
            ctx.restore();
            return { w: Math.max(120, tw + 56), h: size + 32, p };
        }
        // list
        const items = (p.items || '').split('|').map(s => s.trim()).filter(Boolean);
        const list = items.length ? items : ['Item 1'];
        const size = Math.max(14, num(p.size, 34));
        const rowH = size * 1.75, gap = 12, pad = 16;
        ctx.save();
        ctx.font = `600 ${size}px ${FONT}`;
        const maxW = list.reduce((m, it) => Math.max(m, ctx.measureText(it).width), 0);
        ctx.restore();
        const badge = size * 1.15;
        return {
            w: Math.max(260, maxW + badge + pad * 2 + 24),
            h: list.length * rowH + Math.max(0, list.length - 1) * gap,
            p, list, size, rowH, gap, pad, badge
        };
    }

    function activeCaptionText(t) {
        const rate = ttsRateVal(), vid = el.ttsVoice.value;
        const cue = ttsCues.find(q => {
            const wav = wavCache.get(`${vid}::${q.text}`);
            const dur = wav ? wav.duration / rate : Math.max(2, q.text.length * 0.08);
            return t >= q.time && t < q.time + dur;
        });
        return cue?.text || '';
    }

    function drawAnimClip(c, rect, t, alphaMul) {
        const lt = Math.max(0, t - c.start);
        const outro = c.duration - lt < 0.2 ? Math.max(0, (c.duration - lt) / 0.2) : 1;
        const m = measureAnim(c);
        const { cx, cy, w, h } = rect;
        const s = w / m.w;
        const x = cx - w / 2, y = cy - h / 2;

        ctx.save();
        if (c.animType === 'border') {
            const speed = Math.max(0, num(m.p.speed, 0.6));
            const prog = speed > 0 ? ease(Math.min(1, lt / speed)) : 1;
            const lw = Math.max(2, num(m.p.width, 8)) * s;
            const rad = Math.max(0, num(m.p.radius, 14)) * s;
            const perim = 2 * (w + h);
            ctx.globalAlpha = outro * alphaMul;
            ctx.strokeStyle = m.p.color || '#E1A01E';
            ctx.lineWidth = lw;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.setLineDash([perim * prog, perim]);
            roundRectPath(ctx, x, y, w, h, rad);
            ctx.stroke();
        } else if (c.animType === 'spotlight') {
            const speed = Math.max(0, num(m.p.speed, 0.4));
            const u = speed > 0 ? ease(Math.min(1, lt / speed)) : 1;
            const rad = Math.max(0, num(m.p.radius, 16)) * s;
            ctx.globalAlpha = u * outro * alphaMul;
            ctx.fillStyle = m.p.dim || 'rgba(1,45,44,0.68)';
            ctx.beginPath();
            ctx.rect(0, 0, W, H);
            addRoundedRect(ctx, x, y, w, h, rad);
            ctx.fill('evenodd');
            ctx.strokeStyle = 'rgba(149,223,219,0.55)';
            ctx.lineWidth = 3 * s;
            roundRectPath(ctx, x, y, w, h, rad);
            ctx.stroke();
        } else if (c.animType === 'blur') {
            const b = Math.max(2, Math.min(40, num(m.p.blur, 16) * s));
            const rad = Math.max(0, num(m.p.radius, 10)) * s;
            ctx.globalAlpha = outro * alphaMul;
            roundRectPath(ctx, x, y, w, h, rad);
            ctx.clip();
            const sx = Math.max(0, x - b), sy = Math.max(0, y - b);
            const ex = Math.min(W, x + w + b), ey = Math.min(H, y + h + b);
            const sw = ex - sx, sh = ey - sy;
            if (sw > 0 && sh > 0) {
                ctx.filter = `blur(${b}px)`;
                ctx.drawImage(el.canvas, sx, sy, sw, sh, sx, sy, sw, sh);
            }
        } else if (c.animType === 'arrow') {
            const speed = Math.max(0, num(m.p.speed, 0.5));
            const u = speed > 0 ? ease(Math.min(1, lt / speed)) : 1;
            const lw = Math.max(2, num(m.p.width, 10)) * s;
            const col = m.p.color || '#E1A01E';
            const pad = 22 * s;
            let tx, ty, hx, hy;
            if (m.dir === 'right') { tx = x + pad; ty = cy; hx = x + w - pad; hy = cy; }
            else if (m.dir === 'up') { tx = cx; ty = y + h - pad; hx = cx; hy = y + pad; }
            else if (m.dir === 'down') { tx = cx; ty = y + pad; hx = cx; hy = y + h - pad; }
            else { tx = x + w - pad; ty = cy; hx = x + pad; hy = cy; }

            const cxTip = tx + (hx - tx) * u, cyTip = ty + (hy - ty) * u;
            const ang = Math.atan2(hy - ty, hx - tx), head = Math.max(18, lw * 2.4);
            ctx.globalAlpha = outro * alphaMul;
            ctx.strokeStyle = col;
            ctx.fillStyle = col;
            ctx.lineWidth = lw;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(cxTip, cyTip);
            ctx.stroke();

            if (u > 0.15) {
                ctx.beginPath();
                ctx.moveTo(cxTip, cyTip);
                ctx.lineTo(cxTip - head * Math.cos(ang - 0.5), cyTip - head * Math.sin(ang - 0.5));
                ctx.lineTo(cxTip - head * Math.cos(ang + 0.5), cyTip - head * Math.sin(ang + 0.5));
                ctx.closePath();
                ctx.fill();
            }
            const wantRipple = !['no', 'false', '0'].includes((m.p.ripple || 'yes').toLowerCase());
            if (wantRipple && u >= 0.85) {
                const rp = (lt % 1.1) / 1.1;
                ctx.globalAlpha = (1 - rp) * outro * alphaMul;
                ctx.lineWidth = Math.max(2, lw * 0.4);
                ctx.beginPath();
                ctx.arc(hx, hy, (8 + rp * 26) * s, 0, Math.PI * 2);
                ctx.stroke();
            }
        } else if (c.animType === 'lowerThird') {
            const speed = Math.max(0, num(m.p.speed, 0.5));
            const u = speed > 0 ? ease(Math.min(1, lt / speed)) : 1;
            const ox = x - (1 - u) * 50 * s;
            ctx.globalAlpha = u * outro * alphaMul;
            ctx.fillStyle = m.p.bg || '#005A5A';
            roundRectPath(ctx, ox, y, w, h, 10 * s);
            ctx.fill();
            ctx.fillStyle = m.p.accent || '#E1A01E';
            roundRectPath(ctx, ox, y, 10 * s, h, 4 * s);
            ctx.fill();
            ctx.fillStyle = m.p.color || '#FFFFFF';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${Math.round(34 * s)}px ${FONT}`;
            ctx.fillText(m.tStr, ox + 32 * s, y + (m.sStr ? 40 : 37) * s);
            if (m.sStr) {
                ctx.globalAlpha = u * outro * alphaMul * 0.88;
                ctx.font = `500 ${Math.round(24 * s)}px ${FONT}`;
                ctx.fillText(m.sStr, ox + 32 * s, y + 82 * s);
            }
        } else if (c.animType === 'captions') {
            const txt = activeCaptionText(t);
            if (txt) {
                const size = m.size * s;
                const rad = Math.max(0, num(m.p.radius, 12)) * s;
                ctx.font = `600 ${size}px ${FONT}`;
                const lines = wrapText(ctx, txt, w - 48 * s);
                const lh = size * 1.32;
                const tw = lines.reduce((mx, ln) => Math.max(mx, ctx.measureText(ln).width), 0);
                const bw = Math.min(w, tw + 52 * s);
                const bh = lines.length * lh + 26 * s;
                const bx = cx - bw / 2, by = cy - bh / 2;
                ctx.globalAlpha = outro * alphaMul;
                ctx.fillStyle = m.p.bg || 'rgba(1,45,44,0.86)';
                roundRectPath(ctx, bx, by, bw, bh, rad);
                ctx.fill();
                ctx.fillStyle = m.p.color || '#FFFFFF';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const startY = cy - ((lines.length - 1) * lh) / 2;
                lines.forEach((ln, idx) => ctx.fillText(ln, cx, startY + idx * lh));
            }
        } else if (c.animType === 'label') {
            const speed = Math.max(0, num(m.p.speed, 0.4));
            const u = speed > 0 ? ease(Math.min(1, lt / speed)) : 1;
            const size = Math.max(14, num(m.p.size, 36)) * s;
            const rad = Math.max(0, num(m.p.radius, 12)) * s;
            const pop = 0.92 + 0.08 * u;
            ctx.globalAlpha = u * outro * alphaMul;
            ctx.translate(cx, cy + (1 - u) * 16 * s);
            ctx.scale(pop, pop);
            ctx.fillStyle = m.p.bg || '#005A5A';
            roundRectPath(ctx, -w / 2, -h / 2, w, h, rad);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.22)';
            ctx.lineWidth = 2 * s;
            ctx.stroke();
            ctx.fillStyle = m.p.color || '#FFFFFF';
            ctx.font = `600 ${size}px ${FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(m.p.text || 'Label', 0, 1 * s);
        } else {
            const delay = Math.max(0, num(m.p.delay, 0.8));
            const bg = m.p.bg || '#005A5A';
            const fg = m.p.color || '#FFFFFF';
            const accent = m.p.accent || '#E1A01E';
            const size = m.size * s, rowH = m.rowH * s, gap = m.gap * s, pad = m.pad * s, badge = m.badge * s;

            m.list.forEach((item, idx) => {
                const startAt = idx * delay;
                if (lt < startAt) return;
                const u = ease(Math.min(1, (lt - startAt) / 0.35));
                const ry = y + idx * (rowH + gap);
                const rx = x + (1 - u) * 24 * s;
                ctx.globalAlpha = u * outro * alphaMul;

                ctx.fillStyle = bg;
                roundRectPath(ctx, rx, ry, w, rowH, 10 * s);
                ctx.fill();

                const bx = rx + pad + badge / 2, by = ry + rowH / 2;
                ctx.fillStyle = accent;
                ctx.beginPath();
                ctx.arc(bx, by, badge / 2, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#012D2C';
                ctx.font = `700 ${Math.round(size * 0.72)}px ${FONT}`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(String(idx + 1), bx, by + 1 * s);

                ctx.fillStyle = fg;
                ctx.font = `600 ${size}px ${FONT}`;
                ctx.textAlign = 'left';
                ctx.fillText(item, rx + pad + badge + 14 * s, by + 1 * s);
            });
        }
        ctx.restore();
    }

    function clipZoomFactor(c, t) {
        const z = c.zoom;
        if (!z || t < z.start || t > z.start + z.duration || z.duration <= 0) return 0;
        const p = (t - z.start) / z.duration;
        if (p < 0.2) return ease(p / 0.2);
        if (p > 0.8) return ease((1 - p) / 0.2);
        return 1;
    }

    function clipRect(c, t = currentTime) {
        let baseW, baseH;
        if (clipKind(c) === 'anim') {
            const m = measureAnim(c);
            baseW = Math.max(16, m.w * c.scale);
            baseH = Math.max(16, m.h * c.scale);
        } else {
            const a = assetOf(c);
            const nw = a?.w || 320, nh = a?.h || 180;
            const base = Math.min(W / nw, H / nh);
            baseW = Math.max(16, nw * base * c.scale);
            baseH = Math.max(16, nh * base * c.scale);
        }
        if (c.kenBurns) {
            const kb = Math.min(1, Math.max(0, (t - c.start) / Math.max(0.1, c.duration)));
            const kbScale = 1 + 0.12 * kb;
            baseW *= kbScale;
            baseH *= kbScale;
        }
        const k = clipZoomFactor(c, t);
        if (!k || !c.zoom) return { cx: c.x * W, cy: c.y * H, w: baseW, h: baseH };

        const m = 1 + (c.zoom.scale - 1) * k;
        const w = baseW * m, h = baseH * m;
        let cx = c.x * W + (0.5 - c.zoom.x) * W * (m - 1);
        let cy = c.y * H + (0.5 - c.zoom.y) * H * (m - 1);
        if (w >= W) cx = Math.min(w / 2, Math.max(W - w / 2, cx));
        if (h >= H) cy = Math.min(h / 2, Math.max(H - h / 2, cy));
        return { cx, cy, w, h };
    }

    function applyTransition(c, rect, t) {
        if (!c.trans) return { ...rect, alpha: 1 };
        const dur = Math.min(0.5, c.duration * 0.4);
        const lt = t - c.start;
        if (lt >= dur || dur <= 0) return { ...rect, alpha: 1 };
        const u = ease(lt / dur);
        if (c.trans === 'fade') return { ...rect, alpha: u };
        if (c.trans === 'slideL') return { ...rect, cx: rect.cx + (1 - u) * W * 0.25, alpha: u };
        if (c.trans === 'slideU') return { ...rect, cy: rect.cy + (1 - u) * H * 0.25, alpha: u };
        if (c.trans === 'zoomIn') {
            const s = 0.88 + 0.12 * u;
            return { cx: rect.cx, cy: rect.cy, w: rect.w * s, h: rect.h * s, alpha: u };
        }
        return { ...rect, alpha: 1 };
    }

    // ── Piper neural TTS (EN/ES/DE/PL) ───────────────────────────────────
    async function loadPiperVoices() {
        try {
            const tts = await getPiper();
            const [rawVoices, stored] = await Promise.all([tts.voices(), tts.stored().catch(() => [])]);
            const list = Array.isArray(rawVoices) ? rawVoices : Object.values(rawVoices || {});
            const storedSet = new Set(stored || []);
            const filtered = list
                .filter(v => ALLOWED_LANG.test(v.language?.code || v.key || ''))
                .sort((a, b) => (a.language?.code || a.key).localeCompare(b.language?.code || b.key) || (a.name || a.key).localeCompare(b.name || b.key));
            if (!filtered.length || !root.isConnected) return;
            const prev = el.ttsVoice.value;
            el.ttsVoice.innerHTML = filtered.map(v => {
                const lang = v.language?.name_native || v.language?.code || '';
                const mark = storedSet.has(v.key) ? '✓ ' : '';
                return `<option value="${esc(v.key)}">${mark}${esc(lang)} · ${esc(v.name || v.key)} (${esc(v.quality || '')})</option>`;
            }).join('');
            if (filtered.some(v => v.key === prev)) el.ttsVoice.value = prev;
            piperCatalogLoaded = true;
        } catch { /* keep default curated list if offline before first download */ }
    }

    function audioMetaDuration(url) {
        return new Promise((res, rej) => {
            const a = new Audio();
            a.preload = 'metadata';
            a.onloadedmetadata = () => res(Math.max(0.2, Number.isFinite(a.duration) ? a.duration : 2));
            a.onerror = () => rej(new Error('Invalid WAV audio'));
            a.src = url;
        });
    }

    function disposeTtsPlayers() {
        for (const p of ttsPlayers) {
            p.mediaEl?.pause();
            if (p.mediaEl) p.mediaEl.src = '';
            try { p.audioNode?.gain.disconnect(); } catch {}
        }
        ttsPlayers = [];
    }

    async function rebuildTtsPlayers() {
        disposeTtsPlayers();
        const vid = el.ttsVoice.value;
        const rate = ttsRateVal();
        for (const cue of ttsCues) {
            const cached = wavCache.get(`${vid}::${cue.text}`);
            if (!cached) continue;
            const a = new Audio();
            a.preload = 'auto';
            a.src = cached.url;
            const player = { start: cue.time, duration: cached.duration / rate, isTts: true, muted: false, mediaEl: a, audioNode: null };
            bindClipAudio(player);
            ttsPlayers.push(player);
        }
    }

    async function prepareTtsAudio() {
        if (!ttsCues.length) { disposeTtsPlayers(); return true; }
        const vid = el.ttsVoice.value;
        const missing = ttsCues.filter(q => !wavCache.has(`${vid}::${q.text}`));
        if (!missing.length) { await rebuildTtsPlayers(); return true; }

        generatingTts = true;
        syncInspector();
        try {
            const tts = await getPiper();
            const stored = await tts.stored().catch(() => []);
            if (!stored.includes(vid)) {
                await tts.download(vid, p => {
                    if (!root.isConnected) return;
                    const pct = p.total ? Math.round((p.loaded / p.total) * 100) : 0;
                    el.status.textContent = `Downloading voice ${pct}%`;
                });
            }
            for (let i = 0; i < missing.length; i++) {
                if (!root.isConnected) return false;
                const q = missing[i];
                const key = `${vid}::${q.text}`;
                if (wavCache.has(key)) continue;
                el.status.textContent = `Voice ${i + 1}/${missing.length}…`;
                const wavBlob = await tts.predict({ text: q.text, voiceId: vid });
                const url = URL.createObjectURL(wavBlob);
                const duration = await audioMetaDuration(url);
                wavCache.set(key, { url, duration });
            }
            await rebuildTtsPlayers();
            loadPiperVoices();
            updatePlayheadUI();
            return true;
        } catch (e) {
            toast('Piper TTS failed: ' + (e.message || e), true);
            return false;
        } finally {
            generatingTts = false;
            if (!exporting) el.status.textContent = '';
            syncInspector();
        }
    }

    // ── Audio graph (for video, audio clips, and Piper WAV cues) ─────────
    function ensureAudio() {
        if (audioCtx) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
        speakerGain = audioCtx.createGain();
        speakerGain.connect(audioCtx.destination);
    }

    function bindClipAudio(c) {
        if (!c.mediaEl || c.audioNode || !audioCtx) return;
        try {
            const src = audioCtx.createMediaElementSource(c.mediaEl);
            const gain = audioCtx.createGain();
            src.connect(gain);
            gain.connect(speakerGain);
            if (exportDest) gain.connect(exportDest);
            c.audioNode = { src, gain };
        } catch { /* ignore if already bound */ }
    }

    function syncMediaEl(c, t, shouldPlay) {
        const m = c.mediaEl;
        if (!m) return;
        const rate = c.isTts ? ttsRateVal() : 1;
        const dur = c.isTts ? ((m.duration || c.duration * rate) / rate) : c.duration;
        const active = t >= c.start && t < c.start + dur;
        if (c.audioNode) c.audioNode.gain.gain.value = (active && !c.muted) ? 1 : 0;
        m.muted = c.audioNode ? false : c.muted;
        if (m.playbackRate !== rate) m.playbackRate = rate;
        if (!active) {
            if (!m.paused) m.pause();
            return;
        }
        const target = Math.min(Math.max(0, (t - c.start) * rate), Math.max(0, (m.duration || dur * rate) - 0.05));
        if (shouldPlay) {
            if (m.paused) {
                if (Math.abs(m.currentTime - target) > 0.12) m.currentTime = target;
                m.play().catch(() => {});
            } else if (Math.abs(m.currentTime - target) > 0.35) {
                m.currentTime = target;
            }
        } else {
            if (!m.paused) m.pause();
            if (Math.abs(m.currentTime - target) > 0.04) m.currentTime = target;
        }
    }

    function syncAllMedia(shouldPlay) {
        for (const c of clips) syncMediaEl(c, currentTime, shouldPlay);
        for (const p of ttsPlayers) syncMediaEl(p, currentTime, shouldPlay);
    }

    // ── Canvas drawing (preview + export share exact same renderer) ──────
    function drawCanvas() {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, W, H);

        const active = clips
            .filter(c => isVisual(c) && currentTime >= c.start && currentTime < c.start + c.duration)
            .sort((a, b) => a.layer - b.layer);

        for (const c of active) {
            const tr = applyTransition(c, clipRect(c, currentTime), currentTime);
            if (clipKind(c) === 'anim') {
                drawAnimClip(c, tr, currentTime, tr.alpha);
                continue;
            }
            const a = assetOf(c);
            const media = c.mediaEl || a?.img;
            if (!media) continue;
            if (c.mediaEl && c.mediaEl.readyState < 2) continue;
            const dx = tr.cx - tr.w / 2, dy = tr.cy - tr.h / 2;
            ctx.save();
            ctx.globalAlpha = tr.alpha;
            if (c.frame) {
                const rad = 22;
                ctx.save();
                ctx.shadowColor = 'rgba(0,0,0,0.5)';
                ctx.shadowBlur = 32;
                ctx.shadowOffsetY = 12;
                ctx.fillStyle = '#000000';
                roundRectPath(ctx, dx, dy, tr.w, tr.h, rad);
                ctx.fill();
                ctx.restore();

                roundRectPath(ctx, dx, dy, tr.w, tr.h, rad);
                ctx.clip();
                ctx.drawImage(media, dx, dy, tr.w, tr.h);
                ctx.strokeStyle = 'rgba(149,223,219,0.45)';
                ctx.lineWidth = 3;
                roundRectPath(ctx, dx, dy, tr.w, tr.h, rad);
                ctx.stroke();
            } else {
                ctx.drawImage(media, dx, dy, tr.w, tr.h);
            }
            ctx.restore();
        }

        if (exporting || document.fullscreenElement === el.stage) return;

        if (canvasDrag?.mode === 'move') {
            const sc = selectedClip();
            if (sc) {
                ctx.save();
                ctx.strokeStyle = 'rgba(80,193,193,0.75)';
                ctx.lineWidth = 2;
                ctx.setLineDash([6, 6]);
                if (Math.abs(sc.x - 0.5) < 0.005) { ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke(); }
                if (Math.abs(sc.y - 0.5) < 0.005) { ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke(); }
                ctx.restore();
            }
        }

        const sel = selectedClip();
        if (sel && isVisual(sel) && currentTime >= sel.start && currentTime < sel.start + sel.duration) {
            const { cx, cy, w, h } = clipRect(sel, currentTime);
            const x = cx - w / 2, y = cy - h / 2;
            ctx.save();
            ctx.strokeStyle = '#008282';
            ctx.lineWidth = 3;
            ctx.setLineDash([8, 6]);
            ctx.strokeRect(x, y, w, h);
            ctx.setLineDash([]);
            for (const [hx, hy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
                ctx.fillStyle = '#008282';
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = 2;
                ctx.fillRect(hx - 8, hy - 8, 16, 16);
                ctx.strokeRect(hx - 8, hy - 8, 16, 16);
            }
            if (sel.zoom) {
                const zx = sel.zoom.x * W, zy = sel.zoom.y * H;
                ctx.strokeStyle = '#E1A01E';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(zx, zy, 14, 0, Math.PI * 2);
                ctx.moveTo(zx - 22, zy); ctx.lineTo(zx + 22, zy);
                ctx.moveTo(zx, zy - 22); ctx.lineTo(zx, zy + 22);
                ctx.stroke();
            }
            ctx.restore();
        }
    }

    // ── UI synchronization ───────────────────────────────────────────────
    function setSideTab(tab) {
        root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
        el.paneMedia.hidden = tab !== 'media';
        el.paneAnim.hidden = tab !== 'anim';
        el.paneVoice.hidden = tab !== 'voice';
        if (tab === 'voice' && !piperCatalogLoaded) loadPiperVoices();
    }

    function updatePlayheadUI() {
        el.playhead.style.left = `${currentTime * PX_PER_SEC}px`;
        el.time.textContent = `${fmtTime(currentTime)} / ${fmtTime(contentEnd())}`;
    }

    function syncInspector() {
        const c = selectedClip(), kind = c ? clipKind(c) : null;
        const vis = !!c && isVisual(c);
        const medVis = !!c && isMediaVisual(c);
        const off = !c || exporting;
        el.start.disabled = off;
        el.dur.disabled = off;
        el.del.disabled = off;
        [el.scale, el.x, el.y, el.trans, el.fit, el.zoomBtn, el.front, el.back].forEach(n => { n.disabled = off || !vis; });
        [el.kbBtn, el.frameBtn].forEach(n => { n.disabled = off || !medVis; });
        el.mute.disabled = off || (kind !== 'video' && kind !== 'audio');

        if (c) {
            el.start.value = c.start.toFixed(1);
            el.dur.value = c.duration.toFixed(1);
            el.scale.value = vis ? Math.round(c.scale * 100) : '';
            el.x.value = vis ? Math.round(c.x * 100) : '';
            el.y.value = vis ? Math.round(c.y * 100) : '';
            el.trans.value = vis ? (c.trans || '') : '';
            el.mute.textContent = c.muted ? 'Unmute' : 'Mute';
            el.mute.classList.toggle('btn-primary', c.muted);
            el.mute.classList.toggle('btn-outline', !c.muted);
            el.zoomBtn.classList.toggle('btn-primary', !!c.zoom);
            el.zoomBtn.classList.toggle('btn-outline', !c.zoom);
            el.kbBtn.classList.toggle('btn-primary', !!c.kenBurns);
            el.kbBtn.classList.toggle('btn-outline', !c.kenBurns);
            el.frameBtn.classList.toggle('btn-primary', !!c.frame);
            el.frameBtn.classList.toggle('btn-outline', !c.frame);
        } else {
            [el.start, el.dur, el.scale, el.x, el.y].forEach(n => { n.value = ''; });
            el.trans.value = '';
            el.mute.textContent = 'Mute';
            [el.mute, el.zoomBtn, el.kbBtn, el.frameBtn].forEach(b => {
                b.classList.remove('btn-primary');
                b.classList.add('btn-outline');
            });
        }

        if (kind === 'anim' && !exporting) {
            el.animLbl.textContent = c.animName;
            el.animParams.disabled = false;
            if (el.animParams.value !== c.paramsText) el.animParams.value = c.paramsText;
        } else {
            el.animLbl.textContent = 'Parameters';
            el.animParams.disabled = true;
            el.animParams.value = '';
        }

        el.zoomBar.hidden = !(vis && c?.zoom && !exporting);
        if (vis && c?.zoom) {
            el.zStart.value = c.zoom.start.toFixed(1);
            el.zDur.value = c.zoom.duration.toFixed(1);
            el.zScale.value = Math.round(c.zoom.scale * 100);
            el.zX.value = Math.round(c.zoom.x * 100);
            el.zY.value = Math.round(c.zoom.y * 100);
        }

        el.ttsGen.disabled = generatingTts || exporting || !ttsCues.length;
        el.play.textContent = playing ? 'Pause' : 'Play';
        el.play.disabled = exporting || generatingTts || !clips.length;
        el.stop.disabled = exporting || generatingTts || !clips.length;
        el.fs.disabled = exporting;
        el.exportBtn.textContent = exporting ? 'Cancel' : 'Render MP4';
        el.exportBtn.className = 'btn btn-sm ' + (exporting ? 'btn-danger' : 'btn-primary');
        el.exportBtn.disabled = generatingTts || (!clips.length && !exporting);
    }

    function renderAssets() {
        if (!assets.length) {
            el.assets.innerHTML = '<div class="list-empty">Add images, videos, or audio below.</div>';
            return;
        }
        el.assets.innerHTML = assets.map(a => {
            const icon = a.kind === 'video' ? '▶' : a.kind === 'audio' ? '♪' : '◼';
            return `<div class="file-item" data-asset="${a.id}" style="display:flex;align-items:center;gap:6px" title="Click to add ${esc(a.name)} to timeline">` +
                `<span style="color:var(--teal-700);font-weight:700;flex-shrink:0">${icon}</span>` +
                `<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(a.name)} <span style="opacity:.65">(${a.duration.toFixed(1)}s)</span></span>` +
                `<button type="button" data-del-asset="${a.id}" title="Remove media" style="border:0;background:none;color:var(--text-muted);cursor:pointer;font-size:1rem;line-height:1;padding:0 2px;flex-shrink:0">&times;</button>` +
                `</div>`;
        }).join('');
    }

    function renderTimeline() {
        const end = timelineEnd();
        const width = Math.max(el.tlScroll.clientWidth || 600, end * PX_PER_SEC);
        el.tlInner.style.width = `${width}px`;

        let rHtml = '';
        for (let s = 0; s <= end; s++) {
            const x = s * PX_PER_SEC;
            const major = s % 5 === 0;
            rHtml += `<div style="position:absolute;left:${x}px;bottom:0;width:1px;height:${major ? 10 : 5}px;background:${major ? 'var(--teal-700)' : 'var(--border)'};pointer-events:none"></div>`;
            if (major) rHtml += `<span style="position:absolute;left:${x + 4}px;top:2px;font-size:.625rem;font-weight:600;color:var(--text-muted);pointer-events:none">${s}s</span>`;
        }
        for (const q of ttsCues) {
            const x = q.time * PX_PER_SEC;
            rHtml += `<div title="${esc(fmtTime(q.time) + ' · ' + q.text)}" style="position:absolute;left:${x - 4}px;bottom:0;width:8px;height:8px;border-radius:50%;background:var(--amber);border:1px solid var(--ink)"></div>`;
        }
        el.ruler.innerHTML = rHtml;

        const ordered = [...clips].sort((a, b) => b.layer - a.layer);
        if (!ordered.length) {
            el.tracks.innerHTML = '<div class="hint" style="padding:18px 14px;font-size:.75rem">Upload media or click an animation on the left to place it on the timeline.</div>';
        } else {
            el.tracks.innerHTML = ordered.map(c => {
                const kind = clipKind(c), a = assetOf(c);
                const sel = c.id === selectedId;
                const left = c.start * PX_PER_SEC, w = Math.max(22, c.duration * PX_PER_SEC);
                const bg = sel ? 'var(--teal-900)' : kind === 'video' ? 'var(--teal-100)' : kind === 'audio' ? '#E4F7F6' : kind === 'anim' ? 'var(--surface-in)' : '#FDF3DC';
                const bd = sel ? 'var(--amber)' : kind === 'image' ? 'var(--amber)' : kind === 'anim' ? 'var(--teal-900)' : 'var(--teal-700)';
                const fg = sel ? '#fff' : 'var(--ink)';
                const prefix = kind === 'audio' ? '♪ ' : '';
                const label = kind === 'anim' ? c.animName : (a?.name || 'Clip');
                const badges = (c.trans ? ' ⇄' : '') + (c.zoom ? ' 🔍' : '');
                return `<div style="position:relative;height:26px">` +
                    `<div data-clip="${c.id}" style="position:absolute;left:${left}px;width:${w}px;height:26px;background:${bg};border:1.5px solid ${bd};border-radius:5px;color:${fg};font-size:.75rem;font-weight:600;display:flex;align-items:center;padding:0 8px;cursor:grab;overflow:hidden;white-space:nowrap">` +
                    `<span data-trim="l" style="position:absolute;left:0;top:0;bottom:0;width:6px;cursor:ew-resize"></span>` +
                    `<span style="overflow:hidden;text-overflow:ellipsis;pointer-events:none">${prefix}${esc(label)} (${c.duration.toFixed(1)}s)${badges}</span>` +
                    `<span data-trim="r" style="position:absolute;right:0;top:0;bottom:0;width:6px;cursor:ew-resize"></span>` +
                    `</div></div>`;
            }).join('');
        }
        updatePlayheadUI();
        syncInspector();
    }

    function seekTo(t) {
        currentTime = Math.max(0, t);
        syncAllMedia(false);
        drawCanvas();
        updatePlayheadUI();
    }

    // ── Adding/removing media, animations & timeline clips ───────────────
    function loadAssetFile(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            if (file.type.startsWith('video/')) {
                const v = document.createElement('video');
                v.preload = 'auto'; v.playsInline = true; v.muted = true;
                v.onloadedmetadata = () => resolve({
                    id: uid('m'), name: file.name, kind: 'video', url,
                    w: v.videoWidth || W, h: v.videoHeight || H,
                    duration: Math.max(0.5, Number.isFinite(v.duration) ? v.duration : 5)
                });
                v.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Could not load ${file.name}`)); };
                v.src = url;
            } else if (file.type.startsWith('audio/')) {
                const au = document.createElement('audio');
                au.preload = 'auto';
                au.onloadedmetadata = () => resolve({
                    id: uid('m'), name: file.name, kind: 'audio', url,
                    w: 0, h: 0,
                    duration: Math.max(0.5, Number.isFinite(au.duration) ? au.duration : 5)
                });
                au.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Could not load ${file.name}`)); };
                au.src = url;
            } else {
                const img = new Image();
                img.onload = () => resolve({
                    id: uid('m'), name: file.name, kind: 'image', url, img,
                    w: img.naturalWidth || 800, h: img.naturalHeight || 600,
                    duration: 5
                });
                img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Could not load ${file.name}`)); };
                img.src = url;
            }
        });
    }

    function addClipFromAsset(asset) {
        const overlapping = clips.some(c => isVisual(c) && currentTime >= c.start && currentTime < c.start + c.duration);
        const maxLayer = clips.reduce((m, c) => Math.max(m, c.layer), 0);
        const clip = {
            id: uid('c'), kind: asset.kind, assetId: asset.id,
            start: snapT(currentTime),
            duration: snapT(asset.kind === 'image' ? 5 : asset.duration),
            x: 0.5, y: 0.5,
            scale: (asset.kind !== 'audio' && overlapping) ? 0.45 : 1,
            trans: '', kenBurns: false, frame: false,
            layer: maxLayer + 1,
            muted: false,
            zoom: null,
            mediaEl: null, audioNode: null
        };
        if (asset.kind === 'video' || asset.kind === 'audio') {
            const m = document.createElement(asset.kind);
            m.preload = 'auto';
            if (asset.kind === 'video') m.playsInline = true;
            m.src = asset.url;
            m.onseeked = () => { if (!playing && !exporting) drawCanvas(); };
            m.onloadeddata = () => { if (!playing && !exporting) drawCanvas(); };
            clip.mediaEl = m;
        }
        clips.push(clip);
        selectedId = clip.id;
        renderTimeline();
        seekTo(clip.start);
    }

    function removeAsset(id) {
        const idx = assets.findIndex(a => a.id === id);
        if (idx < 0) return;
        const [removed] = assets.splice(idx, 1);
        for (const c of clips) {
            if (c.assetId === id && c.mediaEl) { c.mediaEl.pause(); c.mediaEl.src = ''; }
        }
        clips = clips.filter(c => c.assetId !== id);
        if (selectedId && !clips.some(c => c.id === selectedId)) selectedId = null;
        URL.revokeObjectURL(removed.url);
        renderAssets();
        renderTimeline();
        drawCanvas();
    }

    function addAnimClip(spec) {
        const maxLayer = clips.reduce((m, c) => Math.max(m, c.layer), 0);
        const start = spec.type === 'captions' ? 0 : snapT(currentTime);
        const duration = spec.type === 'captions' ? Math.max(10, Math.ceil(contentEnd() || spec.duration)) : spec.duration;
        const clip = {
            id: uid('c'), kind: 'anim', animType: spec.type, animName: spec.name, paramsText: spec.params,
            start, duration,
            x: spec.x ?? 0.5, y: spec.y ?? 0.5, scale: 1, trans: '', kenBurns: false, frame: false,
            layer: maxLayer + 1, muted: false, zoom: null, mediaEl: null, audioNode: null
        };
        clips.push(clip);
        selectedId = clip.id;
        renderTimeline();
        seekTo(start);
    }

    el.addMedia.onclick = () => el.fileIn.click();
    el.fileIn.onchange = async () => {
        const files = [...(el.fileIn.files || [])];
        el.fileIn.value = '';
        for (const f of files) {
            try { assets.push(await loadAssetFile(f)); }
            catch (e) { toast(e.message, true); }
        }
        renderAssets();
    };
    el.assets.onclick = e => {
        if (exporting) return;
        const delBtn = e.target.closest('[data-del-asset]');
        if (delBtn) { removeAsset(delBtn.dataset.delAsset); return; }
        const item = e.target.closest('[data-asset]');
        if (!item) return;
        const a = assets.find(x => x.id === item.dataset.asset);
        if (a) addClipFromAsset(a);
    };
    el.anims.onclick = e => {
        const item = e.target.closest('[data-anim]');
        if (!item || exporting) return;
        const spec = ANIMS.find(x => x.type === item.dataset.anim);
        if (spec) addAnimClip(spec);
    };
    el.animParams.oninput = () => {
        const c = selectedClip();
        if (c?.kind === 'anim') { c.paramsText = el.animParams.value; drawCanvas(); }
    };

    // ── Canvas drag (move, proportional resize, zoom target aim) ─────────
    const toCanvasPt = e => {
        const r = el.canvas.getBoundingClientRect();
        return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
    };

    el.canvas.addEventListener('pointerdown', e => {
        if (e.button !== 0 || exporting || playing || document.fullscreenElement === el.stage) return;
        const pt = toCanvasPt(e);
        const sel = selectedClip();
        if (sel && isVisual(sel) && currentTime >= sel.start && currentTime < sel.start + sel.duration) {
            if (sel.zoom && Math.hypot(pt.x - sel.zoom.x * W, pt.y - sel.zoom.y * H) <= 22) {
                canvasDrag = { mode: 'zoomTarget', clip: sel };
                return;
            }
            const { cx, cy, w, h } = clipRect(sel, currentTime);
            const x = cx - w / 2, y = cy - h / 2;
            const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
            if (corners.some(([hx, hy]) => Math.hypot(pt.x - hx, pt.y - hy) <= 18)) {
                canvasDrag = { mode: 'scale', clip: sel, cx, cy, startDist: Math.max(10, Math.hypot(pt.x - cx, pt.y - cy)), origScale: sel.scale };
                return;
            }
        }
        const hit = clips
            .filter(c => isVisual(c) && currentTime >= c.start && currentTime < c.start + c.duration)
            .sort((a, b) => b.layer - a.layer)
            .find(c => {
                const { cx, cy, w, h } = clipRect(c, currentTime);
                return pt.x >= cx - w / 2 && pt.x <= cx + w / 2 && pt.y >= cy - h / 2 && pt.y <= cy + h / 2;
            });
        if (hit) {
            selectedId = hit.id;
            if (hit.kind === 'anim') setSideTab('anim');
            canvasDrag = { mode: 'move', clip: hit, startX: pt.x, startY: pt.y, origX: hit.x, origY: hit.y };
            renderTimeline();
            drawCanvas();
        } else {
            selectedId = null;
            renderTimeline();
            drawCanvas();
        }
    });

    // ── Timeline pointer interactions (scrub, move, trim) ────────────────
    el.tlInner.addEventListener('pointerdown', e => {
        if (e.button !== 0 || exporting) return;
        const r = el.tlInner.getBoundingClientRect();
        const tAt = cx => Math.max(0, (cx - r.left) / PX_PER_SEC);

        const trimEl = e.target.closest('[data-trim]');
        const clipEl = e.target.closest('[data-clip]');
        if (clipEl) {
            const c = clips.find(x => x.id === clipEl.dataset.clip);
            if (!c) return;
            selectedId = c.id;
            if (c.kind === 'anim') setSideTab('anim');
            if (playing) pause();
            if (currentTime < c.start || currentTime >= c.start + c.duration) currentTime = c.start;
            tlDrag = {
                mode: trimEl ? (trimEl.dataset.trim === 'l' ? 'trimL' : 'trimR') : 'move',
                clip: c, startClientX: e.clientX, origStart: c.start, origDur: c.duration
            };
            renderTimeline();
            seekTo(currentTime);
            return;
        }
        if (e.target.closest('#ve-ruler') || e.target === el.tracks) {
            if (playing) pause();
            tlDrag = { mode: 'scrub' };
            seekTo(snapT(tAt(e.clientX)));
        }
    });

    const onMove = e => {
        if (!root.isConnected) return;
        if (canvasDrag) {
            const pt = toCanvasPt(e);
            const c = canvasDrag.clip;
            if (canvasDrag.mode === 'zoomTarget' && c.zoom) {
                c.zoom.x = Number(Math.min(1, Math.max(0, pt.x / W)).toFixed(3));
                c.zoom.y = Number(Math.min(1, Math.max(0, pt.y / H)).toFixed(3));
            } else if (canvasDrag.mode === 'move') {
                let nx = canvasDrag.origX + (pt.x - canvasDrag.startX) / W;
                let ny = canvasDrag.origY + (pt.y - canvasDrag.startY) / H;
                if (Math.abs(nx - 0.5) < 0.015) nx = 0.5;
                if (Math.abs(ny - 0.5) < 0.015) ny = 0.5;
                c.x = Number(nx.toFixed(3));
                c.y = Number(ny.toFixed(3));
            } else {
                const dist = Math.hypot(pt.x - canvasDrag.cx, pt.y - canvasDrag.cy);
                c.scale = Number(Math.max(0.05, Math.min(4, canvasDrag.origScale * (dist / canvasDrag.startDist))).toFixed(3));
            }
            syncInspector();
            drawCanvas();
        } else if (tlDrag) {
            if (tlDrag.mode === 'scrub') {
                const r = el.tlInner.getBoundingClientRect();
                seekTo(snapT((e.clientX - r.left) / PX_PER_SEC));
            } else {
                const dt = (e.clientX - tlDrag.startClientX) / PX_PER_SEC;
                const c = tlDrag.clip, a = assetOf(c);
                const maxMedia = (a?.kind === 'video' || a?.kind === 'audio') ? a.duration : Infinity;
                if (tlDrag.mode === 'move') {
                    c.start = snapT(Math.max(0, tlDrag.origStart + dt));
                } else if (tlDrag.mode === 'trimR') {
                    c.duration = snapT(Math.min(maxMedia, Math.max(0.3, tlDrag.origDur + dt)));
                } else {
                    const end = tlDrag.origStart + tlDrag.origDur;
                    const ns = snapT(Math.min(end - 0.3, Math.max(0, tlDrag.origStart + dt)));
                    const nd = snapT(end - ns);
                    if (nd <= maxMedia) { c.start = ns; c.duration = nd; }
                }
                renderTimeline();
                drawCanvas();
            }
        }
    };
    const onUp = () => {
        if (canvasDrag) { canvasDrag = null; drawCanvas(); }
        if (tlDrag) { tlDrag = null; }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    // ── Inspector, tabs, fullscreen & toolbar controls ───────────────────
    root.addEventListener('click', e => {
        const tBtn = e.target.closest('[data-tab]');
        if (tBtn) setSideTab(tBtn.dataset.tab);
    });

    el.ttsScript.oninput = () => {
        ttsCues = parseTtsScript(el.ttsScript.value);
        renderTimeline();
        drawCanvas();
    };
    el.ttsRate.onchange = () => { updatePlayheadUI(); drawCanvas(); };
    el.ttsVoice.onchange = () => { disposeTtsPlayers(); updatePlayheadUI(); };
    el.ttsGen.onclick = async () => {
        ensureAudio();
        if (audioCtx?.state === 'suspended') await audioCtx.resume().catch(() => {});
        if (await prepareTtsAudio()) toast('Voice audio ready.');
    };

    el.start.onchange = () => { const c = selectedClip(); if (c) { c.start = snapT(parseFloat(el.start.value) || 0); renderTimeline(); seekTo(c.start); } };
    el.dur.onchange = () => {
        const c = selectedClip(), a = c && assetOf(c);
        if (!c) return;
        const maxMedia = (a?.kind === 'video' || a?.kind === 'audio') ? a.duration : Infinity;
        c.duration = snapT(Math.min(maxMedia, Math.max(0.3, parseFloat(el.dur.value) || 1)));
        renderTimeline(); drawCanvas();
    };
    el.scale.onchange = () => {
        const c = selectedClip();
        if (c) { c.scale = Math.max(0.05, Math.min(4, (parseFloat(el.scale.value) || 100) / 100)); syncInspector(); drawCanvas(); }
    };
    el.x.onchange = () => { const c = selectedClip(); if (c) { c.x = (parseFloat(el.x.value) || 0) / 100; drawCanvas(); } };
    el.y.onchange = () => { const c = selectedClip(); if (c) { c.y = (parseFloat(el.y.value) || 0) / 100; drawCanvas(); } };
    el.trans.onchange = () => { const c = selectedClip(); if (c) { c.trans = el.trans.value; renderTimeline(); drawCanvas(); } };
    el.fit.onclick = () => { const c = selectedClip(); if (c) { c.x = 0.5; c.y = 0.5; c.scale = 1; syncInspector(); drawCanvas(); } };
    el.kbBtn.onclick = () => { const c = selectedClip(); if (c && isMediaVisual(c)) { c.kenBurns = !c.kenBurns; syncInspector(); drawCanvas(); } };
    el.frameBtn.onclick = () => { const c = selectedClip(); if (c && isMediaVisual(c)) { c.frame = !c.frame; syncInspector(); drawCanvas(); } };
    el.mute.onclick = () => { const c = selectedClip(); if (c) { c.muted = !c.muted; syncInspector(); syncAllMedia(playing); } };

    el.zoomBtn.onclick = () => {
        const c = selectedClip();
        if (!c || !isVisual(c)) return;
        if (c.zoom) {
            c.zoom = null;
        } else {
            const zStart = (currentTime >= c.start && currentTime < c.start + c.duration) ? snapT(currentTime) : c.start;
            c.zoom = { start: zStart, duration: snapT(Math.min(3, Math.max(1, c.start + c.duration - zStart))), x: 0.5, y: 0.5, scale: 2 };
        }
        renderTimeline(); drawCanvas();
    };
    el.zStart.onchange = () => { const c = selectedClip(); if (c?.zoom) { c.zoom.start = snapT(parseFloat(el.zStart.value) || 0); syncInspector(); drawCanvas(); } };
    el.zDur.onchange = () => { const c = selectedClip(); if (c?.zoom) { c.zoom.duration = snapT(Math.max(0.5, parseFloat(el.zDur.value) || 2)); syncInspector(); drawCanvas(); } };
    el.zScale.onchange = () => { const c = selectedClip(); if (c?.zoom) { c.zoom.scale = Math.max(1.1, Math.min(4, (parseFloat(el.zScale.value) || 200) / 100)); syncInspector(); drawCanvas(); } };
    el.zX.onchange = () => { const c = selectedClip(); if (c?.zoom) { c.zoom.x = Math.min(1, Math.max(0, (parseFloat(el.zX.value) || 50) / 100)); drawCanvas(); } };
    el.zY.onchange = () => { const c = selectedClip(); if (c?.zoom) { c.zoom.y = Math.min(1, Math.max(0, (parseFloat(el.zY.value) || 50) / 100)); drawCanvas(); } };

    function reorder(dir) {
        const c = selectedClip();
        if (!c) return;
        const sorted = [...clips].sort((a, b) => a.layer - b.layer);
        const idx = sorted.indexOf(c);
        const swap = dir === 'front' ? idx + 1 : idx - 1;
        if (swap < 0 || swap >= sorted.length) return;
        [sorted[idx], sorted[swap]] = [sorted[swap], sorted[idx]];
        sorted.forEach((it, i) => { it.layer = i + 1; });
        renderTimeline(); drawCanvas();
    }
    el.front.onclick = () => reorder('front');
    el.back.onclick = () => reorder('back');

    function deleteClip() {
        if (!selectedId || exporting) return;
        const c = selectedClip();
        if (c?.mediaEl) { c.mediaEl.pause(); c.mediaEl.src = ''; }
        clips = clips.filter(x => x.id !== selectedId);
        selectedId = null;
        renderTimeline(); drawCanvas();
    }
    el.del.onclick = deleteClip;

    const onFsChange = () => {
        const isFs = document.fullscreenElement === el.stage;
        el.stage.style.background = isFs ? '#000' : 'var(--surface-card)';
        el.fs.textContent = isFs ? 'Exit Full' : 'Fullscreen';
        drawCanvas();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    el.fs.onclick = () => {
        if (document.fullscreenElement === el.stage) document.exitFullscreen?.();
        else el.stage.requestFullscreen?.().catch(() => {});
    };

    // ── Playback & 1080p MP4 rendering ───────────────────────────────────
    function pause() {
        playing = false;
        cancelAnimationFrame(rafId);
        syncAllMedia(false);
        syncInspector();
        drawCanvas();
    }

    async function play() {
        if (playing || exporting || generatingTts || !clips.length) return;
        ensureAudio();
        if (audioCtx?.state === 'suspended') await audioCtx.resume().catch(() => {});
        if (ttsCues.length && !(await prepareTtsAudio())) return;
        for (const c of clips) bindClipAudio(c);
        for (const p of ttsPlayers) bindClipAudio(p);
        if (speakerGain) speakerGain.gain.value = 1;

        if (currentTime >= contentEnd()) currentTime = 0;
        playing = true;
        playOrigin = performance.now() - currentTime * 1000;
        syncInspector();

        const loop = now => {
            if (!playing) return;
            currentTime = (now - playOrigin) / 1000;
            if (currentTime >= contentEnd()) {
                currentTime = 0;
                pause();
                updatePlayheadUI();
                return;
            }
            syncAllMedia(true);
            drawCanvas();
            updatePlayheadUI();
            rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
    }

    el.play.onclick = () => (playing ? pause() : play());
    el.stop.onclick = () => { if (playing) pause(); seekTo(0); };

    function downloadBlob(blob, filename) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }

    async function exportMp4() {
        if (exporting) {
            exporting = false;
            cancelAnimationFrame(rafId);
            if (activeRecorder && activeRecorder.state !== 'inactive') activeRecorder.stop();
            return;
        }
        if (generatingTts) return;
        if (!clips.length) return toast('Add at least one clip to the timeline first.', true);
        if (playing) pause();

        ensureAudio();
        if (audioCtx?.state === 'suspended') await audioCtx.resume().catch(() => {});
        if (ttsCues.length && !(await prepareTtsAudio())) return;

        const total = contentEnd();
        const hasAudio = clips.some(c => (clipKind(c) === 'video' || clipKind(c) === 'audio') && !c.muted) || ttsPlayers.length > 0;
        const candidates = hasAudio
            ? [
                'video/mp4;codecs=avc1.64002A,mp4a.40.2',
                'video/mp4;codecs=avc1.4D402A,mp4a.40.2',
                'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
                'video/mp4;codecs=avc1,mp4a.40.2',
                'video/mp4;codecs=avc1,opus',
                'video/mp4',
                'video/webm;codecs=vp9,opus',
                'video/webm'
            ]
            : [
                'video/mp4;codecs=avc1.64002A',
                'video/mp4;codecs=avc1.4D402A',
                'video/mp4;codecs=avc1.42E01E',
                'video/mp4;codecs=avc1',
                'video/mp4',
                'video/webm;codecs=vp9',
                'video/webm'
            ];
        const mimeType = candidates.find(t => window.MediaRecorder?.isTypeSupported(t)) || '';
        if (!mimeType.includes('mp4')) toast('Browser lacks native MP4 recording — exporting WebM instead.', true);

        exporting = true;
        currentTime = 0;
        syncInspector();
        el.status.textContent = 'Preparing…';

        let canvasStream = null;
        try {
            if (hasAudio) {
                exportDest = audioCtx.createMediaStreamDestination();
                if (speakerGain) speakerGain.gain.value = 0;
                for (const c of clips) {
                    bindClipAudio(c);
                    if (c.audioNode) c.audioNode.gain.connect(exportDest);
                }
                for (const p of ttsPlayers) {
                    bindClipAudio(p);
                    if (p.audioNode) p.audioNode.gain.connect(exportDest);
                }
            }

            syncAllMedia(false);
            drawCanvas();
            canvasStream = el.canvas.captureStream(30);
            const stream = hasAudio && exportDest
                ? new MediaStream([...canvasStream.getVideoTracks(), ...exportDest.stream.getAudioTracks()])
                : canvasStream;

            const chunks = [];
            const rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: BITRATE } : { videoBitsPerSecond: BITRATE });
            activeRecorder = rec;
            rec.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };

            const done = new Promise(res => { rec.onstop = res; });
            rec.start(250);
            const t0 = performance.now();

            await new Promise(resolve => {
                const step = now => {
                    if (!exporting || !root.isConnected) return resolve(false);
                    currentTime = (now - t0) / 1000;
                    if (currentTime >= total) return resolve(true);
                    syncAllMedia(true);
                    drawCanvas();
                    updatePlayheadUI();
                    el.status.textContent = `Rendering ${Math.min(99, Math.round((currentTime / total) * 100))}%`;
                    rafId = requestAnimationFrame(step);
                };
                rafId = requestAnimationFrame(step);
            }).then(completed => {
                for (const c of clips) c.mediaEl?.pause();
                for (const p of ttsPlayers) p.mediaEl?.pause();
                if (rec.state !== 'inactive') rec.stop();
                return done.then(() => completed);
            }).then(completed => {
                if (completed && chunks.length) {
                    const outType = rec.mimeType || mimeType || 'video/mp4';
                    const ext = outType.includes('mp4') ? 'mp4' : 'webm';
                    downloadBlob(new Blob(chunks, { type: outType }), `${cleanFile(projectName)}.${ext}`);
                    toast(`Rendered ${ext.toUpperCase()} ready.`);
                }
            });
        } catch (e) {
            toast('Render failed: ' + (e.message || e), true);
        } finally {
            exporting = false;
            activeRecorder = null;
            canvasStream?.getTracks().forEach(t => t.stop());
            if (exportDest) {
                for (const c of clips) { try { c.audioNode?.gain.disconnect(exportDest); } catch {} }
                for (const p of ttsPlayers) { try { p.audioNode?.gain.disconnect(exportDest); } catch {} }
                exportDest = null;
            }
            if (speakerGain) speakerGain.gain.value = 1;
            el.status.textContent = '';
            seekTo(0);
            syncInspector();
        }
    }
    el.exportBtn.onclick = exportMp4;

    // ── Title rename & keyboard shortcuts ────────────────────────────────
    let cancelTitle = false;
    el.titleView.onclick = () => {
        el.titleIn.value = projectName;
        el.titleView.style.display = 'none';
        el.titleIn.style.display = 'block';
        el.titleIn.focus(); el.titleIn.select();
    };
    el.titleIn.onblur = () => {
        el.titleIn.style.display = 'none';
        el.titleView.style.display = '';
        if (!cancelTitle) projectName = el.titleIn.value.trim() || 'Untitled Video';
        cancelTitle = false;
        el.titleView.textContent = projectName;
    };
    el.titleIn.onkeydown = e => {
        if (e.key === 'Enter') { e.preventDefault(); el.titleIn.blur(); }
        else if (e.key === 'Escape') { cancelTitle = true; el.titleIn.blur(); }
    };

    const onKey = e => {
        if (!root.isConnected) return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
        if (e.key === ' ') { e.preventDefault(); if (!exporting) (playing ? pause() : play()); }
        else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) { e.preventDefault(); deleteClip(); }
    };
    document.addEventListener('keydown', onKey);

    cleanupWork = async () => {
        exporting = false;
        if (playing) pause();
        if (document.fullscreenElement === el.stage) document.exitFullscreen?.().catch(() => {});
        if (activeRecorder && activeRecorder.state !== 'inactive') activeRecorder.stop();
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('fullscreenchange', onFsChange);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        disposeTtsPlayers();
        for (const c of clips) { if (c.mediaEl) { c.mediaEl.pause(); c.mediaEl.src = ''; } }
        for (const a of assets) URL.revokeObjectURL(a.url);
        for (const w of wavCache.values()) URL.revokeObjectURL(w.url);
        wavCache.clear();
        try { await audioCtx?.close(); } catch {}
    };

    renderAssets();
    renderTimeline();
    drawCanvas();
}
