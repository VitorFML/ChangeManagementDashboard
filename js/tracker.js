/* ============ Change Tracker — cards e gráficos (dados e filtros em logica.js) ============ */

const PASTEIS = ['var(--lav)', 'var(--sky)', 'var(--mint)', 'var(--peach)'];
const TIPOS = ['ECN', 'MCN', 'PCN'];
const META_DIAS = 30;       // prazo máximo para fechar uma notificação
const POR_PAGINA_PUSH = 10;
let calMes = null;           // primeiro dia do mês exibido no calendário
let respTodos = false;       // lista de responsáveis expandida
let metaSel = '';            // célula selecionada na meta de 30 dias
let pushFiltro = '';         // '' | 'FEITO' | 'IMPL' | 'NAO'
let ultimoBase = [];
let heroTracker = { sub: '', p: 0, rotulo: 'finalizado', base: '', rodape: '' };
const CICLO_INICIAL = 10;    // quantas aparecem no ciclo antes de "mostrar todas"
let cicloTodas = false;
let cicloBusca = '';
let aprovBusca = '';         // pesquisa dentro do card "Em aprovação"
let pushBusca = '';          // pesquisa dentro do card "Push e implementação"

// Filtro de texto dos cards: número, descrição, modelo, cliente, solicitante e fase
const casaBusca = (texto) => {
    const termo = semAcento(texto.trim());
    return (r) => !termo || `${r.busca} ${semAcento(nomeCliente(r.cliente))} ${semAcento(r.solicitante)} ${r.fase}`.includes(termo);
};

