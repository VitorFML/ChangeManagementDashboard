/* ============ Utilitários de data e de desenho usados nas duas áreas (Tracker e Plano de ação) ============ */

const hojeZero = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
// "AAAA-MM-DDTHH:MM" no horário local, igual ao que o atualizar_dados.py grava (para comparar versões)
const horaLocal = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
// "AAAA-MM-DD" no horário local
const isoDia = (d) => horaLocal(d).slice(0, 10);
const dias = (a, b) => Math.round((b - a) / 86400000);
const somaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const diaUtil = (d) => d.getDay() !== 0 && d.getDay() !== 6;

// Dias úteis (seg–sex) depois de `a` até `b`, inclusive
function diasUteis(a, b) {
    let n = 0;
    for (let d = somaDias(a, 1); d <= b; d = somaDias(d, 1)) if (diaUtil(d)) n++;
    return n;
}
function somaDiasUteis(d, n) {
    let r = new Date(d);
    while (n > 0) { r = somaDias(r, 1); if (diaUtil(r)) n--; }
    return r;
}

// Tom claro de uma cor (fundo suave de cards e avatares)
const tom = (cor, p) => `color-mix(in srgb, ${cor} ${p}%, white)`;
const iniciais = (nome) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const tt = (titulo, linhas) => `<div class='t-title'>${esc(titulo)}</div>` + linhas.map(([k, v, cor]) => `<div class='t-row'><span>${cor ? `<i class='dot' style='background:${cor}'></i>` : ''}${esc(k)}</span><b>${v}</b></div>`).join('');
const vazio = (msg = 'Sem registros nos filtros atuais.') => `<p class="vazio">${msg}</p>`;
const nada = '<span class="td-muted">—</span>';
const plural = (n, um, varios) => `${fmtNum(n)} ${n === 1 ? um : varios}`;

function anel(p, cor, trilho) {
    const R = 40, C = 2 * Math.PI * R;
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${R}" fill="none" stroke="${trilho}" stroke-width="11"/>
        <circle cx="50" cy="50" r="${R}" fill="none" stroke="${cor}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(p / 100) * C} ${C}"/></svg>`;
}

function chipData(d) {
    if (!d) return nada;
    const n = dias(hojeZero(), d);
    const cls = n <= 0 ? 'passada' : 'futura';
    const txt = n === 0 ? 'hoje' : n < 0 ? `há ${-n} ${-n === 1 ? 'dia' : 'dias'}` : `em ${n} ${n === 1 ? 'dia' : 'dias'}`;
    return `<span class="date-chip ${cls}" title="${fmtData(d)}">
        <span class="cal-ico"><b>${d.getDate()}</b><small>${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</small></span>
        <span>${fmtData(d)}<br>${txt}</span></span>`;
}

function avisar(texto) {
    const t = $('toast');
    t.textContent = texto;
    t.hidden = false;
    clearTimeout(avisar.timer);
    avisar.timer = setTimeout(() => { t.hidden = true; }, 5000);
}

function paginador(pag, total, porPagina) {
    const paginas = Math.max(1, Math.ceil(total / porPagina));
    const ini = (pag - 1) * porPagina;
    return total > porPagina ? `
        <span>${fmtNum(ini + 1)}–${fmtNum(Math.min(ini + porPagina, total))} de ${fmtNum(total)}</span>
        <div><button data-pag="-1" ${pag === 1 ? 'disabled' : ''}>Anterior</button><button data-pag="1" ${pag === paginas ? 'disabled' : ''}>Próxima</button></div>` : '';
}
