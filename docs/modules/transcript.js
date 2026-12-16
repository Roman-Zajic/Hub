export const meta = { title: 'Live Transcript' };

/* ─────────────────────────────────────────────────────────────────────────
   Live Transcript — your whole day as text, tagged <mic> (you) and <sys> (everything the PC plays).

   - Starts by itself when the app opens (config.js → `background`) once a working directory is set on this device, runs in the background
     while you use other modules, and streams every line to  <working directory>/Audio Notes/Transcript YYYY-MM-DD.txt
     (one file per day). Lines are written to disk every 10 seconds (and at once when the tab is hidden), so a crash loses almost nothing.
   - Engine = the browser's built-in speech recognition: no model files, no libraries, no workers, very low CPU.
     "Private" = on-device recognition (Chrome/Edge download a small language pack once).
   - <sys> = a browser share with audio (pick the call's tab, or Entire screen + "Also share system audio"): one pick per session.
     <mic> = the microphone, allowed once. Both streams are kept for the whole session (no repeated prompts).
   - Stop releases the microphone and system audio. Press Start (or reload) to begin again.
   - The text box is yours: select, edit and copy freely. Edits change the on-screen copy only; the file on disk is append-only.
   - Use the Day dropdown (last 10 transcripts) and 15-minute Hours slicer to review any saved YYYY-MM-DD transcript (read-only); live recording continues untouched.
   - Working directory: chosen once in Settings. The folder name for transcripts is FOLDER below.
     Browsers that cannot write to a folder (Chrome on Android, Firefox, Safari) keep the transcript in this browser instead;
     the Download button then saves today's text as a .txt file.
   - Phones (Chrome on Android): <mic> only. Recognition is Google's online service (there is no on-device mode there), it does not start
     by itself (tap Start), and the screen is kept on while it listens, because Chrome Android stops recognizing when the screen turns off.
   - Nothing may get lost while the tab is in the background (a slow laptop made this visible):
       · a recognizer that ends is restarted at once, inside its own "end" event. A timer waits 1 s or more in a background tab,
         and the speech of that second was lost;
       · words that were still "interim" when a session ended (error, time limit, Stop) are kept as a line, not dropped;
       · disk writes are triggered by the recognizer's events as well as by a timer, and a Web Lock keeps Chrome from freezing the tab;
       · when a recognizer was offline for 3+ seconds a <gap> line says so: a hole in the text is never silent.
   - No CSS in this file: every class used here is defined in styles.css.
   ───────────────────────────────────────────────────────────────────────── */

const KEY_PREFS = 'transcript_prefs', KEY_DAY = 'transcript_day_', KEY_DAYS = 'transcript_days', FOLDER = 'Audio Notes';
const MAX_VIEW = 60000, MAX_DAYS = 30, PROBE_DAYS = 30, FLUSH_MS = 10000, GAP_MS = 3000;   // disk: one write every 10 s
const LANGS = [['en-US', 'English (US)'], ['pl-PL', 'Polski'], ['de-DE', 'Deutsch']];   // one language for both sources
const STEPS = 96;   // 24 hours in 15-minute increments

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// Builds that can recognize from an audio track (needed for <sys>) also have processLocally (on-device). Chrome Android has neither.
const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const ANDROID = /Android/i.test(navigator.userAgent);      // Chrome on Android: no audio-track input, and its "continuous" mode repeats the text
const HAS_TRACK = !!SR && 'processLocally' in SR.prototype && !ANDROID;
const CAN_FOLDER = 'showDirectoryPicker' in window;         // no folder access (phones, Firefox, Safari): the transcript stays in this browser
const CAN_SYS = HAS_TRACK && !!navigator.mediaDevices?.getDisplayMedia;
const CAN_PRIVATE = HAS_TRACK || !MOBILE;                   // phones cannot recognize on-device: the online service is used there

