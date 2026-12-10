/* ============ Inicialização: áreas, painéis personalizáveis, leitura e publicação das planilhas ============ */

// Back-end no Node-RED (mesmo servidor que entrega esta página)
const API = { tracker: '/api/change-management/dados', plano: '/api/change-management/plano' };
const CHAVE_PLANO = 'cm_plano_carregado';
const CHAVE_VISTA = 'cm_vista';

// Cards de cada área: posição padrão [coluna, linha, largura, altura] e tamanho mínimo
const WIDGETS = {
    tracker: [
        { id: 'kpis', nome: 'Indicadores', pad: [0, 0, 12, 2], min: [4, 2] },
        { id: 'clientes', nome: 'Clientes', pad: [0, 2, 3, 14], min: [2, 4] },
        { id: 'modelos', nome: 'Modelos com mais alterações', pad: [3, 2, 9, 6], min: [4, 5] },
        { id: 'resp', nome: 'Responsáveis', pad: [3, 8, 4, 8], min: [3, 3] },
        { id: 'cal', nome: 'Agenda', pad: [7, 8, 5, 8], min: [3, 5] },
        { id: 'ciclo', nome: 'Ciclo das alterações', pad: [0, 16, 7, 13], min: [5, 5] },
        { id: 'meta', nome: 'Meta de 30 dias', pad: [7, 16, 5, 13], min: [4, 5] },
        { id: 'aprov', nome: 'Em aprovação', pad: [0, 29, 12, 7], min: [6, 4] },
        { id: 'push', nome: 'Push e implementação', pad: [0, 36, 12, 13], min: [6, 5] },
    ],
    plano: [
        { id: 'pl-kpis', nome: 'Indicadores do plano', pad: [0, 0, 12, 2], min: [4, 2] },
        { id: 'pl-burn', nome: 'Evolução do backlog', pad: [0, 2, 8, 7], min: [5, 5] },
        { id: 'pl-dia', nome: 'Fechadas por dia', pad: [8, 2, 4, 7], min: [3, 5] },
        { id: 'pl-fases', nome: 'Abertas por status e tipo', pad: [0, 9, 7, 9], min: [4, 5] },
        { id: 'pl-idade', nome: 'Tempo em aberto', pad: [7, 9, 5, 9], min: [4, 5] },
        { id: 'pl-prog', nome: 'Progresso por tipo e cliente', pad: [0, 18, 6, 10], min: [3, 4] },
        { id: 'pl-resp', nome: 'Responsáveis', pad: [6, 18, 6, 10], min: [3, 3] },
        { id: 'pl-tabela', nome: 'Notificações', pad: [0, 28, 12, 13], min: [6, 5] },
    ],
};
const HERO = {
    tracker: { titulo: 'Change <em>Management</em>', dados: () => heroTracker },
    plano: { titulo: 'Plano de ação do <em>backlog</em>', dados: () => heroPlano },
};

let vista = 'tracker';
const paineis = {};

/* ---------- Cabeçalho ---------- */
function atualizarHero() {
    const h = HERO[vista].dados();
    $('hero-titulo').innerHTML = HERO[vista].titulo;
    $('subtitulo').textContent = h.sub;
    $('hero-anel').innerHTML = `${anel(h.p, '#8DB8FF', 'rgba(255,255,255,.14)')}<span>${h.p}%</span>`;
    $('hero-rotulo').textContent = h.rotulo;
    $('lbl-base').textContent = h.base || 'Sem planilha';
    $('foot').textContent = h.rodape || '';
}

/* ---------- Áreas (Tracker / Plano de ação) ---------- */
function mostrarVista(v) {
    if (!WIDGETS[v]) v = 'tracker';
    if (paineis[vista]?.editando) alternarEdicao(false);
    vista = v;
    document.querySelectorAll('.vista').forEach((s) => { s.hidden = s.id !== `vista-${v}`; });
    document.querySelectorAll('.rail-link[data-vista]').forEach((b) => {
        b.classList.toggle('on', b.dataset.vista === v);
        b.setAttribute('aria-current', b.dataset.vista === v ? 'page' : 'false');
    });
    try { localStorage.setItem(CHAVE_VISTA, v); } catch (e) { /* sem armazenamento */ }
    atualizarHero();
}

/* ---------- Personalização ---------- */
function desenharDoca() {
    const p = paineis[vista];
    const fora = p.ocultos();
    $('doca-ocultos').innerHTML = fora.length
        ? fora.map((w) => `<button type="button" class="doca-add" data-add="${w.id}"><span aria-hidden="true">+</span>${esc(w.nome)}</button>`).join('')
        : '<span class="doca-vazio">Todos os cards estão no painel.</span>';
}

function alternarEdicao(ligar) {
    const p = paineis[vista];
    p.editar(ligar);
    document.body.classList.toggle('personalizando', ligar);
    $('doca').hidden = !ligar;
    $('btn-editar').classList.toggle('on', ligar);
    $('btn-editar').setAttribute('aria-pressed', String(ligar));
    if (ligar) desenharDoca();
}

