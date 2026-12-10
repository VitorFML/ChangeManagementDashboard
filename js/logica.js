/* ============ Change Management — dados, classificação e filtros ============ */

/* Clientes: cor fixa por cliente (nunca pela posição no ranking) */
const CLIENTES = {
    MOTOCHEFE: { nome: 'Motochefe', cor: 'var(--c-motochefe)' },
    YADEA: { nome: 'Yadea', cor: 'var(--c-yadea)' },
    LEVAMOTORS: { nome: 'Leva', cor: 'var(--c-leva)' },
    GAZIN: { nome: 'Gazin', cor: 'var(--c-gazin)' },
};
const COR_OUTRO = '#8A94A6';

const NATUREZAS = [
    'Nova BOM / SKU',
    'Republicação de BOM',
    'Cadastro de MPN',
    'Inclusão de item',
    'Remoção de item',
    'Substituição de item',
    'Ajuste de BOM',
];

/* Modelos citados nas descrições. Ordem importa: o nome mais longo vem antes (JET MAX antes de JET). */
const MODELOS = [
    ['JET MAX', 'JET\\s?MAX'], ['JET', 'JET'],
    ['X11', 'X11(?:\\s?-?MINI|M)?'], ['X12', 'X12'],
    ['S8', 'S8(?:\\s?-?MINI|MI|M)?'], ['S9', 'S9(?:\\s?-?MINI|MI|M)?'],
    ['BIG TRI', 'BIG\\s?TRI|BIGT'], ['MIA', 'MIA(?:\\s?TRI|T)?'], ['JOY TRI', 'JOY\\s?TRI'], ['JOY SUPER', 'JOY\\s?SUPER'],
    ['SOMA', 'SOMA'], ['OWIN', 'OWIN'], ['M6H', 'M6H'], ['RET', 'RET'], ['DOT', 'DOT'], ['SOL', 'SOL'],
    ['BOB', 'BOB'], ['GIGA', 'GIGA'], ['FANTOM', 'FANTOM'], ['POP', 'POP'],
    ['DT3H', 'DT3\\s?-?H'], ['DT3', 'DT3'], ['B60P', 'B60\\s?-?P'], ['B60T', 'B60T'], ['B60', 'B60'],
    ['GFX6', 'GFX6'], ['K2', 'K2'], ['Y1S', 'Y1S'], ['HL26', 'HL26'], ['A7', 'A7'], ['GS70', 'GS70'],
    ['EG1 Essential', 'EG1\\s+ESS[A-Z]*'], ['EG1', 'EG1'], ['ES1', 'ES1'], ['VIBE', 'VIBE'], ['MOTTINA', 'MOTTINA'],
    ['FORCE MAX', 'FORCE\\s?MAX'], ['FORCE', 'FORCE'], ['PREMIUM', 'PREMIUM'], ['SPEED', 'SPEED'], ['LITE', 'LITE'],
].map(([nome, re]) => ({ nome, re: new RegExp(`(?<![A-Z0-9])(?:${re})(?![A-Z0-9])`, 'g') }));

const COMPONENTES = [
    ['Pneus', /PNEU/],
    ['Bateria', /BATERIA/],
    ['Embalagem', /CAIXA|EMBALAGEM|PACKING|\bEPS\b|CALCO|CANTONEIRA|PAPELAO|SPONGE/],
    ['Etiquetas e manuais', /ETIQUETA|\bETQ\b|DECAL|LABEL|MANUAL|\bVIN\b|LICENSE/],
    ['Fixação', /PARAFUS|\bPARA?F\b|PORCA|\bNUT\b|FIXADOR|BRACADEIRA|CLAMP|CLIPS?\b|ESPACADOR|PLUG|SCREW/],
    ['Estrutura e acessórios', /BAGAGEIRO|TABULEIRO|ASSOALHO|TAMPA|SUPORTE|PARALAMA|BUZINA|RETRO|ALCA|ACESSORIO|CUSHION|MAINBRACKET|DISPLAY|\bMOTOR\b|MONOSHOCK|POLIA|CORREIA|CABO|RELE|AXIS|FOOTPLATE|KITS?\b/],
    ['Nacionalização / importação', /NACIONA|IMPORTAD|\bNAC\b|\bNPI\b|INVOICE/],
    ['Spare parts e consumo', /SPARE|\bUC\b|USO E CONSUMO/],
];

