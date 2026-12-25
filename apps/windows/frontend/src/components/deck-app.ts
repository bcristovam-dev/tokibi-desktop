// @ts-nocheck
/**
 * Aba "ESP32 Deck": port quase literal do preview aprovado v14
 * (previews/esp32-agents-deck/esp32-agents-deck-preview-v14.html), com o mesmo HTML, CSS (escopado em `.dk`) e
 * a mesma lógica de telas. O que muda em relação ao preview:
 *  - os agentes vêm dos hooks reais (`get_deck_agents`); o botão da ilha alterna para os dados de exemplo do v14;
 *  - ações que ainda não têm backend (responder, interromper, gravar firmware, Wi-Fi...) avisam em vez de fingir;
 *  - o pet (deck-pet.ts) usa a arte comprada (Succubus/Bloodmoon) lida de public/pets, que não vai para o Git.
 * O arquivo não usa tipos de propósito: é a mesma lógica do preview, para poder comparar linha a linha.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { diabreteSvg, fnv } from "./deck-art";
import { createSteadyTimer } from "../services/steady-timer";
import { createPetDeck } from "./deck-pet";

/** Agente como o backend entrega. */
export interface DeckLiveAgent {
  name: string;
  provider: string;
  status: string;
  pose: string;
  doing: string;
  minutes: number;
  level: number;
  idleSec: number;
}
/** Resposta de `get_deck_agents`. */
export interface DeckLiveState {
  now: number;
  hooks: { total: number; lastAt: number; lastProvider: string; lastKind: string; lastProject: string };
  agents: DeckLiveAgent[];
  /** Leitor local do OpenBot (opcional): só informa se está ligado. */
  openbot?: { enabled: boolean };
}
/** Controle da aba montada. */
export interface DeckApp {
  /** Informa se a aba está visível (ajusta o tamanho da tela da placa). */
  setActive(active: boolean): void;
  /** Reaproveita a mesma instância do Deck na área Pet do Painel. */
  setPetView(active: boolean): void;
  /** Entrega o retrato mais recente dos agentes (ou o erro de leitura). */
  setLive(state: DeckLiveState | null, error?: string): void;
}

const PROVIDER_NAME = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI", copilot: "Copilot", antigravity: "Antigravity", chatgpt: "ChatGPT", openbot: "OpenBot" };
/** Textos do backend (ASCII, feitos para a placa) em português com acento. */
const DOING_NAME = { "pede permissao": "pede permissão", "usando ferramenta": "usando ferramenta", "quer atencao": "quer atenção", pensando: "pensando", interrompido: "interrompido" };

/**
 * Monta o módulo dentro de `root`.
 * @param root Elemento que recebe a aba (ganha a classe `dk`).
 * @param openDevices Abre a configuração real da conexão no Painel.
 */