/* ---------- Fonte de dados ---------- */
function aplicarFonte(dados) {
    fonte = { origem: dados.origem, atualizado: dados.atualizado };
    registros = normalizar(dados.linhas);

    // Cliente "dono" de cada modelo = o que mais aparece com ele
    const cont = {};
    registros.forEach((r) => r.modelos.forEach((m) => {
        cont[m] = cont[m] || {};
        cont[m][r.cliente] = (cont[m][r.cliente] || 0) + 1;
    }));
    modeloCliente = Object.fromEntries(Object.entries(cont).map(([m, c]) => [m, Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]]));

    const quando = dados.atualizado ? new Date(dados.atualizado) : null;
    heroTracker.base = quando ? `Base de ${quando.toLocaleDateString('pt-BR')}` : '';
    heroTracker.rodape = `Fonte: ${dados.origem}${quando ? ` · atualizada em ${quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''} · Finalizada = STATUS fechado · Em aprovação = FASE preenchida · Modelos identificados pela descrição.`;
    const nomes = [...new Set(registros.map((r) => r.solicitante).filter(Boolean))].sort();
    $('f-solicitante').innerHTML = '<option value="">Todos os solicitantes</option>' + nomes.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    calMes = null;
    pagina = 1;
    render();
}

function segsPorCliente(lista) {
    return Object.keys(CLIENTES).concat('_').map((c) => {
        const n = lista.filter((r) => (c === '_' ? !CLIENTES[r.cliente] : r.cliente === c)).length;
        return { c, n, cor: c === '_' ? COR_OUTRO : corCliente(c), nome: c === '_' ? 'Outros' : nomeCliente(c) };
    }).filter((s) => s.n);
}
const tipSegs = (titulo, segs) => tt(titulo, segs.map((s) => [s.nome, fmtNum(s.n), s.cor]).concat(segs.length > 1 ? [['Total', fmtNum(segs.reduce((a, s) => a + s.n, 0))]] : []));

/* ---------- Render geral ---------- */
function render() {
    const base = filtrar();
    ultimoBase = base;
    renderFiltros();
    renderKpis(base);
    renderClientes();
    renderModelos();
    renderResponsaveis();
    renderCalendario(base);
    renderCiclo(base);
    renderMeta();
    renderAprovacao();
    renderPush(base);
    atualizarHero();
}

function renderFiltros() {
    const porSit = Object.fromEntries(contar(filtrar('situacao'), (r) => r.situacao));
    const totSit = (porSit.PENDENTE || 0) + (porSit.FINALIZADA || 0);
    $('f-situacao').innerHTML = [['PENDENTE', 'Pendentes', porSit.PENDENTE || 0], ['FINALIZADA', 'Finalizadas', porSit.FINALIZADA || 0], ['', 'Todas', totSit]]
        .map(([v, l, n]) => `<button data-value="${v}" class="${filtros.situacao === v ? 'on' : ''}">${v ? `<i class="sit-dot sit-${v}"></i>` : ''}${l} <small>${fmtNum(n)}</small></button>`).join('');
    const porCliente = Object.fromEntries(contar(filtrar('cliente'), (r) => r.cliente));
    const total = Object.values(porCliente).reduce((a, b) => a + b, 0);
    const clientes = Object.keys(CLIENTES).concat(Object.keys(porCliente).filter((c) => !CLIENTES[c]));
    $('f-cliente').innerHTML = `<button class="${filtros.cliente ? '' : 'on'}" data-value="">Todos <small>${fmtNum(total)}</small></button>` +
        clientes.filter((c) => porCliente[c] || filtros.cliente === c).map((c) =>
            `<button class="${filtros.cliente === c ? 'on' : ''}" data-value="${esc(c)}">${dot(c)}${esc(nomeCliente(c))} <small>${fmtNum(porCliente[c] || 0)}</small></button>`).join('');
    $('f-tipo').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.value === filtros.tipo));
    $('f-solicitante').value = filtros.solicitante;

    const rotulos = { modelo: 'Modelo', busca: 'Busca' };
    const ativos = Object.keys(rotulos).filter((k) => filtros[k]);
    const algum = Object.keys(filtros).some((k) => k !== 'situacao' && filtros[k]);
    $('chips').innerHTML = ativos.map((k) => `<button class="chip" data-limpar="${k}">${rotulos[k]}: <b>${esc(filtros[k])}</b><span>×</span></button>`).join('') +
        (algum ? '<button class="chip chip-clear" data-limpar="*">Limpar filtros</button>' : '');
}

function renderKpis(base) {
    const total = base.length;
    const todas = filtrar('situacao');
    const pend = todas.filter((r) => r.situacao === 'PENDENTE').length;
    const fin = todas.length - pend;
    const rotulo = { PENDENTE: 'Alterações pendentes', FINALIZADA: 'Alterações finalizadas', '': 'Alterações registradas' }[filtros.situacao];
    const nota = filtros.situacao === '' ? `${fmtNum(pend)} pendentes · ${fmtNum(fin)} finalizadas` : `de ${fmtNum(todas.length)} registradas`;
    Object.assign(heroTracker, { sub: `${fmtNum(pend)} pendentes e ${fmtNum(fin)} finalizadas`, p: pct(fin, todas.length), rotulo: 'finalizado' });

    const principal = `
        <div class="card kpi kpi-main" data-tip="${esc(tt(rotulo, [['Notificações', fmtNum(total)], ['Finalizado', pct(fin, todas.length) + '%']]))}">
            <div class="kpi-ring">${anel(pct(fin, todas.length), '#fff', 'rgba(255,255,255,.25)')}<span>${pct(fin, todas.length)}%</span></div>
            <div class="kpi-txt"><div class="kpi-label">${rotulo}</div><div class="kpi-value">${fmtNum(total)}</div><div class="kpi-note">${nota}</div></div>
        </div>`;

    // Um card por tipo: total, abertas, fechadas e % fechadas (ignora o filtro de situação e de tipo)
    const semSitTipo = filtrarSem(['situacao', 'tipo']);
    const porTipo = TIPOS.map((t) => {
        const lista = semSitTipo.filter((r) => r.tipo === t);
        const fechadas = lista.filter((r) => r.situacao === 'FINALIZADA').length;
        const abertas = lista.length - fechadas;
        const p = pct(fechadas, lista.length);
        return `
        <button class="card kpi${filtros.tipo === t ? ' on' : ''}" data-tipo="${t}"
            data-tip="${esc(tt(`${t}s`, [['Total', fmtNum(lista.length)], ['Abertas', fmtNum(abertas)], ['Fechadas', fmtNum(fechadas)], ['Fechadas (%)', p + '%']]))}">
            <div class="kpi-ring">${anel(p, 'var(--acc)', 'var(--lav)')}<span>${p}%</span></div>
            <div class="kpi-txt">
                <div class="kpi-label">${t}s</div>
                <div class="kpi-value">${fmtNum(lista.length)}</div>
                <div class="kpi-split"><span><i class="sit-dot sit-PENDENTE"></i>${fmtNum(abertas)} abertas</span><span><i class="sit-dot sit-FINALIZADA"></i>${fmtNum(fechadas)} fechadas</span></div>
            </div>
        </button>`;
    }).join('');
    $('kpis').innerHTML = principal + porTipo;
}

function renderClientes() {
    const base = filtrar('cliente');
    const total = base.length;
    const el = $('ch-clientes');
    const lista = contar(base, (r) => r.cliente);
    el.classList.toggle('sel', !!filtros.cliente);
    el.innerHTML = lista.map(([c, n]) => {
        const doCli = base.filter((r) => r.cliente === c);
        const mods = contar(doCli, (r) => r.modelos);
        const pessoas = contar(doCli.filter((r) => r.solicitante), (r) => r.solicitante).slice(0, 3);
        const cor = corCliente(c);
        const tip = tt(nomeCliente(c), [['Notificações', fmtNum(n)], ['Do total', pct(n, total) + '%'], ['Modelos citados', fmtNum(mods.length)], ...(mods[0] ? [['Mais alterado', `${mods[0][0]} (${mods[0][1]})`]] : [])]);
        return `
        <button class="client${filtros.cliente === c ? ' on' : ''}" data-cli="${esc(c)}" style="background:${tom(cor, 9)}" data-tip="${esc(tip)}">
            <div class="client-top">
                <div><div class="client-name">${esc(nomeCliente(c))}</div><div class="client-desc">${mods[0] ? `mais alterado: ${esc(mods[0][0])}` : 'sem modelo identificado'}</div></div>
                <div class="client-num">${fmtNum(n)}</div>
            </div>
            <div class="client-foot">
                <span class="client-chip"><i><svg viewBox="0 0 24 24"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></svg></i>${pct(n, total)}% · ${fmtNum(mods.length)} modelos</span>
                <span class="faces">${pessoas.map(([p]) => `<span title="${esc(p)}" style="background:${tom(cor, 24)}">${esc(iniciais(p))}</span>`).join('')}</span>
            </div>
        </button>`;
    }).join('') || vazio();
}

function renderModelos() {
    const base = filtrar('modelo');
    const top = contar(base, (r) => r.modelos).slice(0, 14);
    const sel = filtros.modelo;
    if (sel && !top.some(([m]) => m === sel)) top.push([sel, base.filter((r) => r.modelos.includes(sel)).length]);
    const max = Math.max(1, ...top.map(([, n]) => n));
    const el = $('ch-modelos');
    const presentes = new Set(top.map(([m]) => modeloCliente[m]));
    $('legend-modelos').innerHTML = Object.keys(CLIENTES).filter((c) => presentes.has(c)).map((c) => `<span>${dot(c)}${CLIENTES[c].nome}</span>`).join('');
    if (!top.length) { el.innerHTML = vazio('Nenhum modelo identificado nos filtros atuais.'); el.nextElementSibling?.remove(); return; }
    el.classList.toggle('sel', !!sel);
    el.innerHTML = top.map(([m, n]) => {
        const segs = segsPorCliente(base.filter((r) => r.modelos.includes(m)));
        return `
        <button class="col${sel === m ? ' on' : ''}" data-filtro="modelo" data-valor="${esc(m)}" data-tip="${esc(tipSegs(`Modelo ${m}`, segs))}">
            <span class="col-val">${fmtNum(n)}</span>
            <span class="col-bar" style="height:${(n / max) * 82}%">${segs.map((s) => `<i style="flex:${s.n};background:${s.cor}"></i>`).join('')}</span>
        </button>`;
    }).join('');
    let rotulos = el.nextElementSibling;
    if (!rotulos || !rotulos.classList.contains('cols-labels')) {
        rotulos = document.createElement('div');
        rotulos.className = 'cols-labels';
        el.after(rotulos);
    }
    rotulos.innerHTML = top.map(([m]) => `<span title="${esc(m)}">${esc(m)}</span>`).join('');
}

function renderResponsaveis() {
    const base = filtrar('solicitante');
    const lista = contar(base.filter((r) => r.solicitante), (r) => r.solicitante);
    const mostrar = respTodos ? lista : lista.slice(0, 6);
    const el = $('ch-resp');
    el.classList.toggle('sel', !!filtros.solicitante);
    el.innerHTML = mostrar.map(([s, n], i) => {
        // Ao passar o mouse: quantidade por tipo de notificação (ECN / MCN / PCN)
        const tipos = contar(base.filter((r) => r.solicitante === s), (r) => r.tipo);
        const tip = tt(s, tipos.map(([t, q]) => [t, fmtNum(q)]).concat([['Total', fmtNum(n)]]));
        return `
        <button class="person${filtros.solicitante === s ? ' on' : ''}" data-filtro="solicitante" data-valor="${esc(s)}" data-tip="${esc(tip)}">
            <span class="avatar" style="background:${PASTEIS[i % PASTEIS.length]}">${esc(iniciais(s))}</span>
            <span style="min-width:0">
                <span class="person-name">${esc(s)}</span>
                <span class="person-sub">${tipos.map(([t, q]) => `<span>${esc(t)} ${fmtNum(q)}</span>`).join('')}</span>
            </span>
            <span class="person-num">${fmtNum(n)}</span>
        </button>`;
    }).join('') + (lista.length > 6 ? `<button class="more" id="resp-mais">${respTodos ? 'Mostrar menos' : `Ver todos (${lista.length})`}</button>` : '') || vazio();
}

function renderCalendario(base) {
    const eventos = [];
    base.forEach((r) => {
        if (r.criacao) eventos.push({ d: r.criacao, tipo: 'c', r });
        if (r.implementacao) eventos.push({ d: r.implementacao, tipo: 'i', r });
    });
    if (!calMes) {
        const ultima = eventos.length ? new Date(Math.max(...eventos.map((e) => e.d))) : new Date();
        calMes = new Date(ultima.getFullYear(), ultima.getMonth(), 1);
    }
    const ano = calMes.getFullYear(), mes = calMes.getMonth();
    const rotuloMes = calMes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    $('cal-mes').textContent = rotuloMes[0].toUpperCase() + rotuloMes.slice(1);

    const chave = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const porDia = {};
    eventos.forEach((e) => { (porDia[chave(e.d)] = porDia[chave(e.d)] || []).push(e); });
    const hoje = new Date();
    const inicio = new Date(ano, mes, 1 - ((new Date(ano, mes, 1).getDay() + 6) % 7)); // semana começa na segunda
    const diasCal = [];
    for (let i = 0; i < 42; i++) {
        const d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i);
        if (i >= 35 && d.getMonth() !== mes) break;
        const evs = porDia[chave(d)] || [];
        const c = evs.filter((e) => e.tipo === 'c').length, im = evs.filter((e) => e.tipo === 'i').length;
        const cls = ['cal-day', d.getMonth() !== mes ? 'fora' : '', chave(d) === chave(hoje) ? 'hoje' : '', c ? 'cria' : '', im ? 'impl' : ''].join(' ');
        const tip = evs.length ? tt(fmtData(d), [...(c ? [['Criadas', fmtNum(c)]] : []), ...(im ? [['Implementação', fmtNum(im)]] : [])]) +
            evs.slice(0, 6).map((e) => `<div style='margin-top:4px;color:#CBD5E1'>${e.tipo === 'c' ? '○' : '●'} ${esc(e.r.numero)} · ${esc(e.r.descricao.slice(0, 42))}</div>`).join('') : '';
        diasCal.push(`<div class="${cls}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${d.getDate()}${evs.length > 1 ? `<span class="n">${evs.length}</span>` : ''}</div>`);
    }
    const doMes = eventos.filter((e) => e.d.getFullYear() === ano && e.d.getMonth() === mes).sort((a, b) => b.d - a.d || b.r.item - a.r.item);
    $('ch-cal').innerHTML = `
        <div class="cal">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}${diasCal.join('')}</div>
        <div class="cal-legend"><span><i class="lg-open"></i>Criação</span><span><i class="lg-fill"></i>Implementação</span></div>
        <div class="agenda">
            <span class="agenda-title">No mês · ${fmtNum(doMes.length)} ${doMes.length === 1 ? 'evento' : 'eventos'}</span>
            ${doMes.slice(0, 5).map((e) => `
            <div class="ev" data-tip="${esc(tt(`${e.r.numero} · ${nomeCliente(e.r.cliente)}`, [['Criação', fmtData(e.r.criacao) || '—'], ['Implementação', fmtData(e.r.implementacao) || '—'], ['Situação', e.r.situacao === 'PENDENTE' ? 'Pendente' : 'Finalizada']]))}">
                <div class="ev-date${e.tipo === 'i' ? ' impl' : ''}"><b>${e.d.getDate()}</b><small>${e.d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</small></div>
                <div class="ev-txt"><b>${e.tipo === 'i' ? 'Implementação' : 'Criada'} · ${esc(e.r.numero)}</b><span>${esc(e.r.descricao)}</span></div>
            </div>`).join('') || '<p class="vazio" style="padding:12px 0">Nenhuma data registrada neste mês.</p>'}
        </div>`;
}