/* ---------- Fonte de dados ---------- */
// undefined = sem back-end (aberto da pasta) · null = back-end sem planilha publicada
async function buscarServidor(url) {
    if (!location.protocol.startsWith('http')) return undefined;
    try {
        const resp = await fetch(url, { cache: 'no-store' });
        if (resp.ok) return (await resp.json()).dados ?? null;
    } catch (e) { /* sem back-end: segue com os dados locais */ }
    return undefined;
}

const lerLocal = (chave) => { try { return JSON.parse(localStorage.getItem(chave) || 'null'); } catch (e) { return null; } };
const maisNovo = (salvo, embutido) => (salvo && (!embutido || salvo.atualizado > embutido.atualizado) ? salvo : embutido);

async function carregarFontes() {
    const [t, p] = await Promise.all([buscarServidor(API.tracker), buscarServidor(API.plano)]);
    // Hospedado no Node-RED: vale sempre a planilha publicada no servidor
    if (t !== undefined) {
        window.CM_SERVIDOR = true;
        try { localStorage.removeItem(CHAVE_LOCAL); } catch (e) { /* sem armazenamento */ }
        if (t) aplicarFonte(t);
        else { render(); heroTracker.sub = 'Nenhuma planilha publicada ainda'; heroTracker.rodape = 'Use "Atualizar planilha" no menu lateral.'; atualizarHero(); }
    } else {
        const usar = maisNovo(lerLocal(CHAVE_LOCAL), window.CM_DADOS);
        if (usar) aplicarFonte(usar); else render();
    }
    if (p !== undefined) {
        window.CM_SERVIDOR_PLANO = true;
        aplicarPlano(p);
    } else {
        aplicarPlano(maisNovo(lerLocal(CHAVE_PLANO), window.CM_PLANO));
    }
}

/* ---------- Leitura da planilha enviada ---------- */
const celula = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v);
const linhasDaAba = (wb, nome, colunas) => XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null })
    .map((r) => r.slice(0, colunas).map(celula));
const achaAba = (wb, teste) => wb.SheetNames.find((n) => teste(semAcento(n)));

function lerTracker(wb, arquivo) {
    const aba = achaAba(wb, (n) => n.includes('TRACKER')) || wb.SheetNames[0];
    // Lê até a coluna AD (FASE, STATUS e COMENTÁRIOS ficam depois da coluna U)
    const linhas = linhasDaAba(wb, aba, 30);
    const dados = {
        origem: arquivo.name,
        atualizado: horaLocal(new Date(arquivo.lastModified || Date.now())),
        linhas: [linhas[0], ...linhas.slice(1).filter((r) => r.slice(1).some((v) => v != null && v !== ''))],
    };
    const n = normalizar(dados.linhas).length;
    if (!n) throw new Error('nenhum registro encontrado na aba ' + aba);
    return { tipo: 'tracker', dados, resumo: `${arquivo.name} · ${fmtNum(n)} registros` };
}

function lerPlano(wb, arquivo) {
    const base = achaAba(wb, (n) => n.startsWith('BASE'));
    const pega = (teste, colunas) => { const a = achaAba(wb, teste); return a ? linhasDaAba(wb, a, colunas).filter((r) => r.some((v) => v != null && v !== '')) : []; };
    const dados = {
        origem: arquivo.name,
        atualizado: horaLocal(new Date(arquivo.lastModified || Date.now())),
        abas: {
            base: linhasDaAba(wb, base, 20).filter((r) => r.some((v) => v != null && v !== '')),
            nomes: pega((n) => n === 'NAMES', 16),
            iqs8: pega((n) => n === 'IQS8', 9),
        },
    };
    const notifs = normalizarPlano(dados.abas).notifs;
    if (!notifs.length) throw new Error('nenhuma notificação encontrada na aba ' + base);
    return { tipo: 'plano', dados, resumo: `${arquivo.name} · ${fmtNum(notifs.length)} notificações, ${fmtNum(notifs.filter((r) => r.fechada).length)} fechadas` };
}

function lerArquivo(arquivo) {
    const leitor = new FileReader();
    leitor.onload = (e) => {
        try {
            const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: true });
            // Tem aba "Base..." e não tem aba "Tracker" = planilha do plano de ação; senão é o Change Tracker
            const ehPlano = !!achaAba(wb, (n) => n.startsWith('BASE')) && !achaAba(wb, (n) => n.includes('TRACKER'));
            const lido = ehPlano ? lerPlano(wb, arquivo) : lerTracker(wb, arquivo);
            const noServidor = lido.tipo === 'plano' ? window.CM_SERVIDOR_PLANO : window.CM_SERVIDOR;
            if (noServidor) return pedirSenha(lido);
            try { localStorage.setItem(lido.tipo === 'plano' ? CHAVE_PLANO : CHAVE_LOCAL, JSON.stringify(lido.dados)); } catch (err) { /* segue só em memória */ }
            if (lido.tipo === 'plano') aplicarPlano(lido.dados); else aplicarFonte(lido.dados);
            mostrarVista(lido.tipo);
            avisar(lido.tipo === 'plano' ? 'Planilha do plano de ação carregada neste navegador.' : 'Planilha do Change Tracker carregada neste navegador.');
        } catch (err) {
            alert('Não foi possível ler a planilha: ' + err.message);
        }
    };
    leitor.readAsArrayBuffer(arquivo);
}

