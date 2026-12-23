const CHAVE = 'financas.v1';
const CATEGORIAS = {
  saida: ['Alimentação', 'Moradia', 'Transporte', 'Saúde', 'Lazer', 'Compras', 'Contas', 'Cartão de crédito', 'Impostos', 'Educação', 'Outros'],
  entrada: ['Salário', 'Renda extra', 'Presente', 'Outros'],
  mov: ['Aplicação', 'Resgate', 'De outra conta minha', 'Para outra conta minha']
};
const $ = id => document.getElementById(id);
const moeda = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hoje = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const valido = i => i && typeof i.id === 'string' && ['saida', 'entrada', 'mov'].includes(i.tipo)
  && Number.isSafeInteger(i.valor) && i.valor > 0 && typeof i.categoria === 'string'
  && typeof i.descricao === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(i.data);

let itens = carregar();
let mes = hoje().slice(0, 7);
let editando = null;
let centavos = 0;

function carregar() {
  try { return (JSON.parse(localStorage.getItem(CHAVE)) || []).filter(valido); }
  catch { return []; }
}

function gravar(novos) {
  try { localStorage.setItem(CHAVE, JSON.stringify(novos)); }
  catch { alert('Não foi possível salvar. Verifique o espaço do aparelho.'); return false; }
  itens = novos;
  desenhar();
  return true;
}

function el(tag, texto, classe) {
  const e = document.createElement(tag);
  if (texto) e.textContent = texto;
  if (classe) e.className = classe;
  return e;
}

const soma = lista => lista.reduce((s, i) => s + ({ entrada: 1, saida: -1, mov: 0 })[i.tipo] * i.valor, 0);

function desenhar() {
  const [a, m] = mes.split('-').map(Number);
  $('mes').textContent = new Date(a, m - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const doMes = itens.filter(i => i.data.startsWith(mes)).sort((x, y) => y.data.localeCompare(x.data));
  const entradas = doMes.filter(i => i.tipo === 'entrada');
  const saidas = doMes.filter(i => i.tipo === 'saida');
  const saldo = soma(doMes);
  $('saldo').textContent = moeda(saldo);
  $('saldo').className = saldo < 0 ? 'neg' : '';
  $('entradas').textContent = moeda(soma(entradas));
  $('saidas').textContent = moeda(-soma(saidas) || 0);
  $('acumulado').textContent = 'Acumulado até o fim do mês: ' + moeda(soma(itens.filter(i => i.data.slice(0, 7) <= mes)));

  const guardado = doMes.filter(i => i.tipo === 'mov')
    .reduce((s, i) => s + ({ 'Aplicação': i.valor, 'Resgate': -i.valor }[i.categoria] || 0), 0);
  $('guardado').hidden = !guardado;
  $('guardado').textContent = (guardado > 0 ? 'Guardado na reserva: ' : 'Retirado da reserva: ') + moeda(Math.abs(guardado));

  const totais = {};
  saidas.forEach(i => totais[i.categoria] = (totais[i.categoria] || 0) + i.valor);
  const total = -soma(saidas);
  $('blocoCategorias').hidden = !total;
  $('categorias').replaceChildren(...Object.entries(totais).sort((x, y) => y[1] - x[1]).map(([nome, v]) => {
    const li = el('li'), linha = el('div'), barra = el('div', '', 'barra');
    linha.append(el('span', nome), el('span', `${moeda(v)} · ${Math.round(v / total * 100)}%`));
    barra.style.width = v / total * 100 + '%';
    li.append(linha, barra);
    return li;
  }));

  $('vazio').hidden = doMes.length > 0;
  $('lista').replaceChildren(...doMes.map(i => {
    const li = el('li'), botao = el('button'), info = el('span', i.descricao || i.categoria);
    const dia = i.data.slice(8) + '/' + i.data.slice(5, 7);
    info.append(el('small', i.descricao ? `${dia} · ${i.categoria}` : dia));
    botao.append(info, el('b', { entrada: '+ ', saida: '− ', mov: '↔ ' }[i.tipo] + moeda(i.valor), { entrada: 'pos', mov: 'mov' }[i.tipo]));
    botao.onclick = () => abrir(i);
    li.append(botao);
    return li;
  }));
}

const tipoAtual = () => $('form').elements.tipo.value;

function preencherCategorias(escolhida) {
  const opcoes = CATEGORIAS[tipoAtual()];
  $('categoria').replaceChildren(...opcoes.map(c => new Option(c)));
  if (opcoes.includes(escolhida)) $('categoria').value = escolhida;
}

function abrir(item) {
  editando = item || null;
  $('form').elements.tipo.value = item?.tipo || 'saida';
  preencherCategorias(item?.categoria);
  centavos = item?.valor || 0;
  $('valor').value = moeda(centavos);
  $('descricao').value = item?.descricao || '';
  // Em outro mês, sugere o primeiro dia dele para o lançamento aparecer na tela
  $('data').value = item?.data || (hoje().startsWith(mes) ? hoje() : mes + '-01');
  $('excluir').hidden = !item;
  $('erro').textContent = '';
  $('dialogo').showModal();
  $('valor').focus();
  cursorNoFim();
}

$('valor').oninput = e => {
  centavos = Number(e.target.value.replace(/\D/g, '').slice(0, 11));
  e.target.value = moeda(centavos);
};
$('form').elements.tipo.forEach(r => r.onchange = () => preencherCategorias());

$('form').onsubmit = e => {
  e.preventDefault();
  if (!centavos) return $('erro').textContent = 'Informe um valor.';
  if (!$('data').value) return $('erro').textContent = 'Informe a data.';
  const item = {
    id: editando?.id || Date.now().toString(36) + Math.random().toString(36).slice(2),
    tipo: tipoAtual(), valor: centavos, categoria: $('categoria').value,
    descricao: $('descricao').value.trim(), data: $('data').value
  };
  const anterior = mes;
  mes = item.data.slice(0, 7);
  if (gravar([...itens.filter(i => i.id !== item.id), item])) {
    $('dialogo').close();
    navigator.storage?.persist?.();
  } else mes = anterior;
};

$('excluir').onclick = () => {
  if (confirm('Excluir este lançamento?') && gravar(itens.filter(i => i.id !== editando.id))) $('dialogo').close();
};
$('cancelar').onclick = () => $('dialogo').close();
$('novo').onclick = () => abrir();

function mudarMes(passo) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + passo);
  mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  desenhar();
}
$('anterior').onclick = () => mudarMes(-1);
$('proximo').onclick = () => mudarMes(1);