function renderCiclo(base) {
    const hoje = hojeZero();
    const termo = semAcento(cicloBusca.trim());
    const todas = base.filter((r) => r.criacao).sort((a, b) => b.criacao - a.criacao || b.item - a.item);
    const achadas = termo
        ? todas.filter((r) => `${r.busca} ${semAcento(nomeCliente(r.cliente))} ${semAcento(r.solicitante)}`.includes(termo))
        : todas;
    const lista = cicloTodas ? achadas : achadas.slice(0, CICLO_INICIAL);
    const el = $('ch-ciclo');
    const btn = $('ciclo-mais');
    btn.hidden = achadas.length <= CICLO_INICIAL;
    btn.textContent = cicloTodas ? 'Mostrar só as 10 mais recentes' : `Mostrar todas (${achadas.length})`;
    if (!lista.length) {
        el.innerHTML = vazio(termo ? `Nada encontrado para “${cicloBusca.trim()}”.` : 'Nenhuma alteração com datas nos filtros atuais.');
        $('ciclo-sub').textContent = 'da criação à implementação efetiva';
        return;
    }
    // Pendente: barra vai da criação até hoje. Finalizada: até o fechamento (ou implementação).
    const fimDe = (r) => (r.situacao === 'PENDENTE' ? hoje : r.fechamento || r.implementacao || r.criacao);
    let min = new Date(Math.min(...lista.map((r) => r.criacao)));
    let max = new Date(Math.max(...lista.flatMap((r) => [fimDe(r), r.implementacao || r.criacao])));
    min = new Date(min.getFullYear(), min.getMonth(), min.getDate() - 2);
    max = new Date(max.getFullYear(), max.getMonth(), max.getDate() + 2);
    const span = max - min || 1;
    const x = (d) => ((d - min) / span) * 100;
    const ticks = [];
    const t = new Date(min);
    t.setDate(t.getDate() + ((8 - t.getDay()) % 7));
    for (; t <= max; t.setDate(t.getDate() + 7)) ticks.push(new Date(t));
    const passo = Math.ceil(ticks.length / 6);
    const marcas = ticks.filter((_, i) => i % passo === 0);
    $('ciclo-sub').textContent = `da criação até hoje (pendentes) ou até o fechamento · ${lista.length} de ${achadas.length}${termo ? ' encontradas' : ''}`;

    el.innerHTML = `
        <div class="g-axis"><span></span><div class="g-ticks">${marcas.map((d) => `<span style="left:${x(d)}%">${fmtCurta(d)}</span>`).join('')}</div><span></span></div>
        ${lista.map((r) => {
            const pend = r.situacao === 'PENDENTE';
            const fim = fimDe(r);
            const n = dias(r.criacao, fim);
            const tip = tt(`${r.numero} · ${nomeCliente(r.cliente)}`, [['Criação', fmtData(r.criacao)], ['Implementação', fmtData(r.implementacao) || '—'], ['Situação', pend ? 'Pendente' : 'Finalizada'], [pend ? 'Em aberto há' : 'Fechada em', `${n} dias`]]) + `<div style='margin-top:6px;color:#CBD5E1'>${esc(r.descricao)}</div>`;
            return `
            <div class="g-row" data-tip="${esc(tip)}">
                <div class="g-name">
                    <span class="avatar" style="background:${tom(corCliente(r.cliente), 20)}">${esc(nomeCliente(r.cliente)[0])}</span>
                    <div><b>${esc(r.numero)}</b><span>${esc(r.descricao)}</span></div>
                </div>
                <div class="g-track">
                    <i class="g-bar${pend ? ' open' : ''}" style="left:${x(r.criacao)}%;width:${Math.max(0, x(fim) - x(r.criacao))}%"></i>
                    <i class="g-pt c" style="left:${x(r.criacao)}%"></i>
                    ${r.implementacao ? `<i class="g-pt i" style="left:${x(r.implementacao)}%"></i>` : ''}
                </div>
                <div class="g-dur"><b>${n} dias</b><span class="${pend ? 'wait' : 'ok'}">${pend ? 'Pendente' : 'Finalizada'}</span></div>
            </div>`;
        }).join('')}`;
}