// ── Helpers ───────────────────────────────────────────────────────────────
const p2 = window.App.pad;   // shared helper (app.js)
const clock = ts => { const d = new Date(ts); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
const dayOf = ts => { const d = new Date(ts); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const addDays = (ts, delta) => { const d = new Date(ts); d.setDate(d.getDate() + delta); return dayOf(d.getTime()); };
const fmtStep = st => `${p2(Math.floor((st * 15) / 60))}:${p2((st * 15) % 60)}`;
const words = s => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
const say = (o, msg, err) => { if (!o.quiet) toast(msg, err); };

// ── State (module level, independent of what is on screen) ─────────────────
const mk = name => ({ name, on: true, stream: null, track: null, rec: null, to: null, fails: 0, got: false, fatal: false, err: '', interim: '', busy: false, endedAt: 0, marked: 0, lastText: '', lastAt: 0 });
const S = { mic: mk('mic'), sys: mk('sys') };
const prefs = { lang: 'en-US', local: true, save: true };
const ui = {};
let Store = null, Local = null, loaded = null, booted = false;
let running = false, busy = false, stoppedByUser = false, armed = false, watchIv = null;
let view = '';                                   // what the text box shows in Live mode (the tail of today); the full record is on disk
let reviewDay = '', reviewText = '';             // read-only day selected from the date dropdown ('' = Live)
let startStep = 0, endStep = STEPS;              // 15-minute slicer range: 0..96 (00:00..24:00)
let cachedDays = [], knownDays = new Set(), lastDaysKey = null, daysLoaded = false, refreshPromise = null;
let syncedDay = '', warming = false;
const dayCache = new Map();
let pending = [], flushTo = null, flushing = false, disk = CAN_FOLDER ? 'ok' : 'browser', lastFlush = 0;   // lines waiting for the disk: {day, text}
let unlock = null, wake = null, lockWanted = false, phoneNote = false;
let recentSys = [];                              // last <sys> lines, used to drop the mic's echo of the speakers

const usable = s => s.on && (s.name === 'mic' || CAN_SYS);
const onDevice = () => prefs.local && CAN_PRIVATE;   // the engine really in use
const live = s => HAS_TRACK ? s.track?.readyState === 'live' : s.name === 'mic';   // without track support the recognizer reads the mic itself
const state = s => s.name === 'sys' && !CAN_SYS ? 'unsupported' : !s.on ? 'off' : s.fatal ? 'error' : live(s) ? (running ? 'live' : 'ready') : s.name === 'sys' ? 'not shared — click <sys>' : 'no mic';
const isFullDay = () => startStep === 0 && endStep === STEPS;

function savePrefs() {
    Store?.set(KEY_PREFS, { lang: prefs.lang, local: prefs.local, save: prefs.save, mic: S.mic.on, sys: S.sys.on }).catch(() => {});
}
async function loadState() {
    const p = (await Store.get(KEY_PREFS)) || {};
    prefs.lang = LANGS.some(l => l[0] === p.lang) ? p.lang : 'en-US';
    prefs.local = p.local ?? true;
    prefs.save = p.save ?? true;
    S.mic.on = p.mic ?? true;
    S.sys.on = p.sys ?? true;
    const savedDays = await Store.get(KEY_DAYS);
    if (Array.isArray(savedDays)) {
        cachedDays = savedDays.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, MAX_DAYS);
        knownDays = new Set(cachedDays);
    }
    if (!CAN_FOLDER) {   // the text lives in this browser: show the end of today's text again after a reload
        let t = (await Store.get(KEY_DAY + dayOf(Date.now()))) || '';
        if (t.length > MAX_VIEW) t = t.slice(t.indexOf('\n', t.length - MAX_VIEW) + 1);
        view = t;
    }
}
async function init(App) {
    Store = App.Store; Local = App.Storage.Local;
    await (loaded ??= loadState());
}

// ── UI (every call is guarded: the module may be off screen while it records) ──
const toast = (msg, err) => window.App.toast(msg, err);   // shared toast (app.js): also visible while another module is open
const DISK = { ok: 'saving to file', browser: 'kept in this browser (Download saves a .txt)', wait: 'click anywhere to allow folder access', nofolder: 'no working directory — set it in Settings', error: 'disk error, retrying' };
function statusText() {
    if (!SR) return 'Speech recognition is not supported in this browser';
    if (busy) return 'Starting…';
    if (!running) return 'Stopped';
    const parts = [S.mic, S.sys].filter(s => s.on).map(s => `<${s.name}> ${state(s)}`);
    parts.push(onDevice() ? 'on-device' : 'online service');
    parts.push(prefs.save ? DISK[disk] : 'not saving to file');
    return parts.join(' · ');
}
// Colour of the status dot: idle (grey) · ok (teal) · warn (amber: something is not connected yet) · bad (red: needs attention)
function level() {
    if (!SR) return 'bad';
    if (!running) return 'idle';
    const srcs = [S.mic, S.sys].filter(usable);
    if (srcs.some(s => s.fatal) || (prefs.save && (disk === 'error' || disk === 'nofolder'))) return 'bad';
    if (busy || srcs.some(s => !live(s)) || (prefs.save && disk === 'wait')) return 'warn';
    return 'ok';
}
const DOT = { idle: '#9ca3af', ok: 'var(--teal-400)', warn: 'var(--amber)', bad: 'var(--red)' };

function paintSlider() {
    if (!ui.root?.isConnected) return;
    const p1 = (startStep / STEPS) * 100, p2p = (endStep / STEPS) * 100;
    ui.sliderFill.style.left = p1 + '%';
    ui.sliderFill.style.width = (p2p - p1) + '%';
    ui.thStart.style.left = p1 + '%';
    ui.thEnd.style.left = p2p + '%';
    ui.thStart.style.zIndex = startStep > STEPS / 2 ? '2' : '1';
    ui.thEnd.style.zIndex = startStep > STEPS / 2 ? '1' : '2';
    ui.thStart.setAttribute('aria-valuenow', startStep);
    ui.thEnd.setAttribute('aria-valuenow', endStep);
    ui.rangeLbl.textContent = `${fmtStep(startStep)} – ${fmtStep(endStep)}`;
}

function paint() {
    if (!ui.root?.isConnected) return;
    ui.toggle.textContent = running ? 'Stop' : 'Start';
    ui.toggle.className = 'btn ' + (running ? 'btn-danger' : 'btn-primary');
    ui.toggle.disabled = !SR || busy;
    ui.dotc.style.background = DOT[level()];
    ui.dot.title = statusText();
    ui.dot.setAttribute('aria-label', statusText());
    ui.srcBtns.forEach(b => {
        const s = S[b.dataset.src], st = state(s), trouble = running && s.on && st !== 'live' && st !== 'unsupported';
        b.classList.toggle('on', s.on);
        b.style.background = trouble ? (st === 'error' ? 'var(--red)' : 'var(--amber)') : '';   // the failing source lights up itself
        b.style.color = trouble ? (st === 'error' ? '#fff' : 'var(--ink)') : '';
        const off = !CAN_SYS && b.dataset.src === 'sys';
        b.disabled = off; b.style.opacity = off ? '.4' : '';
        if (off) b.title = MOBILE ? 'Phones cannot share system audio.' : 'This browser cannot recognize system audio — use a recent Chrome or Edge.';
    });
    ui.engBtns.forEach(b => {
        const priv = b.dataset.eng === '1', off = priv && !CAN_PRIVATE;
        b.classList.toggle('on', priv === onDevice());
        b.disabled = off; b.style.opacity = off ? '.4' : '';
        if (off) b.title = 'Not available on phones: the online speech service is used.';
    });
    ui.saveBtns.forEach(b => b.classList.toggle('on', prefs.save));
    ui.lang.value = prefs.lang;
    if (ui.day) ui.day.value = reviewDay;
    paintSlider();
}
function paintLive() {
    if (!ui.root?.isConnected) return;
    ui.liveMic.textContent = S.mic.interim ? '<mic> ' + S.mic.interim : '';
    ui.liveSys.textContent = S.sys.interim ? '<sys> ' + S.sys.interim : '';
}

// ── Saved day selector & hour-range filter (read-only review) ────────────
function sliceByHours(text) {
    if (!text || isFullDay()) return text;
    const sSec = startStep * 900, eSec = endStep * 900;
    const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
    const out = [];
    let keep = false;
    for (const line of lines) {
        const m = line.match(/^\[(\d{2}):(\d{2}):(\d{2})\]/);
        if (m) {
            const sec = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
            keep = sec >= sSec && sec < eSec;
        }
        if (keep) out.push(line);
    }
    return out.length ? out.join('\n') + '\n' : '';
}

function renderLog(scrollMode = 'keep') {
    const ta = ui.ta;
    if (!ta?.isConnected) return;
    const full = isFullDay();
    ta.readOnly = Boolean(reviewDay || !full);
    if (reviewDay) {
        if (!reviewText) {
            ta.value = `(No transcript entries for ${reviewDay})`;
        } else {
            const sliced = sliceByHours(reviewText);
            ta.value = sliced || `(No transcript entries for ${reviewDay} between ${fmtStep(startStep)} and ${fmtStep(endStep)})`;
        }
        if (scrollMode === 'top') ta.scrollTop = 0;
    } else {
        ta.value = full ? view : sliceByHours(view);
        if (scrollMode === 'bottom') ta.scrollTop = ta.scrollHeight;
        else if (scrollMode === 'top') ta.scrollTop = 0;
    }
}

function renderDaysSelect() {
    if (!ui.day?.isConnected) return;
    const key = cachedDays.join(',');
    if (key !== lastDaysKey) {
        lastDaysKey = key;
        ui.day.innerHTML = '<option value="">Live (today)</option>' +
            cachedDays.map(d => `<option value="${d}">${d}</option>`).join('');
    }
    ui.day.value = reviewDay;
}

function rememberDay(day) {
    if (knownDays.has(day)) return;
    cachedDays = [day, ...cachedDays.filter(d => d !== day)].sort((a, b) => b.localeCompare(a)).slice(0, MAX_DAYS);
    knownDays = new Set(cachedDays);
    Store?.set(KEY_DAYS, cachedDays).catch(() => {});
    renderDaysSelect();
}

async function probeDays(dir, list) {
    const found = await Promise.all(list.map(d =>
        dir.getFileHandle(`Transcript ${d}.txt`).then(() => d, () => null)
    ));
    return found.filter(Boolean);
}

async function warmCache() {
    if (!CAN_FOLDER || warming || !cachedDays.length) return;
    warming = true;
    try {
        const dir = await Local.dir(FOLDER, false);
        const today = dayOf(Date.now());
        for (const day of cachedDays) {
            if (day === today && syncedDay === day) continue;
            if (day !== today && (dayCache.has(day) || (await Store.get(KEY_DAY + day)) != null)) continue;
            try {
                const fh = await dir.getFileHandle(`Transcript ${day}.txt`);
                const text = await (await fh.getFile()).text();
                dayCache.set(day, text);
                await Store.set(KEY_DAY + day, text);
                if (day === today) syncedDay = day;
            } catch { /* ignore */ }
        }
        const keep = new Set(cachedDays.map(d => KEY_DAY + d));
        const db = await Store.getDb();
        await new Promise(res => {
            const tx = db.transaction('kv_store', 'readwrite');
            const store = tx.objectStore('kv_store');
            const req = store.getAllKeys();
            req.onsuccess = () => {
                for (const k of req.result || []) {
                    if (String(k).startsWith(KEY_DAY) && !keep.has(k)) store.delete(k);
                }
            };
            tx.oncomplete = res;
            tx.onerror = res;
        });
    } catch { /* ignore */ }
    warming = false;
}

async function refreshDays(interactive = false) {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
        let days = [];
        try {
            if (CAN_FOLDER) {
                const dir = await Local.dir(FOLDER, interactive);
                const now = Date.now(), set = new Set();
                if (cachedDays.length >= MAX_DAYS) {
                    const recent = [];
                    for (let i = 0; i < PROBE_DAYS; i++) {
                        const d = addDays(now, -i);
                        recent.push(d);
                        if (d <= cachedDays[0]) break;
                    }
                    const check = [...new Set([...recent, ...cachedDays])];
                    (await probeDays(dir, check)).forEach(d => set.add(d));
                }
                if (set.size < MAX_DAYS) {
                    const recent30 = Array.from({ length: PROBE_DAYS }, (_, i) => addDays(now, -i));
                    (await probeDays(dir, recent30)).forEach(d => set.add(d));
                }
                if (set.size < MAX_DAYS) {
                    for await (const entry of dir.values()) {
                        const m = entry.kind === 'file' && entry.name.match(/^Transcript (\d{4}-\d{2}-\d{2})\.txt$/);
                        if (m) set.add(m[1]);
                    }
                }
                days = [...set];
            } else {
                const db = await Store.getDb();
                const keys = await new Promise((res, rej) => {
                    const req = db.transaction('kv_store', 'readonly').objectStore('kv_store').getAllKeys();
                    req.onsuccess = () => res(req.result || []);
                    req.onerror = () => rej(req.error);
                });
                for (const k of keys) {
                    const m = String(k).match(/^transcript_day_(\d{4}-\d{2}-\d{2})$/);
                    if (m) days.push(m[1]);
                }
            }
            days.sort((a, b) => b.localeCompare(a));
            cachedDays = days.slice(0, MAX_DAYS);
            knownDays = new Set(cachedDays);
            daysLoaded = true;
            Store?.set(KEY_DAYS, cachedDays).catch(() => {});
            renderDaysSelect();
            warmCache();
        } catch (e) {
            if (e?.message === 'NEEDS_PERMISSION' && !interactive) armGesture();
        } finally {
            refreshPromise = null;
        }
    })();
    return refreshPromise;
}

