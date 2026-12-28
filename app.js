'use strict';
/* ---------- dados ---------- */
const $ = (s, p = document) => p.querySelector(s), $$ = (s, p = document) => [...p.querySelectorAll(s)];
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const ler = (k, d) => { try { const v = JSON.parse(localStorage.getItem('tp-' + k)); return v ?? d; } catch { return d; } };
const gravar = (k, v) => { try { localStorage.setItem('tp-' + k, JSON.stringify(v)); } catch {} };
const PADRAO = { nome: 'Forno Toscano', zap: '', taxa: 5, tent: 50, tret: 20, abre: '18:00', fecha: '23:30', cidade: 'Piraju/SP', meio: 'maior', logo: '', logoF: 'q', logoT: 88, minimo: 0, pausa: false, autoImp: false, bairros: [{ n: 'Centro', v: 5 }], cupons: [{ c: 'BEMVINDO10', t: 'p', v: 10, min: 0 }] };
let cfg = { ...PADRAO, ...ler('cfg', {}) }, over = ler('over', {}), pedidos = ler('pedidos', []), sacola = ler('sacola', []), eu = ler('eu', { ids: [] }), clientes = ler('clientes', {}), balcao = null;
const POR = Object.fromEntries(CARDAPIO.map(i => [i.id, i]));
const item = id => { const b = POR[id]; return b && { ...b, ...(over[id] || {}) }; };
const ehPizza = i => i.c === 'pizzas' || i.c === 'doces';
const img = f => `img/${f}.webp`;
const CATS = { pizzas: 'Pizzas', doces: 'Pizzas doces', promo: 'Promoção do balcão', pratos: 'Massas, saladas e caldos', porcoes: 'Porções e entradas', sobremesas: 'Sobremesas', bebidas: 'Bebidas' };
const TAM = { m: ['Mini', 2], b: ['Broto', 4], g: ['Grande', 8], x: ['Gigante', 12] }; // nome e número de pedaços
const tams = i => Object.keys(TAM).filter(k => i[k]);
const FILT = { frango: 'Com frango', calabresa: 'Com calabresa', carne: 'Com carne ou costela', bacon: 'Com bacon', queijo: 'Mais queijo', 'sem carne': 'Sem carne', doce: 'Doces' };
const PASSOS = { novo: 'Pedido recebido', preparo: 'No forno', saiu: 'Saiu para entrega', pronto: 'Pronto para retirar', fim: 'Entregue', cancelado: 'Cancelado' };

/* ---------- pedidos ao vivo: mesmo aparelho pelo navegador; vários aparelhos pelo banco, quando existir ---------- */
let banco = null;
const fila = new Map(); let subindo = false;
function sobe(cam, dado) { if (!banco) return; fila.set(cam, dado); if (!subindo) escoa(); }
async function escoa() {
  subindo = true; let erros = 0;
  while (fila.size) { const [cam, dado] = fila.entries().next().value;
    try { await (dado ? banco.doc(cam).set(dado) : banco.doc(cam).delete()); if (fila.get(cam) === dado) fila.delete(cam); erros = 0; }
    catch { if (++erros > 6) { avisa('Sem conexão: parte dos dados ficou só neste aparelho.'); break; } await new Promise(k => setTimeout(k, 800 * erros)); } }
  subindo = false;
}
addEventListener('online', () => { if (fila.size && !subindo) escoa(); });
const chavePed = p => pedidos.findIndex(x => x.id === p.id);
function guardaPedido(p) {
  const i = chavePed(p); if (i < 0) pedidos.push(p); else pedidos[i] = p;
  pedidos = pedidos.slice(-5000); gravar('pedidos', pedidos);
  sobe('pedidos/' + p.id, p);
  redesenha();
}
function guardaLoja() { gravar('cfg', cfg); gravar('over', over); if (banco) { banco.doc('loja/cfg').set(cfg).catch(() => {}); banco.doc('loja/cardapio').set({ itens: over }).catch(() => {}); } aplicaCfg(); lista(); }
/* cada telefone é um cliente; os pedidos dele são achados pelo mesmo telefone */
const chaveCli = t => { const d = String(t || '').replace(/\D/g, ''); return d.length > 11 && d.startsWith('55') ? d.slice(2) : d; };
function guardaCliente(c) { clientes[c.id] = c; gravar('clientes', clientes); sobe('clientes/' + c.id, c); }
function clienteDoPedido(p, x = {}) {
  const id = chaveCli(p.fone); if (!id) return; const a = clientes[id] || { id, desde: p.quando, nota: '', promo: false };
  guardaCliente({ ...a, nome: p.nome, fone: p.fone, ...(p.entrega ? { rua: x.rua || '', numero: x.numero || '', bairro: x.bairro || p.bairro || '', ref: x.ref || '', end: p.end } : {}), ...(x.promo ? { promo: true } : {}) });
}
function historico() { // junta cada cliente com todos os pedidos dele
  const m = new Map(Object.values(clientes).map(c => [c.id, { ...c, peds: [] }]));
  pedidos.forEach(p => { const id = chaveCli(p.fone); if (!id) return; if (!m.has(id)) m.set(id, { id, nome: p.nome, fone: p.fone, end: p.end, desde: p.quando, nota: '', promo: false, peds: [] }); m.get(id).peds.push(p); });
  return [...m.values()].map(c => { const v = c.peds.filter(p => p.st !== 'cancelado'); c.peds.sort((a, b) => b.quando - a.quando); return { ...c, n: v.length, gasto: v.reduce((s, p) => s + p.total, 0), ult: Math.max(0, ...v.map(p => p.quando)) }; });
}
addEventListener('storage', e => {
  if (e.key === 'tp-clientes') { clientes = ler('clientes', {}); redesenha(); }
  if (e.key === 'tp-pedidos') { const antes = novos(); pedidos = ler('pedidos', []); if (novos() > antes) toca(); redesenha(); }
  if (e.key === 'tp-cfg' || e.key === 'tp-over') { cfg = { ...PADRAO, ...ler('cfg', {}) }; over = ler('over', {}); aplicaCfg(); lista(); }
});
(async () => {
  try { banco = window.claude?.use ? await window.claude.use('db') : null; } catch { banco = null; }
  if (!banco) return;
  let primeira = true; const noBanco = new Set(ler('sinc', [])); // pedidos que já vieram do banco
  banco.collection('pedidos').onSnapshot(s => {
    const antes = novos(), vindos = s.docs.map(d => ({ ...d.data() })).filter(p => p && p.id && Array.isArray(p.itens));
    const m = new Map(pedidos.map(p => [p.id, p])); vindos.forEach(p => { const k = 'pedidos/' + p.id; if (!fila.has(k)) m.set(p.id, p); else if (!fila.get(k)) m.delete(p.id); });
    if (!s.metadata?.fromCache) { noBanco.forEach(id => { if (!vindos.some(p => p.id === id) && !fila.get('pedidos/' + id)) { m.delete(id); noBanco.delete(id); } }); } // apagado em outro aparelho
    vindos.forEach(p => noBanco.add(p.id)); gravar('sinc', [...noBanco]);
    pedidos = [...m.values()].sort((a, b) => a.quando - b.quando); gravar('pedidos', pedidos);
    if (!primeira && novos() > antes) toca(); primeira = false; redesenha();
  }, () => {});
  banco.collection('clientes').onSnapshot(s => { const v = Object.fromEntries(s.docs.map(d => [d.id, d.data()]).filter(([, c]) => c && c.id)); fila.forEach((c, k) => { if (k.startsWith('clientes/')) { if (c) v[c.id] = c; else delete v[k.slice(9)]; } }); clientes = s.metadata?.fromCache ? { ...clientes, ...v } : v; gravar('clientes', clientes); redesenha(); }, () => {});
  banco.doc('loja/cfg').onSnapshot(s => { if (s.exists) { cfg = { ...PADRAO, ...s.data() }; gravar('cfg', cfg); aplicaCfg(); } }, () => {});
  banco.doc('loja/cardapio').onSnapshot(s => { if (s.exists) { over = { ...(s.data().itens || {}) }; gravar('over', over); lista(); } }, () => {});
})();
const hoje = p => new Date(p.quando).toDateString() === new Date().toDateString();
const novos = () => pedidos.filter(p => p.st === 'novo').length;