/* ---------- Meta de 30 dias ---------- */
// Em aberto: dias desde a criação até hoje (30 ou mais = fora da meta).
// Fechada: dias da criação até o fechamento (ou implementação, se não houver fechamento); mais de 30 = fora.
function classificarMeta(r, hoje) {
    if (!r.criacao) return { grupo: 'SEM_DATA' };
    if (r.situacao === 'PENDENTE') {
        const n = dias(r.criacao, hoje);
        return { grupo: n < META_DIAS ? 'AB_OK' : 'AB_FORA', n };
    }
    const fim = r.fechamento || r.implementacao;
    if (!fim) return { grupo: 'SEM_DATA' };
    const n = dias(r.criacao, fim);
    return { grupo: n <= META_DIAS ? 'FE_OK' : 'FE_FORA', n };
}

function renderMeta() {
    const hoje = hojeZero();
    const base = filtrar('situacao');
    const grupos = { AB_OK: [], AB_FORA: [], FE_OK: [], FE_FORA: [], SEM_DATA: [] };
    base.forEach((r) => { const m = classificarMeta(r, hoje); grupos[m.grupo].push({ r, n: m.n }); });
    const medidos = base.length - grupos.SEM_DATA.length;
    $('meta-sub').textContent = `prazo máximo de ${META_DIAS} dias · ${fmtNum(medidos)} de ${fmtNum(base.length)} com data de criação`;
    if (metaSel && !grupos[metaSel]?.length) metaSel = '';

    const rot = { AB_OK: 'Em aberto · dentro da meta', AB_FORA: 'Em aberto · fora da meta', FE_OK: 'Fechadas · dentro da meta', FE_FORA: 'Fechadas · fora da meta' };
    const cel = (k, cls, sub) => {
        const n = grupos[k].length;
        return `<button class="meta-cell ${cls}${n ? '' : ' zero'}${metaSel === k ? ' on' : ''}" data-meta="${k}"
            data-tip="${esc(tt(rot[k], [['Notificações', fmtNum(n)], ['Dos medidos', pct(n, medidos) + '%']]))}">
            <b>${fmtNum(n)}</b><span>${sub}</span></button>`;
    };
    let lista = '';
    if (metaSel) {
        const itens = grupos[metaSel].slice().sort((a, b) => b.n - a.n);
        lista = `<div class="meta-list"><span class="meta-list-title">${rot[metaSel]} (${fmtNum(itens.length)})</span>
            ${itens.map(({ r, n }) => `<div class="meta-item"><b>${esc(r.numero)}</b><span>${esc(r.descricao)}</span><em>${n} dias</em></div>`).join('')}</div>`;
    }
    $('ch-meta').innerHTML = `
        <div class="meta-grid">
            <span></span><span class="meta-col">Dentro (≤ ${META_DIAS} dias)</span><span class="meta-col">Fora da meta</span>
            <span class="meta-row">Em aberto</span>${cel('AB_OK', 'ok', 'abertas há menos de 30 dias')}${cel('AB_FORA', 'fora', 'abertas há 30 dias ou mais')}
            <span class="meta-row">Fechadas</span>${cel('FE_OK', 'ok', 'fechadas em até 30 dias')}${cel('FE_FORA', 'fora', 'fechadas com mais de 30 dias')}
        </div>
        ${grupos.SEM_DATA.length ? `<p class="meta-note">${fmtNum(grupos.SEM_DATA.length)} notificações sem data de criação (ou fechadas sem data de fechamento) não entram na conta. Clique em um quadro para ver a lista.</p>` : '<p class="meta-note">Clique em um quadro para ver a lista.</p>'}
        ${lista}`;
}