async function openDay(day) {
    reviewDay = day;
    if (!day) {
        reviewText = '';
        renderLog('bottom');
        paint();
        return;
    }
    const today = dayOf(Date.now());
    const finish = text => {
        const extra = pending.filter(p => p.day === day).map(p => p.text).join('');
        reviewText = (text + extra).replace(/\r\n/g, '\n');
        renderLog('top');
        paint();
    };
    if (dayCache.has(day) && (day !== today || syncedDay === day)) {
        return finish(dayCache.get(day));
    }
    if (day !== today || !CAN_FOLDER) {
        const stored = await Store.get(KEY_DAY + day);
        if (reviewDay !== day) return;
        if (typeof stored === 'string') {
            dayCache.set(day, stored);
            return finish(stored);
        }
    }
    if (ui.ta?.isConnected) { ui.ta.readOnly = true; ui.ta.value = `Loading ${day}…`; }
    try {
        let text = '';
        if (CAN_FOLDER) {
            try {
                const dir = await Local.dir(FOLDER, true);
                const fh = await dir.getFileHandle(`Transcript ${day}.txt`);
                text = await (await fh.getFile()).text();
                if (day === today) syncedDay = day;
            } catch (e) {
                if (e?.message === 'NO_FOLDER') text = (await Store.get(KEY_DAY + day)) || '';
                else if (e?.name === 'NotFoundError') {
                    cachedDays = cachedDays.filter(d => d !== day);
                    knownDays = new Set(cachedDays);
                    Store?.set(KEY_DAYS, cachedDays).catch(() => {});
                    renderDaysSelect();
                    throw e;
                } else throw e;
            }
        } else {
            text = (await Store.get(KEY_DAY + day)) || '';
        }
        if (reviewDay !== day) return;
        dayCache.set(day, text);
        Store?.set(KEY_DAY + day, text).catch(() => {});
        finish(text);
    } catch (e) {
        toast(`Could not load transcript for ${day}: ${e.message}`, true);
        reviewDay = '';
        reviewText = '';
        renderLog('bottom');
        paint();
    }
}