/* ---------- utilidades ---------- */
let tAviso; function avisa(t) { const a = $('#aviso'); (dlg.open ? dlg : document.body).append(a); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), 2600); }
let som = false, ctx; function toca() {
  if (!som || !ctx) return;
  [0, .22, .44, 1.1, 1.32, 1.54].forEach((t, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), c = ctx.currentTime + t; o.frequency.value = [784, 988, 1319][i % 3]; o.type = 'triangle'; g.gain.setValueAtTime(.0001, c); g.gain.exponentialRampToValueAtTime(.45, c + .02); g.gain.exponentialRampToValueAtTime(.0001, c + .4); o.connect(g).connect(ctx.destination); o.start(c); o.stop(c + .42); });
}
const fone = t => { const d = String(t || '').replace(/\D/g, ''); if (d.startsWith('00')) return ''; return d.length === 10 || d.length === 11 ? '55' + d : d; };
const zap = (n, txt) => 'https://wa.me/' + fone(n) + '?text=' + encodeURIComponent(txt);
const pz = (a, b, cls = '', n = 0) => `<div class="pz ${b ? 'meia' : ''} ${cls} ${n ? 'corte' : ''}" style="--n:${n}"><i style="background-image:url(${img(a)})"></i><i style="background-image:url(${img(b || a)})"></i></div>`;
const somaAd = () => 0;
const extra = l => [(l.ad || []).length ? '+ ' + l.ad.join(', ') : '', l.obs ? 'Obs.: ' + l.obs : ''].filter(Boolean);
const tempo = m => { m = Number(m) || 0; return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
const precoDe = l => { if (!l.id) return l.v; const a = item(l.id); if (!a) return l.v; if (!ehPizza(a)) return a.p + somaAd(l); const b = l.id2 && item(l.id2), k = a[l.tam] ? l.tam : tams(a)[0]; return b ? (cfg.meio === 'media' ? Math.round((a[k] + b[k]) * 50) / 100 : Math.max(a[k], b[k])) : a[k]; };
const nomeDe = l => { const a = item(l.id); if (!ehPizza(a)) return a.c === 'promo' ? `Pizza grande promoção ${a.n}` : a.n; const b = l.id2 && item(l.id2); return `Pizza ${TAM[l.tam][0].toLowerCase()} ${b ? `½ ${a.n} + ½ ${b.n}` : a.n}`; };
const fotoDe = l => { const a = item(l.id), b = l.id2 && item(l.id2); return a.f.startsWith('r-') ? pz(a.f, b && b.f) : `<img src="${img(a.f)}" alt="">`; };
const soma = its => its.reduce((s, l) => s + l.v * l.q, 0);
const temAlcool = () => sacola.some(l => POR[l.id]?.a);

function textoPedido(p) {
  return [`*Pedido nº ${p.num} - ${cfg.nome}*`, `${p.nome} - ${p.fone}`, '', ...p.itens.map(l => `${l.q}x ${l.nome}  ${brl(l.v * l.q)}${extra(l).map(x => `\n   ${x}`).join('')}`), '',
    p.entrega ? `*Entrega:* ${p.end}` : '*Retirada no balcão*', p.entrega ? `Taxa de entrega: ${brl(p.taxa)}` : null, p.desc ? `Desconto (${p.cupom}): -${brl(p.desc)}` : null, `*Total: ${brl(p.total)}*`,
    `*Pagamento:* ${p.pag}${p.troco ? ` (troco para ${brl(p.troco)})` : ''}`, p.obs ? `*Observação:* ${p.obs}` : null].filter(x => x !== null).join('\n');
}
function textoCliente(p) {
  const f = { novo: 'Recebemos o seu pedido e já vamos confirmar.', preparo: `Seu pedido foi aceito e já está sendo preparado.${p.tempo ? ` Tempo médio: ${tempo(p.tempo)}.` : ''}`, saiu: 'Seu pedido saiu para entrega!', pronto: 'Seu pedido está pronto para retirar!', fim: 'Pedido finalizado. Obrigado pela preferência!', cancelado: 'Não conseguimos atender o seu pedido agora. Podemos conversar por aqui?' }[p.st];
  return `Olá, ${p.nome.split(' ')[0]}! ${f}\n\n${textoPedido(p)}`;
}

/* ---------- site do cliente ---------- */
const logoOk = l => typeof l === 'string' && /^data:image\/(webp|png|jpeg);base64,[\w+/=]+$/.test(l) && l.length < 200000 ? l : '';
function aplicaCfg() {
  const lg = logoOk(cfg.logo);
  $$('[data-nome]').forEach(e => { e.textContent = cfg.nome; if (lg) { const i = new Image(); i.src = lg; i.alt = ''; i.className = cfg.logoF === 'r' ? 'red' : ''; i.style.setProperty('--t', Math.min(180, Math.max(56, Number(cfg.logoT) || 88)) + 'px'); i.onload = () => e.classList.toggle('larga', i.naturalWidth > i.naturalHeight * 1.3); e.prepend(i); } else e.classList.remove('larga'); }); document.title = `${cfg.nome}: pedido online`;
  const m = s => { const [h, n] = String(s).split(':').map(Number); return h * 60 + (n || 0); }, d = new Date(), a = d.getHours() * 60 + d.getMinutes(), i = m(cfg.abre), f = m(cfg.fecha);
  $('#pausa').textContent = cfg.pausa ? 'Voltar a receber' : 'Pausar pedidos'; $('#pausa').setAttribute('aria-pressed', !!cfg.pausa);
  const ok = f > i ? a >= i && a < f : a >= i || a < f, h = s => s.replace(':', 'h').replace(/h00$/, 'h');
  $('#aberto').textContent = ok ? `Aberto agora, até ${h(cfg.fecha)}` : `Fechado agora. Abre às ${h(cfg.abre)}`; $('#aberto').classList.toggle('nao', !ok || cfg.pausa); if (cfg.pausa) $('#aberto').textContent = 'Pedidos pausados por alguns minutos';
  marcaApp();
  $('#rodape').textContent = `${cfg.cidade}. Pedidos das ${h(cfg.abre)} às ${h(cfg.fecha)}.`;
}
/* ---------- instalar como app: o ícone e o nome vêm de "Editar logo" ---------- */
let convite = null, podeApp = false; const noApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const curto = n => { const c = n.replace(/^(pizzaria|esfiharia)(\s+e\s+(pizzaria|esfiharia))?\s+/i, '') || n; return c.length > 14 ? c.slice(0, 14).trim() : c; };
const urlDe = f => new URL(f, document.baseURI).href;
async function icone(l, t, k) { // k = tamanho da logo dentro do ícone; o fundo é a própria logo, desfocada
  const i = new Image(); i.src = l; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = t; const g = c.getContext('2d'), des = (n, cobre) => { const e = (cobre ? Math.max : Math.min)(n / i.naturalWidth, n / i.naturalHeight), a = i.naturalWidth * e, b = i.naturalHeight * e; g.drawImage(i, (t - a) / 2, (t - b) / 2, a, b); };
  g.fillStyle = '#104042'; g.fillRect(0, 0, t, t); if (k < 1) { g.filter = `blur(${t / 18}px)`; des(t * 1.2, true); g.filter = 'none'; } g.imageSmoothingQuality = 'high'; des(t * k); return c;
}
const blobDe = c => new Promise(k => c.toBlob(k, 'image/png'));
let marcaFeita = '', filaMarca = Promise.resolve();
const marcaApp = () => filaMarca = filaMarca.then(fazMarca).catch(() => {});
async function fazMarca() {
  if (!podeApp) return; const l = logoOk(cfg.logo), h = [...(cfg.nome + l)].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0) | 0, 7) >>> 0; if (marcaFeita === String(h)) return; marcaFeita = String(h);
  const c = await caches.open('tp-marca'), poe = (f, corpo, tipo) => c.put(urlDe(f), new Response(corpo, { headers: { 'Content-Type': tipo } }));
  await Promise.all((await c.keys()).filter(q => !q.url.endsWith('/loja.json')).map(q => c.delete(q)));
  let src = ['192', '512', 'mascara'];
  if (l) { src = [`a${h}`, `b${h}`, `c${h}`]; for (const [n, t, k] of [[src[0], 192, 1], [src[1], 512, 1], [src[2], 512, .8]]) await poe(`icones/${n}.png`, await blobDe(await icone(l, t, k)), 'image/png'); }
  await poe('app.webmanifest', JSON.stringify({ id: urlDe('./'), name: cfg.nome, short_name: curto(cfg.nome), description: 'Pedido online da pizzaria', lang: 'pt-BR', start_url: urlDe('./'), scope: urlDe('./'), display: 'standalone', background_color: '#104042', theme_color: '#104042', icons: src.map((n, i) => ({ src: urlDe(`icones/${n}.png`), sizes: i ? '512x512' : '192x192', type: 'image/png', purpose: i === 2 ? 'maskable' : 'any' })) }), 'application/manifest+json');
  await poe('loja.json', JSON.stringify(cfg), 'application/json');
  const liga = (rel, href) => { $(`link[rel="${rel}"]`)?.remove(); const e = document.createElement('link'); e.rel = rel; e.href = href; document.head.append(e); };
  liga('apple-touch-icon', l ? (await icone(l, 180, 1)).toDataURL('image/png') : urlDe('icones/apple.png')); $('meta[name="apple-mobile-web-app-title"]').content = curto(cfg.nome); liga('manifest', urlDe('app.webmanifest') + '?m=' + h);
}
(async () => {
  if (window.claude || !('serviceWorker' in navigator) || !('caches' in window)) return;
  try {
    if (!ler('cfg', null)) { const g = await (await caches.open('tp-marca')).match(urlDe('loja.json')); if (g) { cfg = { ...PADRAO, ...await g.json() }; gravar('cfg', cfg); aplicaCfg(); } }
    await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(k => { navigator.serviceWorker.addEventListener('controllerchange', k, { once: true }); setTimeout(k, 3000); });
    podeApp = true; $$('[data-instala]').forEach(b => b.hidden = noApp); await marcaApp();
  } catch {}
})();
addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; }); addEventListener('appinstalled', () => { convite = null; if (tela === 'app') fecha(); avisa('App instalado'); });
if (noApp) document.documentElement.classList.add('app');
async function instala() {
  await marcaApp(); if (convite) { const c = convite; convite = null; c.prompt(); return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), cel = /Android/.test(navigator.userAgent), l = logoOk(cfg.logo);
  const p = ios ? ['Abra este site no Safari.', 'Toque em Compartilhar, o quadrado com a seta para cima.', 'Escolha “Adicionar à Tela de Início” e toque em Adicionar.'] : cel ? ['Abra este site no Chrome.', 'Toque nos três pontinhos, no alto da tela.', 'Escolha “Instalar app” ou “Adicionar à tela inicial”.'] : ['Abra este site no Chrome ou no Edge.', 'Clique no ícone de instalar, no fim da barra de endereço.', 'Confirme em Instalar.'];
  tela = 'app'; abre(`<h2 id="dtit">Instalar o app</h2><div class="cara"><img src="${l || 'icones/192.png'}" alt=""><b>${esc(curto(cfg.nome))}</b></div><ol class="como">${p.map(x => `<li>${x}</li>`).join('')}</ol><p class="peq">Se já estiver instalado, procure o ícone na tela do aparelho.</p><div class="pe"><button class="bt" data-fecha>Entendi</button></div>`, true);
}
let cat = 'pizzas', filtro = '', busca = '', quantos = 16;
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const visiveis = () => { const q = norm(busca).split(/\s+/).filter(Boolean); return CARDAPIO.filter(i => (q.length ? q.every(p => norm(`${CATS[i.c]} ${i.n} ${i.d}`).includes(p)) : i.c === cat) && (!filtro || i.t.includes(filtro))); };
function cartao({ id }, n) {
  const i = item(id), p = ehPizza(i), r = i.f.startsWith('r-');
  return `<button class="item ${i.off ? 'fora' : ''}" data-item="${id}" ${i.off ? 'disabled' : ''}><img class="foto ${r ? 'red' : ''}" src="${img(i.f)}" alt="" loading="lazy" width="480" height="480" ${r ? `style="rotate:${n * 47 % 360}deg"` : ''}>
  <h3>${esc(i.n)}</h3>${i.d ? `<p>${esc(i.d)}</p>` : ''}<span class="pre"><span>${i.off ? 'Esgotado hoje' : p ? `${brl(i[tams(i)[0]])}<small>${tams(i).length > 1 ? `${TAM[tams(i)[0]][0].toLowerCase()} até ${TAM[tams(i).at(-1)][0].toLowerCase()}` : TAM[tams(i)[0]][0].toLowerCase()}</small>` : brl(i.p) + (i.r ? '<small>só retirada</small>' : '')}</span><span class="add" aria-hidden="true">+</span></span></button>`;
}
function lista() {
  const v = visiveis();
  $('#cats').innerHTML = Object.entries(CATS).map(([k, n]) => `<button role="tab" data-cat="${k}" aria-selected="${!busca && k === cat}">${n}</button>`).join('');
  const base = busca ? CARDAPIO : CARDAPIO.filter(i => i.c === cat), fs = Object.keys(FILT).filter(f => cat !== 'doces' && base.some(i => i.t.includes(f)));
  $('#filtros').innerHTML = fs.map(f => `<button data-filtro="${f}" aria-pressed="${f === filtro}">${FILT[f]}</button>`).join('');
  $('#conta').textContent = v.length ? `${v.length} ${v.length === 1 ? 'opção' : 'opções'}` : 'Nada encontrado. Tente outro ingrediente, como frango ou bacon.';
  $('#grade').innerHTML = v.slice(0, quantos).map(cartao).join('');
  $('#mais').hidden = v.length <= quantos; $('#mais').textContent = `Mostrar mais ${Math.min(24, v.length - quantos)}`;
}
const DEST = ['p-portuguesa', 'p-parisiense', 'p-marguerita', 'p-costela-bovina', 'p-4-queijos', 'p-bufala', 'p-italiana', 'd-sensacao', 'd-nutella'];
function destaques() { $('#trilho').innerHTML = DEST.map(item).filter(Boolean).map((i, n) => `<button data-item="${i.id}">${pz(i.f)}<strong>${esc(i.n)}</strong><span class="peq">a partir de ${brl(i[tams(i)[0]])}</span></button>`).join(''); }
function contaSacola() { const n = sacola.reduce((s, l) => s + l.q, 0); $('#nsac').textContent = n ? n : ''; if (!balcao) gravar('sacola', sacola); }

