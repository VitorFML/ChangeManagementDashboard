/* ============ Painel personalizável ============
   Grade de 12 colunas. No modo "Personalizar" cada pessoa arrasta os cards, puxa o canto
   para mudar o tamanho, remove os que não usa e devolve os removidos. A arrumação fica
   salva no navegador de quem fez (localStorage), então cada um tem a sua. */

const PAINEL_COLUNAS = 12;

const colide = (a, b) => a.id !== b.id && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// Sobe cada card até encostar no de cima. O card `fixoId` (o que está na mão) fica onde está
// e empurra os outros para baixo.
function compactar(itens, fixoId) {
    const ordem = itens.slice().sort((a, b) => (b.id === fixoId) - (a.id === fixoId) || a.y - b.y || a.x - b.x);
    const postos = [];
    ordem.forEach((it) => {
        if (it.id !== fixoId) while (it.y > 0 && !postos.some((p) => colide({ ...it, y: it.y - 1 }, p))) it.y--;
        while (postos.some((p) => colide(it, p))) it.y++;
        postos.push(it);
    });
}

class Painel {
    // widgets: [{ id, nome, pad: [x, y, largura, altura], min: [largura, altura] }]
    constructor(raiz, widgets, chave) {
        this.raiz = raiz;
        this.widgets = widgets;
        this.chave = chave;
        this.editando = false;
        this.aoMudar = null;
        this.meta = Object.fromEntries(widgets.map((w) => [w.id, w]));
        this.els = {};
        raiz.querySelectorAll(':scope > [data-w]').forEach((el) => { this.els[el.dataset.w] = el; });
        this.semMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;

        this.grade = document.createElement('div');
        this.grade.className = 'w-grade';
        this.grade.hidden = true;
        this.fantasma = document.createElement('div');
        this.fantasma.className = 'w-fantasma';
        this.fantasma.hidden = true;
        raiz.prepend(this.grade, this.fantasma);

        Object.entries(this.els).forEach(([id, el]) => {
            el.insertAdjacentHTML('beforeend', `
                <div class="w-capa" title="Arraste para mover"></div>
                <button type="button" class="w-x" aria-label="Remover ${esc(this.meta[id]?.nome || id)} do painel" title="Remover do painel">×</button>
                <span class="w-tam" title="Arraste para mudar o tamanho"></span>`);
            el.querySelector('.w-capa').addEventListener('pointerdown', (e) => this.arrastar(e, id, 'mover'));
            el.querySelector('.w-tam').addEventListener('pointerdown', (e) => this.arrastar(e, id, 'tamanho'));
            el.querySelector('.w-x').addEventListener('click', () => this.remover(id));
        });

        this.layout = this.carregar();
        this.aplicar(false);
    }

    padrao() {
        return Object.fromEntries(this.widgets.filter((w) => this.els[w.id])
            .map((w) => [w.id, { id: w.id, x: w.pad[0], y: w.pad[1], w: w.pad[2], h: w.pad[3] }]));
    }

    carregar() {
        try {
            const s = JSON.parse(localStorage.getItem(this.chave));
            if (s && s.v === 1 && s.itens) {
                const l = {};
                Object.entries(s.itens).forEach(([id, p]) => {
                    const [x, y, w, h] = p.map(Number);
                    if (this.els[id] && this.meta[id] && [x, y, w, h].every(Number.isFinite)) {
                        l[id] = { id, x: Math.max(0, Math.min(PAINEL_COLUNAS - 1, x)), y: Math.max(0, y), w: Math.max(1, Math.min(PAINEL_COLUNAS, w)), h: Math.max(1, h) };
                    }
                });
                // Card criado depois que a pessoa salvou a arrumação: entra no fim
                this.widgets.forEach((w) => {
                    if (this.els[w.id] && !l[w.id] && !(s.ocultos || []).includes(w.id)) {
                        const fundo = Math.max(0, ...Object.values(l).map((p) => p.y + p.h));
                        l[w.id] = { id: w.id, x: 0, y: fundo, w: w.pad[2], h: w.pad[3] };
                    }
                });
                compactar(Object.values(l), null);
                return l;
            }
        } catch (e) { /* arrumação inválida: usa a padrão */ }
        return this.padrao();
    }

    salvar() {
        try {
            localStorage.setItem(this.chave, JSON.stringify({
                v: 1,
                itens: Object.fromEntries(Object.values(this.layout).map((p) => [p.id, [p.x, p.y, p.w, p.h]])),
                ocultos: this.ocultos().map((w) => w.id),
            }));
        } catch (e) { /* sem armazenamento: vale só nesta visita */ }
        if (this.aoMudar) this.aoMudar();
    }

    ocultos() { return this.widgets.filter((w) => this.els[w.id] && !this.layout[w.id]); }
    fundo() { return Math.max(0, ...Object.values(this.layout).map((p) => p.y + p.h)); }

    rects() {
        const r = {};
        Object.entries(this.els).forEach(([id, el]) => { if (!el.hidden) r[id] = el.getBoundingClientRect(); });
        return r;
    }

