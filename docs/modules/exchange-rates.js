export const meta = { title: 'Exchange Rates' };

const API = 'https://api.frankfurter.dev/v2';
const CURRENCIES = ['EUR', 'USD', 'GBP'];
const PROVIDERS = [['', 'All sources'], ['ecb', 'ECB'], ['nbp', 'NBP'], ['imf', 'IMF'], ['bis', 'BIS']];
const TOP_CODES = ['USD', 'EUR', 'GBP'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const ICON_CAL = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

let namesPromise = null;
function getCurrencyNames() {
    return namesPromise ??= fetch(`${API}/currencies?scope=all`)
        .then(r => r.ok ? r.json() : [])
        .then(list => Object.fromEntries((Array.isArray(list) ? list : []).map(c => [c.iso_code, c.name])))
        .catch(() => ({}));
}

export async function render(root, App) {
    const { esc, pad, toast } = App;
    const fmtDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const today = fmtDate(new Date());
    const yestDate = new Date(); yestDate.setDate(yestDate.getDate() - 1);
    const yesterday = fmtDate(yestDate);

    let currency = 'EUR';
    let date = yesterday;
    let provider = '';
    let headers = [], rows = [], reqId = 0;
    let calY, calM, calPicked;

    root.innerHTML = `
        <div class="editor-panel fill">
            <div class="banner">
                <div class="banner-main" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
                    <div class="seg" role="group" aria-label="Currency">
                        ${CURRENCIES.map(c => `<button type="button" data-cur="${c}"${c === currency ? ' class="on"' : ''}>${c}</button>`).join('')}
                    </div>
                    <button type="button" class="btn btn-outline btn-sm" id="fx-cal-btn" title="Select date" style="height:30px">
                        ${ICON_CAL}<span id="fx-date-label">${date}</span>
                    </button>
                    <select id="fx-provider" class="input" title="Rate source" style="width:auto;height:30px;font-size:.75rem;padding:0 8px">
                        ${PROVIDERS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}
                    </select>
                    <button type="button" class="btn btn-outline btn-sm" id="fx-fetch" style="height:30px">Refresh</button>
                </div>
                <div class="banner-actions">
                    <button type="button" class="btn btn-primary btn-sm" id="fx-copy-table" disabled>${ICON_COPY}<span>Copy for Excel</span></button>
                </div>
            </div>

            <div class="toolbar" style="gap:8px">
                <span class="toolbar-label">Source</span>
                <a id="fx-ref" href="#" target="_blank" rel="noopener noreferrer" style="color:var(--teal-700);font-size:.8125rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0"></a>
                <button type="button" class="tool-btn" id="fx-copy-link" title="Copy source link" style="width:28px;height:28px">${ICON_COPY}</button>
            </div>

            <div id="fx-out" class="preview-area markdown" style="display:block;flex:1;min-height:0">
                <div class="hint">Loading exchange rates…</div>
            </div>
        </div>

        <div class="modal-overlay" id="fx-cal-overlay">
            <div class="modal-card modal-sm">
                <div class="modal-header">
                    <div><div class="cal-title">Select date</div><div class="cal-sub" id="fx-cal-label"></div></div>
                    <button class="modal-close" id="fx-cal-x">&times;</button>
                </div>
                <div class="modal-body">
                    <div class="cal-nav">
                        <button class="btn btn-outline btn-sm" id="fx-cal-prev">&#8249;</button>
                        <span class="cal-month" id="fx-cal-month"></span>
                        <button class="btn btn-outline btn-sm" id="fx-cal-next">&#8250;</button>
                    </div>
                    <div class="cal-grid" id="fx-cal-grid"></div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-outline btn-sm" id="fx-cal-yest">Yesterday</button>
                    <button class="btn btn-primary btn-sm" id="fx-cal-apply">Apply</button>
                </div>
            </div>
        </div>
    `;

    const $ = s => root.querySelector(s);
    const el = {
        dateLabel: $('#fx-date-label'), provider: $('#fx-provider'),
        ref: $('#fx-ref'), out: $('#fx-out'), copyTable: $('#fx-copy-table'),
        calOverlay: $('#fx-cal-overlay')
    };

    const refUrl = () => `${API}/rates?base=${currency}&date=${date}${provider ? `&providers=${provider}` : ''}`;

    function sortRates(list) {
        return [...list].sort((a, b) => {
            const ia = TOP_CODES.indexOf(a.quote), ib = TOP_CODES.indexOf(b.quote);
            if (ia !== -1 || ib !== -1) {
                if (ia === -1) return 1;
                if (ib === -1) return -1;
                return ia - ib;
            }
            return a.quote.localeCompare(b.quote);
        });
    }

    async function load() {
        const id = ++reqId;
        const url = refUrl();
        el.ref.href = url;
        el.ref.textContent = url;
        el.dateLabel.textContent = date;
        el.copyTable.disabled = true;
        el.out.innerHTML = '<div class="hint">Fetching rates from Frankfurter…</div>';

        try {
            const [res, names] = await Promise.all([fetch(url), getCurrencyNames()]);
            if (!res.ok) {
                let msg = `HTTP ${res.status}`;
                try { msg = (await res.json()).message || msg; } catch {}
                throw new Error(msg);
            }
            const data = await res.json();
            if (id !== reqId || !root.isConnected) return;
            if (!Array.isArray(data) || !data.length) throw new Error('No rates returned for this date.');

            headers = ['Currency', 'Name', `Units per ${currency}`, `${currency} per unit`];
            rows = sortRates(data).map(r => [
                r.quote,
                names[r.quote] || '',
                String(r.rate),
                r.rate ? Number((1 / r.rate).toPrecision(7)).toString() : ''
            ]);

            el.copyTable.disabled = false;
            el.out.innerHTML = `<table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        } catch (e) {
            if (id !== reqId || !root.isConnected) return;
            headers = []; rows = [];
            el.out.innerHTML = `<div class="hint" style="color:var(--red)">${esc(e.message || 'Could not load rates.')}</div>`;
        }
    }

    // ── Calendar picker (same pattern as Notes) ──────────────────────────
    function renderCalendar() {
        $('#fx-cal-month').textContent = `${MONTHS[calM]} ${calY}`;
        $('#fx-cal-label').textContent = calPicked;
        const grid = $('#fx-cal-grid');
        grid.innerHTML = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `<div class="cal-dow">${d}</div>`).join('');
        const first = (new Date(calY, calM, 1).getDay() + 6) % 7;
        const days = new Date(calY, calM + 1, 0).getDate();
        for (let i = 0; i < first; i++) grid.insertAdjacentHTML('beforeend', '<div class="cal-day empty"></div>');
        for (let d = 1; d <= days; d++) {
            const ds = `${calY}-${pad(calM + 1)}-${pad(d)}`;
            const future = ds > today;
            const cell = document.createElement('div');
            cell.className = 'cal-day' + (ds === today ? ' today' : '') + (ds === calPicked ? ' edge' : '');
            cell.textContent = d;
            if (future) cell.style.cssText = 'opacity:.35;pointer-events:none;cursor:default';
            else cell.onclick = () => { calPicked = ds; renderCalendar(); };
            grid.appendChild(cell);
        }
    }
    function openCalendar() {
        const [y, m] = date.split('-').map(Number);
        calY = y; calM = m - 1; calPicked = date;
        renderCalendar();
        el.calOverlay.classList.add('open');
    }
    function applyDate(ds) {
        el.calOverlay.classList.remove('open');
        if (ds && ds !== date) { date = ds; load(); }
    }

    $('#fx-cal-btn').onclick = openCalendar;
    $('#fx-cal-x').onclick = () => el.calOverlay.classList.remove('open');
    $('#fx-cal-prev').onclick = () => { if (--calM < 0) { calM = 11; calY--; } renderCalendar(); };
    $('#fx-cal-next').onclick = () => { if (++calM > 11) { calM = 0; calY++; } renderCalendar(); };
    $('#fx-cal-yest').onclick = () => applyDate(yesterday);
    $('#fx-cal-apply').onclick = () => applyDate(calPicked);
    el.calOverlay.onclick = e => { if (e.target === el.calOverlay) el.calOverlay.classList.remove('open'); };

    root.querySelectorAll('[data-cur]').forEach(btn => {
        btn.onclick = () => {
            if (currency === btn.dataset.cur) return;
            currency = btn.dataset.cur;
            root.querySelectorAll('[data-cur]').forEach(b => b.classList.toggle('on', b.dataset.cur === currency));
            load();
        };
    });

    el.provider.onchange = () => { provider = el.provider.value; load(); };
    $('#fx-fetch').onclick = load;

    $('#fx-copy-link').onclick = async () => {
        try {
            await navigator.clipboard.writeText(refUrl());
            toast('Source link copied.');
        } catch { toast('Could not copy link.', true); }
    };

    el.copyTable.onclick = async () => {
        if (!rows.length) return;
        const tsv = [headers, ...rows].map(r => r.join('\t')).join('\n');
        try {
            await navigator.clipboard.writeText(tsv);
            toast('Exchange rates table copied for Excel.');
        } catch { toast('Could not copy table.', true); }
    };

    load();
}