/* ---------- janelas ---------- */
const dlg = $('#dlg'); let tela = null;
function abre(html, estreita) { $('#dcorpo').innerHTML = `<button class="fecha" aria-label="Fechar" data-fecha>×</button>` + html; dlg.classList.toggle('est', !!estreita); if (!dlg.open) { dlg.showModal(); dlg.scrollTop = 0; } }
const fecha = () => { tela = null; dlg.close(); };
dlg.addEventListener('click', e => { if (e.target === dlg) fecha(); }); dlg.addEventListener('close', () => { tela = null; document.body.append($('#aviso')); });

let mt; // pizza em montagem
function montar(id, tam) { mt = { id: id || (tam === 'm' ? 'd-nutella' : 'p-calabresa'), id2: null, tam: tam || 'g', meio: false, alvo: 1, q: 1, obs: '', busca: '' }; if (!id && tam !== 'm') { mt.meio = true; mt.id2 = 'p-parisiense'; mt.alvo = 2; } acertaTam(); tela = 'montar'; abre(htmlMontar()); listaSab(); }
/* nem todo sabor existe em todo tamanho: ao trocar o tamanho, quem não existe nele dá lugar ao primeiro que existe */
function acertaTam() { const tem = id => id && item(id)[mt.tam] && !item(id).off; const falta = [mt.id, mt.id2].find(id => id && !tem(id)); if (falta && dlg.open) avisa(`${item(falta).n} não tem no tamanho ${TAM[mt.tam][0].toLowerCase()}`); if (!tem(mt.id)) mt.id = CARDAPIO.find(i => ehPizza(i) && tem(i.id)).id; if (mt.tam === 'm') { mt.meio = false; mt.id2 = null; mt.alvo = 1; } if (mt.id2 && !tem(mt.id2)) mt.id2 = null; }
function htmlMontar() {
  const a = item(mt.id), b = mt.meio && mt.id2 ? item(mt.id2) : null, v = precoDe({ ...mt, id2: b && mt.id2 });
  return `<h2 id="dtit">Monte sua pizza</h2><div class="monta"><div class="lado"><div id="mpz">${pz(a.f, b && b.f, 't-' + mt.tam, TAM[mt.tam][1])}</div><p><strong>${esc(b ? `½ ${a.n} + ½ ${b.n}` : a.n)}</strong></p><p class="peq">${b ? '' : esc(a.d)}</p></div><div>
  <fieldset><legend>Tamanho</legend><div class="seg q4">${Object.entries(TAM).map(([k, [n, p]]) => `<label><input type="radio" name="tam" value="${k}" ${mt.tam === k ? 'checked' : ''}><span>${n}<small>${p} pedaços</small></span></label>`).join('')}</div></fieldset>
  <fieldset ${mt.tam === 'm' ? 'hidden' : ''}><legend>Sabores</legend><div class="seg"><label><input type="radio" name="meio" value="0" ${mt.meio ? '' : 'checked'}>Um sabor</label><label><input type="radio" name="meio" value="1" ${mt.meio ? 'checked' : ''}>Meio a meio</label></div>
  ${mt.meio ? `<div class="met" style="margin-top:8px"><button data-alvo="1" aria-pressed="${mt.alvo === 1}"><small>Metade esquerda</small>${esc(a.n)}</button><button data-alvo="2" aria-pressed="${mt.alvo === 2}"><small>Metade direita</small>${b ? esc(b.n) : 'Escolher sabor'}</button></div><p class="peq" style="margin-top:8px">${cfg.meio === 'media' ? 'Vale a média do preço dos dois sabores.' : 'Vale o preço do sabor de maior valor.'}</p>` : ''}</fieldset>
  <label for="msab"><b>${mt.meio ? `Trocar a metade ${mt.alvo === 1 ? 'esquerda' : 'direita'}` : 'Trocar o sabor'}</b></label><input id="msab" type="search" placeholder="Buscar sabor ou ingrediente" value="${esc(mt.busca)}" autocomplete="off" style="margin-top:8px"><div class="lista" id="mlista"></div>
  <label style="display:block;margin-top:16px"><b>Observação</b><input id="mobs" maxlength="140" placeholder="Ex.: sem cebola" value="${esc(mt.obs)}" style="margin-top:6px"></label></div></div>
  <div class="pe"><div class="qt"><button data-mq="-1" aria-label="Diminuir">−</button><output>${mt.q}</output><button data-mq="1" aria-label="Aumentar">+</button></div><button class="bt" data-poe ${mt.meio && !b ? 'disabled' : ''}>Adicionar ${brl(v * mt.q)}</button></div>`;
}
function listaSab() {
  const q = norm(mt.busca), at = mt.alvo === 2 && mt.meio ? mt.id2 : mt.id;
  const v = CARDAPIO.filter(i => ehPizza(i) && item(i.id)[mt.tam] && !item(i.id).off && (!q || norm(i.n + ' ' + i.d).includes(q)));
  $('#mlista').innerHTML = v.map(x => { const i = item(x.id); return `<button data-sab="${i.id}" class="${i.id === at ? 'on' : ''}"><img src="${img(i.f)}" alt="" loading="lazy"><span>${esc(i.n)}<small>${esc(i.d)}</small></span><b>${brl(i[mt.tam])}</b></button>`; }).join('') || '<p class="peq" style="padding:12px">Nenhum sabor com esse nome neste tamanho.</p>';
}
function refaz(foco) { const r = dlg.scrollTop, l = $('#mlista')?.scrollTop; abre(htmlMontar()); listaSab(); dlg.scrollTop = r; if (l) $('#mlista').scrollTop = l; if (foco) $(foco)?.focus({ preventScroll: true }); }

let um;
function abreItem(id) { const i = item(id); if (!i || i.off) return; if (ehPizza(i)) { const t = tams(i); return montar(id, t.includes('g') ? 'g' : t.at(-1)); } um = { id, q: 1, obs: '', ad: [], sem: [] }; tela = 'item'; htmlItem(); }
function htmlItem() { const i = item(um.id); abre(`<h2 id="dtit">${esc(nomeDe(um))}</h2><img src="${img(i.f)}" alt="" style="width:min(100%,320px);display:block;margin:18px auto;border-radius:${i.f.startsWith('r-') ? '50%' : '20px'}"><p>${esc(i.d)}</p>${i.r ? '<p class="peq" style="margin-top:10px">Pizza grande com preço de balcão: vale só para retirar na pizzaria.</p>' : ''}${i.comp ? `<details class="adic" ${um.aberto ? 'open' : ''}><summary>Tirar ingredientes${um.sem.length ? ` (${um.sem.length})` : ''}</summary><div>${i.comp.map(n => `<label><input type="checkbox" data-comp="${esc(n)}" ${um.sem.includes(n) ? '' : 'checked'}><span>${esc(n)}</span></label>`).join('')}</div></details>` : ''}<label style="display:block;margin-top:16px"><b>Observação</b><input id="mobs" maxlength="140" value="${esc(um.obs)}" style="margin-top:6px"></label><div class="pe"><div class="qt"><button data-uq="-1" aria-label="Diminuir">−</button><output>${um.q}</output><button data-uq="1" aria-label="Aumentar">+</button></div><button class="bt" data-poeum>Adicionar ${brl(precoDe(um) * um.q)}</button></div>`, true); }
function poe(l) { l = { id: l.id, id2: l.meio === false ? null : l.id2 || null, tam: l.tam || null, q: l.q, obs: l.obs.trim(), ad: [...(l.ad || [])].sort() }; const j = sacola.find(x => x.id === l.id && x.id2 === l.id2 && x.tam === l.tam && x.obs === l.obs && String(x.ad || '') === String(l.ad)); if (j) j.q += l.q; else sacola.push(l); contaSacola(); fecha(); avisa('Adicionado à sacola'); }

