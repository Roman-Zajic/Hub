export const meta = { title: 'Exchange Rates' };

const API = 'https://api.frankfurter.dev/v2';
const CURRENCIES = ['EUR', 'USD', 'GBP'];
const PROVIDERS = [['', 'All sources'], ['ecb', 'ECB'], ['nbp', 'NBP']];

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

    let currency = 'EUR';
    let date = fmtDate(yestDate);
    let provider = '';
    let headers = [], rows = [], reqId = 0;

    root.innerHTML = `
        <div class="editor-panel fill">
            <div class="banner">
                <div class="banner-main" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
                    <div class="seg" role="group" aria-label="Currency">
                        ${CURRENCIES.map(c => `<button type="button" data-cur="${c}"${c === currency ? ' class="on"' : ''}>${c}</button>`).join('')}
                    </div>
                    <input type="date" id="fx-date" class="input" value="${date}" max="${today}" style="width:auto;height:30px;font-size:.75rem;padding:0 8px">
                    <select id="fx-provider" class="input" title="Rate source" style="width:auto;height:30px;font-size:.75rem;padding:0 8px">
                        ${PROVIDERS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}
                    </select>
                    <button type="button" class="btn btn-outline btn-sm" id="fx-fetch">Refresh</button>
                    <span class="banner-status" id="fx-status"></span>
                </div>
                <div class="banner-actions">
                    <button type="button" class="btn btn-outline btn-sm" id="fx-copy-link">Copy link</button>
                    <button type="button" class="btn btn-primary btn-sm" id="fx-copy-table" disabled>Copy for Excel</button>
                </div>
            </div>
            <div class="hint" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span>Source (<a href="https://frankfurter.dev/" target="_blank" rel="noopener noreferrer" style="color:var(--teal-700)">frankfurter.dev</a>):</span>
                <a id="fx-ref" href="#" target="_blank" rel="noopener noreferrer" style="color:var(--teal-700)"></a>
            </div>
            <div id="fx-out" class="preview-area markdown" style="display:block;flex:1;min-height:0">
                <div class="hint">Loading exchange rates…</div>
            </div>
        </div>
    `;

    const $ = s => root.querySelector(s);
    const el = {
        date: $('#fx-date'), provider: $('#fx-provider'), status: $('#fx-status'),
        ref: $('#fx-ref'), out: $('#fx-out'), copyTable: $('#fx-copy-table')
    };

    const refUrl = () => `${API}/rates?base=${currency}&date=${date}${provider ? `&providers=${provider}` : ''}`;

    async function load() {
        const id = ++reqId;
        const url = refUrl();
        el.ref.href = url;
        el.ref.textContent = url;
        el.copyTable.disabled = true;
        el.status.textContent = 'Loading…';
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

            headers = ['Currency', 'Name', `Units per ${currency}`, `${currency} per unit`, 'Date'];
            rows = data.map(r => [
                r.quote,
                names[r.quote] || '',
                String(r.rate),
                r.rate ? Number((1 / r.rate).toPrecision(7)).toString() : '',
                r.date
            ]);

            el.copyTable.disabled = false;
            el.status.textContent = `${rows.length} rates · ${data[0].date}`;
            el.out.innerHTML = `<table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        } catch (e) {
            if (id !== reqId || !root.isConnected) return;
            headers = []; rows = [];
            el.status.textContent = 'Error';
            el.out.innerHTML = `<div class="hint" style="color:var(--red)">${esc(e.message || 'Could not load rates.')}</div>`;
        }
    }

    root.querySelectorAll('[data-cur]').forEach(btn => {
        btn.onclick = () => {
            if (currency === btn.dataset.cur) return;
            currency = btn.dataset.cur;
            root.querySelectorAll('[data-cur]').forEach(b => b.classList.toggle('on', b.dataset.cur === currency));
            load();
        };
    });

    el.date.onchange = () => { if (el.date.value) { date = el.date.value; load(); } };
    el.provider.onchange = () => { provider = el.provider.value; load(); };
    $('#fx-fetch').onclick = load;

    $('#fx-copy-link').onclick = async () => {
        try {
            await navigator.clipboard.writeText(refUrl());
            toast('Reference link copied.');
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