/* ---------- Em aprovação (FASE preenchida) ---------- */
function renderAprovacao() {
    const hoje = hojeZero();
    const lista = filtrar('situacao').filter((r) => r.fase).filter(casaBusca(aprovBusca))
        .sort((a, b) => a.fase.localeCompare(b.fase) || (a.criacao || hoje) - (b.criacao || hoje));
    $('lbl-aprov').textContent = fmtNum(lista.length);
    $('legend-fases').innerHTML = contar(lista, (r) => r.fase).map(([f, n]) => `<span class="fase ${['RISK', 'IMPACT'].includes(f) ? `fase-${f}` : 'fase-outra'}">${esc(f)} · ${fmtNum(n)}</span>`).join('');
    $('ch-aprov').innerHTML = lista.length ? `
        <div class="table-wrap"><table class="table">
            <thead><tr><th>Número</th><th>Descrição</th><th>Cliente</th><th>Tipo</th><th>Fase</th><th class="num">Criação</th><th class="num">Aguardando há</th></tr></thead>
            <tbody>${lista.map((r) => `
                <tr>
                    <td class="td-code">${esc(r.numero) || nada}</td>
                    <td class="td-desc">${esc(r.descricao)}${r.comentario ? `<small>${esc(r.comentario)}</small>` : ''}</td>
                    <td><span class="td-cli">${dot(r.cliente)}${esc(nomeCliente(r.cliente))}</span></td>
                    <td><span class="badge">${esc(r.tipo)}</span></td>
                    <td><span class="fase ${['RISK', 'IMPACT'].includes(r.fase) ? `fase-${r.fase}` : 'fase-outra'}">${esc(r.fase)}</span></td>
                    <td class="num">${fmtData(r.criacao) || nada}</td>
                    <td class="num">${r.criacao ? `${dias(r.criacao, hoje)} dias` : nada}</td>
                </tr>`).join('')}</tbody>
        </table></div>` : vazio(aprovBusca.trim() ? `Nada encontrado para “${esc(aprovBusca.trim())}”.` : 'Nenhuma notificação em aprovação nos filtros atuais.');
}