const limpa = () => { sacola = sacola.filter(l => { const a = item(l.id), b = l.id2 && item(l.id2); return a && !a.off && (!ehPizza(a) || a[l.tam]) && (!l.id2 || (b && !b.off && b[l.tam])); }); sacola.forEach(l => l.v = precoDe(l)); contaSacola(); };
function verSacola() {
  tela = 'sacola'; limpa();
  abre(sacola.length ? `<h2 id="dtit">Sua sacola</h2><ul class="linhas">${sacola.map((l, n) => `<li>${fotoDe(l)}<span>${esc(nomeDe(l))}${extra(l).map(x => `<small>${esc(x)}</small>`).join('')}</span><b>${brl(l.v * l.q)}</b><div class="qt"><button data-sq="${n},-1" aria-label="Diminuir">−</button><output>${l.q}</output><button data-sq="${n},1" aria-label="Aumentar">+</button></div></li>`).join('')}</ul><div class="pe"><button class="bt2" data-fecha>Escolher mais</button><button class="bt" data-fechar>Continuar ${brl(soma(sacola))}</button></div>`
    : `<h2 id="dtit">Sua sacola está vazia</h2><p style="margin:14px 0 22px">Escolha um sabor no cardápio ou monte uma pizza meio a meio.</p><button class="bt" data-montar>Montar minha pizza</button>`, true);
}
function fechar() {
  tela = 'fechar'; limpa(); const f = balcao || eu, ent = f.entrega !== false && !sacola.some(l => item(l.id).r);
  abre(`<h2 id="dtit">Fechar pedido</h2><form id="ffecha" novalidate style="margin-top:18px"><fieldset><legend>Como prefere receber?</legend><div class="seg"><label><input type="radio" name="entrega" value="1" ${ent ? 'checked' : ''}><span>Entrega<small>cerca de ${tempo(cfg.tent)}</small></span></label><label><input type="radio" name="entrega" value="0" ${ent ? '' : 'checked'}><span>Retirar no balcão<small>cerca de ${tempo(cfg.tret)}</small></span></label></div></fieldset>
  <div class="campos"><label class="m">Seu nome<input name="nome" autocomplete="name" value="${esc(f.nome)}"></label><label class="m">WhatsApp com DDD<input name="fone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(f.fone)}"></label>
  <label class="g so">Rua<input name="rua" autocomplete="address-line1" value="${esc(f.rua)}"></label><label class="p so">Número<input name="numero" value="${esc(f.numero)}"></label><label class="m so">Bairro<input name="bairro" list="lbai" value="${esc(f.bairro)}"><datalist id="lbai">${(cfg.bairros || []).map(b => `<option value="${esc(b.n)}">${brl(b.v)}</option>`).join('')}</datalist></label><label class="m so">Referência<input name="ref" value="${esc(f.ref)}"></label>
  <label class="m">Pagamento<select name="pag"><option>Pix</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Dinheiro</option></select></label><label class="m" id="ltroco" hidden>Troco para quanto?<input name="troco" inputmode="decimal" placeholder="Ex.: 100"></label><label class="m">Cupom de desconto<input name="cupom" maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="Se tiver"></label><label class="m">Observação do pedido<input name="obs" maxlength="200"></label></div><p class="peq" id="mcup" role="status"></p>
  ${balcao ? '' : `<label class="chk"><input type="checkbox" name="promo" ${f.promo ? 'checked' : ''}>Quero receber promoções da pizzaria pelo WhatsApp</label><p class="peq">Seu nome, telefone e endereço são usados pela pizzaria para entregar e guardar os seus pedidos.</p>`}
  ${temAlcool() ? '<label class="chk"><input type="checkbox" name="adulto">Tenho 18 anos ou mais (há bebida alcoólica no pedido)</label>' : ''}
  <dl class="tot" id="ftot"></dl><p class="peq" style="margin-top:12px">Demonstração: este pedido é um teste e não será entregue.</p><p class="erro" id="ferro" role="alert"></p><div class="pe"><button type="button" class="bt2" data-sacola>Voltar</button><button class="bt">Enviar pedido</button></div></form>`, true); totais();
}
const taxaDe = b => { const x = (cfg.bairros || []).find(y => norm(y.n) === norm(String(b || '').trim())); return Number(x ? x.v : cfg.taxa) || 0; };
function desconto(cod, s) { // devolve [valor, mensagem]
  cod = String(cod || '').trim().toUpperCase(); if (!cod) return [0, '', '']; const c = (cfg.cupons || []).find(x => x.c === cod);
  if (!c) return [0, 'Cupom não encontrado.', '']; if (s < (c.min || 0)) return [0, `Este cupom vale a partir de ${brl(c.min)} em itens.`, ''];
  const v = Math.min(s, Math.round((c.t === 'p' ? s * c.v / 100 : c.v) * 100) / 100); return [v, `Cupom ${cod} aplicado: ${brl(v)} de desconto.`, cod];
}
function totais() {
  const f = $('#ffecha'), ent = f.entrega.value === '1', s = soma(sacola), t = ent ? taxaDe(f.bairro.value) : 0, [ds, msg, cod] = desconto(f.cupom.value, s);
  $$('.so', f).forEach(e => e.hidden = !ent); $('#ltroco').hidden = f.pag.value !== 'Dinheiro'; $('#mcup').textContent = msg;
  $('#ftot').innerHTML = `<div><dt>Itens</dt><dd>${brl(s)}</dd></div>${ds ? `<div><dt>Desconto</dt><dd>- ${brl(ds)}</dd></div>` : ''}${ent ? `<div><dt>Entrega</dt><dd>${t ? brl(t) : 'grátis'}</dd></div>` : ''}<div class="t"><dt>Total</dt><dd>${brl(s - ds + t)}</dd></div>`; return { ent, s, t, ds, cod, tot: Math.round((s - ds + t) * 100) / 100 };
}
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const proxNum = () => Math.max(100, ...pedidos.map(p => p.num || 0)) + 1;
dlg.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target; if (f.id !== 'ffecha') return; const v = n => (f[n]?.value || '').trim(), { ent, s, t, ds, cod, tot } = totais();
  const troco = Number(v('troco').replace(/[^\d,]/g, '').replace(',', '.')) || 0;
  const falta = ent && sacola.some(l => item(l.id).r) ? ['nome', 'A promoção do balcão é só para retirar. Marque “Retirar no balcão” ou tire essa pizza da sacola.'] : cfg.pausa && !balcao ? ['nome', 'A pizzaria pausou os pedidos por alguns minutos. Tente de novo daqui a pouco.'] : ent && !balcao && s < Number(cfg.minimo) ? ['nome', `O pedido mínimo para entrega é ${brl(cfg.minimo)} em itens.`] : v('cupom') && !cod ? ['cupom', 'Confira o cupom ou apague o campo para continuar.'] : !v('nome') ? ['nome', 'Escreva o seu nome.'] : fone(v('fone')).length < 12 ? ['fone', 'Confira o WhatsApp: precisa do DDD e do número completo.'] : ent && !v('rua') ? ['rua', 'Escreva a rua da entrega.'] : ent && !v('numero') ? ['numero', 'Escreva o número da casa.'] : ent && !v('bairro') ? ['bairro', 'Escreva o bairro.'] : v('pag') === 'Dinheiro' && troco && troco < tot ? ['troco', `O troco precisa ser para um valor maior que ${brl(tot)}.`] : f.adulto && !f.adulto.checked ? ['adulto', 'Bebida alcoólica só para maiores de 18 anos. Marque a confirmação ou tire a bebida.'] : null;
  if (falta) { $('#ferro').textContent = falta[1]; f[falta[0]].focus({ preventScroll: true }); $('#ferro').scrollIntoView({ block: 'center' }); return; }
  const q = { nome: v('nome'), fone: v('fone'), entrega: ent, ...(ent ? { rua: v('rua'), numero: v('numero'), bairro: v('bairro'), ref: v('ref') } : {}), ...(f.promo ? { promo: f.promo.checked } : {}) };
  const p = { id: novoId(), num: proxNum(), quando: Date.now(), st: 'novo', nome: q.nome, fone: q.fone, entrega: ent, end: ent ? `${q.rua}, ${q.numero}, ${q.bairro}${q.ref ? ` (${q.ref})` : ''}` : '', bairro: q.bairro || '', taxa: t, desc: ds, cupom: cod, total: tot, pag: v('pag'), tempo: ent ? cfg.tent : cfg.tret, troco: v('pag') === 'Dinheiro' ? troco : 0, obs: v('obs'), canal: balcao ? 'telefone' : 'site', itens: sacola.map(l => ({ ...l, nome: nomeDe(l) })) };
  clienteDoPedido(p, q);
  if (balcao) { sairBalcao(); guardaPedido(p); fecha(); aba = 'pedidos'; irPara('#painel'); return avisa(`Pedido nº ${p.num} lançado`); }
  eu = { ...eu, ...q, ids: [...(eu.ids || []), p.id].slice(-60) }; gravar('eu', eu); sacola = []; contaSacola(); guardaPedido(p); acompanha(p.id);
});
const irPara = h => { history.replaceState(null, '', h); rota(); };
/* pedido por telefone ou balcão: o atendente usa o próprio cardápio, sem mexer na sacola do cliente */
function entraBalcao(c) { balcao = c ? { nome: c.nome, fone: c.fone, rua: c.rua, numero: c.numero, bairro: c.bairro, ref: c.ref } : {}; sacola = []; contaSacola(); if (dlg.open) fecha(); $('#fbalcao span').textContent = c ? `Pedido por telefone para ${c.nome}` : 'Pedido por telefone ou balcão'; $('#fbalcao').hidden = false; irPara('#inicio'); $('#cardapio').scrollIntoView({ behavior: 'instant' }); }
function sairBalcao() { balcao = null; sacola = ler('sacola', []); contaSacola(); $('#fbalcao').hidden = true; }
let vendo;
function acompanha(id) {
  tela = 'acompanha'; vendo = id; const p = pedidos.find(x => x.id === id); if (!p) return fecha();
  const seq = ['novo', 'preparo', p.entrega ? 'saiu' : 'pronto', 'fim'], at = seq.indexOf(p.st);
  abre(`<h2 id="dtit">${p.st === 'cancelado' ? 'Pedido cancelado' : `Pedido nº ${p.num} enviado`}</h2>${p.st === 'cancelado' ? '<p style="margin:14px 0">A pizzaria não conseguiu atender este pedido. Fale com ela pelo WhatsApp.</p>' : `<ol class="passos">${seq.map((s, n) => `<li class="${n <= at ? 'ok' : ''} ${n === at ? 'ag' : ''}">${n === 3 && !p.entrega ? 'Retirado' : PASSOS[s]}</li>`).join('')}</ol>`}
  ${p.tempo && !['fim', 'cancelado'].includes(p.st) ? `<p><b>Tempo estimado: ${tempo(p.tempo)}</b></p>` : ''}<p class="peq">Esta tela muda sozinha quando a pizzaria atualiza o pedido.</p><ul class="linhas">${p.itens.map(l => `<li style="grid-template-columns:1fr auto"><span>${l.q}x ${esc(l.nome)}</span><b>${brl(l.v * l.q)}</b></li>`).join('')}</ul><dl class="tot">${p.desc ? `<div><dt>Desconto ${esc(p.cupom)}</dt><dd>- ${brl(p.desc)}</dd></div>` : ''}${p.taxa ? `<div><dt>Entrega</dt><dd>${brl(p.taxa)}</dd></div>` : ''}<div class="t"><dt>Total</dt><dd>${brl(p.total)}</dd></div></dl>
  <div class="acoes" style="margin-top:22px"><a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(cfg.zap, textoPedido(p)))}">Enviar também pelo WhatsApp</a><button class="bt2" data-fecha>Voltar ao site</button></div>`, true);
}
function meus() {
  tela = 'meus'; const v = pedidos.filter(p => (eu.ids || []).includes(p.id)).reverse();
  abre(`<h2 id="dtit">Meus pedidos</h2>${v.length ? v.map(p => `<div class="ped"><div style="display:flex;justify-content:space-between;gap:10px"><b>Nº ${p.num}, ${new Date(p.quando).toLocaleDateString('pt-BR')}</b><span>${p.st === 'fim' && !p.entrega ? 'Retirado' : PASSOS[p.st]}</span></div><p class="peq">${p.itens.map(l => `${l.q}x ${esc(l.nome)}`).join('; ')}</p><div class="acoes"><button class="bt" data-denovo="${p.id}">Pedir novamente</button><button class="bt2" data-ver="${p.id}">Acompanhar</button></div></div>`).join('') : '<p style="margin:14px 0 22px">Você ainda não fez pedidos neste aparelho. Eles aparecem aqui, prontos para pedir de novo.</p><button class="bt" data-montar>Montar minha pizza</button>'}`, true);
}