// ── Log: text box (tail only) + disk (everything) ─────────────────────────
function addView(line) {
    view += line;
    const full = isFullDay();
    const ta = ui.ta, shown = !reviewDay && ta?.isConnected, editing = shown && full && document.activeElement === ta;
    if (view.length > MAX_VIEW && !editing) {   // all-day sessions: keep the box small (the file has it all); never trim while you are in the box
        view = view.slice(-Math.floor(MAX_VIEW * 0.75));
        view = view.slice(view.indexOf('\n') + 1);
        if (shown) renderLog('bottom');
        return;
    }
    if (shown) {
        if (!full) {
            const m = line.match(/^\[(\d{2}):(\d{2}):(\d{2})\]/);
            if (m) {
                const sec = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
                if (sec < startStep * 900 || sec >= endStep * 900) return;
            }
        }
        const len = ta.value.length, stick = ta.scrollTop + ta.clientHeight >= ta.scrollHeight - 40;   // follow the end only if you are at the end
        const atEnd = ta.selectionStart === len && ta.selectionEnd === len;                              // caret at the very end keeps following
        ta.setRangeText(line, len, len, 'preserve');                                                   // new text goes to the end; your selection / caret stay put
        if (atEnd) ta.setSelectionRange(ta.value.length, ta.value.length);
        if (stick) ta.scrollTop = ta.scrollHeight;
        if (full) view = ta.value;   // keep the stored copy equal to what you see (it may contain your edits)
    }
}
function clearView() {   // clears the text box only; the file on disk is untouched
    if (reviewDay) { reviewDay = ''; reviewText = ''; renderLog('bottom'); paint(); return; }
    view = '';
    if (ui.ta?.isConnected) { ui.ta.value = ''; ui.ta.focus(); }
}
function emit(t, tag, text) {
    const line = `[${clock(t)}] <${tag}> ${text}\n`;
    addView(line);
    if (prefs.save) {
        pending.push({ day: dayOf(t), text: line });
        // Written from this very event when the tab is hidden or the last write is old: a timer waits 1 s or more in a background tab.
        if ((disk === 'ok' || disk === 'browser') && (document.hidden || t - lastFlush >= FLUSH_MS)) flush();
        else if (!flushTo) flushTo = setTimeout(() => flush(), FLUSH_MS);   // batch: at most one write every 10 s
    }
}
// The mic also hears the speakers when no headphones are used: drop mic lines that repeat a recent <sys> line.
function isEcho(text, t) {
    const w = words(text);
    if (w.length < 4) return false;
    return recentSys.some(r => Math.abs(t - r.t) < 10000 && w.filter(x => r.set.has(x)).length / w.length >= 0.8);
}
function onFinal(s, text) {
    const t = Date.now();
    if (ANDROID && text === s.lastText && t - s.lastAt < 2000) return;   // Android sometimes reports the same final phrase twice
    s.lastText = text; s.lastAt = t;
    if (s.name === 'sys') {
        recentSys.push({ t, set: new Set(words(text)) });
        if (recentSys.length > 10) recentSys.shift();
        emit(t, 'sys', text);
    } else if (S.sys.rec) setTimeout(() => { if (!isEcho(text, t)) emit(t, 'mic', text); }, 1200);   // let the <sys> line arrive first
    else emit(t, 'mic', text);
}

