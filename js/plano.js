/* ============ Plano de ação — fechamento das notificações em aberto ============
   A planilha "BI MOTO" é o ponto de corte: a aba Base tem todas as notificações que estavam
   abertas no corte. Fechada = coluna Status com uma data (a data de fechamento).
   Status vazio ou com texto = em aberto; o texto aparece como observação. */

const TIPO_PLANO = { EC: 'ECN', AM: 'MCN', PC: 'PCN' };
// Paleta dos tipos validada para daltonismo (ordem fixa)
const COR_TIPO = { ECN: '#1D4ED8', MCN: '#D97706', PCN: '#0D9488' };
const GRUPO_PLANO = { MOTO: 'MOTOCHEFE', LEVAMOTOR: 'LEVAMOTORS' };

// Significado de cada status, conforme as anotações do plano
const FASES = {
    APRD: ['Pendente ação do PDM', 'pdm'],
    CHKL: ['Pendente ação do PDM', 'pdm'],
    CLOS: ['Pendente ação do PDM', 'pdm'],
    IMPA: ['Em aprovação · primeira fase', 'aprov'],
    RISK: ['Em aprovação · segunda fase', 'aprov'],
    CHCO: ['Em aprovação · fase Ready', 'aprov'],
    COCO: ['Algo deu errado entre a fase de custo e o PDM', 'erro'],
    CVAL: ['Erro entre qualidade, produção e PDM', 'erro'],
    COMP: ['Já está ok (fechada no sistema)', 'outro'],
    DLFL: ['Marcada para deleção', 'outro'],
    INIT: ['Não enviada (em branco)', 'outro'],
    PROD: ['Pronta para produção', 'outro'],
};
const CLASSES_FASE = { pdm: 'Pendente do PDM', aprov: 'Em aprovação', erro: 'Com erro', outro: 'Outros' };
const FAIXAS = [['Até 30 dias', 0, 30], ['31 a 90', 31, 90], ['91 a 180', 91, 180], ['181 a 365', 181, 365], ['1 a 2 anos', 366, 730], ['Mais de 2 anos', 731, Infinity]];
const SEM_RESP = 'Sem responsável na aba Names';
const POR_PAGINA_PLANO = 10;

let plano = { notifs: [], corte: null, origem: '', atualizado: '' };
const pf = { tipo: '', grupo: '', fase: '', resp: '', faixa: '', busca: '' };
let plTabela = 'ABERTA';   // 'ABERTA' | 'FECHADA' | ''
let plPagina = 1;
let plBusca = '';           // pesquisa dentro do card de notificações
let heroPlano = { sub: 'Nenhuma planilha do plano de ação carregada', p: 0, rotulo: 'fechado', base: '', rodape: '' };

/* ---------- Leitura das abas ---------- */
function leitorDeColunas(linhas, mapa) {
    const cab = (linhas[0] || []).map(semAcento);
    const idx = Object.fromEntries(Object.entries(mapa).map(([k, teste]) => [k, cab.findIndex(teste)]));
    return (r, k) => (idx[k] >= 0 ? r[idx[k]] : null);
}
const txtCel = (v) => (v == null ? '' : String(v).replace(/ /g, ' ').trim());
const numNotif = (v) => txtCel(v).replace(/\.0+$/, '');
const nomePessoa = (v) => { const s = txtCel(v); return s && s === s.toUpperCase() ? titulo(s) : s; };

// Data de fechamento escrita na coluna Status. Só vale data de verdade: texto e números soltos não contam.
function dataDoStatus(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && (v < 40000 || v > 60000)) return null; // fora da faixa de datas do Excel (2009 a 2064)
    const d = parseData(v);
    return d && d.getFullYear() >= 2000 && d.getFullYear() <= 2100 ? d : null;
}

