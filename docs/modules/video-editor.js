export const meta = { title: 'Video Studio' };

/* ─────────────────────────────────────────────────────────────────────────
   Video Studio — minimalistic timeline video creator in pure HTML5/JS.
   Supports images, videos, audio tracks, proportional canvas layout,
   smooth zoom highlights, timed TTS voiceover, and 1080p MP4 export.
   ───────────────────────────────────────────────────────────────────────── */

const PRESETS = {
    '16:9': { w: 1920, h: 1080 },
    '9:16': { w: 1080, h: 1920 },
    '1:1':  { w: 1080, h: 1080 }
};
const PX_PER_SEC = 48;
const BITRATE = 14_000_000;
const snapT = t => Math.max(0, Math.round(t * 10) / 10);
const ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const fmtTime = s => {
    s = Math.max(0, s);
    const m = Math.floor(s / 60), sec = Math.floor(s % 60), ds = Math.floor((s % 1) * 10);
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${ds}`;
};
const cleanFile = s => (s || '').trim().replace(/[\\:*?"<>|]/g, '-').replace(/[. ]+$/, '') || 'Video';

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
                <div class="banner-main" style="display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap">
                    <span id="ve-title-view" class="banner-title" title="Click to rename">Training Video</span>
                    <input type="text" id="ve-title-input" class="banner-title-input" style="display:none;max-width:220px" spellcheck="false" placeholder="Video name">
                    <div class="seg" role="group" aria-label="Aspect ratio">
                        <button type="button" data-ratio="16:9" class="on">16:9</button><button type="button" data-ratio="9:16">9:16</button><button type="button" data-ratio="1:1">1:1</button>
                    </div>
                </div>
                <div class="banner-actions">
                    <span class="banner-status" id="ve-status"></span>
                    <button class="btn btn-outline btn-sm" id="ve-play" title="Play / Pause preview">Play</button>
                    <button class="btn btn-outline btn-sm" id="ve-stop" title="Stop and rewind to 0s">Stop</button>
                    <button class="btn btn-primary btn-sm" id="ve-export" title="Render and download 1080p MP4">Render MP4</button>
                </div>
            </div>

            <div class="toolbar">
                <div class="toolbar-group">
                    <span class="toolbar-label">Clip</span>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Start <input type="number" id="ve-start" class="input" min="0" step="0.1" style="width:64px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Dur <input type="number" id="ve-dur" class="input" min="0.3" step="0.1" style="width:64px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Scale% <input type="number" id="ve-scale" class="input" min="5" max="400" step="5" style="width:62px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">X% <input type="number" id="ve-x" class="input" min="-50" max="150" step="1" style="width:56px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                    <label class="hint" style="display:flex;align-items:center;gap:4px;font-size:.75rem">Y% <input type="number" id="ve-y" class="input" min="-50" max="150" step="1" style="width:56px;height:28px;padding:0 6px;font-size:.75rem" disabled></label>
                </div>
                <div class="toolbar-sep"></div>
                <div class="toolbar-group">
                    <button class="btn btn-outline btn-sm" id="ve-fit" style="height:28px" title="Fit clip to frame and center" disabled>Fit</button>
                    <button class="btn btn-outline btn-sm" id="ve-zoom" style="height:28px" title="Toggle smooth zoom-in highlight" disabled>Zoom</button>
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

            <div style="flex:1;min-height:0;display:grid;grid-template-columns:240px 1fr;gap:12px">
                <div class="file-panel" style="min-height:0">
                    <div class="panel-actions" style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                        <div class="seg" style="height:26px">
                            <button type="button" data-tab="media" class="on" style="padding:0 10px;font-size:.7rem">Media</button><button type="button" data-tab="voice" style="padding:0 10px;font-size:.7rem">Voice (TTS)</button>
                        </div>
                        <span class="hint" id="ve-tab-hint" style="font-size:.6875rem">Click to add</span>
                    </div>

                    <div id="ve-pane-media" style="flex:1;min-height:0;display:flex;flex-direction:column">
                        <div class="file-list" id="ve-assets"><div class="list-empty">Add images, videos, or audio below.</div></div>
                        <div class="action-row" style="border-top:1px solid var(--border)">
                            <button type="button" class="btn-dashed" id="ve-add-media">+ Add Media</button>
                            <input type="file" id="ve-file-in" accept="image/*,video/*,audio/*" multiple hidden>
                        </div>
                    </div>

                    <div id="ve-pane-voice" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;padding:10px" hidden>
                        <select id="ve-tts-voice" class="input" style="height:30px;font-size:.75rem;padding:0 6px" title="Browser TTS voice"></select>
                        <label class="hint" style="display:flex;align-items:center;justify-content:space-between;font-size:.75rem">
                            <span>Speed</span>
                            <input type="number" id="ve-tts-rate" class="input" value="1" min="0.5" max="2" step="0.1" style="width:68px;height:28px;padding:0 6px;font-size:.75rem">
                        </label>
                        <textarea id="ve-tts-script" class="editor-textarea" style="padding:10px;font-size:.75rem;line-height:1.45" spellcheck="false" placeholder="00:00 Welcome to the guide&#10;00:04.5 Click Settings here&#10;00:09 Save and close"></textarea>
                        <div class="hint" style="font-size:.6875rem;line-height:1.3">Format: <code>MM:SS Text</code> per line. Plays at each timestamp; share system audio on render to record TTS.</div>
                    </div>
                </div>

                <div style="display:flex;align-items:center;justify-content:center;min-height:0;min-width:0;padding:12px;background:var(--surface-card);border:1px solid var(--border);border-radius:var(--r);box-shadow:var(--shadow);overflow:hidden">
                    <canvas id="ve-canvas" style="max-width:100%;max-height:100%;background:#000;border-radius:4px;box-shadow:var(--shadow-md);touch-action:none;cursor:default"></canvas>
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
        play: $('#ve-play'), stop: $('#ve-stop'), exportBtn: $('#ve-export'),
        start: $('#ve-start'), dur: $('#ve-dur'), scale: $('#ve-scale'), x: $('#ve-x'), y: $('#ve-y'),
        fit: $('#ve-fit'), zoomBtn: $('#ve-zoom'), mute: $('#ve-mute'), front: $('#ve-front'), back: $('#ve-back'), del: $('#ve-del'),
        zoomBar: $('#ve-zoom-bar'), zStart: $('#ve-z-start'), zDur: $('#ve-z-dur'), zScale: $('#ve-z-scale'), zX: $('#ve-z-x'), zY: $('#ve-z-y'),
        paneMedia: $('#ve-pane-media'), paneVoice: $('#ve-pane-voice'), tabHint: $('#ve-tab-hint'),
        assets: $('#ve-assets'), addMedia: $('#ve-add-media'), fileIn: $('#ve-file-in'),
        ttsVoice: $('#ve-tts-voice'), ttsRate: $('#ve-tts-rate'), ttsScript: $('#ve-tts-script'),
        canvas: $('#ve-canvas'), time: $('#ve-time'),
        tlScroll: $('#ve-tl-scroll'), tlInner: $('#ve-tl-inner'), ruler: $('#ve-ruler'), tracks: $('#ve-tracks'), playhead: $('#ve-playhead')
    };
    const ctx = el.canvas.getContext('2d');

    // ── State ────────────────────────────────────────────────────────────
    let projectName = 'Training Video';
    let ratio = '16:9';
    const assets = [];   // { id, name, kind: 'image'|'video'|'audio', url, img, w, h, duration }
    let clips = [];      // { id, assetId, start, duration, x, y, scale, layer, muted, zoom, mediaEl, audioNode }
    let selectedId = null;
    let currentTime = 0;
    let playing = false, exporting = false, rafId = 0, playOrigin = 0;
    let canvasDrag = null, tlDrag = null;
    let audioCtx = null, speakerGain = null, exportDest = null, activeRecorder = null;
    let ttsVoices = [], ttsCues = [], spokenCues = new Set();

    const dims = () => PRESETS[ratio];
    const assetOf = c => assets.find(a => a.id === c.assetId);
    const selectedClip = () => clips.find(c => c.id === selectedId) || null;
    const isVisual = c => { const k = assetOf(c)?.kind; return k === 'image' || k === 'video'; };
    const contentEnd = () => {
        const clipMax = clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
        const ttsMax = ttsCues.reduce((m, q) => Math.max(m, q.time + Math.max(2, q.text.length * 0.08)), 0);
        return Math.max(clipMax, clips.length ? ttsMax : 0);
    };
    const timelineEnd = () => Math.max(15, Math.ceil(contentEnd() + 3));

    function clipZoomFactor(c, t) {
        const z = c.zoom;
        if (!z || t < z.start || t > z.start + z.duration || z.duration <= 0) return 0;
        const p = (t - z.start) / z.duration;
        if (p < 0.2) return ease(p / 0.2);
        if (p > 0.8) return ease((1 - p) / 0.2);
        return 1;
    }

    function clipRect(c, t = currentTime) {
        const a = assetOf(c);
        const { w: W, h: H } = dims();
        const nw = a?.w || 320, nh = a?.h || 180;
        const base = Math.min(W / nw, H / nh);
        const baseW = Math.max(16, nw * base * c.scale);
        const baseH = Math.max(16, nh * base * c.scale);
        const k = clipZoomFactor(c, t);
        if (!k || !c.zoom) return { cx: c.x * W, cy: c.y * H, w: baseW, h: baseH };

        const m = 1 + (c.zoom.scale - 1) * k;
        const w = baseW * m, h = baseH * m;
        let cx = c.x * W + (0.5 - c.zoom.x) * W * (m - 1);
        let cy = c.y * H + (0.5 - c.zoom.y) * H * (m - 1);
        // Keep full-frame clips clamped to canvas edges during zoom so no black gaps appear
        if (w >= W) cx = Math.min(w / 2, Math.max(W - w / 2, cx));
        if (h >= H) cy = Math.min(h / 2, Math.max(H - h / 2, cy));
        return { cx, cy, w, h };
    }

    function applyCanvasSize() {
        const { w, h } = dims();
        el.canvas.width = w;
        el.canvas.height = h;
        el.canvas.style.aspectRatio = `${w} / ${h}`;
    }

    // ── TTS voices & script parsing ──────────────────────────────────────
    function loadVoices() {
        if (!window.speechSynthesis) return;
        ttsVoices = speechSynthesis.getVoices();
        const cur = el.ttsVoice.value;
        el.ttsVoice.innerHTML = ttsVoices.length
            ? ttsVoices.map((v, i) => `<option value="${i}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')
            : '<option value="">Default voice</option>';
        if (cur && ttsVoices[cur]) el.ttsVoice.value = cur;
    }
    window.speechSynthesis?.addEventListener?.('voiceschanged', loadVoices);
    loadVoices();

    function triggerTtsAt(t) {
        if (!window.speechSynthesis || !ttsCues.length) return;
        const voice = ttsVoices[parseInt(el.ttsVoice.value, 10)] || null;
        const rate = Math.min(2, Math.max(0.5, parseFloat(el.ttsRate.value) || 1));
        ttsCues.forEach((cue, idx) => {
            if (!spokenCues.has(idx) && t >= cue.time && t < cue.time + 0.6) {
                spokenCues.add(idx);
                const u = new SpeechSynthesisUtterance(cue.text);
                if (voice) u.voice = voice;
                u.rate = rate;
                speechSynthesis.speak(u);
            }
        });
    }

    // ── Audio graph (for video + audio clips during preview & MP4 export) ─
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
        const active = t >= c.start && t < c.start + c.duration;
        if (c.audioNode) c.audioNode.gain.gain.value = (active && !c.muted) ? 1 : 0;
        m.muted = c.audioNode ? false : c.muted;
        if (!active) {
            if (!m.paused) m.pause();
            return;
        }
        const target = Math.min(Math.max(0, t - c.start), Math.max(0, (m.duration || c.duration) - 0.05));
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
    }

    // ── Canvas drawing (preview + export share exact same renderer) ──────
    function drawCanvas() {
        const { w: W, h: H } = dims();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, W, H);

        const active = clips
            .filter(c => isVisual(c) && currentTime >= c.start && currentTime < c.start + c.duration)
            .sort((a, b) => a.layer - b.layer);

        for (const c of active) {
            const a = assetOf(c);
            const media = c.mediaEl || a?.img;
            if (!media) continue;
            if (c.mediaEl && c.mediaEl.readyState < 2) continue;
            const { cx, cy, w, h } = clipRect(c, currentTime);
            ctx.drawImage(media, cx - w / 2, cy - h / 2, w, h);
        }

        if (exporting) return;

        // Subtle snap guides while dragging near canvas center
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

        // Selection box, corner handles, and optional zoom target crosshair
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
    function updatePlayheadUI() {
        el.playhead.style.left = `${currentTime * PX_PER_SEC}px`;
        el.time.textContent = `${fmtTime(currentTime)} / ${fmtTime(contentEnd())}`;
    }

    function syncInspector() {
        const c = selectedClip(), a = c ? assetOf(c) : null;
        const vis = !!c && isVisual(c);
        const off = !c || exporting;
        el.start.disabled = off;
        el.dur.disabled = off;
        el.del.disabled = off;
        [el.scale, el.x, el.y, el.fit, el.zoomBtn, el.front, el.back].forEach(n => { n.disabled = off || !vis; });
        el.mute.disabled = off || (a?.kind !== 'video' && a?.kind !== 'audio');

        if (c) {
            el.start.value = c.start.toFixed(1);
            el.dur.value = c.duration.toFixed(1);
            el.scale.value = vis ? Math.round(c.scale * 100) : '';
            el.x.value = vis ? Math.round(c.x * 100) : '';
            el.y.value = vis ? Math.round(c.y * 100) : '';
            el.mute.textContent = c.muted ? 'Unmute' : 'Mute';
            el.mute.classList.toggle('btn-primary', c.muted);
            el.mute.classList.toggle('btn-outline', !c.muted);
            el.zoomBtn.classList.toggle('btn-primary', !!c.zoom);
            el.zoomBtn.classList.toggle('btn-outline', !c.zoom);
        } else {
            [el.start, el.dur, el.scale, el.x, el.y].forEach(n => { n.value = ''; });
            el.mute.textContent = 'Mute';
            el.mute.classList.remove('btn-primary'); el.mute.classList.add('btn-outline');
            el.zoomBtn.classList.remove('btn-primary'); el.zoomBtn.classList.add('btn-outline');
        }

        el.zoomBar.hidden = !(vis && c?.zoom && !exporting);
        if (vis && c?.zoom) {
            el.zStart.value = c.zoom.start.toFixed(1);
            el.zDur.value = c.zoom.duration.toFixed(1);
            el.zScale.value = Math.round(c.zoom.scale * 100);
            el.zX.value = Math.round(c.zoom.x * 100);
            el.zY.value = Math.round(c.zoom.y * 100);
        }

        el.play.textContent = playing ? 'Pause' : 'Play';
        el.play.disabled = exporting || !clips.length;
        el.stop.disabled = exporting || !clips.length;
        el.exportBtn.textContent = exporting ? 'Cancel' : 'Render MP4';
        el.exportBtn.className = 'btn btn-sm ' + (exporting ? 'btn-danger' : 'btn-primary');
        el.exportBtn.disabled = !clips.length && !exporting;
    }

    function renderAssets() {
        if (!assets.length) {
            el.assets.innerHTML = '<div class="list-empty">Add images, videos, or audio below.</div>';
            return;
        }
        el.assets.innerHTML = assets.map(a => {
            const icon = a.kind === 'video' ? '▶' : a.kind === 'audio' ? '♪' : '◼';
            return `<div class="file-item" data-asset="${a.id}" title="Click to add ${esc(a.name)} to timeline">` +
                `<span style="color:var(--teal-700);font-weight:700;margin-right:4px">${icon}</span>` +
                `${esc(a.name)} <span style="opacity:.65">(${a.duration.toFixed(1)}s)</span></div>`;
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
            el.tracks.innerHTML = '<div class="hint" style="padding:18px 14px;font-size:.75rem">Upload images, videos, or audio on the left and click an item to place it on the timeline.</div>';
        } else {
            el.tracks.innerHTML = ordered.map(c => {
                const a = assetOf(c);
                const sel = c.id === selectedId;
                const left = c.start * PX_PER_SEC, w = Math.max(22, c.duration * PX_PER_SEC);
                const bg = sel ? 'var(--teal-900)' : a?.kind === 'video' ? 'var(--teal-100)' : a?.kind === 'audio' ? '#E4F7F6' : '#FDF3DC';
                const bd = sel ? 'var(--amber)' : a?.kind === 'image' ? 'var(--amber)' : 'var(--teal-700)';
                const fg = sel ? '#fff' : 'var(--ink)';
                const prefix = a?.kind === 'audio' ? '♪ ' : '';
                const zMark = c.zoom ? ' 🔍' : '';
                return `<div style="position:relative;height:26px">` +
                    `<div data-clip="${c.id}" style="position:absolute;left:${left}px;width:${w}px;height:26px;background:${bg};border:1.5px solid ${bd};border-radius:5px;color:${fg};font-size:.75rem;font-weight:600;display:flex;align-items:center;padding:0 8px;cursor:grab;overflow:hidden;white-space:nowrap">` +
                    `<span data-trim="l" style="position:absolute;left:0;top:0;bottom:0;width:6px;cursor:ew-resize"></span>` +
                    `<span style="overflow:hidden;text-overflow:ellipsis;pointer-events:none">${prefix}${esc(a?.name || 'Clip')} (${c.duration.toFixed(1)}s)${zMark}</span>` +
                    `<span data-trim="r" style="position:absolute;right:0;top:0;bottom:0;width:6px;cursor:ew-resize"></span>` +
                    `</div></div>`;
            }).join('');
        }
        updatePlayheadUI();
        syncInspector();
    }

    function seekTo(t) {
        currentTime = Math.max(0, t);
        spokenCues.clear();
        window.speechSynthesis?.cancel();
        syncAllMedia(false);
        drawCanvas();
        updatePlayheadUI();
    }

    // ── Adding media & timeline clips ────────────────────────────────────
    function loadAssetFile(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            if (file.type.startsWith('video/')) {
                const v = document.createElement('video');
                v.preload = 'auto'; v.playsInline = true; v.muted = true;
                v.onloadedmetadata = () => resolve({
                    id: uid('m'), name: file.name, kind: 'video', url,
                    w: v.videoWidth || 1920, h: v.videoHeight || 1080,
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
            id: uid('c'), assetId: asset.id,
            start: snapT(currentTime),
            duration: snapT(asset.kind === 'image' ? 5 : asset.duration),
            x: 0.5, y: 0.5,
            scale: (asset.kind !== 'audio' && overlapping) ? 0.45 : 1,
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
        const item = e.target.closest('[data-asset]');
        if (!item || exporting) return;
        const a = assets.find(x => x.id === item.dataset.asset);
        if (a) addClipFromAsset(a);
    };

    // ── Canvas drag (move, proportional resize, zoom target aim) ─────────
    const toCanvasPt = e => {
        const r = el.canvas.getBoundingClientRect();
        return { x: (e.clientX - r.left) * (el.canvas.width / r.width), y: (e.clientY - r.top) * (el.canvas.height / r.height) };
    };

    el.canvas.addEventListener('pointerdown', e => {
        if (e.button !== 0 || exporting || playing) return;
        const pt = toCanvasPt(e);
        const sel = selectedClip();
        if (sel && isVisual(sel) && currentTime >= sel.start && currentTime < sel.start + sel.duration) {
            if (sel.zoom) {
                const { w: W, h: H } = dims();
                if (Math.hypot(pt.x - sel.zoom.x * W, pt.y - sel.zoom.y * H) <= 22) {
                    canvasDrag = { mode: 'zoomTarget', clip: sel };
                    return;
                }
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
            const { w: W, h: H } = dims();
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

    // ── Inspector, tabs & toolbar controls ───────────────────────────────
    root.addEventListener('click', e => {
        const rBtn = e.target.closest('[data-ratio]');
        if (rBtn && !exporting) {
            ratio = rBtn.dataset.ratio;
            root.querySelectorAll('[data-ratio]').forEach(b => b.classList.toggle('on', b.dataset.ratio === ratio));
            applyCanvasSize();
            drawCanvas();
            return;
        }
        const tBtn = e.target.closest('[data-tab]');
        if (tBtn) {
            const tab = tBtn.dataset.tab;
            root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
            el.paneMedia.hidden = tab !== 'media';
            el.paneVoice.hidden = tab !== 'voice';
            el.tabHint.textContent = tab === 'media' ? 'Click to add' : 'Timed script';
        }
    });

    el.ttsScript.oninput = () => {
        ttsCues = parseTtsScript(el.ttsScript.value);
        renderTimeline();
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
    el.fit.onclick = () => { const c = selectedClip(); if (c) { c.x = 0.5; c.y = 0.5; c.scale = 1; syncInspector(); drawCanvas(); } };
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

    // ── Playback & 1080p MP4 rendering ───────────────────────────────────
    function pause() {
        playing = false;
        cancelAnimationFrame(rafId);
        window.speechSynthesis?.cancel();
        syncAllMedia(false);
        syncInspector();
        drawCanvas();
    }

    function play() {
        if (playing || exporting || !clips.length) return;
        ensureAudio();
        if (audioCtx?.state === 'suspended') audioCtx.resume().catch(() => {});
        for (const c of clips) bindClipAudio(c);
        if (speakerGain) speakerGain.gain.value = 1;

        if (currentTime >= contentEnd()) currentTime = 0;
        spokenCues.clear();
        window.speechSynthesis?.cancel();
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
            triggerTtsAt(currentTime);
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
            window.speechSynthesis?.cancel();
            if (activeRecorder && activeRecorder.state !== 'inactive') activeRecorder.stop();
            return;
        }
        const total = contentEnd();
        if (total <= 0) return toast('Add at least one clip to the timeline first.', true);
        if (playing) pause();

        let sysStream = null, sysSrc = null;
        const wantsTts = ttsCues.length > 0;
        if (wantsTts && navigator.mediaDevices?.getDisplayMedia) {
            toast('To capture TTS voiceover, choose "Entire screen" and tick "Also share system audio".');
            try {
                sysStream = await navigator.mediaDevices.getDisplayMedia({
                    video: true, systemAudio: 'include',
                    audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
                });
                sysStream.getVideoTracks().forEach(t => { t.stop(); sysStream.removeTrack(t); });
                if (!sysStream.getAudioTracks().length) {
                    sysStream.getTracks().forEach(t => t.stop());
                    sysStream = null;
                    toast('System audio was not shared — rendering without TTS voiceover.', true);
                }
            } catch {
                sysStream = null;
                toast('System audio skipped — rendering without TTS voiceover.', true);
            }
        }

        const hasMediaAudio = clips.some(c => (assetOf(c)?.kind === 'video' || assetOf(c)?.kind === 'audio') && !c.muted);
        const hasAudio = hasMediaAudio || !!sysStream;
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
        spokenCues.clear();
        window.speechSynthesis?.cancel();
        syncInspector();
        el.status.textContent = 'Preparing…';

        let canvasStream = null;
        try {
            if (hasAudio) {
                ensureAudio();
                if (audioCtx?.state === 'suspended') await audioCtx.resume();
                exportDest = audioCtx.createMediaStreamDestination();
                if (speakerGain) speakerGain.gain.value = 0;   // mute speakers during export so uploaded clips don't double-capture
                for (const c of clips) {
                    bindClipAudio(c);
                    if (c.audioNode) c.audioNode.gain.connect(exportDest);
                }
                if (sysStream) {
                    sysSrc = audioCtx.createMediaStreamSource(sysStream);
                    sysSrc.connect(exportDest);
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
                    if (sysStream) triggerTtsAt(currentTime);
                    drawCanvas();
                    updatePlayheadUI();
                    el.status.textContent = `Rendering ${Math.min(99, Math.round((currentTime / total) * 100))}%`;
                    rafId = requestAnimationFrame(step);
                };
                rafId = requestAnimationFrame(step);
            }).then(completed => {
                window.speechSynthesis?.cancel();
                for (const c of clips) c.mediaEl?.pause();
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
            window.speechSynthesis?.cancel();
            canvasStream?.getTracks().forEach(t => t.stop());
            sysStream?.getTracks().forEach(t => t.stop());
            try { sysSrc?.disconnect(); } catch {}
            if (exportDest) {
                for (const c of clips) { try { c.audioNode?.gain.disconnect(exportDest); } catch {} }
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
        window.speechSynthesis?.cancel();
        window.speechSynthesis?.removeEventListener?.('voiceschanged', loadVoices);
        if (activeRecorder && activeRecorder.state !== 'inactive') activeRecorder.stop();
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        for (const c of clips) { if (c.mediaEl) { c.mediaEl.pause(); c.mediaEl.src = ''; } }
        for (const a of assets) URL.revokeObjectURL(a.url);
        try { await audioCtx?.close(); } catch {}
    };

    applyCanvasSize();
    renderAssets();
    renderTimeline();
    drawCanvas();
}
