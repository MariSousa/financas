// Leitura do extrato da conta Nubank (PDF). Tudo acontece no aparelho.
const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const VALOR = /^[+-]?\s*\d{1,3}(\.\d{3})*,\d{2}$/;
const emCentavos = t => Number(t.replace(/\D/g, ''));

async function linhasDoPdf(arquivo) {
  const pdfjs = await import('./vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false });
  const pdf = await tarefa.promise;
  const linhas = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n);
    const largura = pagina.getViewport({ scale: 1 }).width;
    const itens = (await pagina.getTextContent()).items
      .filter(i => i.str.trim())
      .map(i => ({ texto: i.str.trim(), x: i.transform[4] / largura, y: i.transform[5] }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    let linha = [];
    for (const item of itens) {
      if (linha.length && Math.abs(linha[0].y - item.y) > 3) { linhas.push(linha); linha = []; }
      linha.push(item);
    }
    if (linha.length) linhas.push(linha);
  }
  await tarefa.destroy();
  return linhas.map(l => l.sort((a, b) => a.x - b.x));
}

function interpretarNubank(linhas) {
  const lancamentos = [];
  const esperado = {};
  let data = null, entrada = null, atual = null, titular = null;

  for (const linha of linhas) {
    const tudo = linha.map(i => i.texto).join(' ');
    titular ||= tudo.match(/•••\.\d{3}\.\d{3}-••/)?.[0];
    if (tudo.startsWith('O saldo líquido')) break;

    const ultimo = linha[linha.length - 1];
    const temValor = ultimo.x > 0.7 && VALOR.test(ultimo.texto);
    const dia = tudo.match(/^(\d{2}) ([A-Z]{3}) (\d{4})\b/);
    if (dia && MESES.includes(dia[2])) {
      data = `${dia[3]}-${String(MESES.indexOf(dia[2]) + 1).padStart(2, '0')}-${dia[1]}`;
    }

    const total = tudo.match(/Total de (entradas|saídas)/);
    if (total && temValor) {
      if (data) { entrada = total[1] === 'entradas'; atual = null; }
      else esperado[total[1]] = emCentavos(ultimo.texto); // resumo no topo do extrato
      continue;
    }
    if (!data || entrada === null) continue;

    const rotulo = linha.filter(i => i.x > 0.17 && i.x < 0.41);
    const detalhe = linha.filter(i => i.x >= 0.41 && i.x < 0.55).map(i => i.texto).join(' ');
    if (rotulo.length && temValor) {
      atual = { data, entrada, valor: emCentavos(ultimo.texto), rotulo: rotulo.map(i => i.texto).join(' '), detalhe };
      lancamentos.push(atual);
    } else if (atual && detalhe && !rotulo.length) {
      atual.detalhe += ' ' + detalhe; // nome que continua na linha de baixo
    }
  }

  if (!lancamentos.length || esperado.entradas === undefined || esperado.saídas === undefined) {
    throw new Error('Não reconheci este PDF. Por enquanto só leio o extrato da conta Nubank.');
  }
  // Só importa se a soma bater com os totais informados pelo banco
  const somar = e => lancamentos.filter(l => l.entrada === e).reduce((s, l) => s + l.valor, 0);
  if (somar(true) !== esperado.entradas || somar(false) !== esperado.saídas) {
    throw new Error('A soma lida não bate com os totais do extrato. Nada foi importado.');
  }
  return classificar(lancamentos, titular);
}

const REGRAS = [
  [/droga|farm[aá]cia|terapia|sa[uú]de|cl[ií]nica/i, 'Saúde'],
  [/food|ifood|restaurante|mercadinho|supermercado|padaria|lanch/i, 'Alimentação'],
  [/\buber\b|posto|combust/i, 'Transporte'],
  [/claro|vivo|\btim\b|energia|[aá]gua|internet fibra/i, 'Contas'],
  [/receita federal|prefeitura|detran/i, 'Impostos']
];

function classificar(lancamentos, titular) {
  const repetidos = {};
  return lancamentos.map(l => {
    const nome = l.detalhe.split(' - ')[0].trim();
    let tipo = l.entrada ? 'entrada' : 'saida';
    let categoria = l.entrada ? 'Renda extra' : REGRAS.find(([r]) => r.test(nome))?.[1] || 'Outros';
    if (/^(Aplicação|Resgate) /.test(l.rotulo)) {
      tipo = 'mov';
      categoria = l.entrada ? 'Resgate' : 'Aplicação';
    } else if (titular && l.detalhe.includes(titular)) {
      tipo = 'mov';
      categoria = l.entrada ? 'De outra conta minha' : 'Para outra conta minha';
    } else if (/^Pagamento de fatura/.test(l.rotulo)) categoria = 'Cartão de crédito';
    else if (/^Pagamento de boleto/.test(l.rotulo)) categoria = 'Contas';

    // O id identifica a transação, para não duplicar ao reimportar o mesmo período
    const chave = [l.data, l.entrada ? 'e' : 's', l.valor, l.rotulo, nome].join('|');
    repetidos[chave] = (repetidos[chave] || 0) + 1;
    return {
      id: `nu|${chave}|${repetidos[chave]}`,
      tipo, categoria, valor: l.valor, data: l.data,
      descricao: (nome || l.rotulo).slice(0, 60)
    };
  });
}