function normalizarPlano(abas) {
    // Aba Names: responsável e quem criou. Vale a primeira linha de cada notificação (como um PROCV).
    const nomes = new Map();
    const pn = leitorDeColunas(abas.nomes || [], {
        n: (h) => h.startsWith('NOTIFICATION NO'), nome: (h) => h === 'NAME', criadoPor: (h) => h === 'CREATED BY', depto: (h) => h === 'DEPARTMENT',
    });
    (abas.nomes || []).slice(1).forEach((r) => {
        const n = numNotif(pn(r, 'n'));
        if (n && !nomes.has(n)) nomes.set(n, { resp: nomePessoa(pn(r, 'nome')), criadoPor: nomePessoa(pn(r, 'criadoPor')), depto: txtCel(pn(r, 'depto')) });
    });

    // Aba IQS8: descrição, prioridade e prazo
    const iqs = new Map();
    const pi = leitorDeColunas(abas.iqs8 || [], {
        n: (h) => h === 'NOTIFICATION', desc: (h) => h === 'DESCRIPTION', prio: (h) => h.startsWith('PRIORITY'), prazo: (h) => h === 'REQUIRED END',
    });
    (abas.iqs8 || []).slice(1).forEach((r) => {
        const n = numNotif(pi(r, 'n'));
        if (n && !iqs.has(n)) iqs.set(n, { desc: txtCel(pi(r, 'desc')), prio: txtCel(pi(r, 'prio')), prazo: parseData(pi(r, 'prazo')) });
    });

    const pb = leitorDeColunas(abas.base || [], {
        criada: (h) => h.startsWith('CREATED DATE'), tipo: (h) => h === 'NOTIFICATION TYPE', grupo: (h) => h === 'MATERIAL GROUP',
        n: (h) => h.startsWith('NOTIFICATION NO'), statusBI: (h) => h.startsWith('NOTIFICATION STATUS'),
        evid: (h) => h.startsWith('EVIDENCIA'), cmf: (h) => h.startsWith('CMF'), status: (h) => h === 'STATUS',
    });
    const sim = (v) => { const s = semAcento(v); return s === 'SIM' || s === 'YES' ? 'SIM' : s === 'NAO' || s === 'NO' ? 'NÃO' : ''; };
    const notifs = (abas.base || []).slice(1).filter((r) => r && numNotif(pb(r, 'n'))).map((r) => {
        const n = numNotif(pb(r, 'n'));
        const bi = txtCel(pb(r, 'statusBI'));
        const g = semAcento(pb(r, 'grupo'));
        const fechamento = dataDoStatus(pb(r, 'status'));
        const obs = fechamento ? '' : txtCel(pb(r, 'status'));
        const nm = nomes.get(n) || {};
        const iq = iqs.get(n) || {};
        const tipoBruto = semAcento(pb(r, 'tipo'));
        return {
            n,
            tipo: TIPO_PLANO[tipoBruto] || tipoBruto || '—',
            grupo: GRUPO_PLANO[g] || g || 'SEM CLIENTE',
            criada: parseData(pb(r, 'criada')),
            cod: semAcento(bi).slice(0, 4) || '—',
            statusTxt: bi,
            fechada: !!fechamento,
            fechadaEm: fechamento,
            obs,
            // Escreveram "fechada" no lugar da data: segue em aberto até a data ser preenchida
            semData: /^(FECHAD|CLOSED|CONCLU)/.test(semAcento(obs)),
            evid: sim(pb(r, 'evid')),
            cmf: sim(pb(r, 'cmf')),
            resp: nm.resp || '',
            criadoPor: nm.criadoPor || '',
            desc: iq.desc || '',
            prio: iq.prio || '',
            prazo: iq.prazo || null,
        };
    });

    return { notifs };
}