/* ---------- Push e implementação ---------- */
// Push feito = data de implementação preenchida. Implementada = data de hoje ou anterior.
function statusPush(r, hoje) {
    const push = !!r.implementacao;
    const impl = push && r.implementacao <= hoje;
    return { push, impl };
}

function renderPush(base) {
    const hoje = hojeZero();
    const comStatus = base.filter(casaBusca(pushBusca)).map((r) => ({ r, ...statusPush(r, hoje) }));
    const cont = {
        '': comStatus.length,
        FEITO: comStatus.filter((s) => s.push).length,
        IMPL: comStatus.filter((s) => s.impl).length,
        NAO: comStatus.filter((s) => !s.impl).length,
    };
    $('f-push').innerHTML = [['', 'Todas'], ['FEITO', 'Push feito'], ['IMPL', 'Implementadas'], ['NAO', 'Não implementadas']]
        .map(([v, l]) => `<button data-value="${v}" class="${pushFiltro === v ? 'on' : ''}">${l} <small>${fmtNum(cont[v])}</small></button>`).join('');

    const filtro = { '': () => true, FEITO: (s) => s.push, IMPL: (s) => s.impl, NAO: (s) => !s.impl }[pushFiltro];
    // Com data de implementação primeiro (mais recente/futura no topo), depois as demais pelo item mais novo
    const lista = comStatus.filter(filtro).sort((a, b) =>
        (b.r.implementacao ? 1 : 0) - (a.r.implementacao ? 1 : 0) || (b.r.implementacao || 0) - (a.r.implementacao || 0) || b.r.item - a.r.item);
    $('lbl-push').textContent = fmtNum(lista.length);

    const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA_PUSH));
    pagina = Math.min(pagina, paginas);
    const ini = (pagina - 1) * POR_PAGINA_PUSH;
    const flag = (sim, txtSim, txtNao) => `<span class="flag ${sim ? 'sim' : 'nao'}"><i>${sim ? '✓' : '—'}</i>${sim ? txtSim : txtNao}</span>`;
    $('ch-push').innerHTML = lista.length ? `
        <div class="table-wrap"><table class="table">
            <thead><tr><th>Número</th><th>Descrição</th><th>Cliente</th><th>Tipo</th><th>Push</th><th>Implementação</th><th>Data de implementação</th></tr></thead>
            <tbody>${lista.slice(ini, ini + POR_PAGINA_PUSH).map(({ r, push, impl }) => `
                <tr>
                    <td class="td-code">${esc(r.numero) || nada}</td>
                    <td class="td-desc">${esc(r.descricao)}</td>
                    <td><span class="td-cli">${dot(r.cliente)}${esc(nomeCliente(r.cliente))}</span></td>
                    <td><span class="badge">${esc(r.tipo)}</span></td>
                    <td>${flag(push, 'Feito', 'Pendente')}</td>
                    <td>${flag(impl, 'Implementada', 'Não implementada')}</td>
                    <td>${chipData(r.implementacao)}</td>
                </tr>`).join('')}</tbody>
        </table></div>` : vazio(pushBusca.trim() ? `Nada encontrado para “${esc(pushBusca.trim())}”.` : 'Nenhuma notificação nesse grupo.');
    $('pager').innerHTML = paginador(pagina, lista.length, POR_PAGINA_PUSH);
}