$('exportar').onclick = () => {
  const link = el('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(itens)], { type: 'application/json' }));
  link.download = `financas-${hoje()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
$('importar').onclick = () => $('arquivo').click();
$('arquivo').onchange = async e => {
  const arquivo = e.target.files[0];
  e.target.value = '';
  if (!arquivo) return;
  try {
    const dados = JSON.parse(await arquivo.text());
    if (!Array.isArray(dados) || !dados.every(valido)) throw 0;
    if (confirm(`Substituir os dados atuais por ${dados.length} lançamento(s) do backup?`)) gravar(dados);
  } catch { alert('Arquivo de backup inválido.'); }
};

$('extrato').onclick = () => $('pdf').click();
$('pdf').onchange = async e => {
  const arquivos = [...e.target.files];
  e.target.value = '';
  if (!arquivos.length) return;
  const botao = $('extrato');
  botao.disabled = true;
  botao.textContent = 'Lendo…';
  try {
    const lidos = [];
    for (const arquivo of arquivos) lidos.push(...interpretarNubank(await linhasDoPdf(arquivo)));
    const conhecidos = new Set(itens.map(i => i.id));
    const novos = [];
    for (const l of lidos) {
      if (conhecidos.has(l.id)) continue;
      conhecidos.add(l.id);
      // Repete a classificação que você já corrigiu para o mesmo nome
      const igual = l.tipo !== 'mov' && itens.findLast(i => i.id.startsWith('nu|') && i.descricao === l.descricao
        && i.id.split('|')[2] === l.id.split('|')[2]);
      novos.push(igual ? { ...l, tipo: igual.tipo, categoria: igual.categoria } : l);
    }
    if (novos.length) {
      mes = novos.map(i => i.data).sort().at(-1).slice(0, 7);
      if (!gravar([...itens, ...novos])) return;
      navigator.storage?.persist?.();
    }
    alert(`${novos.length} lançamento(s) importado(s). ${lidos.length - novos.length} já existiam.`);
  } catch (erro) {
    console.error(erro);
    alert(erro.message);
  } finally {
    botao.disabled = false;
    botao.textContent = 'Importar extrato (PDF)';
  }
};

desenhar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

// O valor é digitado como em caixa eletrônico: o cursor fica sempre no fim
const cursorNoFim = () => { const v = $('valor'); v.setSelectionRange(v.value.length, v.value.length); };
['focus', 'click', 'keyup'].forEach(t => $('valor').addEventListener(t, () => { cursorNoFim(); requestAnimationFrame(cursorNoFim); }));