function aplicarPlano(dados) {
    if (!dados || !dados.abas) {
        plano = { notifs: [], corte: null, origem: '', atualizado: '' };
        heroPlano = { sub: 'Nenhuma planilha do plano de ação carregada', p: 0, rotulo: 'fechado', base: '', rodape: 'Use "Atualizar planilha" no menu lateral e escolha a planilha BI MOTO.' };
        return renderPlano();
    }
    const hoje = hojeZero();
    const lido = normalizarPlano(dados.abas);
    lido.notifs.forEach((r) => {
        r.idade = r.criada ? Math.max(0, dias(r.criada, r.fechadaEm || hoje)) : null;
        r.busca = semAcento(`${r.n} ${r.desc} ${r.resp} ${r.cod} ${r.obs} ${r.statusTxt} ${nomeCliente(r.grupo)} ${r.tipo}`);
    });
    const criadas = lido.notifs.map((r) => r.criada).filter(Boolean);
    plano = {
        ...lido,
        corte: criadas.length ? new Date(Math.max(...criadas)) : hoje,   // última data de criação da base
        origem: dados.origem || '', atualizado: dados.atualizado || '',
    };
    const quando = dados.atualizado ? new Date(dados.atualizado) : null;
    heroPlano.base = quando ? `Base de ${quando.toLocaleDateString('pt-BR')}` : '';
    heroPlano.rodape = `Fonte: ${plano.origem}${quando ? ` · atualizada em ${quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''} · Fechada = coluna Status com a data de fechamento · Status vazio ou com texto = em aberto.`;
    plPagina = 1;
    renderPlano();
}

/* ---------- Filtros ---------- */
const faixaDe = (idade) => (idade == null ? '' : (FAIXAS.find(([, a, b]) => idade >= a && idade <= b) || [''])[0]);

function filtrarPlano(ignorar = []) {
    const termo = semAcento(pf.busca);
    const sem = (k) => ignorar.includes(k);
    return plano.notifs.filter((r) =>
        (sem('tipo') || !pf.tipo || r.tipo === pf.tipo) &&
        (sem('grupo') || !pf.grupo || r.grupo === pf.grupo) &&
        (sem('fase') || !pf.fase || r.cod === pf.fase) &&
        (sem('resp') || !pf.resp || (r.resp || SEM_RESP) === pf.resp) &&
        (sem('faixa') || !pf.faixa || faixaDe(r.idade) === pf.faixa) &&
        (!termo || r.busca.includes(termo)));
}

function setFiltroPlano(chave, valor, alternar = true) {
    pf[chave] = alternar && pf[chave] === valor ? '' : valor;
    plPagina = 1;
    renderPlano();
}

/* ---------- Render ---------- */
function renderPlano() {
    const base = filtrarPlano();
    plFiltros();
    plKpis(base);
    plBurn(base);
    plDia(base);
    plFases();
    plIdade();
    plProgresso();
    plResponsaveis();
    plTabelaRender(base);
    atualizarHero();
}

function plFiltros() {
    const porTipo = Object.fromEntries(contar(filtrarPlano(['tipo']), (r) => r.tipo));
    const totT = Object.values(porTipo).reduce((a, b) => a + b, 0);
    $('pf-tipo').innerHTML = `<button class="${pf.tipo ? '' : 'on'}" data-value="">Todos <small>${fmtNum(totT)}</small></button>` +
        Object.keys(COR_TIPO).filter((t) => porTipo[t] || pf.tipo === t).map((t) =>
            `<button class="${pf.tipo === t ? 'on' : ''}" data-value="${t}"><i class="dot" style="background:${COR_TIPO[t]}"></i>${t} <small>${fmtNum(porTipo[t] || 0)}</small></button>`).join('');
    const porGrupo = contar(filtrarPlano(['grupo']), (r) => r.grupo);
    const totG = porGrupo.reduce((a, [, n]) => a + n, 0);
    $('pf-grupo').innerHTML = `<button class="${pf.grupo ? '' : 'on'}" data-value="">Todos <small>${fmtNum(totG)}</small></button>` +
        porGrupo.map(([g, n]) => `<button class="${pf.grupo === g ? 'on' : ''}" data-value="${esc(g)}">${dot(g)}${esc(nomeCliente(g))} <small>${fmtNum(n)}</small></button>`).join('');

    const rotulos = { fase: 'Status', resp: 'Responsável', faixa: 'Tempo em aberto', busca: 'Busca' };
    const ativos = Object.keys(rotulos).filter((k) => pf[k]);
    const algum = Object.values(pf).some(Boolean);
    $('pf-chips').innerHTML = ativos.map((k) => `<button class="chip" data-limpar="${k}">${rotulos[k]}: <b>${esc(pf[k])}</b><span>×</span></button>`).join('') +
        (algum ? '<button class="chip chip-clear" data-limpar="*">Limpar filtros</button>' : '');
}

// Fechamentos por dia ("AAAA-MM-DD" -> quantidade)
const fechadasPorDia = (lista) => { const m = {}; lista.forEach((r) => { if (r.fechadaEm) { const k = isoDia(plano.corte && r.fechadaEm < plano.corte ? plano.corte : r.fechadaEm); m[k] = (m[k] || 0) + 1; } }); return m; };

function resumoPlano(base) {
    const hoje = hojeZero();
    const total = base.length;
    const fechadas = base.filter((r) => r.fechada).length;
    const abertas = total - fechadas;
    const corte = plano.corte || hoje;
    const uteis = Math.max(1, diasUteis(corte, hoje));
    const ritmo = fechadas / uteis;
    const previsao = ritmo > 0 && abertas > 0 ? somaDiasUteis(hoje, Math.ceil(abertas / ritmo)) : null;
    return { hoje, total, fechadas, abertas, corte, uteis, ritmo, previsao };
}

function plKpis(base) {
    const s = resumoPlano(base);
    const abertas = base.filter((r) => !r.fechada && r.idade != null);
    const media = abertas.length ? Math.round(abertas.reduce((a, r) => a + r.idade, 0) / abertas.length) : 0;
    const antiga = abertas.slice().sort((a, b) => b.idade - a.idade)[0];
    const p = pct(s.fechadas, s.total);
    const semData = base.filter((r) => !r.fechada && r.semData).length;
    heroPlano.sub = plano.notifs.length ? `Ponto de corte em ${fmtData(s.corte)} · ${fmtNum(plano.notifs.length)} notificações em aberto naquela data` : 'Nenhuma planilha do plano de ação carregada';
    heroPlano.p = pct(plano.notifs.filter((r) => r.fechada).length, plano.notifs.length);

    const card = (rotulo, valor, nota, tip) => `
        <div class="card kpi" data-tip="${esc(tip)}">
            <div class="kpi-txt"><div class="kpi-label">${rotulo}</div><div class="kpi-value">${valor}</div><div class="kpi-note">${nota}</div></div>
        </div>`;
    $('pl-kpis').innerHTML = `
        <div class="card kpi kpi-main" data-tip="${esc(tt('Ainda em aberto', [['Base no corte', fmtNum(s.total)], ['Fechadas', fmtNum(s.fechadas)], ['Em aberto', fmtNum(s.abertas)], ['Fechado', p + '%']]))}">
            <div class="kpi-ring">${anel(p, '#fff', 'rgba(255,255,255,.25)')}<span>${p}%</span></div>
            <div class="kpi-txt"><div class="kpi-label">Ainda em aberto</div><div class="kpi-value">${fmtNum(s.abertas)}</div><div class="kpi-note">de ${fmtNum(s.total)} no corte</div></div>
        </div>` +
        card('Fechadas desde o corte', fmtNum(s.fechadas), semData ? `<em class="alerta">${fmtNum(semData)} marcadas como fechada, mas sem data</em>` : `${p}% da base`,
            tt('Fechadas desde o corte', [['Com data no Status', fmtNum(s.fechadas)], ['Base', fmtNum(s.total)], ...(semData ? [['Sem data (contam em aberto)', fmtNum(semData)]] : [])])) +
        card('Ritmo de fechamento', `${s.ritmo.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}<small> por dia útil</small>`, `em ${plural(s.uteis, 'dia útil', 'dias úteis')} desde o corte`,
            tt('Ritmo de fechamento', [['Fechadas', fmtNum(s.fechadas)], ['Dias úteis desde o corte', fmtNum(s.uteis)]])) +
        card('Previsão para zerar', s.previsao ? fmtData(s.previsao) : '—', s.previsao ? 'mantendo o ritmo atual' : s.abertas ? 'sem fechamentos para projetar' : 'tudo fechado',
            tt('Previsão para zerar', [['Em aberto', fmtNum(s.abertas)], ['Ritmo por dia útil', s.ritmo.toLocaleString('pt-BR', { maximumFractionDigits: 1 })]])) +
        card('Idade média das abertas', `${fmtNum(media)}<small> dias</small>`, antiga ? `mais antiga: ${antiga.n}, há ${fmtNum(antiga.idade)} dias` : 'sem abertas',
            tt('Tempo em aberto', [['Média', `${fmtNum(media)} dias`], ...(antiga ? [['Mais antiga', `${fmtNum(antiga.idade)} dias`], ['Criada em', fmtData(antiga.criada)]] : [])]));
}

/* Evolução: quantas seguem abertas a cada dia, do corte até hoje, e a projeção no ritmo atual */
function plBurn(base) {
    const el = $('pl-burn');
    const s = resumoPlano(base);
    if (!s.total) { el.innerHTML = vazio('Sem notificações nos filtros atuais.'); return; }
    const porDia = fechadasPorDia(base);
    const fimIdeal = s.previsao || somaDias(s.hoje, 14);
    const limite = somaDias(s.corte, 400);
    const fim = new Date(Math.max(Math.min(fimIdeal, limite), somaDias(s.hoje, 7)));
    const span = Math.max(1, dias(s.corte, fim));
    const teto = Math.max(10, Math.ceil(s.total / 50) * 50);
    const x = (d) => (dias(s.corte, d) / span) * 100;
    const y = (v) => 100 - (v / teto) * 100;

    // Série real: um ponto por dia
    const pontos = [];
    let restam = s.total;
    for (let d = new Date(s.corte); d <= s.hoje; d = somaDias(d, 1)) {
        const f = porDia[isoDia(d)] || 0;
        restam -= f;
        pontos.push({ d, v: restam, f });
    }
    const ultimo = pontos[pontos.length - 1];
    const linha = pontos.map((p, i) => `${i ? 'L' : 'M'}${(x(p.d) * 10).toFixed(1)} ${(y(p.v) * 3).toFixed(1)}`).join(' ');
    const area = `${linha} L${(x(ultimo.d) * 10).toFixed(1)} 300 L0 300 Z`;
    // Projeção: reta do valor de hoje até zerar (cortada no fim do eixo)
    let proj = '';
    if (s.previsao) {
        const total = dias(s.hoje, s.previsao);
        const vFim = s.previsao <= fim ? 0 : ultimo.v * (1 - dias(s.hoje, fim) / total);
        const dFim = s.previsao <= fim ? s.previsao : fim;
        proj = `<path d="M${(x(s.hoje) * 10).toFixed(1)} ${(y(ultimo.v) * 3).toFixed(1)} L${(x(dFim) * 10).toFixed(1)} ${(y(vFim) * 3).toFixed(1)}" class="burn-proj"/>`;
    }
    const marcasY = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(teto * f));
    const nx = Math.min(6, span);
    const marcasX = Array.from({ length: nx + 1 }, (_, i) => somaDias(s.corte, Math.round((span * i) / nx)));
    const larg = 100 / span;
    const faixas = pontos.map((p) => `<i class="burn-band" style="left:${x(p.d) - larg / 2}%;width:${larg}%;--y:${y(p.v)}%"
        data-tip="${esc(tt(fmtData(p.d), [['Em aberto', fmtNum(p.v)], ['Fechadas no dia', fmtNum(p.f)]]))}"></i>`).join('');

    el.innerHTML = `
        <div class="burn">
            <div class="burn-y">${marcasY.map((v) => `<span style="top:${y(v)}%">${fmtNum(v)}</span>`).join('')}</div>
            <div class="burn-plot">
                <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
                    ${marcasY.map((v) => `<line x1="0" x2="1000" y1="${y(v) * 3}" y2="${y(v) * 3}" class="burn-grid"/>`).join('')}
                    <path d="${area}" class="burn-area"/>
                    ${proj}
                    <path d="${linha}" class="burn-line"/>
                </svg>
                <i class="burn-hoje" style="left:${x(s.hoje)}%"></i>
                <i class="burn-pt" style="left:${x(s.hoje)}%;top:${y(ultimo.v)}%"></i>
                <span class="burn-rot" style="left:${x(s.hoje)}%;top:${y(ultimo.v)}%"><b>${fmtNum(ultimo.v)}</b> hoje</span>
                ${s.previsao && s.previsao <= fim ? `<span class="burn-rot fim" style="left:${x(s.previsao)}%;top:100%">zera em <b>${fmtData(s.previsao)}</b></span>` : ''}
                ${faixas}
            </div>
            <span></span>
            <div class="burn-x">${marcasX.map((d, i) => `<span style="left:${x(d)}%" class="${i === 0 ? 'ini' : i === nx ? 'fim' : ''}">${i === 0 ? 'corte ' : ''}${fmtCurta(d)}</span>`).join('')}</div>
        </div>`;
    $('pl-burn-sub').textContent = s.previsao
        ? `de ${fmtNum(s.total)} no corte para ${fmtNum(s.abertas)} hoje · no ritmo atual zera em ${fmtData(s.previsao)}`
        : `de ${fmtNum(s.total)} no corte para ${fmtNum(s.abertas)} hoje`;
}

/* Fechadas por dia útil (últimos 15) */
function plDia(base) {
    const el = $('pl-dia');
    const s = resumoPlano(base);
    const porDia = fechadasPorDia(base);
    const diasLista = [];
    for (let d = new Date(s.hoje); diasLista.length < 15 && d > s.corte; d = somaDias(d, -1)) {
        if (diaUtil(d) || porDia[isoDia(d)]) diasLista.unshift(new Date(d));
    }
    if (!diasLista.length) { el.innerHTML = vazio('Ainda não há dias depois do corte.'); el.nextElementSibling.innerHTML = ''; return; }
    const max = Math.max(1, ...diasLista.map((d) => porDia[isoDia(d)] || 0));
    el.innerHTML = diasLista.map((d) => {
        const n = porDia[isoDia(d)] || 0;
        const tip = tt(d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }), [['Fechadas', fmtNum(n)]]);
        return `<div class="col fixo" data-tip="${esc(tip)}">
            <span class="col-val">${n ? fmtNum(n) : ''}</span>
            <span class="col-bar" style="height:${n ? Math.max(3, (n / max) * 82) : 0}%"><i style="flex:1;background:var(--acc)"></i></span>
        </div>`;
    }).join('');
    const passo = Math.ceil(diasLista.length / 8);
    el.nextElementSibling.innerHTML = diasLista.map((d, i) => `<span>${i % passo === 0 || i === diasLista.length - 1 ? fmtCurta(d) : ''}</span>`).join('');
    $('pl-dia-sub').textContent = `média de ${s.ritmo.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por dia útil desde o corte`;
}

/* Abertas por status e por tipo (o que os gráficos da aba Charts tentam mostrar) */
function plFases() {
    const base = filtrarPlano(['fase']).filter((r) => !r.fechada);
    const el = $('pl-fases');
    const lista = contar(base, (r) => r.cod);
    const max = Math.max(1, ...lista.map(([, n]) => n));
    const tipos = Object.keys(COR_TIPO);
    $('pl-fases-legenda').innerHTML = tipos.filter((t) => base.some((r) => r.tipo === t)).map((t) => `<span><i class="dot" style="background:${COR_TIPO[t]}"></i>${t}</span>`).join('');
    const porClasse = contar(base, (r) => (FASES[r.cod] || ['', 'outro'])[1]);
    const resumo = porClasse.map(([c, n]) => `<span class="fase-chip c-${c}">${CLASSES_FASE[c]} <b>${fmtNum(n)}</b></span>`).join('');
    el.classList.toggle('sel', !!pf.fase);
    el.innerHTML = lista.length ? `<div class="fase-resumo">${resumo}</div>` + lista.map(([cod, n]) => {
        const doCod = base.filter((r) => r.cod === cod);
        const segs = tipos.map((t) => ({ t, n: doCod.filter((r) => r.tipo === t).length })).filter((sg) => sg.n);
        const [txt, classe] = FASES[cod] || [(doCod[0] || {}).statusTxt || 'Sem descrição', 'outro'];
        const tip = tt(`${cod} · ${txt}`, segs.map((sg) => [sg.t, fmtNum(sg.n), COR_TIPO[sg.t]]).concat([['Total em aberto', fmtNum(n)]]));
        return `
        <button class="hrow${pf.fase === cod ? ' on' : ''}" data-pf="fase" data-valor="${esc(cod)}" data-tip="${esc(tip)}">
            <span class="hrow-nome"><b>${esc(cod)}</b><small class="c-${classe}">${esc(txt)}</small></span>
            <span class="hrow-trilho"><span class="hrow-bar" style="width:${Math.max(1.5, (n / max) * 100)}%">${segs.map((sg) => `<i style="flex:${sg.n};background:${COR_TIPO[sg.t]}"></i>`).join('')}</span></span>
            <span class="hrow-val">${fmtNum(n)}</span>
        </button>`;
    }).join('') : vazio('Nenhuma notificação em aberto nos filtros atuais.');
}

/* Há quanto tempo as abertas estão abertas (da criação até hoje) */
function plIdade() {
    const base = filtrarPlano(['faixa']).filter((r) => !r.fechada && r.idade != null);
    const el = $('pl-idade');
    if (!base.length) { el.innerHTML = vazio('Nenhuma notificação em aberto nos filtros atuais.'); el.nextElementSibling.innerHTML = ''; return; }
    const cont = FAIXAS.map(([nome]) => [nome, base.filter((r) => faixaDe(r.idade) === nome).length]);
    const max = Math.max(1, ...cont.map(([, n]) => n));
    el.classList.toggle('sel', !!pf.faixa);
    el.innerHTML = cont.map(([nome, n]) => `
        <button class="col${pf.faixa === nome ? ' on' : ''}" data-pf="faixa" data-valor="${esc(nome)}" data-tip="${esc(tt(`Abertas há ${nome.toLowerCase()}`, [['Notificações', fmtNum(n)], ['Das abertas', pct(n, base.length) + '%']]))}">
            <span class="col-val">${fmtNum(n)}</span>
            <span class="col-bar largo" style="height:${n ? Math.max(3, (n / max) * 82) : 0}%"><i style="flex:1;background:var(--acc)"></i></span>
        </button>`).join('');
    el.nextElementSibling.innerHTML = cont.map(([nome]) => `<span>${esc(nome)}</span>`).join('');
    const mais1ano = base.filter((r) => r.idade > 365).length;
    $('pl-idade-sub').textContent = `da criação até hoje · ${fmtNum(mais1ano)} abertas há mais de um ano`;
}

/* Progresso por tipo e por cliente */
function plProgresso() {
    const linha = (rotulo, cor, lista, chave, valor) => {
        const f = lista.filter((r) => r.fechada).length;
        const p = pct(f, lista.length);
        return `
        <button class="prog${pf[chave] === valor ? ' on' : ''}" data-pf="${chave}" data-valor="${esc(valor)}"
            data-tip="${esc(tt(rotulo, [['Base no corte', fmtNum(lista.length)], ['Fechadas', fmtNum(f)], ['Em aberto', fmtNum(lista.length - f)], ['Fechado', p + '%']]))}">
            <span class="prog-nome"><i class="dot" style="background:${cor}"></i>${esc(rotulo)}</span>
            <span class="prog-num"><b>${fmtNum(f)}</b> de ${fmtNum(lista.length)} · ${p}%</span>
            <span class="prog-trilho"><i style="width:${p}%"></i></span>
        </button>`;
    };
    const bt = filtrarPlano(['tipo']);
    const bg = filtrarPlano(['grupo']);
    const tipos = Object.keys(COR_TIPO).filter((t) => bt.some((r) => r.tipo === t));
    const grupos = contar(bg, (r) => r.grupo);
    $('pl-prog').innerHTML = (tipos.length || grupos.length) ? `
        <span class="bloco-titulo">Por tipo</span>
        ${tipos.map((t) => linha(t, COR_TIPO[t], bt.filter((r) => r.tipo === t), 'tipo', t)).join('')}
        <span class="bloco-titulo">Por cliente</span>
        ${grupos.map(([g]) => linha(nomeCliente(g), corCliente(g), bg.filter((r) => r.grupo === g), 'grupo', g)).join('')}` : vazio();
}

function plResponsaveis() {
    const base = filtrarPlano(['resp']).filter((r) => !r.fechada);
    const lista = contar(base, (r) => r.resp || SEM_RESP).sort((a, b) => (a[0] === SEM_RESP) - (b[0] === SEM_RESP) || b[1] - a[1]);
    const el = $('pl-resp');
    el.classList.toggle('sel', !!pf.resp);
    el.innerHTML = lista.map(([nome, n], i) => {
        const tipos = contar(base.filter((r) => (r.resp || SEM_RESP) === nome), (r) => r.tipo);
        const sem = nome === SEM_RESP;
        return `
        <button class="person${pf.resp === nome ? ' on' : ''}" data-pf="resp" data-valor="${esc(nome)}" data-tip="${esc(tt(nome, tipos.map(([t, q]) => [t, fmtNum(q), COR_TIPO[t]]).concat([['Em aberto', fmtNum(n)]])))}">
            <span class="avatar" style="background:${sem ? 'var(--soft)' : PASTEIS[i % PASTEIS.length]}">${sem ? '?' : esc(iniciais(nome))}</span>
            <span style="min-width:0">
                <span class="person-name">${esc(nome)}</span>
                <span class="person-sub">${tipos.map(([t, q]) => `<span>${esc(t)} ${fmtNum(q)}</span>`).join('')}</span>
            </span>
            <span class="person-num">${fmtNum(n)}</span>
        </button>`;
    }).join('') || vazio('Nenhuma notificação em aberto nos filtros atuais.');
}

function plTabelaRender(todas) {
    const termo = semAcento(plBusca.trim());
    const base = termo ? todas.filter((r) => r.busca.includes(termo)) : todas;
    const cont = { ABERTA: base.filter((r) => !r.fechada).length, FECHADA: base.filter((r) => r.fechada).length, '': base.length };
    $('pf-tabela').innerHTML = [['ABERTA', 'Em aberto'], ['FECHADA', 'Fechadas'], ['', 'Todas']]
        .map(([v, l]) => `<button data-value="${v}" class="${plTabela === v ? 'on' : ''}">${l} <small>${fmtNum(cont[v])}</small></button>`).join('');
    const lista = base.filter((r) => (plTabela === 'ABERTA' ? !r.fechada : plTabela === 'FECHADA' ? r.fechada : true))
        .sort((a, b) => (plTabela === 'FECHADA' ? (b.fechadaEm || 0) - (a.fechadaEm || 0) : 0) || (a.fechada ? 1 : 0) - (b.fechada ? 1 : 0) || (b.idade || 0) - (a.idade || 0));
    $('pl-tabela-tag').textContent = fmtNum(lista.length);
    const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA_PLANO));
    plPagina = Math.min(plPagina, paginas);
    const ini = (plPagina - 1) * POR_PAGINA_PLANO;
    $('pl-tabela').innerHTML = lista.length ? `
        <div class="table-wrap"><table class="table">
            <thead><tr><th>Número</th><th>Tipo</th><th>Cliente</th><th>Descrição</th><th>Status</th><th>Responsável</th><th class="num">Criada em</th><th class="num">Dias em aberto</th><th>Situação</th></tr></thead>
            <tbody>${lista.slice(ini, ini + POR_PAGINA_PLANO).map((r) => {
                const [txt, classe] = FASES[r.cod] || [r.statusTxt, 'outro'];
                return `
                <tr>
                    <td class="td-code">${esc(r.n)}</td>
                    <td><span class="td-cli"><i class="dot" style="background:${COR_TIPO[r.tipo] || COR_OUTRO}"></i>${esc(r.tipo)}</span></td>
                    <td><span class="td-cli">${dot(r.grupo)}${esc(nomeCliente(r.grupo))}</span></td>
                    <td class="td-desc">${esc(r.desc) || nada}${r.prio || r.obs ? `<small>${esc([r.prio, r.obs].filter(Boolean).join(' · '))}</small>` : ''}</td>
                    <td class="td-fase"><span class="badge c-${classe}">${esc(r.cod)}</span><small>${esc(txt)}</small></td>
                    <td>${esc(r.resp) || nada}</td>
                    <td class="num">${fmtData(r.criada) || nada}</td>
                    <td class="num"><b>${r.idade == null ? '—' : fmtNum(r.idade)}</b></td>
                    <td>${r.fechada ? `<span class="flag sim"><i>✓</i>Fechada em ${fmtData(r.fechadaEm)}</span>` : '<span class="flag aberta"><i>○</i>Em aberto</span>'}</td>
                </tr>`;
            }).join('')}</tbody>
        </table></div>` : vazio(termo ? `Nada encontrado para “${esc(plBusca.trim())}”.` : 'Nenhuma notificação nesse grupo.');
    $('pl-pager').innerHTML = paginador(plPagina, lista.length, POR_PAGINA_PLANO);
}

/* ---------- Eventos ---------- */
function iniciarPlano() {
    const grupo = (id, chave) => $(id).addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) setFiltroPlano(chave, b.dataset.value, false);
    });
    grupo('pf-tipo', 'tipo');
    grupo('pf-grupo', 'grupo');
    let atraso;
    $('pf-busca').addEventListener('input', (e) => {
        clearTimeout(atraso);
        atraso = setTimeout(() => setFiltroPlano('busca', e.target.value, false), 200);
    });
    $('pf-chips').addEventListener('click', (e) => {
        const b = e.target.closest('[data-limpar]');
        if (!b) return;
        if (b.dataset.limpar === '*') Object.keys(pf).forEach((k) => { pf[k] = ''; }); else pf[b.dataset.limpar] = '';
        if (!pf.busca) $('pf-busca').value = '';
        plPagina = 1;
        renderPlano();
    });
    $('painel-plano').addEventListener('click', (e) => {
        const alvo = e.target.closest('[data-pf]');
        if (alvo) setFiltroPlano(alvo.dataset.pf, alvo.dataset.valor);
    });
    $('pf-tabela').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        plTabela = b.dataset.value;
        plPagina = 1;
        plTabelaRender(filtrarPlano());
    });
    $('pl-tabela-busca').addEventListener('input', (e) => { plBusca = e.target.value; plPagina = 1; plTabelaRender(filtrarPlano()); });
    $('pl-pager').addEventListener('click', (e) => {
        const b = e.target.closest('[data-pag]');
        if (!b || b.disabled) return;
        plPagina += Number(b.dataset.pag);
        plTabelaRender(filtrarPlano());
    });
}
