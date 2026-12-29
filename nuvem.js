/*
  Sincronização com o Firebase.

  Cada lançamento, caixinha, conta etc. vira um documento separado na nuvem.
  Assim, se os dois anotarem coisas diferentes ao mesmo tempo, nada se perde.
  Só quando os dois editam o MESMO item vale a última gravação.
*/

const VERSAO_FIREBASE = "13.5.1";
const LISTAS = ["movimentacoes", "caixinhas", "contas", "dividas", "categorias"];

let colecao = null;                  // onde os itens ficam no banco de dados
let itensNaNuvem = new Map();        // última versão conhecida: id -> texto JSON
let nuvemPronta = false;             // só grava depois de ter lido a nuvem
let atualizacaoPendente = null;      // chegou algo enquanto um formulário estava aberto
let pararDeOuvir = null;

// Transforma o "banco" do app em uma lista de itens separados
function separarEmItens(origem) {
  const itens = new Map();
  Object.entries(origem.perfis).forEach(([perfil, conteudo]) => {
    const guardar = (lista, chave, valor) => itens.set(`${perfil}__${lista}__${chave}`, JSON.stringify(valor));
    LISTAS.forEach((lista) => conteudo[lista].forEach((item) => guardar(lista, item.id, item)));
    if (JSON.stringify(conteudo.meta) !== JSON.stringify(dadosVazios().meta)) guardar("meta", "meta", conteudo.meta);
  });
  return itens;
}

// Faz o caminho contrário: monta o "banco" a partir dos itens da nuvem
function juntarItens(itens) {
  const perfis = {};
  Object.keys(PERFIS).forEach((chave) => (perfis[chave] = { ...dadosVazios(), categorias: [] }));

  [...itens.keys()].sort().forEach((id) => {
    const [perfil, lista] = id.split("__");
    if (!perfis[perfil]) return;
    const valor = JSON.parse(itens.get(id));
    if (LISTAS.includes(lista)) perfis[perfil][lista].push(valor);
    if (lista === "meta") perfis[perfil].meta = valor;
  });
  // Aba sem categorias na nuvem começa com as iniciais
  Object.values(perfis).forEach((p) => p.categorias.length || (p.categorias = dadosVazios().categorias));
  return { perfilAtivo: banco.perfilAtivo, perfis }; // a aba aberta é de cada aparelho
}

// Envia só o que mudou desde a última vez
function enviarParaNuvem() {
  if (!nuvemPronta) return;
  const atuais = separarEmItens(banco);
  const mudancas = [];
  atuais.forEach((json, id) => itensNaNuvem.get(id) !== json && mudancas.push([id, json]));
  itensNaNuvem.forEach((_, id) => !atuais.has(id) && mudancas.push([id, null]));
  itensNaNuvem = atuais;

  // O Firestore aceita no máximo 500 gravações por lote
  for (let i = 0; i < mudancas.length; i += 450) {
    const lote = firebase.firestore().batch();
    mudancas.slice(i, i + 450).forEach(([id, json]) => {
      if (json === null) lote.delete(colecao.doc(id));
      else lote.set(colecao.doc(id), { json });
    });
    lote.commit().catch((erro) => {
      console.error(erro);
      alert("A nuvem recusou a gravação. Recarregue a página e confira o último lançamento.");
    });
  }
}

function estaEditando() {
  // (só conta o cursor dentro de um campo; o botão "Salvar meta" não segura a atualização)
  return elemento("janela").open || document.activeElement.matches("#formulario-meta input");
}

// Não troca os dados no meio de um preenchimento: espera terminar
function aplicarPendente() {
  if (!atualizacaoPendente || estaEditando()) return;
  itensNaNuvem = atualizacaoPendente;
  atualizacaoPendente = null;
  banco = juntarItens(itensNaNuvem);
  dados = banco.perfis[banco.perfilAtivo];
  localStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(banco));
  desenharTela();
}

function mostrarLogin(mensagem, mostrarBotao) {
  elemento("tela-login").hidden = false;
  elemento("mensagem-login").textContent = mensagem;
  elemento("botao-entrar").hidden = !mostrarBotao;
}

function ouvirNuvem() {
  pararDeOuvir = colecao.onSnapshot({ includeMetadataChanges: true }, (resposta) => {
    const doCache = resposta.metadata.fromCache;
    // Sem internet e sem cópia local ainda: espera, para não achar que está tudo vazio
    if (!nuvemPronta && resposta.empty && doCache) return mostrarLogin("Aguardando internet...", false);

    elemento("estado-nuvem").textContent =
      resposta.metadata.hasPendingWrites ? "Aguardando envio" : doCache ? "Sem conexão" : "Sincronizado";
    atualizacaoPendente = new Map(resposta.docs.map((doc) => [doc.id, doc.data().json]));
    nuvemPronta = true;
    elemento("tela-login").hidden = true;
    aplicarPendente();
  }, (erro) => {
    console.error(erro);
    nuvemPronta = false;
    const semAcesso = erro.code === "permission-denied";
    firebase.auth().signOut().then(() => mostrarLogin(
      semAcesso ? "Este e-mail não tem acesso. Confira as regras ou entre com outro." : "Não foi possível conectar.", true));
  });
}

function carregarScript(endereco) {
  return new Promise((resolver, rejeitar) => {
    const script = document.createElement("script");
    script.src = endereco;
    script.onload = resolver;
    script.onerror = rejeitar;
    document.head.appendChild(script);
  });
}

async function iniciarNuvem() {
  document.body.classList.add("online");
  elemento("botao-exemplo").hidden = true; // dados de mentira não vão para a nuvem
  mostrarLogin("Conectando...", false);

  try {
    for (const parte of ["app", "auth", "firestore"]) {
      await carregarScript(`https://www.gstatic.com/firebasejs/${VERSAO_FIREBASE}/firebase-${parte}-compat.js`);
    }
  } catch (erro) {
    return mostrarLogin("Sem internet para conectar. Tente de novo em instantes.", false);
  }

  firebase.initializeApp(CONFIG_FIREBASE);
  const banco_de_dados = firebase.firestore();
  try {
    // guarda uma cópia no aparelho para funcionar sem internet
    await banco_de_dados.enablePersistence({ synchronizeTabs: true });
  } catch (erro) {
    console.warn("Sem cópia offline neste navegador:", erro);
  }
  colecao = banco_de_dados.collection("itens");

  elemento("botao-entrar").addEventListener("click", () => {
    firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider())
      .catch((erro) => mostrarLogin(`Não foi possível entrar (${erro.code}).`, true));
  });
  elemento("botao-sair").addEventListener("click", () => {
    firebase.auth().signOut().then(() => {
      localStorage.removeItem(CHAVE_ARMAZENAMENTO);
      location.reload();
    });
  });

  firebase.auth().onAuthStateChanged((usuario) => {
    if (pararDeOuvir) pararDeOuvir();
    nuvemPronta = false;
    elemento("botao-sair").hidden = !usuario;
    if (!usuario) {
      if (elemento("botao-entrar").hidden) mostrarLogin("Entre com o seu e-mail Google.", true);
      return;
    }
    mostrarLogin("Carregando...", false);
    ouvirNuvem();
  });
}

elemento("janela").addEventListener("close", aplicarPendente);
elemento("formulario-meta").addEventListener("focusout", () => setTimeout(aplicarPendente));

if (CONFIG_FIREBASE) iniciarNuvem();

// Guarda os arquivos do app no aparelho para abrir sem internet (só funciona no link publicado)
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js");
}