/* ---------- Eventos do Tracker ---------- */
function iniciarTracker() {
    const grupo = (id, chave) => $(id).addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) setFiltro(chave, b.dataset.value, false);
    });
    grupo('f-cliente', 'cliente');
    grupo('f-situacao', 'situacao');
    grupo('f-tipo', 'tipo');
    $('f-solicitante').addEventListener('change', (e) => setFiltro('solicitante', e.target.value, false));
    let atraso;
    $('f-busca').addEventListener('input', (e) => {
        clearTimeout(atraso);
        atraso = setTimeout(() => setFiltro('busca', e.target.value, false), 200);
    });
    $('chips').addEventListener('click', (e) => {
        const b = e.target.closest('[data-limpar]');
        if (!b) return;
        const k = b.dataset.limpar;
        if (k === '*') Object.keys(filtros).forEach((f) => { if (f !== 'situacao') filtros[f] = ''; }); // a situação tem seletor próprio
        else filtros[k] = '';
        if (k === '*' || k === 'busca') $('f-busca').value = '';
        pagina = 1;
        render();
    });

    // Cliques nos cards filtram o painel inteiro
    $('painel-tracker').addEventListener('click', (e) => {
        const alvo = e.target.closest('[data-filtro],[data-cli],[data-tipo],[data-meta],#resp-mais');
        if (!alvo) return;
        if (alvo.id === 'resp-mais') { respTodos = !respTodos; return renderResponsaveis(); }
        if (alvo.dataset.meta) { metaSel = metaSel === alvo.dataset.meta ? '' : alvo.dataset.meta; return renderMeta(); }
        if (alvo.dataset.tipo) return setFiltro('tipo', alvo.dataset.tipo);
        if (alvo.dataset.filtro) return setFiltro(alvo.dataset.filtro, alvo.dataset.valor);
        if (alvo.dataset.cli !== undefined && alvo.dataset.cli !== '_') setFiltro('cliente', alvo.dataset.cli);
    });

    $('f-push').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        pushFiltro = b.dataset.value;
        pagina = 1;
        renderPush(ultimoBase);
    });
    $('pager').addEventListener('click', (e) => {
        const b = e.target.closest('[data-pag]');
        if (!b || b.disabled) return;
        pagina += Number(b.dataset.pag);
        renderPush(ultimoBase);
    });

    $('aprov-busca').addEventListener('input', (e) => { aprovBusca = e.target.value; renderAprovacao(); });
    $('push-busca').addEventListener('input', (e) => { pushBusca = e.target.value; pagina = 1; renderPush(ultimoBase); });
    $('ciclo-busca').addEventListener('input', (e) => { cicloBusca = e.target.value; renderCiclo(ultimoBase); });
    $('ciclo-mais').addEventListener('click', () => { cicloTodas = !cicloTodas; renderCiclo(ultimoBase); });

    $('cal-prev').addEventListener('click', () => { calMes = new Date(calMes.getFullYear(), calMes.getMonth() - 1, 1); renderCalendario(ultimoBase); });
    $('cal-next').addEventListener('click', () => { calMes = new Date(calMes.getFullYear(), calMes.getMonth() + 1, 1); renderCalendario(ultimoBase); });
}