async function flush(interactive = false) {   // append everything pending to today's file; lines leave the queue only once written
    clearTimeout(flushTo); flushTo = null;
    if (flushing || !pending.length || !prefs.save) return;
    flushing = true;
    try {
        const dir = CAN_FOLDER ? await Local.dir(FOLDER, interactive) : null;   // null = no folder access here: this browser's storage takes the lines
        while (pending.length) {
            const day = pending[0].day;
            let text = '', n = 0;
            while (n < pending.length && pending[n].day === day) text += pending[n++].text;
            if (dir) {
                const fh = await dir.getFileHandle(`Transcript ${day}.txt`, { create: true });
                const size = (await fh.getFile()).size;
                const w = await fh.createWritable({ keepExistingData: true });
                await w.write({ type: 'write', position: size, data: text });
                await w.close();                      // close() is what commits the data to disk
                if (dayCache.has(day) && (day !== dayOf(Date.now()) || syncedDay === day)) {
                    const updated = dayCache.get(day) + text;
                    dayCache.set(day, updated);
                    Store.set(KEY_DAY + day, updated).catch(() => {});
                }
            } else {
                const updated = ((await Store.get(KEY_DAY + day)) || '') + text;
                await Store.set(KEY_DAY + day, updated);
                dayCache.set(day, updated);
            }
            rememberDay(day);
            pending.splice(0, n);
        }
        disk = CAN_FOLDER ? 'ok' : 'browser';
        lastFlush = Date.now();
    } catch (e) { diskFail(e); }
    flushing = false;
    paint();
}
function diskFail(e) {
    const m = e?.message;
    if (m === 'NO_FOLDER') { if (disk !== 'nofolder') toast('Choose the working directory in Settings — transcripts are saved there.', true); disk = 'nofolder'; }
    else if (m === 'NEEDS_PERMISSION') { disk = 'wait'; armGesture(); }
    else { disk = 'error'; console.warn('Transcript write failed', e); if (!flushTo) flushTo = setTimeout(() => flush(), 10000); }
}
async function checkDisk(gesture) {
    if (!prefs.save) return;
    if (!CAN_FOLDER) { disk = 'browser'; flush(); if (!daysLoaded) refreshDays(false); return paint(); }
    try { await Local.dir(FOLDER, gesture); disk = 'ok'; flush(); if (!daysLoaded) refreshDays(false); } catch (e) { diskFail(e); }
    paint();
}
// A browser only asks for folder access (or a share) after a click. After a restart the next click anywhere does it.
function armGesture() {
    if (armed) return;
    armed = true;
    const evs = ['pointerdown', 'keydown'];
    const h = () => { armed = false; evs.forEach(ev => document.removeEventListener(ev, h, true)); resume(); };
    evs.forEach(ev => document.addEventListener(ev, h, true));
}
async function resume() {
    await checkDisk(true);
    if (!running && !stoppedByUser) await start(false, false); else watch();
}

// ── Audio sources ─────────────────────────────────────────────────────────
function attach(s, stream, track) {
    s.stream = stream; s.track = track;
    track.addEventListener('ended', () => {   // device unplugged, sleep/resume, or "Stop sharing" clicked: the watchdog re-acquires it
        if (s.track !== track) return;
        s.stream = s.track = null;
        paint();
    });
}
const releaseSrc = s => { s.stream?.getTracks().forEach(t => t.stop()); s.stream = s.track = null; };

async function grabMic(o) {
    try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
        attach(S.mic, st, st.getAudioTracks()[0]);
        return true;
    } catch (e) { say(o, 'Microphone unavailable: ' + e.message, true); return false; }
}
// <sys>: the browser's share picker. Choose the call's tab (tick "Share tab audio") or Entire screen (tick "Also share system audio").
// The picker needs a click, so after an automatic start <sys> waits until you click <sys> or Start.
async function grabSys(o) {
    if (!o.gesture) return false;
    try {
        const st = await navigator.mediaDevices.getDisplayMedia({
            video: true, systemAudio: 'include',
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
        st.getVideoTracks().forEach(t => { t.stop(); st.removeTrack(t); });   // audio only: no video frames are kept or processed
        const track = st.getAudioTracks()[0];
        if (!track) { st.getTracks().forEach(t => t.stop()); say(o, 'No audio was shared. In the picker choose a browser tab (or Entire screen) and tick "Share audio".', true); return false; }
        attach(S.sys, st, track);
        return true;
    } catch (e) {
        say(o, e.name === 'NotAllowedError' ? 'Sharing was cancelled — <sys> is idle. Click <sys> to try again.' : 'Could not capture system audio: ' + e.message, true);
        return false;
    }
}
// "Private" = on-device recognition. Fail closed: if it cannot be guaranteed, never fall back to the cloud silently.
async function ensureModel(o) {
    if (!onDevice()) return true;
    if (!HAS_TRACK) { say(o, 'This browser cannot guarantee on-device recognition. Update Chrome/Edge or switch Engine to Cloud.', true); return false; }
    const opt = { langs: [prefs.lang], processLocally: true };
    try {
        if (typeof SR.available === 'function') {
            const st = await SR.available(opt);
            if (st === 'unavailable') { say(o, `No on-device model for ${prefs.lang}. Pick another language or switch Engine to Cloud.`, true); return false; }
            if (st !== 'available') { say(o, `Downloading the on-device model for ${prefs.lang} — first time only…`); await SR.install(opt); }
        }
        return true;
    } catch (e) { say(o, `On-device model for ${prefs.lang} failed: ${e.message}`, true); return false; }
}
async function prepare(s, o) {
    s.fatal = false; s.fails = 0; s.err = '';
    if (HAS_TRACK && !live(s) && !(await (s.name === 'sys' ? grabSys(o) : grabMic(o)))) return false;
    if (!(await ensureModel(o))) { s.fatal = true; return false; }
    return true;
}

// ── Recognition ───────────────────────────────────────────────────────────
function retry(s, lived = 0) {   // recognizers end by themselves (silence, time limit): restart AT ONCE, back off only if they keep failing
    if (!running || !usable(s) || s.fatal || !live(s)) return paint();
    s.fails = lived > 5000 || s.got ? 0 : s.fails + 1;
    if (s.fails === 6) toast(`<${s.name}> keeps stopping${s.err ? ' (' + s.err + ')' : ''}.`, true);
    clearTimeout(s.to);
    if (s.fails <= 2) beginRec(s);   // no timer: a timer waits 1 s or more in a background tab, and that second of speech would be lost
    else s.to = setTimeout(() => beginRec(s), Math.min(5000, 250 * 2 ** (s.fails - 2)));
}
function beginRec(s) {
    if (!running || !usable(s) || s.rec || !live(s)) return;
    clearTimeout(s.to);
    const rec = new SR();
    rec.continuous = !ANDROID; rec.interimResults = true; rec.maxAlternatives = 1; rec.lang = prefs.lang;   // Android: one phrase per session (see ANDROID)
    if (HAS_TRACK) rec.processLocally = onDevice();
    const clone = HAS_TRACK ? s.track.clone() : null;   // the recognizer gets a clone, so the source itself is never stopped by it
    const t0 = Date.now();
    s.got = false;

    rec.onstart = () => {   // a long pause between two sessions means speech may be missing: say so in the text (at most once a minute)
        const gap = s.endedAt ? Date.now() - s.endedAt : 0;
        s.endedAt = 0;
        if (gap > GAP_MS && Date.now() - s.marked > 60000) { s.marked = Date.now(); emit(Date.now(), 'gap', `${s.name} recognition was off for ${Math.round(gap / 1000)} s`); }
    };
    rec.onresult = e => {
        s.got = true;
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i], text = r[0].transcript.trim();
            if (r.isFinal) { if (text) onFinal(s, text); } else interim += ' ' + text;
        }
        s.interim = interim.trim();
        paintLive();
    };
    rec.onerror = e => {
        s.err = e.error;
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { s.fatal = true; toast(`<${s.name}>: recognition was blocked (${e.error}). Check this site's microphone permission.`, true); }
        else if (e.error === 'language-not-supported') { s.fatal = true; toast(`<${s.name}>: ${prefs.lang} is not supported${onDevice() ? ' on-device' : ''}.`, true); }
    };
    rec.onend = () => {
        clone?.stop();
        if (s.rec === rec) s.rec = null;
        if (s.interim) onFinal(s, s.interim);   // words that never became final (error, time limit, Stop) are kept, not dropped
        s.interim = '';
        s.endedAt = Date.now();
        paintLive();
        retry(s, Date.now() - t0);
    };

    try {
        HAS_TRACK ? rec.start(clone) : rec.start();
        s.rec = rec;
    } catch (e) {
        clone?.stop();
        s.err = e.message;
        retry(s);
    }
    paint();
}
const stopRecs = () => { for (const s of [S.mic, S.sys]) { clearTimeout(s.to); s.rec?.stop(); } };   // they restart themselves with the current settings