/* ---------- tela da pizzaria ---------- */
let aba = 'pedidos', bcard = '', vistos = new Set();
const ABAS = { pedidos: 'Pedidos', clientes: 'Clientes', vendas: 'Vendas', cardapio: 'Preços e esgotados', entrega: 'Bairros e cupons', ajustes: 'Dados da pizzaria', copia: 'Backup' };
function painel() {
  const h = pedidos.filter(p => hoje(p) && p.st !== 'cancelado'); $('#presumo').textContent = h.length ? `${h.length} ${h.length === 1 ? 'pedido' : 'pedidos'}, ${brl(h.reduce((s, p) => s + p.total, 0))}` : 'Nenhum pedido ainda. Faça um pelo site do cliente e ele aparece aqui na hora.';
  $('#pab').innerHTML = Object.entries(ABAS).map(([k, n]) => `<button role="tab" data-aba="${k}" aria-selected="${k === aba}">${n}</button>`).join('');
  if (aba === 'pedidos') quadro(); else if (aba === 'clientes') telaClientes(); else if (aba === 'vendas') telaVendas(); else if (aba === 'entrega') telaEntrega(); else if (aba === 'cardapio') precos(); else if (aba === 'ajustes') ajustes(); else copia();
}
let mins = ler('mins', {}); // pedidos minimizados neste aparelho; os finalizados já começam minimizados
const ehMin = p => mins[p.id] ?? ['fim', 'cancelado'].includes(p.st);
const noQuadro = () => pedidos.filter(p => hoje(p) || !['fim', 'cancelado'].includes(p.st));
function guardaMins() { mins = Object.fromEntries(Object.entries(mins).filter(([id]) => pedidos.some(p => p.id === id))); gravar('mins', mins); quadro(); }
function comanda(p) {
  const cls = `tk ${p.st === 'novo' && !vistos.has(p.id) ? 'novo' : ''}`;
  if (ehMin(p)) return `<article class="${cls} min"><button class="abre" data-min="${p.id}" aria-expanded="false" title="Abrir pedido"><b>Nº ${p.num}</b><span>${esc(p.nome)}</span><i aria-hidden="true"></i></button></article>`;
  const prox = p.st === 'novo' ? ['preparo', 'Aceitar e preparar'] : p.st === 'preparo' ? [p.entrega ? 'saiu' : 'pronto', p.entrega ? 'Saiu para entrega' : 'Pronto para retirar'] : ['saiu', 'pronto'].includes(p.st) ? ['fim', p.entrega ? 'Marcar entregue' : 'Marcar retirado'] : null;
  return `<article class="${cls}"><button class="abre" data-min="${p.id}" aria-expanded="true" title="Minimizar pedido"><b>Nº ${p.num}</b><span>${esc(p.nome)}</span><i aria-hidden="true"></i></button><div>${new Date(p.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}, ${esc(p.fone)}</div>
  <ul>${p.itens.map(l => `<li><b>${l.q}x</b> ${esc(l.nome)}${extra(l).map(x => `<small>${esc(x)}</small>`).join('')}</li>`).join('')}</ul><div>${p.entrega ? `<b>Entrega:</b> ${esc(p.end)}` : '<b>Retirada no balcão</b>'}</div><div><b>Pagamento:</b> ${esc(p.pag)}${p.troco ? `, troco para ${brl(p.troco)}` : ''}</div>${p.obs ? `<div><b>Obs.:</b> ${esc(p.obs)}</div>` : ''}
  ${p.desc ? `<div><b>Cupom ${esc(p.cupom)}:</b> - ${brl(p.desc)}</div>` : ''}${p.canal === 'telefone' ? '<div>Lançado por telefone</div>' : ''}
  <div class="tt"><span>Total</span><span>${brl(p.total)}</span></div><div class="acoes">${prox ? `<button class="bt" data-st="${p.id},${prox[0]}">${prox[1]}</button>` : ''}<a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(p.fone, textoCliente(p)))}">Avisar no WhatsApp</a><button class="bt2" data-imprime="${p.id}">Imprimir</button><button class="bt2" data-cli="${esc(chaveCli(p.fone))}">Ver cliente</button>${p.st === 'novo' ? `<button class="bt2" data-st="${p.id},cancelado">Recusar</button>` : ''}</div></article>`;
}
function quadro() {
  const v = noQuadro(), c = [['Novos', ['novo'], 'Pedidos novos tocam e piscam aqui.'], ['No forno', ['preparo'], 'Aceite um pedido para ele vir para cá.'], ['Saiu ou pronto', ['saiu', 'pronto'], 'Pedidos com o entregador ou no balcão.'], ['Finalizados', ['fim', 'cancelado'], 'O que já foi entregue hoje.']];
  const todos = v.length && v.every(ehMin);
  $('#pcorpo').innerHTML = `<div class="acoes linhab"><button class="bt2 mtodos" data-balcao>Lançar pedido por telefone</button>${v.length ? `<button class="bt2 mtodos" data-mtodos="${todos ? 0 : 1}">${todos ? 'Abrir todos' : 'Minimizar todos'}</button>` : ''}</div><div class="cols">${c.map(([n, s, t]) => { const x = v.filter(p => s.includes(p.st)); return `<div class="col"><h2><span>${n}</span><span>${x.length}</span></h2>${x.map(comanda).join('') || `<p>${t}</p>`}</div>`; }).join('')}</div>`; v.forEach(p => vistos.add(p.id));
}
/* clientes e histórico */
let bcli = '', fcli = 'recentes';
const dias = t => Math.floor((Date.now() - t) / 864e5), dia = t => new Date(t).toLocaleDateString('pt-BR'), faz = t => { if (!t) return 'sem pedidos'; const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n < 1 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`; };
const FCLI = { recentes: ['Mais recentes', (a, b) => b.ult - a.ult], fieis: ['Que mais pedem', (a, b) => b.n - a.n || b.gasto - a.gasto], gasto: ['Que mais gastam', (a, b) => b.gasto - a.gasto], sumidos: ['Sumidos há 30 dias', (a, b) => a.ult - b.ult] };
function telaClientes() {
  if (!$('#bcli')) $('#pcorpo').innerHTML = `<div class="linhab acoes"><input id="bcli" type="search" placeholder="Buscar por nome, telefone ou endereço" aria-label="Buscar cliente" value="${esc(bcli)}"><button class="bt2" data-csv="clientes">Baixar planilha</button></div><div class="filtros" id="fcli" style="margin-bottom:14px"></div><div id="lcli"></div>`;
  const q = norm(bcli), qn = bcli.replace(/\D/g, ''), v = historico().filter(c => (!q || norm(`${c.nome} ${c.end || ''}`).includes(q) || (qn && c.id.includes(qn))) && (fcli !== 'sumidos' || (c.ult && dias(c.ult) >= 30))).sort(FCLI[fcli][1]);
  $('#fcli').innerHTML = Object.entries(FCLI).map(([k, n]) => `<button data-fcli="${k}" aria-pressed="${k === fcli}">${n[0]}</button>`).join('');
  $('#lcli').innerHTML = v.length ? `<p class="conta">${v.length} ${v.length === 1 ? 'cliente' : 'clientes'}</p><div class="rol">${v.slice(0, 200).map(c => `<button data-cli="${esc(c.id)}"><span><b>${esc(c.nome)}</b><small>${esc(c.fone)}</small></span><span>${c.n} ${c.n === 1 ? 'pedido' : 'pedidos'}<small>${brl(c.gasto)} no total</small></span><span>${faz(c.ult)}<small>último pedido</small></span></button>`).join('')}</div>` : `<div class="caixa"><h2>${Object.keys(clientes).length || pedidos.length ? 'Nenhum cliente aqui' : 'Nenhum cliente ainda'}</h2><p>${fcli === 'sumidos' && !q ? 'Ninguém está há mais de 30 dias sem pedir.' : q ? 'Tente outro nome ou telefone.' : 'O cliente entra aqui sozinho quando faz o primeiro pedido.'}</p>${pedidos.length ? '' : '<div><button class="bt" data-povoa>Criar histórico de exemplo</button></div>'}</div>`;
}
function ficha(id) {
  const c = historico().find(x => x.id === id); if (!c) return; tela = 'ficha'; vendo = id;
  const m = {}; c.peds.filter(p => p.st !== 'cancelado').forEach(p => p.itens.forEach(l => m[l.nome] = (m[l.nome] || 0) + l.q)); const fav = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3), sumido = c.ult && dias(c.ult) >= 30;
  abre(`<h2 id="dtit">${esc(c.nome)}</h2><p style="margin-top:8px">${esc(c.fone)}</p>${c.end ? `<p class="peq">${esc(c.end)}</p>` : ''}<p class="peq">Cliente desde ${dia(c.desde)}. ${c.promo ? 'Aceitou receber promoções.' : 'Não autorizou receber promoções.'}</p>
  <dl class="nums"><div><dt>Pedidos</dt><dd>${c.n}</dd></div><div><dt>Total gasto</dt><dd>${brl(c.gasto)}</dd></div><div><dt>Média por pedido</dt><dd>${brl(c.n ? c.gasto / c.n : 0)}</dd></div></dl>
  ${fav.length ? `<p><b>O que mais pede</b></p><p class="peq">${fav.map(([n, q]) => `${esc(n)} (${q}x)`).join('; ')}</p>` : ''}
  <label style="display:block;margin:16px 0"><b>Anotação da pizzaria</b><textarea id="nota" rows="2" maxlength="300" placeholder="Ex.: portão azul, prefere bem assada" style="margin-top:6px">${esc(c.nota)}</textarea></label>
  <div class="acoes"><button class="bt" data-balcao="${esc(c.id)}">Lançar pedido</button>${sumido && c.promo ? `<a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(c.fone, `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${cfg.nome}. Faz um tempinho que você não pede com a gente. Que tal uma pizza hoje?`))}">Chamar de volta</a>` : `<a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(c.fone, `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${cfg.nome}.`))}">Abrir WhatsApp</a>`}</div>
  <h3 class="sub">Todos os pedidos</h3>${c.peds.map(linhaPed).join('') || '<p class="peq">Nenhum pedido guardado.</p>'}
  <div class="acoes" style="margin-top:20px"><button class="bt2" data-apcli="${esc(c.id)}">Apagar cadastro e histórico</button></div>`, true);
}
const linhaPed = p => `<details class="hp"><summary><span><b>Nº ${p.num}</b> ${dia(p.quando)}<small>${p.st === 'fim' && !p.entrega ? 'Retirado' : PASSOS[p.st]}</small></span><b>${brl(p.total)}</b></summary><ul>${p.itens.map(l => `<li>${l.q}x ${esc(l.nome)}${extra(l).map(x => `<small>${esc(x)}</small>`).join('')}</li>`).join('')}</ul><p class="peq">${p.entrega ? `Entrega: ${esc(p.end)}` : 'Retirada no balcão'}. Pagamento: ${esc(p.pag)}.${p.desc ? ` Cupom ${esc(p.cupom)}: - ${brl(p.desc)}.` : ''}${p.obs ? ` Obs.: ${esc(p.obs)}` : ''}</p><button class="bt2" data-imprime="${p.id}">Imprimir</button></details>`;

/* vendas */
let per = 'hoje', nven = 40; const PER = [['hoje', 'Hoje'], ['7', '7 dias'], ['30', '30 dias'], ['tudo', 'Tudo']];
const noPeriodo = () => { const ini = per === 'tudo' ? 0 : new Date().setHours(0, 0, 0, 0) - (per === 'hoje' ? 0 : (per - 1) * 864e5); return pedidos.filter(p => p.quando >= ini).sort((a, b) => b.quando - a.quando); };
function telaVendas() {
  const t = noPeriodo(), v = t.filter(p => p.st !== 'cancelado'), tot = v.reduce((s, p) => s + p.total, 0), m = {}, pg = {}; v.forEach(p => { pg[p.pag] = (pg[p.pag] || 0) + p.total; p.itens.forEach(l => m[l.nome] = (m[l.nome] || 0) + l.q); });
  const top = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8), pags = Object.entries(pg).sort((a, b) => b[1] - a[1]), bar = (l, f) => l.map(([n, x]) => `<li><span>${esc(n)}</span><b>${f(x)}</b><i style="width:${Math.max(2, x / l[0][1] * 100)}%"></i></li>`).join('');
  $('#pcorpo').innerHTML = `<div class="acoes linhab"><div class="filtros">${PER.map(([k, n]) => `<button data-per="${k}" aria-pressed="${k === String(per)}">${n}</button>`).join('')}</div><button class="bt2 mtodos" data-csv="pedidos">Baixar planilha</button></div>
  <dl class="nums"><div><dt>Vendido</dt><dd>${brl(tot)}</dd></div><div><dt>Pedidos</dt><dd>${v.length}</dd></div><div><dt>Média por pedido</dt><dd>${brl(v.length ? tot / v.length : 0)}</dd></div><div><dt>Clientes</dt><dd>${new Set(v.map(p => chaveCli(p.fone))).size}</dd></div></dl>
  ${v.length ? `<div class="duas"><div class="caixa"><h2>Mais vendidos</h2><ul class="barras">${bar(top, x => x + 'x')}</ul></div><div class="caixa"><h2>Como pagaram</h2><ul class="barras">${bar(pags, brl)}</ul></div></div>` : ''}
  <div class="caixa larga"><h2>Pedidos do período</h2>${t.length ? t.slice(0, nven).map(p => linhaPed(p).replace('</b> ', `</b> ${esc(p.nome)}, `)).join('') : `<p>Nenhum pedido neste período.</p>${pedidos.length ? '' : '<div><button class="bt" data-povoa>Criar histórico de exemplo</button></div>'}`}${t.length > nven ? '<div><button class="bt2" data-maisven>Mostrar mais</button></div>' : ''}</div>`;
}

/* taxa por bairro e cupons */
function telaEntrega() {
  if ($('#fent')) return; const n2 = v => Number(v || 0).toFixed(2).replace('.', ',');
  const lb = b => `<div class="lin" data-lb><input aria-label="Bairro" placeholder="Nome do bairro" maxlength="40" value="${esc(b.n)}"><input aria-label="Taxa" inputmode="decimal" placeholder="Taxa" value="${b.n ? n2(b.v) : ''}"><button type="button" class="bt2" data-tira>Tirar</button></div>`;
  const lc = c => `<div class="lin c4" data-lc><input aria-label="Código do cupom" placeholder="Código" maxlength="20" value="${esc(c.c)}"><select aria-label="Tipo de desconto"><option value="p" ${c.t === 'p' ? 'selected' : ''}>% de desconto</option><option value="v" ${c.t === 'v' ? 'selected' : ''}>R$ de desconto</option></select><input aria-label="Valor do desconto" inputmode="decimal" placeholder="Desconto" value="${c.c ? String(c.v).replace('.', ',') : ''}"><input aria-label="Valor mínimo em itens" inputmode="decimal" placeholder="Mínimo em itens" value="${c.min ? n2(c.min) : ''}"><button type="button" class="bt2" data-tira>Tirar</button></div>`;
  telaEntrega.lb = lb; telaEntrega.lc = lc;
  $('#pcorpo').innerHTML = `<form id="fent"><div class="caixa"><h2>Taxa por bairro</h2><p class="peq">Bairro que não estiver na lista paga a taxa padrão, de ${brl(cfg.taxa)}. Use 0 para entrega grátis.</p><div id="lbs">${(cfg.bairros || []).map(lb).join('')}</div><div><button type="button" class="bt2" data-novolb>Adicionar bairro</button></div></div>
  <div class="caixa"><h2>Cupons de desconto</h2><p class="peq">O desconto vale sobre os itens, sem a taxa de entrega.</p><div id="lcs">${(cfg.cupons || []).map(lc).join('')}</div><div><button type="button" class="bt2" data-novolc>Adicionar cupom</button></div></div><button class="bt">Salvar bairros e cupons</button></form>`;
}
const num = t => Math.max(0, Number(String(t || '').replace(/\.(?=\d{3})/g, '').replace(',', '.')) || 0);

/* impressão da comanda em papel de 80 mm */
function imprime(id) {
  const p = pedidos.find(x => x.id === id); if (!p) return;
  $('#papel').innerHTML = `<h1>${esc(cfg.nome)}</h1><h2>Pedido nº ${p.num}</h2><p>${new Date(p.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p><hr><p><b>${esc(p.nome)}</b><br>${esc(p.fone)}</p><p><b>${p.entrega ? 'ENTREGA' : 'RETIRADA'}</b>${p.entrega ? `<br>${esc(p.end)}` : ''}</p><hr>${p.itens.map(l => `<p class="i"><span><b>${l.q}x</b> ${esc(l.nome)}${extra(l).map(x => `<br><b>${esc(x)}</b>`).join('')}</span><span>${brl(l.v * l.q)}</span></p>`).join('')}<hr>${p.desc ? `<p class="i"><span>Desconto ${esc(p.cupom)}</span><span>-${brl(p.desc)}</span></p>` : ''}${p.entrega ? `<p class="i"><span>Entrega</span><span>${brl(p.taxa)}</span></p>` : ''}<p class="i tt"><span>TOTAL</span><span>${brl(p.total)}</span></p><p>${esc(p.pag)}${p.troco ? `, troco para ${brl(p.troco)} (levar ${brl(p.troco - p.total)})` : ''}</p>${p.obs ? `<p><b>Obs.: ${esc(p.obs)}</b></p>` : ''}<hr><p>Não é documento fiscal</p>`;
  try { print(); } catch { avisa('A impressão não abriu neste navegador.'); }
}

/* planilhas: abrem no Excel */
function planilha(q) {
  const cel = x => { x = typeof x === 'number' ? x.toFixed(2).replace('.', ',') : String(x ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
  const l = q === 'clientes' ? [['Nome', 'Telefone', 'Endereço', 'Pedidos', 'Total gasto', 'Último pedido', 'Aceita promoções', 'Anotação'], ...historico().map(c => [c.nome, c.fone, c.end, String(c.n), c.gasto, c.ult ? dia(c.ult) : '', c.promo ? 'Sim' : 'Não', c.nota])]
    : [['Número', 'Data', 'Cliente', 'Telefone', 'Itens', 'Entrega', 'Pagamento', 'Cupom', 'Desconto', 'Taxa', 'Total', 'Situação'], ...noPeriodo().map(p => [String(p.num), new Date(p.quando).toLocaleString('pt-BR'), p.nome, p.fone, p.itens.map(i => `${i.q}x ${i.nome}`).join('; '), p.entrega ? p.end : 'Retirada', p.pag, p.cupom || '', p.desc || 0, p.taxa, p.total, PASSOS[p.st]])];
  baixa(`${q}-${new Date().toLocaleDateString('sv')}.csv`, '\ufeff' + l.map(x => x.map(cel).join(';')).join('\r\n'), 'text/csv', 'Planilha baixada');
}

/* histórico inventado, só para apresentar */
function povoa() {
  const N = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gisele', 'Hugo', 'Íris', 'João', 'Karina', 'Lucas'], sab = CARDAPIO.filter(ehPizza).slice(0, 14), out = CARDAPIO.filter(i => i.c === 'porcoes').slice(0, 6), beb = CARDAPIO.filter(i => i.c === 'bebidas' && !i.a && /coca|guaran|suco|água|agua/i.test(i.n)).slice(0, 4), pg = ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro'], lote = []; let n = 0; const rr = k => { n = Math.imul(n ^ (n >>> 15), 2246822519) + 0x6D2B79F5 | 0; return ((n ^ (n >>> 13)) >>> 4) % k; }; n = 7;
  N.forEach((nome, i) => { const f = `(00) 90000-00${String(i + 1).padStart(2, '0')}`, vezes = [9, 7, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1][i], base = [0, 1, 2, 1, 4, 34, 3, 6, 41, 8, 52, 0][i];
    for (let k = 0; k < vezes; k++) { const a = sab[(i * 3 + (k % 3)) % sab.length], b = k % 2 ? sab[(i * 5 + 2) % sab.length] : null, l = [{ id: a.id, id2: b && b.id !== a.id ? b.id : null, tam: k % 4 ? 'g' : 'b', q: 1, obs: '' }]; if (rr(3) === 0) l.push({ id: out[rr(out.length)].id, id2: null, tam: null, q: 1, obs: '', ad: [] }); if (rr(2) === 0) l.push({ id: beb[rr(beb.length)].id, id2: null, tam: null, q: 1, obs: '' }); l.forEach(x => { x.v = precoDe(x); x.nome = nomeDe(x); });
      const d = new Date(); d.setDate(d.getDate() - base - k * 7); d.setHours(18 + rr(5), rr(60), 0, 0); if (d > Date.now()) d.setTime(Date.now() - 36e5 * (1 + rr(3))); const e = rr(4) > 0, s = soma(l), t = e ? taxaDe('Centro') : 0; lote.push({ id: novoId() + i + k, quando: +d, st: 'fim', nome: `${nome} (exemplo)`, fone: f, entrega: e, end: e ? `Rua de exemplo, ${100 + i}, Centro` : '', bairro: 'Centro', taxa: t, desc: 0, cupom: '', total: s + t, pag: pg[rr(4)], tempo: 0, troco: 0, obs: '', canal: 'site', itens: l }); } });
  lote.sort((a, b) => a.quando - b.quando); let k = proxNum(); lote.forEach(p => { p.num = k++; clienteDoPedido(p, { rua: 'Rua de exemplo', numero: p.end.split(', ')[1], bairro: 'Centro', promo: /^\(00\) 90000-00(01|06|09)/.test(p.fone) }); sobe('pedidos/' + p.id, p); }); pedidos = [...pedidos, ...lote].sort((a, b) => a.quando - b.quando); gravar('pedidos', pedidos); $('#pcorpo').innerHTML = ''; painel(); avisa(`${N.length} clientes e ${lote.length} pedidos de exemplo criados`);
}
function precos() {
  if (!$('#bcard')) $('#pcorpo').innerHTML = `<input id="bcard" type="search" placeholder="Buscar item para mudar o preço" aria-label="Buscar item" style="max-width:420px;margin-bottom:14px"><p class="peq" style="margin-bottom:10px">O que você muda aqui já vale no site do cliente.</p><div class="tab" id="tab"></div>`;
  const q = norm(bcard), v = CARDAPIO.filter(i => !q || norm(CATS[i.c] + ' ' + i.n).includes(q)).slice(0, 60);
  $('#tab').innerHTML = v.map(x => { const i = item(x.id), c = (k, r) => `<input inputmode="decimal" data-pr="${i.id},${k}" value="${Number(i[k]).toFixed(2).replace('.', ',')}" aria-label="Preço ${r} de ${esc(i.n)}">`; return `<div><span>${esc(i.n)}<small>${CATS[i.c]}</small></span><span class="pcs">${ehPizza(i) ? tams(i).map(k => `<i>${TAM[k][0]}${c(k, TAM[k][0].toLowerCase())}</i>`).join('') : `<i>Preço${c('p', '')}</i>`}</span><label><input type="checkbox" data-off="${i.id}" ${i.off ? 'checked' : ''}>Esgotado</label></div>`; }).join('') + (v.length === 60 ? '<p class="peq" style="padding:14px 0">Mostrando 60 itens. Use a busca para achar os outros.</p>' : '');
}
function ajustes() { if ($('#faj')) return; $('#pcorpo').innerHTML = `<form class="caixa" id="faj"><h2>Dados da pizzaria</h2><div class="logo"><span class="plogo"></span><div class="acoes"><label class="bt2" style="cursor:pointer">Escolher logo<input type="file" accept="image/*" class="esc flogo"></label><button type="button" class="bt2" data-semlogo hidden>Tirar logo</button></div></div><p class="peq">Use o nome e o logo da pizzaria somente com a autorização dela.</p><div class="campos"><label class="m">Nome<input name="nome" maxlength="40" value="${esc(cfg.nome)}"></label><label class="m">WhatsApp que recebe os pedidos<input name="zap" type="tel" placeholder="DDD e número" value="${esc(cfg.zap)}"></label><label class="p">Abre às<input name="abre" type="time" value="${esc(cfg.abre)}"></label><label class="p">Fecha às<input name="fecha" type="time" value="${esc(cfg.fecha)}"></label><label class="p">Taxa padrão<input name="taxa" inputmode="decimal" value="${Number(cfg.taxa).toFixed(2).replace('.', ',')}"></label><label class="m">Tempo de entrega, em minutos<input name="tent" type="number" min="0" max="300" value="${Number(cfg.tent)}"></label><label class="m">Tempo de retirada, em minutos<input name="tret" type="number" min="0" max="300" value="${Number(cfg.tret)}"></label><label class="m">Pedido mínimo para entrega<input name="minimo" inputmode="decimal" value="${Number(cfg.minimo).toFixed(2).replace('.', ',')}"></label><label class="m">Cidade<input name="cidade" value="${esc(cfg.cidade)}"></label><label class="m">Preço da meio a meio<select name="meio"><option value="maior" ${cfg.meio === 'maior' ? 'selected' : ''}>Sabor de maior valor</option><option value="media" ${cfg.meio === 'media' ? 'selected' : ''}>Média dos dois sabores</option></select></label></div><label class="chk"><input type="checkbox" name="autoImp" ${cfg.autoImp ? 'checked' : ''}>Abrir a impressão quando eu aceitar um pedido</label><p class="peq">Sem número de WhatsApp, o botão do cliente abre a lista de contatos para escolher para quem enviar.</p><div><button class="bt">Salvar dados</button></div></form>`; prevLogo(); }
function prevLogo() { const l = logoOk(cfg.logo); $$('.plogo').forEach(p => p.innerHTML = l ? `<img src="${l}" alt="Logo atual" class="${cfg.logoF === 'r' ? 'red' : ''}">` : 'Sem logo'); $$('[data-semlogo]').forEach(b => b.hidden = !l); }
function editaLogo() {
  if (location.hash === '#painel') { history.replaceState(null, '', '#inicio'); rota(); }
  tela = 'logo'; abre(`<h2 id="dtit">Editar logo e nome</h2><div class="logo" style="margin:20px 0"><span class="plogo"></span><div class="acoes"><label class="bt" style="cursor:pointer">Escolher logo<input type="file" accept="image/*" class="esc flogo"></label><label class="bt2" style="cursor:pointer">Abrir arquivo da marca<input type="file" accept=".json,application/json" class="esc fmarca"></label><button type="button" class="bt2" data-semlogo hidden>Tirar logo</button></div></div>
  <div class="campos"><label>Nome da pizzaria<input id="enome" maxlength="40" value="${esc(cfg.nome)}"></label></div>
  <fieldset style="margin-top:20px"><legend>Formato da logo</legend><div class="seg"><label><input type="radio" name="lform" value="q" ${cfg.logoF === 'r' ? '' : 'checked'}>Quadrada</label><label><input type="radio" name="lform" value="r" ${cfg.logoF === 'r' ? 'checked' : ''}>Redonda</label></div></fieldset>
  <label for="ltam"><b>Tamanho da logo</b></label><input id="ltam" type="range" min="56" max="180" step="4" value="${Number(cfg.logoT) || 88}">
  <p class="peq">Use o nome e a logo da pizzaria somente com a autorização dela.</p><div class="pe"><button class="bt" data-fecha>Ver como ficou</button></div>`, true); prevLogo();
}
async function trocaLogo(f) { // reduz a imagem para caber no banco e abrir rápido
  const u = URL.createObjectURL(f), i = new Image();
  try { i.src = u; await i.decode(); const k = Math.min(1, 512 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); const g = c.getContext('2d'); g.drawImage(i, 0, 0, c.width, c.height); let d = c.toDataURL('image/webp', .85); if (d.length > 190000) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#104042'; g.fillRect(0, 0, c.width, c.height); d = c.toDataURL('image/jpeg', .8); } cfg = { ...cfg, logo: d }; guardaLoja(); prevLogo(); avisa('Logo colocado no site'); }
  catch { avisa('Não consegui abrir essa imagem. Tente uma foto JPG ou PNG.'); } finally { URL.revokeObjectURL(u); }
}
function copia() { if ($('#bkp')) return; $('#pcorpo').innerHTML = `<div class="caixa" id="bkp"><h2>Backup</h2><p>Guarde os clientes, os pedidos, os preços e os dados da pizzaria em um arquivo. Ele abre em qualquer aparelho com este sistema.</p><div class="acoes"><button class="bt" data-exp>Baixar backup</button><label class="bt2" style="cursor:pointer">Abrir backup<input type="file" id="imp" accept=".json,application/json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0"></label></div></div><div class="caixa"><h2>Preparar a apresentação</h2><p>Crie clientes e pedidos inventados para mostrar o histórico cheio, ou apague tudo para começar de novo. Preços e dados da pizzaria continuam.</p><div class="acoes"><button class="bt2" data-povoa>Criar histórico de exemplo</button><button class="bt2" data-zera>Apagar clientes e pedidos</button></div></div>`; }
async function exporta() {
  const t = JSON.stringify({ sistema: 'torre', versao: 2, data: new Date().toISOString(), cfg, over, clientes, pedidos }, null, 1), n = `backup-torre-${new Date().toLocaleDateString('sv')}.json`;
  baixa(n, t, 'application/json', 'Backup baixado');
}
async function baixa(n, t, tipo, ok) {
  try { const d = window.claude?.use && await window.claude.use('downloads'); if (d) { await d.save({ filename: n, data: t }); return avisa(ok); } } catch { return avisa('O arquivo não foi salvo.'); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: tipo })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); avisa(ok);
}
async function importa(f) {
  try { const d = JSON.parse(await f.text()); if (d.sistema !== 'torre' || !Array.isArray(d.pedidos)) throw 0; cfg = { ...PADRAO, ...d.cfg }; over = d.over || {}; Object.values(d.clientes || {}).forEach(c => c && /^\d{8,15}$/.test(c.id) && guardaCliente(c)); const m = new Map(pedidos.map(p => [p.id, p])); d.pedidos.filter(p => p.id && Array.isArray(p.itens)).forEach(p => { m.set(p.id, p); sobe('pedidos/' + p.id, p); }); pedidos = [...m.values()].sort((a, b) => a.quando - b.quando); gravar('pedidos', pedidos); guardaLoja(); redesenha(); avisa(`Backup aberto: ${d.pedidos.length} pedidos`); } catch { avisa('Esse arquivo não é um backup deste sistema.'); }
}
async function marcaDe(f) { // nome e logo de um arquivo, sem mexer em pedidos, clientes e preços
  try { const c = JSON.parse(await f.text()).cfg; if (!c?.nome || (c.logo && !logoOk(c.logo))) throw 0; cfg = { ...cfg, nome: String(c.nome).slice(0, 40), logo: c.logo || '', logoF: c.logoF === 'r' ? 'r' : 'q', logoT: Number(c.logoT) || 88, ...(c.cidade ? { cidade: String(c.cidade).slice(0, 60) } : {}) }; guardaLoja(); fecha(); avisa('Marca colocada no site'); }
  catch { avisa('Esse arquivo não tem uma marca para abrir.'); }
}
let armado = 0;
function zera(b) { if (Date.now() - armado > 5000) { armado = Date.now(); b.textContent = 'Toque de novo para apagar'; return; } armado = 0; pedidos.forEach(p => sobe('pedidos/' + p.id, null)); Object.keys(clientes).forEach(id => sobe('clientes/' + id, null)); clientes = {}; gravar('clientes', clientes); pedidos = []; eu.ids = []; gravar('eu', eu); gravar('pedidos', pedidos); b.textContent = 'Apagar clientes e pedidos'; redesenha(); avisa('Clientes e pedidos apagados'); }
function exemplo() {
  const l = [{ id: 'p-portuguesa', id2: 'p-calabresa', tam: 'g', q: 1, obs: 'sem cebola' }, { id: 'q-fritas-com-mussarela-e-bacon', id2: null, tam: null, q: 1, obs: '' }, { id: 'l-coca-cola-2-litros', id2: null, tam: null, q: 1, obs: '' }].filter(x => item(x.id)); l.forEach(x => { x.v = precoDe(x); x.nome = nomeDe(x); });
  const s = soma(l), t = Number(cfg.taxa); guardaPedido({ id: novoId(), num: proxNum(), quando: Date.now(), st: 'novo', nome: 'Cliente de exemplo', fone: '(00) 00000-0000', entrega: true, end: 'Rua de exemplo, 100, Centro', taxa: t, total: s + t, pag: 'Dinheiro', troco: 200, obs: '', itens: l }); toca();
}
function redesenha() {
  const n = novos(); $('#nnovos').hidden = !n; $('#nnovos').textContent = n; if (!$('#painel').hidden && (aba === 'pedidos' || !document.activeElement?.closest('#pcorpo input, #pcorpo select, #pcorpo details'))) painel();
  if (dlg.open && tela === 'acompanha') { const p = pedidos.find(x => x.id === vendo); if (p) acompanha(vendo); }
}
function rota() { const p = location.hash === '#painel'; $('#painel').hidden = !p; $('#site').hidden = p; $$('.demo a').forEach(a => a.classList.toggle('on', (a.dataset.tela === 'painel') === p)); if (p) { if (dlg.open) fecha(); painel(); scrollTo(0, 0); } }

/* ---------- toques ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return; const d = b.dataset, tem = k => k in d;
  if (tem('tela')) { e.preventDefault(); history.replaceState(null, '', d.tela === 'painel' ? '#painel' : '#inicio'); return rota(); }
  if (tem('rola')) { e.preventDefault(); return $(b.getAttribute('href')).scrollIntoView(); }
  if (b.id === 'pausa') { cfg = { ...cfg, pausa: !cfg.pausa }; guardaLoja(); return avisa(cfg.pausa ? 'O site parou de aceitar pedidos' : 'O site voltou a aceitar pedidos'); }
  if (tem('balcao')) return entraBalcao(d.balcao ? historico().find(c => c.id === d.balcao) : null); if (tem('sairbalcao')) { sairBalcao(); return irPara('#painel'); }
  if (tem('cli')) return ficha(d.cli); if (tem('fcli')) { fcli = d.fcli; return telaClientes(); } if (tem('per')) { per = d.per; nven = 40; return telaVendas(); } if (tem('maisven')) { nven += 60; return telaVendas(); }
  if (tem('imprime')) return imprime(d.imprime); if (tem('csv')) return planilha(d.csv); if (tem('povoa')) return povoa();
  if (tem('novolb')) return void $('#lbs').insertAdjacentHTML('beforeend', telaEntrega.lb({ n: '', v: 0 })); if (tem('novolc')) return void $('#lcs').insertAdjacentHTML('beforeend', telaEntrega.lc({ c: '', t: 'p' })); if (tem('tira')) return b.closest('.lin').remove();
  if (tem('apcli')) { if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Toque de novo para apagar tudo deste cliente'; return; } const id = d.apcli; pedidos.filter(p => chaveCli(p.fone) === id).forEach(p => sobe('pedidos/' + p.id, null)); pedidos = pedidos.filter(p => chaveCli(p.fone) !== id); gravar('pedidos', pedidos); delete clientes[id]; gravar('clientes', clientes); sobe('clientes/' + id, null); fecha(); painel(); return avisa('Cadastro apagado'); }
  if (tem('instala')) return instala();
  if (tem('editar')) return editaLogo(); if (tem('fecha')) return fecha(); if (tem('montar')) return montar(null, d.montar || undefined); if (tem('sacola')) return verSacola(); if (tem('pedidos')) return meus(); if (tem('fechar')) return fechar();
  if (tem('cat')) { cat = d.cat; filtro = ''; busca = $('#busca').value = ''; quantos = 16; lista(); return $('#cardapio').scrollIntoView(); }
  if (tem('filtro')) { filtro = filtro === d.filtro ? '' : d.filtro; quantos = 16; return lista(); }
  if (b.id === 'mais') { quantos += 24; return lista(); } if (tem('item')) return abreItem(d.item);
  if (tem('alvo')) { mt.alvo = +d.alvo; mt.busca = ''; return refaz(`[data-alvo="${d.alvo}"]`); }
  if (tem('sab')) { if (mt.meio && mt.alvo === 2) mt.id2 = d.sab; else mt.id = d.sab; refaz(); if (innerWidth <= 900) dlg.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (tem('mq')) { mt.q = Math.min(20, Math.max(1, mt.q + +d.mq)); return refaz(`[data-mq="${d.mq}"]`); } if (tem('uq')) { um.q = Math.min(99, Math.max(1, um.q + +d.uq)); um.aberto = !!$('.adic')?.open; const s = dlg.scrollTop; htmlItem(); dlg.scrollTop = s; return; }
  if (tem('poe')) return poe(mt); if (tem('poeum')) return poe({ ...um, obs: [um.sem.length ? 'Sem ' + um.sem.join(', ').toLowerCase() : '', um.obs.trim()].filter(Boolean).join('. ') });
  if (tem('sq')) { const [n, q] = d.sq.split(',').map(Number); sacola[n].q += q; if (sacola[n].q < 1) sacola.splice(n, 1); return verSacola(); }
  if (tem('ver')) return acompanha(d.ver);
  if (tem('denovo')) { const p = pedidos.find(x => x.id === d.denovo); p.itens.forEach(l => { if (item(l.id)) sacola.push({ id: l.id, id2: l.id2 || null, tam: l.tam || null, q: l.q, obs: l.obs || '', ad: l.ad || [] }); }); return verSacola(); }
  if (tem('aba')) { aba = d.aba; $('#pcorpo').innerHTML = ''; return painel(); }
  if (tem('min')) { const p = pedidos.find(x => x.id === d.min); if (!p) return; mins[p.id] = !ehMin(p); guardaMins(); return $(`[data-min="${p.id}"]`)?.focus({ preventScroll: true }); }
  if (tem('mtodos')) { noQuadro().forEach(p => mins[p.id] = d.mtodos === '1'); guardaMins(); return $('[data-mtodos]')?.focus({ preventScroll: true }); }
  if (tem('st')) { const [id, st] = d.st.split(','), p = pedidos.find(x => x.id === id); if (p) { guardaPedido({ ...p, st }); if (st === 'preparo' && cfg.autoImp) imprime(id); } return; }
  if (b.id === 'som') { som = !som; if (som) { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); toca(); } b.setAttribute('aria-pressed', som); b.textContent = som ? 'Som ligado' : 'Ligar o som'; return; }
  if (b.id === 'exemplo') return exemplo(); if (tem('semlogo')) { cfg = { ...cfg, logo: '' }; guardaLoja(); prevLogo(); return avisa('Logo retirado'); } if (tem('exp')) return exporta(); if (tem('zera')) return zera(b);
});
document.addEventListener('input', e => {
  const t = e.target; if (t.id === 'busca') { busca = t.value; quantos = 16; filtro = ''; lista(); } else if (t.id === 'msab') { mt.busca = t.value; listaSab(); } else if (t.id === 'mobs') (tela === 'montar' ? mt : um).obs = t.value; else if (t.id === 'bcli') { bcli = t.value; telaClientes(); } else if (t.form?.id === 'ffecha' && ['bairro', 'cupom'].includes(t.name)) totais(); else if (balcao && t.name === 'fone') { const c = clientes[chaveCli(t.value)], f = t.form; if (c && !f.nome.value) { ['nome', 'rua', 'numero', 'bairro', 'ref'].forEach(k => { if (c[k]) f[k].value = c[k]; }); totais(); avisa(`Cliente encontrado: ${c.nome}`); } } else if (t.id === 'bcard') { bcard = t.value; precos(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'nota') { const c = historico().find(x => x.id === vendo); if (c) { const { peds, n, gasto, ult, ...so } = c; guardaCliente({ ...so, nota: t.value.trim() }); avisa('Anotação salva'); } }
  else if (t.dataset.comp) { const n = t.dataset.comp, s = dlg.scrollTop; um.sem = t.checked ? um.sem.filter(x => x !== n) : [...um.sem, n]; um.aberto = true; htmlItem(); dlg.scrollTop = s; $$('[data-comp]').find(x => x.dataset.comp === n)?.focus({ preventScroll: true }); }
  else if (t.dataset.ad) { um.ad = t.checked ? [...um.ad, t.dataset.ad] : um.ad.filter(n => n !== t.dataset.ad); um.aberto = true; const n = t.dataset.ad, s = dlg.scrollTop; htmlItem(); dlg.scrollTop = s; $(`[data-ad="${n}"]`).focus({ preventScroll: true }); }
  else if (t.name === 'lform') { cfg = { ...cfg, logoF: t.value }; guardaLoja(); prevLogo(); } else if (t.id === 'ltam') { cfg = { ...cfg, logoT: +t.value }; guardaLoja(); } else if (t.id === 'enome') { cfg = { ...cfg, nome: t.value.trim() || PADRAO.nome }; guardaLoja(); }
  else if (t.name === 'tam') { mt.tam = t.value; acertaTam(); refaz('[name=tam]:checked'); } else if (t.name === 'meio' && t.type === 'radio') { mt.meio = t.value === '1'; mt.alvo = mt.meio ? 2 : 1; refaz('[name=meio]:checked'); } else if (t.form?.id === 'ffecha') totais();
  else if (t.dataset.pr) { const [id, k] = t.dataset.pr.split(','), v = Number(t.value.replace(/\./g, '').replace(',', '.')); if (v > 0) { over[id] = { ...over[id], [k]: v }; guardaLoja(); avisa('Preço atualizado no site'); } else { t.value = Number(item(id)[k]).toFixed(2).replace('.', ','); avisa('Digite um preço, como 45,90.'); } }
  else if (t.dataset.off) { over[t.dataset.off] = { ...over[t.dataset.off], off: t.checked }; guardaLoja(); avisa(t.checked ? 'Marcado como esgotado' : 'Voltou para o cardápio'); } else if (t.classList.contains('flogo') && t.files[0]) { trocaLogo(t.files[0]); t.value = ''; } else if (t.id === 'imp' && t.files[0]) { importa(t.files[0]); t.value = ''; } else if (t.classList.contains('fmarca') && t.files[0]) { marcaDe(t.files[0]); t.value = ''; }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'fent') { e.preventDefault(); cfg = { ...cfg, bairros: $$('[data-lb]').map(l => { const i = $$('input', l); return { n: i[0].value.trim(), v: num(i[1].value) }; }).filter(b => b.n), cupons: $$('[data-lc]').map(l => { const i = $$('input', l), t = $('select', l).value, v = num(i[1].value); return { c: i[0].value.trim().toUpperCase(), t, v: t === 'p' ? Math.min(100, v) : v, min: num(i[2].value) }; }).filter(c => c.c && c.v) }; guardaLoja(); return avisa('Bairros e cupons salvos'); }
  if (e.target.id !== 'faj') return; e.preventDefault(); const f = e.target, tx = Number(f.taxa.value.replace(',', '.')); cfg = { ...cfg, nome: f.nome.value.trim() || PADRAO.nome, zap: f.zap.value.trim(), abre: f.abre.value || PADRAO.abre, fecha: f.fecha.value || PADRAO.fecha, taxa: tx >= 0 ? tx : 0, tent: Math.max(0, +f.tent.value || 0), tret: Math.max(0, +f.tret.value || 0), minimo: num(f.minimo.value), autoImp: f.autoImp.checked, cidade: f.cidade.value.trim(), meio: f.meio.value }; guardaLoja(); avisa('Dados salvos'); });
addEventListener('hashchange', rota);

aplicaCfg(); destaques(); lista(); contaSacola(); rota(); redesenha();