    // Anima cada card da posição antiga até a nova
    deslizar(antes, pular) {
        if (this.semMovimento) return;
        Object.entries(this.els).forEach(([id, el]) => {
            if (id === pular || el.hidden || !antes[id]) return;
            const d = el.getBoundingClientRect();
            const dx = antes[id].left - d.left, dy = antes[id].top - d.top;
            if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
            el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .8, .2, 1)' });
        });
    }

    aplicar(animar = true, pular = null) {
        const antes = animar ? this.rects() : null;
        Object.entries(this.els).forEach(([id, el]) => {
            const p = this.layout[id];
            el.hidden = !p;
            if (p && id !== pular) {
                el.style.gridColumn = `${p.x + 1} / span ${p.w}`;
                el.style.gridRow = `${p.y + 1} / span ${p.h}`;
            }
        });
        if (this.editando) this.desenharGrade();
        if (antes) this.deslizar(antes, pular);
    }

    metricas() {
        const cs = getComputedStyle(this.raiz);
        const gap = parseFloat(cs.columnGap) || 0;
        const linha = parseFloat(cs.gridAutoRows) || 48;
        return { px: (this.raiz.clientWidth - gap * (PAINEL_COLUNAS - 1)) / PAINEL_COLUNAS + gap, py: linha + gap };
    }

    // Casas da grade ao fundo, visíveis só durante a personalização
    desenharGrade() {
        const linhas = this.fundo() + 4;
        this.raiz.style.minHeight = `${linhas * this.metricas().py}px`;
        if (this.grade.childElementCount !== linhas * PAINEL_COLUNAS) this.grade.innerHTML = '<i></i>'.repeat(linhas * PAINEL_COLUNAS);
    }

    editar(ligar) {
        this.editando = ligar;
        this.raiz.classList.toggle('editando', ligar);
        this.grade.hidden = !ligar;
        if (ligar) this.desenharGrade(); else this.raiz.style.minHeight = '';
    }

    arrastar(e, id, modo) {
        if (!this.editando || e.button) return;
        e.preventDefault();
        const el = this.els[id];
        const base = structuredClone(this.layout);
        const ini = base[id];
        const m = this.metricas();
        const min = this.meta[id].min || [2, 2];
        const x0 = e.clientX + scrollX, y0 = e.clientY + scrollY;
        let ult = { cx: e.clientX, cy: e.clientY };
        let alvo = { ...ini };
        let quadro = 0;
        el.classList.add('na-mao');

        const calcular = () => {
            const dx = ult.cx + scrollX - x0, dy = ult.cy + scrollY - y0;
            let p;
            if (modo === 'mover') {
                el.style.translate = `${dx}px ${dy}px`;
                p = { ...ini, x: Math.min(PAINEL_COLUNAS - ini.w, Math.max(0, Math.round(ini.x + dx / m.px))), y: Math.max(0, Math.round(ini.y + dy / m.py)) };
            } else {
                p = { ...ini, w: Math.min(PAINEL_COLUNAS - ini.x, Math.max(min[0], Math.round(ini.w + dx / m.px))), h: Math.max(min[1], Math.round(ini.h + dy / m.py)) };
            }
            if (p.x === alvo.x && p.y === alvo.y && p.w === alvo.w && p.h === alvo.h) return;
            alvo = p;
            // Sempre parte da arrumação de quando o card foi pego, para os vizinhos voltarem ao lugar
            this.layout = structuredClone(base);
            this.layout[id] = { ...p };
            compactar(Object.values(this.layout), id);
            const f = this.layout[id];
            this.fantasma.hidden = modo !== 'mover';
            this.fantasma.style.gridColumn = `${f.x + 1} / span ${f.w}`;
            this.fantasma.style.gridRow = `${f.y + 1} / span ${f.h}`;
            this.aplicar(true, modo === 'mover' ? id : null);
        };
        // Rola a página quando o ponteiro chega perto da borda de cima ou de baixo
        const rolar = () => {
            const borda = 70;
            const v = ult.cy > innerHeight - borda ? 14 : ult.cy < borda ? -14 : 0;
            if (v) { scrollBy(0, v); calcular(); }
            quadro = requestAnimationFrame(rolar);
        };
        const mover = (ev) => { ult = { cx: ev.clientX, cy: ev.clientY }; calcular(); };
        const soltar = () => {
            cancelAnimationFrame(quadro);
            removeEventListener('pointermove', mover);
            removeEventListener('pointerup', soltar);
            removeEventListener('pointercancel', soltar);
            compactar(Object.values(this.layout), null);
            const antes = this.rects(); // ainda com o card na posição em que foi solto
            el.classList.remove('na-mao');
            el.style.translate = '';
            this.fantasma.hidden = true;
            this.aplicar(false);
            this.deslizar(antes, null);
            this.salvar();
        };
        addEventListener('pointermove', mover);
        addEventListener('pointerup', soltar);
        addEventListener('pointercancel', soltar);
        quadro = requestAnimationFrame(rolar);
    }

    remover(id) {
        delete this.layout[id];
        compactar(Object.values(this.layout), null);
        this.aplicar();
        this.salvar();
    }

    adicionar(id) {
        const w = this.meta[id];
        if (!w || this.layout[id]) return;
        this.layout[id] = { id, x: 0, y: this.fundo(), w: w.pad[2], h: w.pad[3] };
        this.aplicar();
        this.salvar();
        this.els[id].scrollIntoView({ block: 'center', behavior: this.semMovimento ? 'auto' : 'smooth' });
    }

    restaurar() {
        this.layout = this.padrao();
        this.aplicar();
        this.salvar();
    }
}