export function mountDeckApp(root: HTMLElement, openDevices: () => void): DeckApp {
root.classList.add("dk");
root.innerHTML = `<div class="islandwrap"><div class="island" id="island"></div></div>
<div class="banner demobar" id="demobar" hidden></div>
<main class="page"><div class="ph" id="head"></div><div id="body"></div></main>
<div id="openbot-holder" hidden></div>
<footer class="note" id="deck-footer" hidden><span id="deck-device-meta">ESP32-S3 ES3C35P · 480×320</span><span id="foot2"></span></footer>
<div class="toastwrap"><div id="toast" role="status"></div></div>`;
let active = false;
let groupBeforePet: string | null = null;
/** Estado vindo dos hooks reais. */
const live = { agents: [], hooks: null, now: 0, fetchedAt: 0, error: "", sig: "" };
const pet = (o) => diabreteSvg(o);

/* ===================== Pet (arte comprada lida de public/pets, fora do Git) ===================== */
const PetDeck = createPetDeck();
/* Ponte com a placa: manda o estado do pet e busca o que ela pediu (toques, fim do Brincar e o hello). Roda mesmo com a aba fechada. */
if (isTauri()) {
  let bridgeBusy = false;
  /** A placa já falou com o app nesta sessão; sem placa, a janela escondida não precisa manter o ritmo. */
  let boardSeen = false;
  const bridgeTick = async () => {
    if (bridgeBusy) return;
    bridgeBusy = true;
    try {
      PetDeck.idleStep();
      let rounds = 0, changed = true;
      while (changed && rounds++ < 3) {
        const events = await invoke("deck_pet_exchange", { state: PetDeck.bridgeState() });
        changed = false;
        for (const e of events as any[]) if (PetDeck.fromBoard(e)) changed = true;
        if ((events as any[]).length > 0 && !boardSeen) { boardSeen = true; syncBridgeTimer(); }
      }
    } catch {
      /* sem backend ou sem permissão: o pet segue sem a placa */
    } finally {
      bridgeBusy = false;
    }
  };
  const hiddenBridge = createSteadyTimer(() => void bridgeTick(), 1500);
  const syncBridgeTimer = (): void => hiddenBridge(document.hidden && boardSeen);
  document.addEventListener("visibilitychange", syncBridgeTimer);
  window.setInterval(() => { if (!document.hidden || !boardSeen) void bridgeTick(); }, 700);
}

/* ===================== Ícones ===================== */
/** Traçados do conjunto de ícones (viewBox 24×24). */
const ICONS={agents:"M3 15c3 3 15 3 18 0l-2 4H5zM12 3c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-4 4-7z",heart:"M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z",chip:"M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",sliders:"M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6",pause:"M9 5v14M15 5v14",play:"M7 5l12 7-12 7z",usb:"M12 21V3M9 6l3-3 3 3M7 10v3l5 3M17 8v3l-5 3",wifi:"M3 9a14 14 0 0 1 18 0M6.5 13a9 9 0 0 1 11 0M10 16.5a4 4 0 0 1 4 0M12 20h0",bt:"M7 7l10 10-5 4V3l5 4L7 17",lock:"M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",hand:"M8 13V5a1.5 1.5 0 0 1 3 0v6M11 10a1.5 1.5 0 0 1 3 0v2M14 11a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6c-3 0-4-2-7-6a1.6 1.6 0 0 1 2.5-2L8 15",sun:"M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.500 17.5L5 19",moon:"M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z",cpu:"M5 5h14v14H5zM9 9h6v6H9z",refresh:"M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5",wave:"M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0",term:"M4 5h16v14H4zM7 9l3 3-3 3M12 15h5",phone:"M8 3h8v18H8zM11 18h2",screen:"M3 5h18v12H3zM9 21h6",top:"M3 4h18v16H3zM8 4v4h8V4",bottom:"M3 4h18v16H3zM8 20v-4h8v4",plus:"M12 5v14M5 12h14",stop:"M7 7h10v10H7z",close:"M6 6l12 12M18 6L6 18",spark:"M12 3l2 6 6 3-6 2-2 7-2-7-6-2 6-3z",search:"M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM16 16l5 5",list:"M8 6h12M8 12h12M8 18h12M4 6h0M4 12h0M4 18h0",gear:"M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.6l2 2M16.400 16.4l2 2M18.400 5.6l-2 2M7.600 16.4l-2 2"};
/** Ícone SVG. @param {string} n Chave em ICONS. */
const ic=n=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

/* ===================== Estado sintético ===================== */
const $=s=>root.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
/** Cria um agente de exemplo. @param {string} name Nome/pasta. @param {string} status work|wait|done|error|idle|lost. @param {object} x Campos extras. */
const mk=(name,status,x={})=>Object.assign({name,status,kind:"Claude Code",model:"opus",branch:"main",pose:"run",doing:"",ctx:20,level:12,hearts:4,min:4,turns:12,tokens:84,queue:[],subs:[],prompt:"continue de onde parou",cost:(fnv(name)%380+20)/100},x);
/** Pedido de permissão. @param {string} cmd Comando exato. @param {string} tool Ferramenta. */
const permission=(cmd,tool)=>({cmd,opts:[["Permitir"],["Permitir sempre para "+tool],["Negar"]]});
const sampleAgents=()=>[
 mk("tokibi-desktop","work",{pose:"bash",doing:"editando frontend/src/deck.ts",ctx:41,min:38,turns:27,branch:"bcristovam-dev",subs:[["mapear os eventos dos hooks","explorar"],["escrever testes do protocolo","geral"],["revisar docs do firmware","geral"]],prompt:"crie a aba ESP32 Deck sem mexer nas outras abas"}),
 mk("firmware-s3","wait",{pose:"wait",ctx:44,level:7,model:"sonnet",ask:permission("idf.py -p COM5 flash","idf.py")}),
 mk("docs-site","done",{pose:"hungry",kind:"Codex",model:"gpt",ctx:26,level:24,hearts:2,min:12}),
 mk("api-tests","work",{pose:"read",doing:"lendo os testes",ctx:18}),
 mk("wallpaper-3d","error",{pose:"err",kind:"Antigravity",model:"gemini",doing:"API sobrecarregada",ctx:2,level:6}),
 mk("gadgets-hub","work",{pose:"plan",doing:"planejando",ctx:72,level:42}),
 mk("notch-ui","wait",{pose:"wait",ctx:6,level:3,ask:{i:0,steps:[{q:"Como o Notch deve avisar?",opts:[["Pulso na borda","discreto, sem roubar o foco"],["Cartão expandido","mostra o comando por 6 s"],["Só um contador","menor uso de CPU"]]},{q:"Tocar um som junto?",opts:[["Sim, suave"],["Não"]]}]}}),
 mk("mobile-app","work",{pose:"think",doing:"pensando",level:0,ctx:9,tokens:44}),
 mk("billing-jobs","work",{pose:"web",doing:"pesquisando na web",ctx:27,level:33,subs:[["conferir a documentação","explorar"]]}),
 mk("site-antigo","lost",{pose:"idle",doing:"hibernando",hearts:0,frozen:true,level:8,ctx:0}),
 mk("scratch","idle",{pose:"idle",ctx:4,level:2,hearts:3})
];
/** Sessões anteriores (histórico para retomar). */
const agents=[];
const sessions=[["Corrigir corrida no refresh token","api-tests","main","há 2 h"],["Fundo animado do Lago","wallpaper-3d","feat/mar","ontem"],["Instalador NSIS","tokibi-desktop","bcristovam-dev","ontem"],["Receptor TKB1 no firmware","firmware-s3","main","há 3 dias"],["Notas de lançamento","docs-site","main","há 5 dias"]];
const FORMATS={es3:["ES3C35P 3.5″",480,320],sq:["Quadrada 4″",480,480],tall:["AMOLED retrato 2.4″",450,600],rnd:["Redonda 2.1″",480,480],strip:["Faixa 1.47″",320,172]};
const boards=[
 {name:"Mesa",fmt:"es3",link:"usb",online:true,update:true,wifi:false},
 {name:"Estante",fmt:"sq",link:"wifi",online:true,update:false,wifi:true},
 {name:"Redonda",fmt:"rnd",link:"wifi",online:true,update:true,wifi:true},
 {name:"Bolso",fmt:"tall",link:"ble",online:true,update:false,wifi:false},
 {name:"Parede",fmt:"strip",link:"usb",online:false,update:true,wifi:false}
];
const LINK={usb:["USB","usb"],wifi:["Wi-Fi","wifi"],ble:["Bluetooth","bt"]};
const GROUPS={
 agentes:{label:"Agentes",icon:"agents",tabs:{enseada:"Enseada",sessoes:"Sessões"}},
 companions:{label:"Companions",icon:"heart",tabs:{pet:"Cuidar do pet",evolucao:"Evolução",guarda:"Poses e chapéus"}},
 placa:{label:"Placa",icon:"chip",tabs:{tela:"Tela",placas:"Minhas placas",adicionar:"Adicionar",rede:"Rede",atualizacoes:"Atualizações",openbot:"OpenBot"}},
 ajustes:{label:"Ajustes",icon:"sliders",tabs:{geral:"Geral",windows:"Windows"}}
};
/** Seções de gerenciamento da placa. O assistente de cadastro pertence a Conexão. */
const BOARD_SECTIONS = [["placas", "Conexão"], ["rede", "Rede"], ["atualizacoes", "Atualizações"], ["openbot", "OpenBot"]];
/** Tokens que levam o Diabrete ao fim da evolução (nível 42). */
const FULL=752400000;
const ui={source:"live",group:"agentes",last:{agentes:"enseada",companions:"pet",placa:"tela",ajustes:"geral"},id:"firmware-s3",fmt:"es3",scr:"enseada",page:0,open:false,stop:false,demo:true,draft:"",night:false,island:false,filter:"todos",lost:true,query:"",
 on:true,approve:true,link:"usb",bright:85,dim:true,dimAfter:"5",cpuLimit:85,peek:"pedido",lan:true,scan:false,phone:true,wiz:0,wizBoard:"es3",prog:0,
 capa:"obsidiana",updates:"avisar",cpu:"avisar",notch:true,tray:true,pop:true,level:12,idle:0,app:"pronta",fw:{},eaten:FULL,pair:null};
const tab=()=>ui.last[ui.group];
const get=n=>agents.find(a=>a.name===n);
const EMPTY=mk("—","idle",{pose:"idle",level:0,hearts:4,ctx:0,tokens:0,cost:0,turns:0,min:0,prompt:"—"});
const cur=()=>get(ui.id)||agents[0]||EMPTY;
const waiting=()=>agents.filter(a=>a.status==="wait");
const needy=()=>agents.filter(a=>a.status==="wait"||a.status==="error");
const running=()=>agents.filter(a=>a.status==="work").length;
const cost=()=>agents.reduce((s,a)=>s+a.cost,0).toFixed(2);
const isLive=()=>ui.source==="live";
/** Texto de contexto/custo: agentes reais ainda não informam. */
const ctxTxt=a=>a.live?"—":a.ctx+"%";
const costTxt=a=>a.live?"—":"$"+a.cost.toFixed(2);
/** Pergunta atual de um agente em espera. @param {object} a Agente. @returns {{text:string,opts:string[][],step:string}} */
const question=a=>a.ask.cmd?{text:"Permitir este comando?",opts:a.ask.opts,step:""}:{text:a.ask.steps[a.ask.i].q,opts:a.ask.steps[a.ask.i].opts,step:`Pergunta ${a.ask.i+1} de ${a.ask.steps.length}`};
const say=a=>({work:a.doing,wait:a.ask?.cmd?"pede permissão":"fez uma pergunta",done:"terminou · quer atenção",idle:"descansando",error:a.doing,lost:"hibernando no gelo"}[a.status]);
const STATE={work:["Navegando","ok"],wait:["Precisa de você","gold"],done:["Terminou","gold"],idle:["Descansando",""],error:["Erro","bad"],lost:["Hibernando",""]};
/** Aviso curto. @param {string} t Texto. */
function toast(t,ms=2400){$("#toast").innerHTML=ic("spark")+esc(t);clearTimeout(toast.h);toast.h=setTimeout(()=>$("#toast").innerHTML="",ms)}
const art=(a,x={})=>pet({folder:a.name,pose:a.pose,level:a.level,frozen:a.frozen,...x});
/** Diabrete em tamanho fixo. @param {string} svg Marcação de pet(). @param {number} w Largura. @param {number} h Altura. */
const size=(svg,w,h)=>svg.replace('class="pet"',`class="pet" style="width:${w}px;height:${h}px;flex:none"`);
const hearts=n=>`<span class="hearts" aria-label="${n} de 4 corações">${"♥".repeat(n)}${"♡".repeat(4-n)}</span>`;
const meter=p=>`<span class="meter"><i style="width:${p}%"></i></span>`;
const pill=(t,c="")=>`<span class="pill ${c}">${t}</span>`;
/** Controle segmentado ligado a uma chave de ui. @param {string} key Chave. @param {string[][]} list Pares [valor, rótulo]. */
const seg=(key,list,wide="wide")=>`<div class="seg ${wide}" role="group">${list.map(([v,t])=>`<button type="button" data-act="set" data-key="${key}" data-id="${v}" aria-pressed="${String(ui[key])===v}">${t}</button>`).join("")}</div>`;
const toggle=(key,label)=>`<input class="switch" type="checkbox" role="switch" data-set="${key}" aria-label="${label}" ${ui[key]?"checked":""}>`;
/**
 * Painel padrão (cabeçalho alinhado + corpo).
 * @param {object} o Opções: icon, title, sub, side (controle à direita), body.
 */
const panel=({icon="",title,sub="",side="",body=""})=>`<section class="panel"><div class="pt">${icon?`<span class="ico">${ic(icon)}</span>`:""}<div><h2>${title}</h2>${sub?`<p>${sub}</p>`:""}</div>${side}</div>${body?`<div class="pb">${body}</div>`:""}</section>`;
/* ===================== Cena ===================== */
/** Posições (% x, % y) das barcos na cena do app e nas telas da placa. */
const SPOTS=[[14,32],[39,37],[62,31],[86,36],[17,54],[41,58],[65,54],[87,58],[12,74],[36,77],[60,73],[83,76]];
const LCD_SPOTS={es3:[[13,33],[38,40],[63,37],[87,40],[15,66],[39,68],[63,66],[87,68]],sq:[[13,24],[38,29],[63,23],[87,29],[13,48],[38,53],[63,47],[87,53],[13,72],[38,77],[63,71],[87,77]],tall:[[18,18],[50,23],[82,17],[18,37],[50,42],[82,36],[18,56],[50,61],[82,55],[18,75],[50,80],[82,74]]};
/** Barco com o Diabrete. @param {object} a Agente. @param {number[]} p Posição em %. @param {number} i Índice (defasa o balanço). */
const boat=(a,p,i)=>`<button type="button" class="boat ${a.status} ${a.name===ui.id?"sel":""}" style="left:${p[0]}%;top:${p[1]}%;animation-delay:-${((performance.now()/1000+i*.7)%5).toFixed(2)}s" data-act="pick" data-id="${a.name}" aria-label="${a.name}: ${esc(say(a))}">${art(a)}<span class="hull"></span>${a.subs.length?`<span class="mates" title="${a.subs.length} subagentes">${a.subs.slice(0,3).map(()=>pet({level:2,pose:"none"})).join("")}</span>`:""}<span class="tag">${a.name}<u style="width:${a.ctx}%"></u></span>${a.status==="wait"?`<span class="bubble">${a.ask.cmd?"posso?":"qual?"}</span>`:""}</button>`;
/** Ilha suspensa da cena: resumo e resposta rápida ao primeiro pedido. */
function sceneIsland(){
 const w=waiting(),a=w[0];
 const more=ui.island&&a?`<div class="more"><div class="row" style="justify-content:space-between"><b>${a.name}</b><span class="muted small">${question(a).step||"permissão"}</span></div>${a.ask.cmd?`<code>${esc(a.ask.cmd)}</code>`:`<span>${question(a).text}</span>`}<div class="row">${question(a).opts.map((o,n)=>`<button type="button" class="btn ${n?"":"gold"}" data-act="island-answer" data-n="${n}">${o[0]}</button>`).join("")}</div></div>`:"";
 return`<div class="isl"><button type="button" data-act="island" aria-expanded="${!!more}"><span class="dot ${a?"hot":""}"></span><b>${a?w.length+" esperando você":"mar calmo"}</b><span class="muted">${running()} navegando</span></button>${more}</div>`;
}
const FILTERS={todos:["Todos",()=>true],precisam:["Precisam de você",a=>a.status==="wait"||a.status==="error"||a.status==="done"],navegando:["Navegando",a=>a.status==="work"],descanso:["Em descanso",a=>a.status==="idle"||a.status==="lost"]};
/** Painel do agente selecionado. */
function agentPanel(){
 const a=cur(),w=waiting(),i=w.indexOf(a),q=a.status==="wait"?question(a):null;
 const xp=(fnv(a.name)%70)+15;
 const middle=q?`${a.ask.cmd?`<code>${esc(a.ask.cmd)}</code>`:`<div><div class="muted small">${q.step}</div><b>${q.text}</b></div>`}<div class="stack" style="gap:6px">${q.opts.map((o,n)=>`<button type="button" class="btn opt ${n?"":"gold"}" data-act="answer" data-n="${n}"><kbd>${n+1}</kbd><span>${o[0]}${o[1]?`<small>${o[1]}</small>`:""}</span></button>`).join("")}</div>`
  :`<div><div class="muted small">Fazendo agora</div><b>${esc(a.doing||"nada, aguardando você")}</b>${a.subs.map(([s,t])=>`<div class="muted small">↳ ${s} · ${t}</div>`).join("")}</div>`;
 return`<section class="panel"><div class="pt"><span class="ico pix">${art(a)}</span><div><h2>${a.name}</h2><p>${a.live?a.kind:a.kind+" · "+a.model+" · "+a.branch}</p></div>${pill(STATE[a.status][0],STATE[a.status][1])}</div><div class="pb stack" style="gap:12px">
 <div class="row small" style="flex-wrap:nowrap">${hearts(a.hearts)}<b>nv ${a.level}</b><span style="flex:1">${meter(xp)}</span><span class="muted">${a.min} min</span></div>
 ${i>=0&&w.length>1?`<div class="row" style="justify-content:space-between"><button type="button" class="btn" data-act="next" data-n="-1" aria-label="Anterior">‹</button><span class="muted small">${i+1} de ${w.length} esperando · teclas 1 a 3</span><button type="button" class="btn" data-act="next" data-n="1" aria-label="Próximo">›</button></div>`:""}
 ${middle}
 <div class="muted small">${a.live?"Projeto: "+esc(a.name)+" · "+a.kind:"Último prompt: "+esc(a.prompt)+"<br>H:\\.Projetos\\"+a.name}</div>
 <div class="metrics"><div>contexto<b>${ctxTxt(a)}</b></div><div>tokens<b>${a.live?"—":a.tokens+"k"}</b></div><div>custo<b>${costTxt(a)}</b></div><div>turnos<b>${a.live?"—":a.turns}</b></div></div>
 <form class="row" data-form="prompt" style="flex-wrap:nowrap"><input class="txt" id="prompt" aria-label="Mensagem para o agente" placeholder="Responder ou enfileirar…" value="${esc(ui.draft)}"><button class="btn">Enviar</button></form>
 ${a.queue.map((t,n)=>`<div class="muted small">${n+1}. na fila: ${esc(t)}</div>`).join("")}
 <div class="actions"><button type="button" class="btn" data-act="focus">${ic("term")}Focar terminal</button><button type="button" class="btn" data-act="pause">${ic("pause")}Interromper</button><button type="button" class="btn" data-act="show">${ic("screen")}Ver na placa</button><button type="button" class="btn danger" data-act="stop">${ic("stop")}${ui.stop?"Confirmar":"Encerrar"}</button></div></div></section>`;
}
/** Linha clicável de um agente. @param {object} a Agente. @param {string} sub Legenda. @param {boolean} hot Destaque. */
const agentItem=(a,sub,hot)=>`<button type="button" class="item ${hot?"hot":""}" data-act="pick" data-id="${a.name}"><span class="ico pix">${art(a)}</span><span class="grow"><b>${a.name}</b><small>${sub}</small></span></button>`;
/* ===================== Placa ===================== */
/** Painel que desce do topo da placa. @param {string} f Formato. */
function drop(f){
 const a=cur(),style=f==="rnd"?'style="left:62px;right:62px;top:58px;border-top:1px solid #e2bd8366;border-radius:34px"':"";
 const head=`<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><b style="font:400 19px Georgia,serif;color:#f7edda">${a.name}</b><button type="button" class="btn" data-act="close">${ic("close")}</button></div>`;
 if(a.status==="wait"){
  const q=question(a);
  if(a.ask.cmd&&!ui.approve)return`<div class="drop" ${style}>${head}<code>${esc(a.ask.cmd)}</code><span class="muted">Aprovação pela placa desligada: responda no computador.</span></div>`;
  return`<div class="drop" ${style}>${head}${a.ask.cmd?`<code>${esc(a.ask.cmd)}</code>`:`<span>${q.text} <span class="muted">${q.step}</span></span>`}${q.opts.map((o,n)=>a.ask.cmd&&n<2?`<button type="button" class="btn hold ${n?"":"gold"}" data-act="hold" data-n="${n}"><i></i>${o[0]}${n?"":" · segure"}</button>`:`<button type="button" class="btn" style="justify-content:flex-start" data-act="answer" data-n="${n}">${o[0]}</button>`).join("")}</div>`;
 }
 return`<div class="drop" ${style}>${head}<div class="row" style="flex-wrap:nowrap">${size(art(a),92,72)}<div>${esc(say(a))}<br>${hearts(a.hearts)} · nível ${a.level}<br><small class="muted">contexto ${ctxTxt(a)} · ${a.live?"custo —":"US$ "+a.cost.toFixed(2)}</small></div></div>${meter(a.ctx)}<div class="row" style="flex-wrap:nowrap"><button type="button" class="btn gold" data-act="focus">Focar no PC</button><button type="button" class="btn" data-act="pause">Pausar</button><button type="button" class="btn danger" data-act="stop">${ui.stop?"Toque de novo":"Encerrar"}</button></div></div>`;
}
/** Tela redonda com arco de contexto e botões circulares para o agente aberto. */
function roundDetail(){
 const a=cur();
 return`<div class="arc" style="--p:${a.ctx}"></div><div class="msg">${size(art(a),130,102)}<b>${a.name}</b><span>${esc(say(a))}</span><span class="muted small">${a.live?"":a.model+" · "}contexto ${ctxTxt(a)}</span><div class="row" style="justify-content:center;margin-top:8px"><button type="button" class="orb" data-act="close" aria-label="Fechar">${ic("close")}</button><button type="button" class="orb" data-act="focus" aria-label="Focar">${ic("term")}</button><button type="button" class="orb" data-act="pause" aria-label="Pausar">${ic("pause")}</button><button type="button" class="orb" style="color:var(--bad)" data-act="stop" aria-label="Encerrar">${ui.stop?"OK?":ic("stop")}</button></div></div>`;
}
/** Tela cheia de permissão ou pergunta da ES3C35P (480x320): comando, respostas (toque longo permite), o baralho e os próximos na fila. @param {object} a Agente que espera. */
function permScreen(a){
 const q=question(a),w=waiting(),i=w.indexOf(a),cmd=!!a.ask.cmd,tool=cmd?a.ask.cmd.split(" ")[0]:"";
 const rank={wait:0,error:1,done:2};
 const next=agents.filter(x=>x!==a&&x.status in rank).sort((x,y)=>rank[x.status]-rank[y.status]).slice(0,2);
 const opts=q.opts.map((o,n)=>{
  const hint=cmd?(n<2?"segure 0,6 s":"toque"):(o[1]||"");
  const lab=`<b>${n+1}</b><span>${o[0]}${hint?`<small>${hint}</small>`:""}</span>`;
  return cmd&&n<2?`<button type="button" class="po hold ${n?"":"gold"}" data-act="hold" data-n="${n}"><i></i>${lab}</button>`:`<button type="button" class="po ${cmd?"no":""}" data-act="answer" data-n="${n}">${lab}</button>`;
 }).join("");
 const deck=agents.slice(0,12).map(x=>{
  const cls=`${x.status==="wait"?"wait":""} ${x===a?"sel":""}`,inner=size(art(x),27,21);
  return x.status==="wait"&&x!==a?`<button type="button" class="${cls}" data-act="pick" data-id="${x.name}" aria-label="${x.name}">${inner}</button>`:`<div class="${cls}">${inner}</div>`;
 }).join("");
 const nx=next.map(x=>{
  const body=`${size(art(x),36,28)}<span><b>${esc(x.name)}</b><small>${x.status==="error"?"parou com erro":x.status==="done"?"terminou":esc(say(x))}</small></span>`;
  return x.status==="wait"?`<button type="button" class="nx" data-act="pick" data-id="${x.name}">${body}</button>`:`<div class="nx ${x.status}">${body}</div>`;
 }).join("")||`<span class="muted small">Ninguém mais espera.</span>`;
 const nav=w.length>1?`<div class="nv"><button type="button" data-act="next" data-n="-1" aria-label="Anterior">‹</button><span>${i+1} de ${w.length}</span><button type="button" data-act="next" data-n="1" aria-label="Próximo">›</button></div>`:`<div class="nv"><span>1 esperando</span></div>`;
 const title=a.live?"Precisa de você":cmd?`Permitir ${esc(tool)}?`:esc(q.text);
 const where=cmd?`H:\\.Projetos\\${esc(a.name)}`:`${esc(a.name)} · ${a.model} · ${esc(a.branch)}`;
 return`<div class="perm"><div class="main"><div class="hd">${size(art(a),56,44)}<div><div class="kick">${cmd?"Permissão":q.step} · ${a.min?"há "+a.min+" min":"agora"}</div><h3 class="${title.length>20?"long":""}">${title}</h3></div><button type="button" class="x" data-act="close" aria-label="Fechar">${ic("close")}</button></div>
 ${cmd?`<code>$ ${esc(a.ask.cmd)}</code><div class="where">Rodar este comando? · ${where}</div>`:`<div class="where">${where}</div>`}
 <div class="opts ${cmd&&!ui.approve?"off":""}">${opts}</div>
 <div class="foot"><span>${cmd?(ui.approve?"Segure 0,6 s · expira em 10 min":"Aprovação pela placa desligada: responda no computador"):"Toque na resposta"}</span><button type="button" class="btn" data-act="focus">${ic("term")}Focar no PC</button></div></div>
 <div class="side">${nav}<div class="lbl">O baralho</div><div class="deck">${deck}</div><div class="lbl">Próximos na fila</div>${nx}</div></div>`;
}
/** Tela da placa na resolução nativa. @param {string} f Formato. @param {string} scr Tela. @param {number} page Página. */
function lcd(f=ui.fmt,scr=ui.scr,page=ui.page){
 const[,w,h]=FORMATS[f],a=cur(),wait=waiting().length;
 const wrap=(body,off)=>`<div class="lcd ${ui.night?"night":""}" style="width:${w}px;height:${h}px;filter:brightness(${(.35+ui.bright*.0065).toFixed(2)})${off?";background:#000":""}">${off?"":'<div class="bg"></div>'}${body}</div>`;
 if(!ui.on)return wrap("",true);
 const small=h<200;
 const msg=(l,mood,title,sub,more="")=>wrap(`<div class="msg">${size(pet({folder:"tokibi",level:l,pose:mood}),small?62:150,small?50:116)}<b>${title}</b><span>${sub}</span>${more}</div>`);
 if(f==="es3"&&(scr==="aprovar"||ui.open&&a.status==="wait"&&["enseada","needs"].includes(scr))){const w=a.status==="wait"?a:waiting()[0];if(w)return wrap(permScreen(w))}
 if(scr==="wifi")return msg(6,"run","Entrando no Wi-Fi","rede de exemplo");
 if(scr==="par")return msg(6,"wait","Parear "+(ui.pair?.id||"deck-1a2b3c"),small?"":"digite no computador",`<b style="letter-spacing:6px;color:#ffd48a">042917</b>`);
 if(scr==="aprovar")return msg(6,"wait","Aguardando aprovação","confirme a placa no computador");
 if(scr==="off")return msg(6,"idle","Sem o computador","dados com mais de 2 minutos");
 if(scr==="zen")return msg(42,"party","21:30",wait?wait+" esperando você":"mar calmo");
 const pcData=[["CPU","23%",23],["Memória","61%",61],["GPU","38%",38],["Hoje","US$ "+Math.round(cost()),55],["Bateria","87%",87],["Clima","24°",48]];
 if(f==="strip"){
  if(scr==="pc")return wrap(`<div class="pcg" style="inset:10px">${pcData.slice(0,3).map(([n,v])=>`<div>${n}<b>${v}</b></div>`).join("")}</div>`);
  const alert=a.status==="wait";
  return wrap(`<div style="position:absolute;inset:8px;display:flex;gap:8px"><div style="flex:1;min-width:0;border:2px solid ${alert?"#ffc46b":"transparent"};border-radius:14px;background:${alert?"#2e2312ee":"#060609e6"};padding:7px;font-size:11px"><div class="row" style="flex-wrap:nowrap">${size(art(a),58,46)}<b>${a.name}</b></div><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${alert&&a.ask.cmd?esc(a.ask.cmd):esc(say(a))}</div><div style="margin:6px 0">${meter(a.ctx)}</div><div class="muted">${a.live?"sem métricas ainda":a.turns+" turnos · $"+a.cost.toFixed(2)}</div><div class="muted">${alert?"responda no computador":running()+" navegando · "+wait+" esperando"}</div></div><div style="display:grid;grid-template-columns:38px 38px;gap:3px;align-content:start">${agents.slice(0,8).map(x=>`<button type="button" data-act="mini" data-id="${x.name}" aria-label="${x.name}" style="height:36px;padding:1px;border-radius:9px;border:1px solid ${x===a?"var(--gold)":"#ffffff22"};background:${x.status==="wait"?"#5a421a":"#060609e6"}">${size(art(x),32,30)}</button>`).join("")}</div></div>`);
 }
  // Na ES3C35P a segunda tela é o pet; os demais formatos seguem com a tela simples.
 if(scr==="brasa"&&f==="es3")return wrap('<div class="petslot" data-pet></div>');
 const per=f==="es3"?8:12,pages=Math.max(1,Math.ceil(agents.length/per)),pg=Math.min(page,pages-1);
 let body="";
 if(scr==="enseada"||scr==="needs"){
  const list=scr==="needs"?agents.filter(x=>["wait","error","done","work"].includes(x.status)).sort((x,y)=>(y.status==="wait")-(x.status==="wait")).slice(0,per):agents.slice(pg*per,pg*per+per);
  if(f==="rnd")body=ui.open&&a.status!=="wait"?roundDetail():list.slice(0,7).map((x,i)=>{const t=-Math.PI/2+i*2*Math.PI/7;return`<button type="button" class="ring ${x.status} ${x===a?"sel":""}" style="left:${240+168*Math.cos(t)}px;top:${240+168*Math.sin(t)}px" data-act="ring" data-id="${x.name}" aria-label="${x.name}">${art(x)}</button>`}).join("")+`<button type="button" data-act="pick" data-id="${a.name}" style="position:absolute;left:125px;top:186px;width:230px;height:108px;border:1px solid var(--line2);border-radius:54px;background:#060609e0"><b style="font:400 22px Georgia,serif">${a.name}</b><div class="small">${esc(say(a))}</div><div class="muted small">${waiting().some(x=>!list.slice(0,7).includes(x))?"+"+waiting().filter(x=>!list.slice(0,7).includes(x)).length+" esperando fora da roda":"toque para abrir"}</div></button>`;
  else body=list.map((x,i)=>boat(x,LCD_SPOTS[f][i],i)).join("");
 }
 if(scr==="brasa")body=`<div class="msg">${size(art(a),190,148)}<b>${a.name}</b><span>${hearts(a.hearts)} · nível ${a.level}</span></div>`;
 if(scr==="pc")body=`<div class="pcg" ${f==="rnd"?'style="inset:110px 60px;grid-template-columns:repeat(2,1fr)"':f==="tall"?'style="grid-template-columns:repeat(2,1fr)"':""}>${pcData.map(([n,v,p])=>`<div>${n}<b>${v}</b>${meter(p)}</div>`).join("")}</div>`;
 if(f==="rnd")return wrap(body+(ui.open&&a.status==="wait"?drop(f):""));
 const top=`<div class="isl"><button type="button" data-act="first"><span class="dot ${wait?"hot":""}"></span><b>${scr==="needs"?"precisa de você":wait?wait+" esperando você":"mar calmo"}</b><span class="muted">${running()} navegando</span></button></div>`;
 const pager=scr==="enseada"&&pages>1?`<div class="pager">${Array.from({length:pages},(_,i)=>`<button type="button" data-act="page" data-id="${i}" aria-label="Página ${i+1}" aria-pressed="${i===pg}"><i class="${agents.slice(i*per,i*per+per).some(x=>x.status==="wait")?"hot":""}"></i></button>`).join("")}</div>`:"";
 const dock=`<div class="dock">${[["enseada","Lago","agents"],["brasa","Pet","heart"],["pc","Do PC","cpu"]].map(([k,t,i])=>`<button type="button" data-act="scr" data-id="${k}" aria-pressed="${scr===k}">${ic(i)}${t}</button>`).join("")}</div>`;
 return wrap(body+top+(ui.open?drop(f):"")+pager+dock);
}
/** Cópia não interativa para miniaturas (HTML não permite botão dentro de botão). @param {string} h Marcação. */
const still=h=>h.replace(/<button type="button"/g,"<div").replace(/<\/button>/g,"</div>").replace(/ data-act="[^"]*"/g,"");
/** Miniatura de uma tela. @param {string} f Formato. @param {number} k Escala. @param {string} scr Tela. */
const thumb=(f,k,scr="enseada")=>{const[,w,h]=FORMATS[f];return`<span class="mini" style="width:${w*k+10}px;height:${h*k+10}px;${f==="rnd"?"border-radius:50%":""}"><div style="width:${w}px;height:${h}px;transform:scale(${k})" inert>${still(lcd(f,scr,0))}</div></span>`};

/* ===================== Companions ===================== */
const STAGES=[["Ovo",0],["Filhote",1],["Pálido",10],["Moreno",20],["Roxo",30],["Vermelho",40]]; // mesmos níveis do companion (cores da Succubus)
/** Nível a partir dos tokens: choca aos 50k e cada nível pede 25% a mais. @param {number} t Tokens acumulados. */
const levelOf=t=>{let L=0;while(t>=Math.ceil(50000*Math.pow(1.25,L)))L++;return L};
/** Palco da evolução (pet, contador de tokens e estágios bloqueados). */
function hatch(){
 const l=Math.min(45,levelOf(ui.eaten)),s=[...STAGES].reverse().find(([,v])=>l>=v);
 return`${pet({folder:"tokibi-desktop",level:l,pose:l?"party":"none"})}<div class="odo" aria-label="${ui.eaten} tokens">${String(Math.floor(ui.eaten)).padStart(9,"0").split("").map(d=>`<i>${d}</i>`).join("")}</div><div class="muted small">tokens consumidos · <b style="color:var(--text)">${s[0]}</b> · nível ${l}</div><div class="tiles fixed" style="--n:6;width:100%">${STAGES.map(([n,v])=>`<div class="tile ${l<v?"locked":s[1]===v?"sel":""}">${pet({folder:"tokibi-desktop",level:v})}<b>${l<v?"???":n}</b><small>${v?"nível "+v+(v===10?" · chapéu":v===20?" · aura":""):"choca aos 50k"}</small></div>`).join("")}</div>`;
}
/** Cartão do simulador de cuidados. */
function care(){const hp=Math.max(0,4-Math.floor(ui.idle/12));return`${pet({folder:"tokibi-desktop",level:ui.level,frozen:!hp,pose:!hp?"idle":hp<3?"hungry":"party"})}<div>${hearts(hp)}</div><small>${!hp?"hibernando no gelo":hp<3?"com fome":"bem cuidada"}</small>`}
/** Lista de sessões filtrada pela busca. */
function sessionList(){
 const q=ui.query.toLowerCase(),found=sessions.filter(s=>s.join(" ").toLowerCase().includes(q));
 return found.map(s=>`<div class="item"><span class="ico">${ic("term")}</span><div><b>${s[0]}</b><small>${s[1]} · ${s[2]} · ${s[3]}</small></div><button type="button" class="btn" data-act="resume" data-n="${sessions.indexOf(s)}">Retomar</button></div>`).join("")||`<div class="muted">Nenhuma sessão com esse termo.</div>`;
}
/* ===================== Páginas ===================== */
const linkSeg=()=>seg("link",[["usb","USB"],["wifi","Wi-Fi"],["ble","Bluetooth"]]);
/** Cabeçalho de um grupo de ajustes. @param {string} title Título. @param {string} sub Legenda. */
const groupHead=(title,sub)=>`<div class="gh"><h2>${title}</h2><p>${sub}</p></div>`;
/**
 * Linha de ajuste: ícone, rótulo e controle alinhado à direita.
 * @param {object} o Opções: icon, title, sub, control, wide (controle desce no celular), off (esmaecido).
 */
const setting=({icon,title,sub,control="",wide=false,off=false})=>`<div class="set ${wide?"wide":""} ${off?"off":""}"><span class="ico">${ic(icon)}</span><div><b>${title}</b><small>${sub}</small></div><div class="ctl">${control}</div></div>`;
/** Controle deslizante com valor. @param {string} key Chave em ui. @param {number} min Mínimo. @param {number} max Máximo. @param {string} id Id do valor. @param {string} label Rótulo acessível. @param {boolean} off Desabilitado. */
const slider=(key,min,max,id,label,off=false)=>`<div class="slide"><input type="range" min="${min}" max="${max}" value="${ui[key]}" data-range="${key}" aria-label="${label}" ${off?"disabled":""}><strong><span id="${id}">${ui[key]}</span>%</strong></div>`;
/** Prévia da placa conforme os ajustes. Altera o estado só durante o desenho e devolve ao final. */
function peek(){
 const keep={id:ui.id,open:ui.open};let html,note;
 if(ui.peek==="pedido"){
  const a=waiting().find(x=>x.ask.cmd)||cur(),old={status:a.status,ask:a.ask};
  if(!(a.status==="wait"&&a.ask.cmd))Object.assign(a,{status:"wait",ask:permission("npm run build","npm")});
  ui.id=a.name;ui.open=true;html=thumb("es3",.64,"enseada");Object.assign(a,old);
  note=ui.approve?"Você segura o botão na tela para permitir.":"A placa só avisa; a resposta é no computador.";
 }else if(ui.peek==="ociosa"){
  html=thumb("es3",.64,"zen");
  if(ui.dim)html=`<div style="filter:brightness(.28)">${html}</div>`;
  note=ui.dim?`Escurece após ${ui.dimAfter} min sem trabalho.`:"Continua acesa, com o relógio.";
 }else{ui.open=false;html=thumb("es3",.64,"enseada");note="Brilho e cenário aparecem aqui na hora."}
 Object.assign(ui,keep);
 return{html,note};
}
/** Cada página devolve título, descrição e conteúdo. O Lago separa a cena, a galeria e os avisos ativos. */
const PAGES={
 enseada(){
  const a=cur(),done=agents.filter(x=>x.status==="done"),list=agents.filter(FILTERS[ui.filter][1]);
  const banner=ui.lost&&get("site-antigo")?.status==="lost"?`<div class="banner"><span><b>site-antigo se perdeu quando o terminal fechou.</b> Retomar volta de onde parou.</span><button type="button" class="btn gold" data-act="restore">Retomar</button><button type="button" class="btn" data-act="set" data-key="lost" data-id="">Dispensar</button></div>`:"";
  const agentCount = `${agents.length} ${agents.length===1 ? "agente" : "agentes"}`;
  const sceneCaption=agents.length?`<span>${agentCount}${agents.length>12?" · +"+(agents.length-12)+" na lista":""}</span>`:"";
  const scene=`<section class="panel"><div class="stage ${ui.night?"night":""}"><div class="bg"></div>${agents.length?sceneIsland():""}${agents.slice(0,12).map((x,k)=>boat(x,SPOTS[k],k)).join("")}<div class="title"><b>Lago Carmesim</b>${sceneCaption}</div><div class="float"><button type="button" data-act="set" data-key="night" data-id="" aria-pressed="${!ui.night}">${ic("sun")}<span>Dia</span></button><button type="button" data-act="set" data-key="night" data-id="1" aria-pressed="${ui.night}">${ic("moon")}<span>Noite</span></button></div></div></section>`;
  const empty=panel({icon:"agents",title:"Nenhum agente no Lago",body:`<div class="stack deck-empty-agents"><p>${esc(live.error||"Abra o Claude Code ou o Codex no terminal do PC e envie uma mensagem.")}</p><button type="button" class="btn" data-act="source">Ver exemplo</button></div>`});
  const gallery=agents.length?panel({icon:"list",title:"Agentes",sub:"Arraste um cartão sobre outro para trocar de lugar",side:seg("filter",Object.entries(FILTERS).map(([k,v])=>[k,v[0]]),""),body:`<div class="cards">${list.map(x=>`<button type="button" draggable="true" class="agent ${x.status} ${x===a?"sel":""}" data-act="pick" data-id="${x.name}"><span class="art">${art(x)}<i class="dot ${x.status==="wait"?"hot":x.status==="done"?"done":""}" ${x.status==="done"?'title="Terminou: não está mais trabalhando"':""} ${["idle","lost"].includes(x.status)?'style="background:#777"':x.status==="error"?'style="background:var(--bad)"':""}></i></span><span class="t"><b>${x.name}</b><small>${esc(say(x))}</small>${meter(x.ctx)}</span></button>`).join("")}<button type="button" class="agent new" data-act="new">${ic("plus")}Iniciar agente</button></div><div class="cpager"><span>Página 1</span><span>${agentCount} · ${Math.max(0,16-agents.length)} livres</span></div>`}):"";
  const requests=needy(),eggs=agents.filter(x=>x.level<1&&x.tokens>=40&&x.status!=="lost");
  const queue=requests.length?panel({icon:"spark",title:"Precisa de você",body:`<div class="stack">${requests.map(x=>agentItem(x,say(x),true)).join("")}</div>`}):"";
  const ready=done.length||eggs.length?panel({icon:"heart",title:"Pronto para você",body:`<div class="stack">${done.map(x=>agentItem(x,"terminou: abra para alimentar")).join("")}${eggs.map(x=>agentItem(x,"coração quase pronto: abra para ver nascer")).join("")}</div>`}):"";
  return{title:"Lago",desc:"Acompanhe os agentes no Lago Carmesim.",notice:banner,main:scene,gallery,
    side:agents.length?queue+agentPanel()+ready:empty};
 },
 sessoes(){
  const main=panel({icon:"search",title:"Sessões anteriores",sub:"Procure por título, pasta ou branch e retome como agente",body:`<div class="stack"><input class="txt" id="query" aria-label="Buscar sessões" placeholder="Buscar…" value="${esc(ui.query)}"><div class="stack" id="sessions">${sessionList()}</div></div>`});
  const side=panel({icon:"term",title:"Pelo terminal",sub:"Comandos propostos, ainda não existem",body:`<div class="stack"><code>tokibi deck ls</code><code>tokibi deck sessions refresh token</code><code>tokibi deck resume &lt;id&gt;</code></div>`})
   +panel({icon:"agents",title:"Onde os agentes são encontrados",sub:"Fontes previstas",body:`<div class="row">${pill("Claude Code","gold")}${pill("Codex","gold")}${pill("Antigravity","gold")}</div>`});
  return{title:"Sessões",desc:"Nada se perde: o que parou pode voltar.",main,side};
 },
 pet(){
  const main=`<section class="panel"><div class="petdesk"><div class="device es3 c-${ui.capa}"><div class="fit"><div class="petslot" data-pet></div></div></div></div></section>`
   +panel({icon:"agents",title:"Ligado aos seus agentes",sub:"O pet faz parte do deck, não é um jogo separado",body:`<div class="stack small muted"><span>Agentes trabalhando dão experiência ao pet.</span><span>Abrir quem terminou rende moedas para a comida.</span><span>Quando alguém precisa de você, o pet chama: toque no aviso para responder.</span><span>O botão Lago, na tela, volta para os agentes.</span></div>`});
  const side=panel({icon:"heart",title:"Estado do pet",sub:"Progresso salvo da Succubus do Deck",body:`<div class="stack" id="petinfo">${petInfo()}</div>`})
   +panel({icon:"play",title:"Testes no pet do Deck",sub:"XP, corações e avanço de fase afetam o progresso salvo",body:`<div class="stack">${[["tokens","+20 mil XP"],["fed","Passar 12 h"],["next","Próxima fase"],["replay","Rever evolução"],["sky","Trocar o céu"]].map(([k,t])=>`<button type="button" class="btn" data-act="pet" data-id="${k}">${t}</button>`).join("")}</div>`})
   +panel({icon:"chip",title:"Capa",sub:"Conceitos do produto",body:seg("capa",[["obsidiana","Obsidiana"],["marfim","Marfim"],["errante","Errante"]])});
  return{title:"Cuidar do pet",desc:"A Succubus do Deck e da placa compartilha o progresso enquanto conectada.",main,side};
 },
 evolucao(){
  const main=`<section class="panel"><div class="pt"><div><h2>Você não escolhe o Diabrete, você cria</h2><p>Todo agente começa como ovo e cresce com os tokens que já consome.</p></div><button type="button" class="btn gold" data-act="feed">${ic("play")}Ver crescer</button></div><div class="hatch" id="hatch">${hatch()}</div></section>`;
  const side=panel({icon:"heart",title:"Cuidados",sub:"Simule nível e tempo parado",body:`<div class="stack"><label class="field">Nível <span id="lv">${ui.level}</span><input type="range" min="0" max="45" value="${ui.level}" data-range="level"></label><label class="field">Horas parado <span id="hr">${ui.idle}</span><input type="range" min="0" max="60" value="${ui.idle}" data-range="idle"></label><div class="tile" id="care">${care()}</div></div>`})
   +panel({icon:"spark",title:"Regras",sub:"Como ele cresce e adoece",body:`<div class="stack small muted"><span>Choca aos 50k tokens; cada nível pede 25% a mais.</span><span>−1 coração a cada 12 h sem trabalho; +1 a cada 20k tokens.</span><span>Sem corações, hiberna no gelo até voltar a trabalhar.</span><span>O Diabrete nunca gasta tokens por conta própria.</span></div>`});
  return{title:"Evolução",desc:"Um diabrete por agente.",main,side};
 },
 guarda(){
  const poses=[["run","Executando"],["think","Pensando"],["read","Lendo"],["bash","Terminal"],["web","Na web"],["plan","Planejando"],["compact","Compactando"],["wait","Chamando você"],["party","Comemorando"],["hungry","Com fome"],["err","Erro"],["idle","Dormindo"]];
  const main=panel({icon:"agents",title:"Poses",sub:"Mostram o que o agente está fazendo, sem ler texto",body:`<div class="tiles fixed" style="--n:6">${poses.map(([p,n])=>`<div class="tile">${pet({folder:"tokibi-desktop",pose:p})}<small>${n}</small></div>`).join("")}</div>`})
   +panel({icon:"spark",title:"Chapéus por projeto",sub:"A mesma pasta usa sempre o mesmo chapéu",body:`<div class="tiles fixed" style="--n:6">${agents.map(x=>`<div class="tile">${pet({folder:x.name})}<small>${x.name}</small></div>`).join("")}</div>`});
  return{title:"Poses e chapéus",desc:"O guarda-roupa da Enseada.",main,side:""};
 },
 tela(){
  const screens=[["enseada","Lago"],["needs","Precisa de você"],["brasa","Pet"],["pc","Do PC"],["zen","Ambiente"],["wifi","Wi-Fi"],["par","Pareamento"],["aprovar","Aprovação"],["off","Sem o PC"]];
  const gesturesOpen=$("#deck-gestures")?.open;
  const main=`<section class="panel deck-visor" aria-label="Visor simulado">
    <div class="desk"><div class="device ${ui.fmt} ${ui.fmt==="es3"?"c-"+ui.capa:""}"><div class="fit" id="fit">${lcd()}</div></div></div>
    <div class="deck-visor-screens" role="group" aria-label="Tela na prévia">${screens.map(([k,t])=>`<button type="button" class="btn ${ui.scr===k?"gold":""}" aria-pressed="${ui.scr===k}" data-act="scr" data-id="${k}">${t}</button>`).join("")}</div>
  </section>`;
  const side=panel({icon:"sliders",title:"Ajustes do visor",body:`<div class="deck-visor-settings">
    <label class="field"><span>Formato</span><select data-set="fmt">${Object.entries(FORMATS).map(([k,v])=>`<option value="${k}" ${ui.fmt===k?"selected":""}>${v[0]} · ${v[1]}×${v[2]}</option>`).join("")}</select></label>
    <div class="field"><span>Capa do ES3C35P</span>${seg("capa",[["obsidiana","Obsidiana"],["marfim","Marfim"],["errante","Errante"]])}</div>
    <label class="field"><span class="deck-visor-setting-line">Brilho <span><span id="bv">${ui.bright}</span>%</span></span><input type="range" min="10" max="100" value="${ui.bright}" data-range="bright" aria-label="Brilho"></label>
    <div class="deck-visor-switches">
      <label class="deck-visor-setting-line"><span>Cena noturna</span>${toggle("night","Cena noturna")}</label>
      <label class="deck-visor-setting-line"><span>Mostrar visor</span>${toggle("on","Mostrar visor")}</label>
    </div>
    <details id="deck-gestures" ${gesturesOpen?"open":""}><summary>Gestos e aprovação</summary><div class="stack small muted">
      <label class="deck-visor-setting-line"><span>Simular aprovação por toque</span>${toggle("approve","Simular aprovação por toque")}</label>
      <span>Toque num barco para abrir o painel e arraste para trocar de página. O ponto laranja sinaliza um pedido.</span>
      <span>Segure por 0,6 s para aprovar. Os pedidos expiram em 10 min. Encerrar pede um segundo toque.</span>
    </div></details>
  </div>`});
  return{title:"Prévia do visor",desc:FORMATS[ui.fmt][0]+" · visor simulado no Tokibi Desktop",main,side};
 },
 placas(){
  const notice=panel({icon:"usb",title:"Conexão com o visor ESP32-S3",sub:"Escolha a porta ou a rede e envie a página do Painel.",side:'<button type="button" class="btn gold" id="panel-deck-connection" data-act="open-devices">Configurar conexão e envio</button>'});
  const main=panel({icon:"chip",title:"Placas de exemplo",sub:`${boards.filter(b=>b.online).length} de ${boards.length} conectadas`,side:'<button type="button" class="btn" data-act="go" data-id="adicionar" data-board-view>Adicionar placa</button>',body:`<div class="boards fixed" style="--n:3">${boards.map((b,i)=>{const[,w,h]=FORMATS[b.fmt],k=Math.min(150/w,118/h);return`<button type="button" class="board ${b.online?"":"off"}" data-act="open-board" data-n="${i}" data-board-view><span>${thumb(b.fmt,k)}</span><b>${b.name}</b>${b.online?pill(ic(LINK[b.link][1])+LINK[b.link][0],"ok"):pill("Desconectada")}${b.update?`<span class="pill gold up">Atualização</span>`:""}</button>`}).join("")}</div>`});
  const side=panel({icon:"screen",title:"Placa principal na simulação",sub:"Mesa · ES3C35P",side:toggle("on","Mostrar visor na prévia"),body:linkSeg()})
   +panel({icon:"usb",title:"Portas USB de exemplo",body:`<div class="stack"><div class="item"><span class="ico">${ic("usb")}</span><div><b>COM5 · ESP32-S3</b><small>${ui.wiz<4?"Aguardando configuração":"Configurada"}</small></div></div><div class="item"><span class="ico">${ic("usb")}</span><div><b>COM3 · dispositivo serial</b><small>Dispositivo desconhecido</small></div></div></div>`})
   +panel({icon:"bt",title:"Pareadas por Bluetooth",sub:"Esquecer exige parear de novo",body:`<div class="stack">${boards.map((b,i)=>b.link==="ble"?`<div class="item"><div><b>${b.name}</b><small>${b.scope||"Pode responder"}</small></div><button type="button" class="btn danger" data-act="forget" data-n="${i}">Esquecer</button></div>`:"").join("")||`<span class="muted small">Nenhuma.</span>`}</div>`});
  return{title:"Conexão",desc:"Configuração do visor e placas de exemplo.",notice,main,side};
 },
 adicionar(){
  const steps=["Confirmar","Qual placa?","Instalar","Pronto"],step=ui.wiz||1;
  const content=[
   `<div class="item hot"><span class="ico">${ic("usb")}</span><div><b>ESP32-S3 em COM5</b><small>Porta de exemplo. Instalar substitui o firmware atual da placa.</small></div></div><div class="row"><button type="button" class="btn gold" data-act="set" data-key="wiz" data-id="2">É minha, continuar</button><button type="button" class="btn" data-act="say" data-id="Porta ignorada (simulação)">Não é minha</button></div>`,
   `<div class="item"><span class="ico">${ic("chip")}</span><div><b>ESP32-S3 · 16 MB de flash</b><small>Dados de exemplo. Sem firmware Tokibi ainda.</small></div></div><div class="boards fixed" style="--n:5">${Object.entries(FORMATS).map(([k,v])=>`<button type="button" class="board ${ui.wizBoard===k?"sel":""}" data-act="set" data-key="wizBoard" data-id="${k}" style="${ui.wizBoard===k?"border-color:var(--gold);background:var(--goldbg)":""}"><span>${thumb(k,Math.min(150/v[1],118/v[2]))}</span><b>${v[0]}</b><span class="muted small">${v[1]}×${v[2]}</span></button>`).join("")}</div><div class="row"><button type="button" class="btn gold" data-act="flash">Instalar firmware Tokibi</button><button type="button" class="btn" data-act="say" data-id="Escolher arquivo .bin (simulação)">Escolher arquivo…</button><button type="button" class="btn" data-act="set" data-key="wiz" data-id="0">Cancelar</button></div>`,
   `<div>Gravando em ${FORMATS[ui.wizBoard][0]}… <b id="pc">${ui.prog}%</b></div><progress id="pg" max="100" value="${ui.prog}"></progress><span class="muted small">Não desconecte o cabo. (simulação)</span>`,
   `<div class="item hot"><span class="ico">${ic("spark")}</span><div><b>${FORMATS[ui.wizBoard][0]} pronta</b><small>Ela já mostra o Lago (simulação).</small></div></div><div class="row"><button type="button" class="btn gold" data-act="open-fmt" data-id="${ui.wizBoard}">Abrir a tela</button><button type="button" class="btn" data-act="set" data-key="wiz" data-id="0">Configurar outra</button></div>`][step-1];
  const main=panel({icon:"usb",title:"Configurar por USB",sub:"Assistente de exemplo",side:'<button type="button" class="btn" data-act="go" data-id="placas" data-board-view>Voltar à conexão</button>',body:`<div class="stack" style="gap:14px"><div class="wizsteps">${steps.map((t,i)=>`<span class="${i+1===step?"on":i+1<step?"past":""}">${i+1}. ${t}</span>`).join("")}</div>${content}</div>`});
  const found=[["deck-7c21f0","Quadrada 4″ · sinal forte"],["deck-3fa9c1","Redonda 2.1″ · sinal médio"]].filter(([n])=>!boards.some(b=>b.name===n));
  const side=panel({icon:"bt",title:"Procurar por Bluetooth",sub:ui.pair?ui.pair.id+" pede pareamento":ui.scan?"Procurando… (planejado)":"Sem cabo (planejado)",side:toggle("scan","Procurar por Bluetooth"),body:ui.pair?`<div class="stack"><span>Confira se o código na placa é <b style="letter-spacing:3px;color:var(--gold2)">042917</b></span><div style="display:grid">${thumb("es3",.64,"par")}</div><div class="row"><button type="button" class="btn gold" data-act="confirm-ble">Confirmar código</button><button type="button" class="btn" data-act="cancel-ble">Cancelar</button></div></div>`:ui.scan?`<div class="stack">${found.map(([n,d])=>`<div class="item" style="flex-wrap:wrap"><span class="ico">${ic("chip")}</span><div><b>${n}</b><small>${d}</small></div><div class="row" style="flex:1 0 100%;flex-wrap:nowrap"><select aria-label="Permissão de ${n}"><option>Só olhar</option><option>Pode responder</option></select><button type="button" class="btn gold" data-act="add-ble" data-id="${n}">Adicionar</button></div></div>`).join("")||`<span class="muted small">Nenhuma placa nova.</span>`}</div>`:""});
  const tips=panel({icon:"list",title:"Antes de começar",sub:"Para a gravação dar certo",body:`<div class="stack small muted"><span>Use um cabo USB de dados, não só de carga.</span><span>Feche o monitor serial e o idf.py que estiverem usando a porta.</span><span>Se a placa não aparecer, segure BOOT ao conectar.</span></div>`});
  return{title:"Adicionar placa",desc:"Nada é gravado antes de você confirmar.",main,side:side+tips};
 },
 rede(){
  const main=panel({icon:"lock",title:"Placas pareadas pela rede",sub:"Criptografado e só para quem você pareou. Desligado = USB e Bluetooth.",side:toggle("lan","Permitir pela rede")})
   +panel({icon:"wifi",title:"Wi-Fi para as placas",sub:"Uma rede para todas · somente 2,4 GHz",body:`<form class="stack" data-form="wifi"><label class="field">Nome da rede<input class="txt" value="Rede de exemplo"></label><label class="field">Senha<input class="txt" type="password" placeholder="o preview não guarda"></label><div class="row"><button class="btn gold">Salvar e enviar às placas</button></div></form>`})
   +panel({icon:"chip",title:"Placas no Wi-Fi",sub:`${boards.filter(b=>b.wifi).length} de ${boards.length}`,body:`<div class="stack">${boards.map((b,i)=>`<div class="item"><span class="ico">${ic("chip")}</span><div><b>${b.name}</b><small>${!b.online?"desconectada: ligue o cabo para trocar a rede":b.wifi?"na rede de exemplo":"em "+LINK[b.link][0]+", ainda sem Wi-Fi"}</small></div>${!b.online?pill("Desconectada"):b.wifi?`<button type="button" class="btn" data-act="forget-wifi" data-n="${i}">Esquecer rede</button>`:`<button type="button" class="btn" data-act="send-wifi" data-n="${i}">Enviar Wi-Fi</button>`}</div>`).join("")}</div>`});
  const side=panel({icon:"screen",title:"Na tela da placa",sub:"Enquanto conecta",body:`<div style="display:grid">${thumb("es3",.64,"wifi")}</div>`})
   +panel({icon:"usb",title:"Transporte preferido",sub:"Wi-Fi e Bluetooth são planejados",body:linkSeg()})
   +panel({icon:"phone",title:ui.phone?"Celular":"Nenhum celular",sub:ui.phone?"Só olhar · visto há 2 dias":"Pareie com um código de uso único",side:ui.phone?`<button type="button" class="btn danger" data-act="set" data-key="phone" data-id="">Cortar</button>`:`<button type="button" class="btn" data-act="set" data-key="phone" data-id="1">Parear</button>`});
  return{title:"Rede",desc:"Sem cabo, se quiser.",main,side};
 },
 openbot(){
  // As faixas reais (leitor e hooks) são criadas pelo deck-module e encaixadas aqui depois do desenho (mountOpenbotSlot).
  const main=panel({icon:"agents",title:"OpenBot no deck",sub:"Tudo opcional e desligado por padrão · só neste PC",body:`<div class="stack small"><span>• <b>Leitor</b>: mostra quando um agente do OpenBot espera por você.</span><span>• <b>Hooks</b>: fazem o trabalho de cada agente aparecer na placa.</span></div>`})
   +`<div class="stack" data-openbot-slot></div>`;
  return{title:"OpenBot",desc:"Ligue o OpenBot e instale os hooks nos agentes.",main,side:""};
 },
 atualizacoes(){
  const app={pronta:`<div class="stack"><div class="stack small" style="gap:4px"><span>• Placas no Wi-Fi reconectam mais rápido após suspender</span><span>• Correção: o status mostrava uma placa removida</span><span>• Novo formato de tela</span></div><div class="row"><button type="button" class="btn gold" data-act="set" data-key="app" data-id="feita">Instalar e reiniciar</button><button type="button" class="btn" data-act="set" data-key="app" data-id="depois">Depois</button></div></div>`,depois:`<button type="button" class="btn" data-act="set" data-key="app" data-id="pronta">Verificar agora</button>`,feita:pill("Atualizado (simulação)","ok")}[ui.app];
  const main=panel({icon:"refresh",title:ui.app==="pronta"?"Há uma versão nova":"Aplicativo",sub:"Exemplo · os agentes continuam rodando durante a atualização",body:app})
   +panel({icon:"chip",title:"Firmware das placas",sub:"Placas nunca atualizam sozinhas; se falhar, voltam à versão anterior",body:`<div class="stack">${boards.map((b,i)=>{const p=ui.fw[b.name];return`<div class="item"><span class="ico">${ic("chip")}</span><div><b>${b.name}</b><small>${!b.update?"em dia":!b.online?"ligue o cabo ou traga de volta ao Wi-Fi":b.link==="ble"?"Bluetooth é lento demais para firmware":"pronta para atualizar"}</small>${p!==undefined&&b.update?meter(p):""}</div>${!b.update?pill("Em dia","ok"):!b.online?pill("Desconectada"):`<button type="button" class="btn gold" data-act="fw" data-n="${i}" ${p!==undefined?"disabled":""}>${p!==undefined?p+"%":"Atualizar"}</button>`}</div>`}).join("")}</div>`});
  const side=panel({icon:"sliders",title:"Como atualizar",sub:"Vale para o aplicativo",body:seg("updates",[["avisar","Avisar"],["auto","Automático"],["nunca","Nunca checar"]])});
  const safe=panel({icon:"lock",title:"Segurança",sub:"O que está previsto",body:`<div class="stack small muted"><span>Só instalar pacotes assinados.</span><span>Placa que falhar volta sozinha à versão anterior.</span><span>Os agentes não são interrompidos.</span></div>`});
  return{title:"Atualizações",desc:"Você decide quando.",main,side:side+safe};
 },
 geral(){
  const CPU={avisar:"Mostra um aviso na ilha e você decide.",suspender:"Pausa a ferramenta até você liberar.",off:"Nada é vigiado."};
  const off=ui.cpu==="off";
  const scene=(night,name,sub)=>`<button type="button" class="scene" data-act="set" data-key="night" data-id="${night}" aria-pressed="${ui.night===!!night}"><i class="${night?"night":""}"></i><span>${name}<small>${sub}</small></span></button>`;
  const main=`<section class="panel">${groupHead("Tela da prévia","Controles do visor simulado")}${
    setting({icon:"hand",title:"Aprovação por toque",sub:"Simula o gesto de segurar para permitir",control:toggle("approve","Simular aprovação por toque")})}${
    setting({icon:"moon",title:"Escurecer quando ociosa",sub:ui.dim?"Quando nenhum agente está trabalhando":"A tela fica sempre acesa",wide:true,control:(ui.dim?seg("dimAfter",[["1","1 min"],["5","5 min"],["15","15 min"]],""):"<span></span>")+toggle("dim","Escurecer quando ociosa")})}${
    setting({icon:"sun",title:"Brilho",sub:"Da tela quando está em uso",wide:true,control:slider("bright",10,100,"bv","Brilho")})}</section>
  <section class="panel">${groupHead("Proteção do computador","Para ferramentas que disparam o processador")}${
    setting({icon:"cpu",title:"Guarda de CPU",sub:CPU[ui.cpu],wide:true,control:seg("cpu",[["avisar","Avisar"],["suspender","Suspender"],["off","Desligado"]])})}${
    setting({icon:"sliders",title:"Limite de uso",sub:"Age quando uma ferramenta passa disto",wide:true,off,control:slider("cpuLimit",50,95,"cl","Limite de CPU",off)})}</section>
  <section class="panel">${groupHead("Cenário dos agentes","Aparência do lago na prévia")}<div class="scenes">${scene("","Lago ao entardecer","Água clara")}${scene("1","Lago à noite","Lanternas acesas")}<button type="button" class="scene" disabled><i class="soon">${ic("plus")}</i><span>Cenário das Brasas<small>A criar</small></span></button></div></section>`;
  const p=peek();
  const side=panel({icon:"screen",title:"Resultado na prévia",sub:"Muda junto com os ajustes locais",body:`<div class="stack">${seg("peek",[["pedido","Pedido"],["ociosa","Ociosa"],["normal","Em uso"]])}<div id="prev" style="display:grid">${p.html}</div><span class="muted small" style="text-align:center">${p.note}</span><button type="button" class="btn" data-act="defaults">${ic("refresh")}Restaurar padrões da prévia</button></div>`});
  return{title:"Ajustes da prévia",desc:"Simulação de tela e comportamento no Tokibi Desktop.",main,side};
 },
 windows(){
  const st={work:"navegando",wait:"esperando",done:"terminou",idle:"ocioso",error:"erro",lost:"hibernando"};
  const main=`<section class="panel"><div class="win"><div class="bg"></div>${ui.notch?sceneIsland():""}<div class="term">PS&gt; tokibi deck ls\n${agents.slice(0,11).map(x=>x.name.padEnd(16)+st[x.status].padEnd(11)+(x.live?"—":x.ctx+"%").padEnd(5)+(x.live?"—":"$"+x.cost.toFixed(2))).join("\n")}</div>
   ${ui.tray&&ui.pop?`<div class="pop"><div class="row" style="justify-content:space-between"><b>ESP32 Deck</b>${pill(needy().length+" precisam de você","gold")}</div><div class="minis">${agents.slice(0,8).map(x=>`<button type="button" class="${x.status}" data-act="goto" data-id="${x.name}">${art(x)}<span>${x.name}</span></button>`).join("")}</div></div>`:""}
   <div class="tbar"><span>⊞&nbsp;&nbsp;⌕</span>${ui.tray?`<button type="button" class="btn gold" data-act="set" data-key="pop" data-id="${ui.pop?"":"1"}">Tokibi · ${needy().length}</button>`:"<span></span>"}<span>21:30</span></div></div></section>`;
  const side=`<section class="panel">${groupHead("Avisos no Windows","Onde o deck aparece")}${
    setting({icon:"top",title:"Top Notch",sub:"A cápsula mostra quem chama",control:toggle("notch","Avisar no Top Notch")})}${
    setting({icon:"bottom",title:"Barra de tarefas",sub:"Contador e mini enseada",control:toggle("tray","Atalho na barra")})}${
    setting({icon:"term",title:"Terminal",sub:"tokibi deck ls",control:pill("Proposto")})}</section>`;
  return{title:"No Windows",desc:"Os mesmos agentes no Top Notch, na barra e no terminal.",main,side};
 }
};
/* ===================== Renderização e ações ===================== */
/** Escala o visor reservando espaço para a moldura e a margem do palco. */
function fit(){
 const visor=$("#fit");
 if(!visor) return;
 const desk=visor.closest(".desk"),shell=getComputedStyle(visor.parentElement);
 const margin=24;
 const availableWidth=desk.clientWidth-parseFloat(shell.paddingLeft)-parseFloat(shell.paddingRight)-margin;
 const availableHeight=desk.clientHeight-parseFloat(shell.paddingTop)-parseFloat(shell.paddingBottom)-margin;
 if(availableWidth<=0||availableHeight<=0) return;
 const [,width,height]=FORMATS[ui.fmt];
 const scale=Math.min(ui.fmt==="strip"?2.6:ui.fmt==="es3"?2.4:1.5,availableWidth/width,availableHeight/height);
 visor.style.width=`${width*scale}px`;
 visor.style.height=`${height*scale}px`;
 visor.firstElementChild.style.transform=`scale(${scale})`;
}
let shown="";
/** Resumo do pet para a coluna lateral. */
function petInfo(){const p=PetDeck.info();return`<div class="row" style="justify-content:space-between"><b>${p.name} · ${p.stage} · nível ${p.level}</b>${hearts(p.hearts)}</div>${meter(Math.round(100*(p.tokens-p.base)/(p.next-p.base)))}<span class="muted small">faltam ${(p.next-p.tokens).toLocaleString("pt-BR")} tokens para o próximo nível</span><div class="metrics"><div>alegria<b>${p.joy}%</b></div><div>energia<b>${p.energy}%</b></div><div>moedas<b>${p.coins}</b></div><div>tokens<b>${Math.round(p.tokens/1000)}k</b></div></div>`}
/** Leva o canvas do pet para a tela visível; miniaturas recebem uma cópia parada. */
function mountPet(){
 const slots=[...root.querySelectorAll("[data-pet]")],main=slots.find(x=>!x.closest("[inert]"));
 slots.forEach(x=>{if(x===main)x.appendChild(PetDeck.canvas);else{const k=document.createElement("canvas");k.width=480;k.height=320;k.getContext("2d").drawImage(PetDeck.canvas,0,0);x.appendChild(k)}});
}
Object.assign(PetDeck.host,{
 say:t=>toast(t),
 agents:()=>{ui.fmt="es3";go("tela");ui.scr="enseada";render()},
 agent:()=>{const a=needy()[0];ui.fmt="es3";go("tela");ui.scr="enseada";if(a)pick(a.name);render()},
 changed:()=>{const el=$("#petinfo");if(el)el.innerHTML=petInfo()}
});
/** Redesenha ilha, cabeçalho e página atual. */
function render(){
 PetDeck.sync({wait:waiting().length,work:running(),error:agents.filter(a=>a.status==="error").length});
 const t=tab(),n=needy().length;
 const navItems=[
  ["go","enseada","Lago",t==="enseada",n],
  ["go","sessoes","Sessões",t==="sessoes",0],
  ["go","tela","Placa",ui.group==="placa",0],
  ["group","ajustes","Ajustes da prévia",ui.group==="ajustes",0],
 ];
 $("#island").innerHTML=`<nav class="nav" aria-label="Áreas do ESP32 Deck">${navItems.map(([action,id,label,current,count])=>
  `<button type="button" data-act="${action}" data-id="${id}" ${current?'aria-current="page"':""}>${label}${count?`<span class="count" aria-label="${count} precisam de você">${count}</span>`:""}</button>`).join("")}</nav>`;
 const p=PAGES[t]();
 const boardView=ui.group==="placa";
 const managingBoard=boardView&&t!=="tela";
 const sampleTab=["evolucao","guarda","adicionar","rede","atualizacoes","geral","windows"].includes(t);
 const showExample=ui.group==="ajustes"&&isLive()?'<button type="button" class="btn" data-act="source">Ver exemplo</button>':"";
 const sectionControls=boardView
  ? (managingBoard
    ? '<button type="button" class="btn" data-act="go" data-id="tela" data-board-view>Voltar ao visor</button>'
    : '<button type="button" class="btn" data-act="go" data-id="placas" data-board-view>Gerenciar placa</button>')
  : `<div class="deck-page-controls"><div class="seg" role="group" aria-label="Telas de ${GROUPS[ui.group].label}">${Object.entries(GROUPS[ui.group].tabs).map(([k,v])=>`<button type="button" data-act="go" data-id="${k}" aria-pressed="${k===t}">${v}</button>`).join("")}</div>${showExample}</div>`;
 // Lago e Sessões já têm título no conteúdo e navegação direta na faixa acima.
 $("#head").innerHTML=ui.group==="agentes"?"":`<h1 tabindex="-1" title="${esc(p.desc)}">${managingBoard?"Gerenciar placa":p.title}</h1>${sampleTab?'<span class="sample">Simulação</span>':""}${sectionControls}`;
 const body=$("#body");
 // Devolve as faixas do OpenBot ao depósito antes de apagar o corpo da página (o innerHTML as destruiria).
 const holder=$("#openbot-holder"), oldSlot=body.querySelector("[data-openbot-slot]");
 if(holder&&oldSlot)holder.append(...oldSlot.children);
 const content=`${p.notice?`<div class="deck-notice">${p.notice}</div>`:""}
   <div class="grid ${p.side?"":"full"}" data-page="${t}" ${p.gallery?'data-gallery="true"':""}>
     <div class="col">${p.main}</div>${p.side?`<aside class="col">${p.side}</aside>`:""}
     ${p.gallery?`<div class="deck-gallery">${p.gallery}</div>`:""}
   </div>`;
 // O cadastro usa a mesma seção Conexão e mantém as demais ferramentas ao alcance.
 const boardSection=t==="adicionar"?"placas":t;
 body.innerHTML=managingBoard?`<div class="deck-board-management">
   <nav class="deck-board-nav" aria-label="Gerenciamento da placa">${BOARD_SECTIONS.map(([id,label])=>`<button type="button" data-act="go" data-id="${id}" ${boardSection===id?'aria-current="page"':""}>${label}</button>`).join("")}</nav>
   <div class="deck-board-content">${content}</div>
 </div>`:content;
 // A animação de entrada só toca quando a tela muda, não a cada atualização da demonstração.
 if(shown!==t){shown=t;body.classList.remove("enter");void body.offsetWidth;body.classList.add("enter")}else body.classList.remove("enter");
 const slot=body.querySelector("[data-openbot-slot]");
 if(holder&&slot)slot.append(...holder.children);
 mountPet();
 fit();
 const showDiagnostics=ui.group==="ajustes"&&isLive();
 $("#deck-footer").hidden=ui.group!=="placa"&&!showDiagnostics;
 $("#deck-device-meta").hidden=ui.group!=="placa";
 $("#foot2").hidden=!showDiagnostics;
 paintFoot();
 paintDemoBar();
 paintRanges();
}
/** Vai para uma aba, selecionando o grupo dela. @param {string} t Chave da aba. */
function go(t){const g=Object.keys(GROUPS).find(k=>GROUPS[k].tabs[t]);ui.group=g;ui.last[g]=t;ui.open=false;ui.island=false}
/** Responde ao pedido de um agente (perguntas em etapas avançam uma por vez). @param {number} n Opção. @param {object} [a] Agente. */
function answer(n,a=cur()){
 if(!a||a.status!=="wait"||!question(a).opts[n])return;
 const choice=question(a).opts[n][0];
 if(!a.ask.cmd&&a.ask.i<a.ask.steps.length-1){a.ask.i++;toast(`${a.name}: ${choice}. Próxima pergunta`);return}
 const no=a.ask.cmd&&n===2;
 toast(`${a.name}: ${no?"negado":choice} (simulação)`);
 Object.assign(a,{status:no?"idle":"work",pose:no?"idle":"bash",doing:no?"":"retomando o trabalho",ask:null,min:0});
 ui.open=false;ui.island=false;
}
/** Seleciona um agente; abrir quem terminou o alimenta. @param {string} name Agente. */
function pick(name){
 if(!get(name))return;
 ui.id=name;ui.open=true;ui.draft="";ui.stop=false;const a=cur();
 if(a.status==="done"&&!isLive()){Object.assign(a,{status:"idle",pose:"party",hearts:4});PetDeck.feed(10000);toast(a.name+" terminou: seu pet ganhou comida")}
}
/** Cria um agente novo. @param {string} name Nome. @param {object} extra Campos. */
function spawn(name,extra={}){let n=name,i=2;while(get(n))n=name+"-"+i++;agents.push(mk(n,"work",{level:0,doing:"nascendo",ctx:1,cost:0,tokens:0,turns:0,...extra}));ui.id=n;return n}
/** Progresso simulado. @param {number} step Incremento. @param {(p:number)=>boolean} onStep Retorna false quando terminar. */
function progress(step,onStep){let p=0;const t=setInterval(()=>{p=Math.min(100,p+step);onStep(p);if(p>=100)clearInterval(t)},130)}
const ACT={
 source:()=>{ui.source=isLive()?"demo":"live";ui.open=false;ui.island=false;reload()},
 group:b=>{ui.group=b.dataset.id;ui.open=false;ui.island=false},
 go:b=>go(b.dataset.id),
 set:b=>{const k=b.dataset.key,v=b.dataset.id;ui[k]=["demo","pop","phone","night","lost"].includes(k)?!!v:k==="wiz"?Number(v):v},
 scr:b=>{ui.scr=b.dataset.id;ui.open=false},
 page:b=>{ui.page=Number(b.dataset.id)},
 pick:b=>pick(b.dataset.id),
 mini:b=>{ui.id=b.dataset.id},
 ring:b=>{ui.id=b.dataset.id;ui.open=false},
 close:()=>{ui.open=false},
 first:()=>{const a=waiting()[0];if(a)pick(a.name)},
 goto:b=>{go("enseada");pick(b.dataset.id)},
 island:()=>{ui.island=!ui.island},
 "island-answer":b=>answer(Number(b.dataset.n),waiting()[0]),
 next:b=>{const w=waiting(),i=w.indexOf(cur());pick(w[(i+Number(b.dataset.n)+w.length)%w.length].name)},
 answer:b=>answer(Number(b.dataset.n)),
 show:()=>{go("tela");ui.scr="enseada";ui.open=true;if(ui.fmt==="strip")ui.fmt="es3"},
 "open-fmt":b=>{ui.fmt=b.dataset.id;go("tela");ui.scr="enseada"},
 "open-board":b=>{const x=boards[Number(b.dataset.n)];ui.fmt=x.fmt;go("tela");ui.scr=x.online?"enseada":"off"},
 focus:()=>toast("Terminal de "+cur().name+" em foco (simulação)"),
 pause:()=>{Object.assign(cur(),{status:"idle",pose:"idle",doing:"",ask:null,subs:[]});toast("Interrompido (simulação)")},
 stop:()=>{if(!ui.stop){ui.stop=true;return}const a=cur();agents.splice(agents.indexOf(a),1);ui.stop=false;ui.open=false;if(!agents.length)spawn("agente");ui.id=agents[0].name;toast(a.name+" encerrado (simulação)")},
 new:()=>toast(spawn("agente")+" nasceu como ovo"),
 restore:()=>{const a=get("site-antigo");Object.assign(a,{status:"work",frozen:false,pose:"think",doing:"retomando a sessão",hearts:1,ctx:31});ui.id=a.name;toast(a.name+" voltou de onde parou")},
 resume:b=>{const s=sessions[Number(b.dataset.n)];const n=spawn(s[1]+"-retomada",{level:5,doing:"retomando: "+s[0],branch:s[2],prompt:s[0],ctx:22});go("enseada");toast(n+" retomada (simulação)")},
 feed:()=>{clearInterval(ACT.timer);ui.eaten=0;let k=0;ACT.timer=setInterval(()=>{k++;ui.eaten=k<2?0:Math.round(30000*Math.pow(1.17,k));const h=$("#hatch");if(!h)ui.eaten=FULL;if(!h||levelOf(ui.eaten)>=42){clearInterval(ACT.timer)}if(h)h.innerHTML=hatch()},110)},
 flash:()=>{ui.wiz=3;ui.prog=0;progress(5,p=>{ui.prog=p;const g=$("#pg");if(g){g.value=p;$("#pc").textContent=p+"%"}if(p>=100){ui.wiz=4;render()}})},
 fw:b=>{const x=boards[Number(b.dataset.n)];ui.fw[x.name]=0;progress(10,p=>{ui.fw[x.name]=p;if(p>=100){x.update=false;delete ui.fw[x.name];toast(x.name+" atualizada (simulação)")}if(tab()==="atualizacoes")render()})},
 "add-ble":b=>{ui.pair={id:b.dataset.id,scope:b.previousElementSibling.value}},
 "confirm-ble":()=>{const{id,scope}=ui.pair;boards.push({name:id,fmt:id==="deck-3fa9c1"?"rnd":"sq",link:"ble",online:true,update:false,wifi:false,scope});ui.pair=null;toast(id+" pareada (simulação)")},
 "cancel-ble":()=>{ui.pair=null},
 forget:b=>{const[x]=boards.splice(Number(b.dataset.n),1);toast(x.name+" esquecida (simulação)")},
 "forget-wifi":b=>{const x=boards[Number(b.dataset.n)];x.wifi=false;if(x.link==="wifi")x.link="usb";toast("Rede esquecida em "+x.name+" (simulação)")},
 "send-wifi":b=>{const x=boards[Number(b.dataset.n)];x.wifi=true;x.link="wifi";toast("Rede enviada para "+x.name+" (simulação)")},
 defaults:()=>{Object.assign(ui,{approve:true,dim:true,dimAfter:"5",bright:85,cpu:"avisar",cpuLimit:85,night:false});toast("Padrões restaurados")},
 pet:b=>PetDeck.sim(b.dataset.id),
 say:b=>toast(b.dataset.id)
};
let timer=null,drag=null,swipe=null,swiped=false;
root.addEventListener("click",e=>{
 if(swiped){swiped=false;return}
 const b=e.target.closest("[data-act]");if(!b)return;
 const act=b.dataset.act;
 // Sai da prévia para o editor real sem redesenhar o Deck nem alterar as preferências da conexão.
 if(act==="open-devices"){openDevices();return}
 // Segurar é tratado em pointerdown; pelo teclado (detail 0) o Enter vale como gesto explícito.
 if(act==="hold"){if(isLive()){toast("Responder pelo PC ainda não está ligado: responda no terminal do agente.");return}if(e.detail===0&&ui.approve){answer(Number(b.dataset.n));render()}return}
 if(act!=="stop")ui.stop=false;
 if(isLive()&&BLOCKED.has(act)){toast(ANSWERS.has(act)?"Responder pelo PC ainda não está ligado: responda no terminal do agente.":"Ainda não está ligado aos agentes reais. Use os dados de exemplo para ver como vai ficar.");return}
 const keyboardNav=e.detail===0&&b.closest(".nav, .deck-board-nav");
 const changeBoardView=b.hasAttribute("data-board-view");
 ACT[act](b);render();
 if(changeBoardView)$("#head h1")?.focus();
 else if(keyboardNav)root.querySelector(`.${keyboardNav.className} [aria-current="page"]`)?.focus();
 else if(e.detail===0&&b.closest(".deck-visor-screens"))root.querySelector('.deck-visor-screens [aria-pressed="true"]')?.focus();
 else if(e.detail===0&&b.dataset.key)root.querySelector(`[data-key="${b.dataset.key}"][data-id="${b.dataset.id}"]`)?.focus();
});
/** Cancela o segurar em andamento. */
function release(){clearTimeout(timer);timer=null;root.querySelectorAll(".hold.on").forEach(x=>x.classList.remove("on"))}
root.addEventListener("pointerdown",e=>{
 const b=e.target.closest('[data-act="hold"]');
 if(!b){if(e.target.closest("#fit"))swipe=e.clientX;return}
 if(isLive()){toast("Responder pela placa ainda não está ligado: responda no terminal do agente.");return}
 if(!ui.approve){toast("Aprovação pela placa está desligada");return}
 b.classList.add("on");timer=setTimeout(()=>{timer=null;answer(Number(b.dataset.n));render()},600);
});
root.addEventListener("pointerup",e=>{
 release();
 if(swipe===null)return;
 const dx=e.clientX-swipe;swipe=null;
 if(Math.abs(dx)<50||!["enseada","needs"].includes(ui.scr)||ui.open)return;
 swiped=true;setTimeout(()=>swiped=false,50);
 const last=Math.max(0,Math.ceil(agents.length/(ui.fmt==="es3"?8:12))-1);
 if(dx>0){if(ui.scr==="enseada"&&ui.page===0)ui.scr="needs";else ui.page=Math.max(0,ui.page-1)}
 else if(ui.scr==="needs")ui.scr="enseada";else ui.page=Math.min(last,ui.page+1);
 render();
});
root.addEventListener("pointercancel",()=>{release();swipe=null});
root.addEventListener("pointerout",e=>{const b=e.target.closest('[data-act="hold"]');if(b&&!b.contains(e.relatedTarget))release()});
// Reordenar agentes arrastando um cartão sobre outro.
root.addEventListener("dragstart",e=>{const c=e.target.closest?.(".agent[data-id]");if(c){drag=c.dataset.id;e.dataTransfer.setData("text/plain",drag)}});
root.addEventListener("dragover",e=>{if(drag&&e.target.closest(".agent[data-id]"))e.preventDefault()});
root.addEventListener("drop",e=>{
 const c=e.target.closest(".agent[data-id]");if(!drag||!c)return;e.preventDefault();
 const i=agents.indexOf(get(drag)),j=agents.indexOf(get(c.dataset.id));
 [agents[i],agents[j]]=[agents[j],agents[i]];drag=null;render();
});
root.addEventListener("dragend",()=>drag=null);
root.addEventListener("change",e=>{const k=e.target.dataset.set;if(!k)return;ui[k]=e.target.type==="checkbox"?e.target.checked:e.target.value;if(k==="fmt"){ui.open=false;ui.page=0}render();root.querySelector(`[data-set="${k}"]`)?.focus({preventScroll:true})});
root.addEventListener("input",e=>{
 if(e.target.id==="prompt"){ui.draft=e.target.value;return}
 if(e.target.id==="query"){ui.query=e.target.value;$("#sessions").innerHTML=sessionList();return}
 const k=e.target.dataset.range;if(!k)return;
 ui[k]=Number(e.target.value);
 if(k==="bright"){$("#bv").textContent=ui.bright;root.querySelectorAll("#fit .lcd,#prev .lcd").forEach(s=>s.style.filter=`brightness(${(.35+ui.bright*.0065).toFixed(2)})`);return}
 if(k==="cpuLimit"){$("#cl").textContent=ui.cpuLimit;return}
 $("#lv").textContent=ui.level;$("#hr").textContent=ui.idle;$("#care").innerHTML=care();
});
root.addEventListener("submit",e=>{
 e.preventDefault();
 if(isLive()){toast("Enviar mensagens ao agente ainda não está ligado.");return}
 if(e.target.dataset.form==="wifi"){boards.forEach(b=>{if(b.online&&b.link==="usb")b.wifi=true});toast("Rede enviada às placas em USB (simulação)");render();return}
 const v=ui.draft.trim(),a=cur();if(!v)return;
 if(a.status==="work")a.queue.push(v);else Object.assign(a,{status:"work",pose:"think",doing:"pensando",ask:null,prompt:v});
 ui.draft="";toast("Mensagem enviada (simulação)");render();
});
document.addEventListener("keydown",e=>{
 if(!active||ui.source!=="demo"||tab()!=="enseada"||/INPUT|SELECT/.test(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;
 const n=Number(e.key)-1;if(n>=0&&n<3&&cur().status==="wait"){answer(n);render()}
});
window.addEventListener("resize",fit);
let ticks=0;
setInterval(()=>{
 // Só anima a demonstração onde não há formulário, e nunca no meio de uma interação.
 const el=document.activeElement;
 if(!active||isLive()||timer||drag||swipe!==null||!["enseada","tela","windows","pet"].includes(tab())||el&&(/INPUT|SELECT/.test(el.tagName)||el!==document.body&&el.matches(":focus-visible")))return;
 ticks++;
 PetDeck.feed(1000*running());
 agents.forEach(a=>{if(a.status!=="work")return;a.ctx=Math.min(95,a.ctx+1);a.tokens+=3;a.cost+=.03;if(a.level<1&&a.tokens>=50){a.level=1;toast("Um ovo chocou: "+a.name)}});
 // De tempos em tempos um agente pede permissão, para mostrar o aviso.
 if(ticks%8===0&&waiting().length<2){const a=agents.find(x=>x.status==="work"&&x.level>0);if(a){Object.assign(a,{status:"wait",pose:"wait",min:0,ask:permission("npm run build","npm")});toast(a.name+" chama você")}}
 render();
},3000);

/* ===================== Ligação com os agentes reais ===================== */
/** Ações que ainda não têm backend: no modo real avisam em vez de fingir. */
const BLOCKED = new Set(["answer", "island-answer", "pause", "stop", "new", "restore", "resume", "flash", "fw", "add-ble", "confirm-ble", "cancel-ble", "forget", "forget-wifi", "send-wifi", "focus"]);
const ANSWERS = new Set(["answer", "island-answer"]);
/** Converte um agente do backend para o formato do v14. */
function fromLive(d) {
  const status = d.status;
  return mk(d.name, status, {
    live: true,
    kind: PROVIDER_NAME[d.provider] || d.provider,
    model: "—",
    branch: "—",
    pose: d.pose || "idle",
    doing: DOING_NAME[d.doing] || d.doing || "",
    min: d.minutes,
    level: d.level,
    hearts: 4,
    ctx: 0,
    tokens: 0,
    cost: 0,
    turns: 0,
    prompt: "—",
    ask: status === "wait" ? permission("responda no terminal do agente", "a ferramenta") : null,
  });
}
/** Recarrega a lista de agentes conforme a fonte (reais ou exemplo) e redesenha. */
function reload() {
  const keep = ui.id;
  agents.length = 0;
  if (isLive()) agents.push(...live.agents.map(fromLive));
  else agents.push(...sampleAgents());
  ui.id = get(keep) ? keep : isLive() ? agents[0]?.name || "" : "firmware-s3";
  ui.page = 0;
  ui.open = false;
  render();
}
/** Há uma interação em andamento que não pode ser interrompida por um redesenho? */
function busy() {
  const el = document.activeElement;
  return !!(timer || drag || swipe !== null || (el && root.contains(el) && /INPUT|SELECT|TEXTAREA/.test(el.tagName)));
}
let pendingReload = false;
/** Segundos em texto curto. */
const agoTxt = (s) => { s = Math.max(0, Math.floor(s)); return s < 60 ? s + " s" : s < 3600 ? Math.floor(s / 60) + " min" : Math.floor(s / 3600) + " h"; };
/** Faixa do modo de exemplo: avisa e dá o caminho de volta aos agentes reais. */
function paintDemoBar() {
  const el = $("#demobar");
  if (!el) return;
  if (isLive()) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  el.innerHTML = `<span><b>Modo de exemplo</b></span><button type="button" class="btn" data-act="source">Voltar aos agentes reais</button>`;
}
/** Texto do rodapé: no modo real mostra o contador de eventos de hook (diagnóstico). */
function paintFoot() {
  const f = $("#foot2");
  if (!f) return;
  if (!isLive()) { f.textContent = "Lista de agentes de exemplo"; return; }
  const h = live.hooks;
  if (live.error) { f.innerHTML = `<span class="dot" style="background:var(--bad)"></span> ${esc(live.error)}`; return; }
  if (!h) { f.textContent = "Lendo os agentes…"; return; }
  if (!h.total) { f.innerHTML = `<span class="dot" style="background:#6b6770"></span> Nenhum evento de hook chegou ainda. Abra uma sessão NOVA do Claude Code no terminal do PC e envie uma mensagem.`; return; }
  const age = live.now - h.lastAt + (Date.now() / 1000 - live.fetchedAt);
  const who = PROVIDER_NAME[h.lastProvider] || h.lastProvider;
  f.innerHTML = `<span class="dot ${age < 120 ? "" : "hot"}"></span> ${h.total} eventos de hook recebidos · último: ${esc(who)} ${esc(h.lastKind)}${h.lastProject ? " · " + esc(h.lastProject) : ""} · há ${agoTxt(age)}`;
}
/** Preenchimento da trilha dos controles deslizantes (o estilo do app usa --range-fill). */
function paintRange(r) {
  const min = Number(r.min || 0), max = Number(r.max || 100);
  r.style.setProperty("--range-fill", ((Number(r.value) - min) / (max - min || 1)) * 100 + "%");
}
function paintRanges() { root.querySelectorAll('input[type="range"]').forEach(paintRange); }
root.addEventListener("input", (e) => { if (e.target.matches?.('input[type="range"]')) paintRange(e.target); });

render();
return {
  setActive(next) {
    active = next;
    PetDeck.setActive(next);
    if (next) requestAnimationFrame(() => { fit(); });
  },
  /** Abre Companions na área Pet e restaura o grupo do Deck ao sair desse recorte.
   * @param next Se o Deck está montado na área Pet.
   */
  setPetView(next) {
    if (next === (groupBeforePet !== null)) return;
    if (next) {
      groupBeforePet = ui.group;
      ui.group = "companions";
    } else if (groupBeforePet !== null) {
      ui.group = groupBeforePet;
      groupBeforePet = null;
    }
    render();
  },
  setLive(state, error = "") {
    const errChanged = live.error !== error;
    live.error = error;
    if (state) {
      live.now = state.now;
      live.hooks = state.hooks;
      live.fetchedAt = Date.now() / 1000;
      const sig = state.agents.map((a) => [a.name, a.provider, a.status, a.pose, a.doing, a.level, a.minutes].join("|")).join(";");
      const changed = sig !== live.sig;
      // Aviso de "terminou": quando um agente real passa a "done", o app avisa na hora (o ponto verde sozinho parecia "ativo").
      // Só compara com a lista anterior (na primeira leitura não avisa nada) e usa nome+provedor como chave.
      if (isLive() && live.agents.length) {
        const antes = new Map(live.agents.map((a) => [a.name + "|" + a.provider, a.status]));
        const acabou = state.agents.filter((a) => a.status === "done" && antes.has(a.name + "|" + a.provider) && antes.get(a.name + "|" + a.provider) !== "done");
        if (acabou.length) toast(acabou.map((a) => a.name).join(", ") + (acabou.length > 1 ? " terminaram" : " terminou") + ": não está mais trabalhando", 6000);
      }
      live.agents = state.agents;
      live.sig = sig;
      if (changed) pendingReload = true;
    }
    if (isLive() && (pendingReload || errChanged) && !busy()) { pendingReload = false; reload(); }
    paintFoot();
  },
};
}