/* ---------- Publicação no servidor (só quem tem a senha) ---------- */
let pendente = null; // planilha lida, aguardando a senha

function pedirSenha(lido) {
    pendente = lido;
    $('senha-titulo').textContent = lido.tipo === 'plano' ? 'Publicar plano de ação para todos' : 'Publicar Change Tracker para todos';
    $('senha-arquivo').textContent = lido.resumo;
    $('senha-erro').textContent = '';
    $('senha-upload').value = '';
    $('dlg-senha').showModal();
    $('senha-upload').focus();
}

async function publicar(e) {
    e.preventDefault();
    if (!pendente) return;
    const btn = $('senha-ok');
    btn.disabled = true;
    $('senha-erro').textContent = '';
    try {
        const resp = await fetch(API[pendente.tipo], {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ senha: $('senha-upload').value, dados: pendente.dados }),
        });
        const r = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(r.mensagem || `erro ${resp.status}`);
        $('dlg-senha').close();
        if (pendente.tipo === 'plano') aplicarPlano(r.dados || pendente.dados); else aplicarFonte(r.dados || pendente.dados);
        mostrarVista(pendente.tipo);
        avisar('Planilha publicada. Todos que abrirem o painel já veem esta versão.');
        pendente = null;
    } catch (err) {
        $('senha-erro').textContent = err.message === 'Failed to fetch' ? 'Sem conexão com o servidor.' : err.message;
        $('senha-upload').select();
    } finally {
        btn.disabled = false;
    }
}

/* ---------- Tooltip ---------- */
function ligarTooltip() {
    const tip = $('tooltip');
    document.addEventListener('mousemove', (e) => {
        const alvo = document.body.classList.contains('personalizando') ? null : e.target.closest('[data-tip]');
        if (!alvo) { tip.hidden = true; return; }
        if (tip.dataset.de !== alvo.dataset.tip) { tip.innerHTML = alvo.dataset.tip; tip.dataset.de = alvo.dataset.tip; }
        tip.hidden = false;
        const w = tip.offsetWidth, h = tip.offsetHeight;
        let left = e.clientX + 14, top = e.clientY + 14;
        if (left + w > innerWidth - 8) left = e.clientX - w - 14;
        if (top + h > innerHeight - 8) top = e.clientY - h - 14;
        tip.style.left = `${Math.max(8, left)}px`;
        tip.style.top = `${Math.max(8, top)}px`;
    });
    document.addEventListener('mouseleave', () => { tip.hidden = true; });
}

/* ---------- Início ---------- */
function iniciar() {
    Object.keys(WIDGETS).forEach((v) => {
        paineis[v] = new Painel($(`painel-${v}`), WIDGETS[v], `cm_painel_${v}`);
        paineis[v].aoMudar = () => { if (v === vista && paineis[v].editando) desenharDoca(); };
    });
    iniciarTracker();
    iniciarPlano();

    document.querySelectorAll('.rail-link[data-vista]').forEach((b) => b.addEventListener('click', () => mostrarVista(b.dataset.vista)));
    $('btn-editar').addEventListener('click', () => alternarEdicao(!paineis[vista].editando));
    $('doca-ok').addEventListener('click', () => alternarEdicao(false));
    $('doca-restaurar').addEventListener('click', () => paineis[vista].restaurar());
    $('doca-ocultos').addEventListener('click', (e) => {
        const b = e.target.closest('[data-add]');
        if (b) paineis[vista].adicionar(b.dataset.add);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && paineis[vista].editando) alternarEdicao(false); });

    $('form-senha').addEventListener('submit', publicar);
    $('senha-cancelar').addEventListener('click', () => { pendente = null; $('dlg-senha').close(); });
    $('input-planilha').addEventListener('change', (e) => {
        if (e.target.files[0]) lerArquivo(e.target.files[0]);
        e.target.value = '';
    });

    // Barra lateral: só ícones por padrão; o botão expande os nomes (escolha salva neste navegador)
    const CHAVE_MENU = 'cm_menu_aberto';
    let aberto = false;
    try { aberto = localStorage.getItem(CHAVE_MENU) === '1'; } catch (e) { /* sem armazenamento */ }
    const aplicarMenu = () => {
        document.body.classList.toggle('side-open', aberto);
        $('side-toggle').title = aberto ? 'Recolher menu' : 'Expandir menu';
    };
    aplicarMenu();
    $('side-toggle').addEventListener('click', () => {
        aberto = !aberto;
        aplicarMenu();
        try { localStorage.setItem(CHAVE_MENU, aberto ? '1' : '0'); } catch (e) { /* sem armazenamento */ }
    });

    ligarTooltip();
    let inicial = 'tracker';
    try { inicial = location.hash === '#plano' ? 'plano' : localStorage.getItem(CHAVE_VISTA) || 'tracker'; } catch (e) { /* sem armazenamento */ }
    mostrarVista(inicial);
    carregarFontes();
}

iniciar();