const POR_PAGINA = 12;
const CHAVE_LOCAL = 'cm_planilha_carregada';

let registros = [];
let modeloCliente = {};
let fonte = { origem: '', atualizado: '' };
// situacao começa em PENDENTE: o painel abre mostrando só o que não foi finalizado
const filtros = { situacao: 'PENDENTE', cliente: '', tipo: '', solicitante: '', busca: '', modelo: '', natureza: '', componente: '' };
let ordem = { campo: 'item', dir: 'desc' };
let pagina = 1;

/* ---------- Utilitários ---------- */
const $ = (id) => document.getElementById(id);
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = (n) => n.toLocaleString('pt-BR');
const fmtData = (d) => (d ? d.toLocaleDateString('pt-BR') : '');
const fmtCurta = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
const titulo = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const corCliente = (c) => (CLIENTES[c] ? CLIENTES[c].cor : COR_OUTRO);
const nomeCliente = (c) => (CLIENTES[c] ? CLIENTES[c].nome : titulo(c));
const dot = (c) => `<i class="dot" style="background:${corCliente(c)}"></i>`;

function parseData(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : new Date(v.getFullYear(), v.getMonth(), v.getDate());
    if (typeof v === 'number') {
        const d = new Date(Math.round((v - 25569) * 86400000)); // serial do Excel
        return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
    if (m) return new Date(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    return null;
}

/* ---------- Classificação pela descrição ---------- */
function natureza(d) {
    if (/REPUBLICA/.test(d)) return 'Republicação de BOM';
    if (/MPN|\bNCM\b|CADASTR/.test(d)) return 'Cadastro de MPN';
    if (/PUBLICA/.test(d)) return 'Nova BOM / SKU';
    if (/TROCA|FORNECEDOR|PARA IMPORT|PARA NACIONAL|NAC PARA/.test(d)) return 'Substituição de item';
    if (/RETIRAD|REMOC|DELET|REDUC|EXCLUS/.test(d)) return 'Remoção de item';
    if (/ADICA|ADICAO|INCLUS|^ADD\b|NOVOS ITENS|ITENS NOVOS|NOVOS KITS/.test(d)) return 'Inclusão de item';
    if (/AJUST|MUDANC|ALTERA|REVIS|ADEQUA|CORREC|VALIDA/.test(d)) return 'Ajuste de BOM';
    // Descrição de SKU: código no início ou especificação (1000W, 60V30AH)
    if (/^[A-Z0-9]{8,}\s*-/.test(d) || /\d\s?K?W\b|\dAH\b/.test(d)) return 'Nova BOM / SKU';
    return 'Ajuste de BOM';
}

function componente(d, nat) {
    if (nat === 'Nova BOM / SKU' || nat === 'Republicação de BOM') return 'BOM completa';
    const achado = COMPONENTES.find(([, re]) => re.test(d));
    return achado ? achado[0] : 'Part numbers do modelo';
}

function modelos(d) {
    let resto = d;
    const achados = [];
    for (const m of MODELOS) {
        m.re.lastIndex = 0;
        if (m.re.test(resto)) {
            achados.push(m.nome);
            resto = resto.replace(m.re, ' ');
        }
    }
    return achados;
}

/* ---------- Leitura das linhas (cabeçalho + dados) ---------- */
function normalizar(linhas) {
    const cab = linhas[0].map(semAcento);
    const col = (teste) => cab.findIndex(teste);
    const idx = {
        item: col((h) => h === 'ITEM'),
        numInt: col((h) => h.includes('INTERNA') && h.includes('NUMERO')),
        numExt: col((h) => h.includes('EXTERNA') && h.includes('NUMERO')),
        descricao: col((h) => h.startsWith('DESCRICAO')),
        solicitante: col((h) => h.startsWith('SOLICITANTE')),
        cliente: col((h) => h === 'CLIENTE'),
        tipo: col((h) => h.startsWith('TIPO DE NOTIFICACAO')),
        criacao: col((h) => h.startsWith('DATA DE CRIACAO')),
        implementacao: col((h) => h.includes('IMPLEMENTACAO EFETIVA')),
        fechamento: col((h) => h.startsWith('DATA DE FECHAMENTO')),
        status: col((h) => h.startsWith('STATUS')),
        fase: col((h) => h === 'FASE'),
        comentario: col((h) => h.startsWith('COMENTARIO')),
    };
    const pega = (r, k) => (idx[k] >= 0 ? r[idx[k]] : null);
    const texto = (v) => (v == null ? '' : String(v).replace(/ /g, ' ').trim());

    return linhas.slice(1)
        .filter((r) => r && (texto(pega(r, 'descricao')) || texto(pega(r, 'numExt')) || texto(pega(r, 'numInt'))))
        .map((r, i) => {
            const descricao = texto(pega(r, 'descricao'));
            const d = semAcento(descricao);
            const nat = natureza(d);
            const mods = modelos(d);
            const st = semAcento(pega(r, 'status'));
            const cli = semAcento(pega(r, 'cliente')).replace(/\s+/g, '');
            const criacao = parseData(pega(r, 'criacao'));
            const implementacao = parseData(pega(r, 'implementacao'));
            const numero = texto(pega(r, 'numExt')) || texto(pega(r, 'numInt'));
            return {
                item: Number(pega(r, 'item')) || i + 1,
                numero,
                descricao,
                solicitante: titulo(texto(pega(r, 'solicitante'))),
                cliente: cli.startsWith('LEVA') ? 'LEVAMOTORS' : cli || 'SEM CLIENTE',
                tipo: semAcento(pega(r, 'tipo')) || '—',
                criacao,
                implementacao,
                fechamento: parseData(pega(r, 'fechamento')),
                status: st.startsWith('FECHAD') ? 'FECHADA' : st.startsWith('ABERT') ? 'ABERTA' : 'SEM',
                // Finalizada = só quando a coluna STATUS diz FECHADA/FECHADO. O resto é pendente.
                situacao: st.startsWith('FECHAD') ? 'FINALIZADA' : 'PENDENTE',
                // FASE preenchida = notificação aguardando aprovação (RISK, IMPACT...)
                fase: semAcento(pega(r, 'fase')),
                comentario: texto(pega(r, 'comentario')),
                natureza: nat,
                componente: componente(d, nat),
                modelos: mods,
                modeloTxt: mods.join(', '),
                busca: `${semAcento(numero)} ${d} ${mods.join(' ')}`,
            };
        });
}

/* ---------- Filtros ---------- */
// Cada gráfico ignora o próprio filtro, para mostrar a seleção destacada entre as demais opções
function filtrar(ignorar = '') {
    const termo = semAcento(filtros.busca);
    return registros.filter((r) =>
        (ignorar === 'cliente' || !filtros.cliente || r.cliente === filtros.cliente) &&
        (ignorar === 'situacao' || !filtros.situacao || r.situacao === filtros.situacao) &&
        (ignorar === 'tipo' || !filtros.tipo || r.tipo === filtros.tipo) &&
        (ignorar === 'solicitante' || !filtros.solicitante || r.solicitante === filtros.solicitante) &&
        (ignorar === 'modelo' || !filtros.modelo || r.modelos.includes(filtros.modelo)) &&
        (ignorar === 'natureza' || !filtros.natureza || r.natureza === filtros.natureza) &&
        (ignorar === 'componente' || !filtros.componente || r.componente === filtros.componente) &&
        (!termo || r.busca.includes(termo)));
}

function setFiltro(chave, valor, alternar = true) {
    filtros[chave] = alternar && filtros[chave] === valor ? '' : valor;
    pagina = 1;
    render();
}

function contar(lista, fn) {
    const m = new Map();
    lista.forEach((r) => [].concat(fn(r)).forEach((k) => m.set(k, (m.get(k) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// Filtra ignorando várias dimensões ao mesmo tempo (ex.: os dois eixos da matriz)
function filtrarSem(chaves) {
    const salvo = {};
    chaves.forEach((k) => { salvo[k] = filtros[k]; filtros[k] = ''; });
    const r = filtrar();
    Object.assign(filtros, salvo);
    return r;
}