// Every 30 s: bring back a source that vanished (sleep/resume, headset change) and retry a failed disk write
function watch() {
    if (!running) return;
    for (const s of [S.mic, S.sys].filter(usable)) {
        if (s.rec || s.fatal || s.busy) continue;
        s.busy = true;
        (async () => {
            try { if (live(s) || await prepare(s, { gesture: false, quiet: true })) beginRec(s); }
            finally { s.busy = false; paint(); }
        })();
    }
    if (pending.length && !flushing && !flushTo && disk !== 'wait') flush();
}

// ── Actions ───────────────────────────────────────────────────────────────
// While recording: a Web Lock tells Chrome not to freeze this tab in the background (Energy Saver / Memory Saver),
// and on phones the screen is kept on, because Chrome Android stops recognizing when the screen turns off.
function keepAlive(on) {
    lockWanted = on;
    if (!on) { unlock?.(); unlock = null; wake?.release().catch(() => {}); wake = null; return; }
    if (!unlock && navigator.locks) navigator.locks.request('live-transcript', () => new Promise(res => { unlock = res; if (!lockWanted) res(); })).catch(() => {});
    if (MOBILE && !wake && navigator.wakeLock) navigator.wakeLock.request('screen').then(w => {
        wake = w;
        w.addEventListener('release', () => { if (wake === w) wake = null; });   // the browser drops it when the screen goes off: it is asked for again on return
    }).catch(() => {});
}
// Browsers without folder access: save today's text (kept in this browser) as a .txt file
async function download() {
    await flush();
    const day = dayOf(Date.now()), text = (await Store.get(KEY_DAY + day)) || view;
    if (!text) return toast('Nothing recorded today yet.', true);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = `Transcript ${day}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function start(gesture = true, rearm = true) {
    if (running || busy || !SR) return;
    if (gesture) stoppedByUser = false;
    const list = [S.sys, S.mic].filter(usable);   // <sys> first: the share picker must open right after the click
    if (!list.length) { toast('Turn on <mic> or <sys> first.', true); return; }
    busy = true; paint();
    const ok = [];
    for (const s of list) if (await prepare(s, { gesture })) ok.push(s);
    busy = false;
    if (!ok.length) { paint(); if (rearm && !gesture) armGesture(); return; }
    running = true;
    keepAlive(true);
    if (MOBILE && !phoneNote) { phoneNote = true; toast('Phone: <mic> only, recognition runs in the online speech service. Keep this screen on while you record.'); }
    ok.forEach(beginRec);
    clearInterval(watchIv); watchIv = setInterval(watch, 30000);
    checkDisk(gesture);
    paint();
}
function stop() {   // stops recognition AND releases the microphone / system audio
    stoppedByUser = true; running = false;
    clearInterval(watchIv); keepAlive(false);
    for (const s of [S.mic, S.sys]) { clearTimeout(s.to); s.rec?.stop(); if (!s.rec) s.interim = ''; releaseSrc(s); }   // a stopping recognizer still delivers its last words
    flush();
    paint(); paintLive();
}
async function toggleSrc(s) {
    if (s.on && running && usable(s) && !live(s)) {   // switched on but not connected: a click opens the share picker
        if (await prepare(s, { gesture: true })) beginRec(s);
        paint(); return;
    }
    s.on = !s.on; savePrefs();
    if (!s.on) { clearTimeout(s.to); s.rec?.stop(); releaseSrc(s); }
    else if (running && usable(s) && await prepare(s, { gesture: true })) beginRec(s);
    if (running && !S.mic.on && !S.sys.on) stop();
    paint();
}
async function setEngine(local) {
    if (prefs.local === local) return;
    prefs.local = local; savePrefs(); paint();
    if (running && !(await ensureModel({}))) { prefs.local = !local; savePrefs(); paint(); return; }
    stopRecs();
}
async function setLang(lang) {
    const old = prefs.lang;
    if (lang === old) return;
    prefs.lang = lang; savePrefs();
    if (running && !(await ensureModel({}))) { prefs.lang = old; savePrefs(); paint(); return; }
    paint(); stopRecs();
}
async function setSave(on) {
    if (on === prefs.save) return;
    if (!on) await flush();   // write what is already captured, then stop writing
    prefs.save = on; savePrefs();
    if (on) checkDisk(true); else pending = [];
    paint();
}

// ── Screen ────────────────────────────────────────────────────────────────
const SCALE_HTML = Array.from({ length: 25 }, (_, h) => {
    const major = h % 6 === 0;
    const x = (h / 24) * 100;
    return `<div style="position:absolute;left:${x}%;top:15px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;pointer-events:none">` +
        `<span style="width:1px;height:${major ? 6 : 4}px;background:${major ? 'var(--teal-700)' : 'var(--border)'}"></span>` +
        `<span style="font-size:9.5px;line-height:1.1;font-variant-numeric:tabular-nums;color:${major ? 'var(--teal-900)' : 'var(--text-muted)'};font-weight:${major ? 700 : 500}">${h}</span>` +
        `</div>`;
}).join('');

const TEMPLATE = `
<div class="editor-panel fill">
  <div class="banner">
    <div class="banner-main" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
      <button class="btn btn-primary btn-sm" id="lt-toggle" style="height:30px;min-width:64px">Start</button>
      <div class="seg"><button data-src="mic" title="Your microphone">&lt;mic&gt;</button><button data-src="sys" title="Everything the PC plays (share a tab or the screen with audio)">&lt;sys&gt;</button></div>
      <select class="input" id="lt-lang" title="Language" style="width:auto;height:30px;font-size:.75rem;padding:0 6px">${LANGS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
      <div class="seg"><button data-eng="1" title="On-device: your audio never leaves this computer">Private</button><button data-eng="0" title="The browser's online speech service: usually more accurate, but audio is sent to Google / Microsoft">Cloud</button></div>
      <div class="seg"><button data-save title="Write the transcript to a .txt file in the Audio Notes folder">Save to file</button></div>
      <button class="btn btn-outline btn-sm" id="lt-clear" style="height:30px" title="Clear the text box (the saved file is not touched)">Clear</button>
      <button class="btn btn-outline btn-sm" id="lt-dl" style="height:30px" title="Save today's transcript as a .txt file" hidden>Download</button>
    </div>
    <div class="banner-actions"><button class="btn-icon" id="lt-dot" aria-label="Status"><span id="lt-dotc" style="display:block;width:10px;height:10px;border-radius:50%;background:#9ca3af"></span></button></div>
  </div>
  <div class="toolbar" style="padding:6px 12px;gap:10px">
    <div class="toolbar-group">
      <span class="toolbar-label">Day</span>
      <select class="input" id="lt-day" title="Load a saved day's transcript to review (read-only)" style="width:auto;height:30px;font-size:.75rem;padding:0 6px"><option value="">Live (today)</option></select>
    </div>
    <div class="toolbar-sep"></div>
    <div class="toolbar-group" style="flex:1;min-width:260px;gap:10px">
      <span class="toolbar-label">Hours</span>
      <span id="lt-range-lbl" style="font-size:.75rem;font-weight:600;color:var(--teal-900);font-variant-numeric:tabular-nums;min-width:88px">00:00 – 24:00</span>
      <div id="lt-slider" title="Drag handles to filter by 15-minute intervals" style="position:relative;flex:1;min-width:200px;height:34px;margin:0 8px;cursor:pointer;touch-action:none;user-select:none">
        <div style="position:absolute;left:0;right:0;top:7px;height:6px;background:var(--surface-in);border:1px solid var(--border);border-radius:3px">
          <div id="lt-slider-fill" style="position:absolute;top:-1px;bottom:-1px;background:var(--teal-700);border-radius:3px"></div>
        </div>
        ${SCALE_HTML}
        <div id="lt-th-start" role="slider" tabindex="0" aria-label="Start time" aria-valuemin="0" aria-valuemax="96" aria-valuenow="0" style="position:absolute;top:10px;width:16px;height:16px;transform:translate(-50%,-50%);background:var(--surface-card);border:2px solid var(--teal-900);border-radius:50%;box-shadow:var(--shadow);cursor:grab"></div>
        <div id="lt-th-end" role="slider" tabindex="0" aria-label="End time" aria-valuemin="0" aria-valuemax="96" aria-valuenow="96" style="position:absolute;top:10px;width:16px;height:16px;transform:translate(-50%,-50%);background:var(--surface-card);border:2px solid var(--teal-900);border-radius:50%;box-shadow:var(--shadow);cursor:grab"></div>
      </div>
    </div>
  </div>
  <textarea class="editor-textarea" id="lt-log" spellcheck="false" placeholder="The transcript appears here. It starts by itself and is saved to the “Audio Notes” folder inside your working directory. You can select, edit and copy the text."></textarea>
  <div class="hint" style="min-height:2.9em"><div id="lt-live-mic"></div><div id="lt-live-sys"></div></div>
</div>
`;

export async function render(root, App) {
    await init(App);
    root.innerHTML = TEMPLATE;
    const $ = s => root.querySelector(s), all = s => [...root.querySelectorAll(s)];
    Object.assign(ui, {
        root, ta: $('#lt-log'), toggle: $('#lt-toggle'), dl: $('#lt-dl'), dot: $('#lt-dot'), dotc: $('#lt-dotc'), lang: $('#lt-lang'), day: $('#lt-day'),
        slider: $('#lt-slider'), sliderFill: $('#lt-slider-fill'), thStart: $('#lt-th-start'), thEnd: $('#lt-th-end'),
        rangeLbl: $('#lt-range-lbl'),
        liveMic: $('#lt-live-mic'), liveSys: $('#lt-live-sys'),
        srcBtns: all('[data-src]'), engBtns: all('[data-eng]'), saveBtns: all('[data-save]')
    });
    lastDaysKey = null;
    renderDaysSelect();
    renderLog(reviewDay ? 'top' : 'bottom');
    ui.dl.hidden = CAN_FOLDER;   // with a working directory the file is already on disk
    ui.dl.onclick = download;
    if (!CAN_FOLDER) ui.saveBtns.forEach(b => { b.textContent = 'Keep text'; b.title = 'Keep the transcript in this browser (Download saves it as a .txt file)'; });
    if (MOBILE) ui.ta.placeholder = 'Tap Start. The transcript appears here and is kept in this browser; Download saves it as a .txt file. Keep this screen on while you record.';
    ui.srcBtns.forEach(b => b.onclick = () => toggleSrc(S[b.dataset.src]));
    ui.engBtns.forEach(b => b.onclick = () => setEngine(b.dataset.eng === '1'));
    ui.saveBtns.forEach(b => b.onclick = () => setSave(!prefs.save));
    ui.ta.oninput = () => { if (!reviewDay && isFullDay()) view = ui.ta.value; };   // your edits stay on-screen only; disk files are never modified
    $('#lt-clear').onclick = clearView;
    ui.dot.onclick = () => toast(statusText(), level() === 'bad');   // tap the dot for the details (works on mobile too)
    ui.lang.onchange = () => setLang(ui.lang.value);
    ui.day.onpointerdown = () => { if (CAN_FOLDER && !daysLoaded) refreshDays(true); };
    ui.day.onchange = () => openDay(ui.day.value);
    ui.toggle.onclick = () => running ? stop() : start(true);

    // 15-minute hour range slicer
    const stepFromClientX = cx => {
        const r = ui.slider.getBoundingClientRect();
        if (!r.width) return 0;
        const ratio = Math.min(1, Math.max(0, (cx - r.left) / r.width));
        return Math.round(ratio * STEPS);
    };
    const setSteps = (s, e) => {
        s = Math.max(0, Math.min(STEPS - 1, s));
        e = Math.max(1, Math.min(STEPS, e));
        if (s >= e || (s === startStep && e === endStep)) return;
        startStep = s; endStep = e;
        paintSlider();
        renderLog(reviewDay ? 'top' : 'bottom');
    };
    let dragHandle = null;
    ui.slider.onpointerdown = e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const st = stepFromClientX(e.clientX);
        if (e.target === ui.thStart) dragHandle = 'start';
        else if (e.target === ui.thEnd) dragHandle = 'end';
        else dragHandle = Math.abs(st - startStep) <= Math.abs(st - endStep) ? 'start' : 'end';
        (dragHandle === 'start' ? ui.thStart : ui.thEnd).focus();
        ui.slider.setPointerCapture?.(e.pointerId);
        if (dragHandle === 'start') setSteps(Math.min(st, endStep - 1), endStep);
        else setSteps(startStep, Math.max(st, startStep + 1));
    };
    ui.slider.onpointermove = e => {
        if (!dragHandle) return;
        const st = stepFromClientX(e.clientX);
        if (dragHandle === 'start') setSteps(Math.min(st, endStep - 1), endStep);
        else setSteps(startStep, Math.max(st, startStep + 1));
    };
    const endSlide = () => { dragHandle = null; };
    ui.slider.onpointerup = endSlide;
    ui.slider.onpointercancel = endSlide;
    ui.thStart.onkeydown = e => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); setSteps(startStep - 1, endStep); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); setSteps(Math.min(startStep + 1, endStep - 1), endStep); }
    };
    ui.thEnd.onkeydown = e => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); setSteps(startStep, Math.max(endStep - 1, startStep + 1)); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); setSteps(startStep, endStep + 1); }
    };

    paint(); paintLive();
    if (!daysLoaded) refreshDays(false);
}

// Called once by app.js when the app opens (config.js → background): this is what makes it record all day.
export async function boot(App) {
    await init(App);
    if (booted || !SR) return;
    booted = true;
    navigator.mediaDevices?.addEventListener?.('devicechange', () => setTimeout(watch, 1500));
    document.addEventListener('visibilitychange', () => {   // hidden: write what we have; back: re-take the screen lock and restart any recognizer Chrome stopped
        if (document.hidden) flush(); else if (running) { keepAlive(true); watch(); }
    });
    document.addEventListener('freeze', () => flush());
    window.addEventListener('pagehide', () => flush());
    window.addEventListener('app:folder-changed', async () => {   // fired by Settings after you pick the working directory
        daysLoaded = false; syncedDay = ''; dayCache.clear(); cachedDays = []; knownDays.clear();
        await checkDisk(true);
        refreshDays(false);
        if (!running && !busy && !stoppedByUser) start(false);   // the folder was the missing piece: begin now
    });
    // Recording starts by itself only where its output has a home: a working directory on this device (or when saving is off)
    // Phones never start by themselves: Chrome Android wants a tap, and the screen has to stay on anyway
    if (MOBILE) return;
    if (!prefs.save || !CAN_FOLDER || await Store.get('local_folder_handle')) start(false);
    else toast('Live Transcript is waiting: choose the working directory in Settings and it starts by itself.');
}
