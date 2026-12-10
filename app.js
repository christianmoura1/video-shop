"use strict";
/* Video Shop — MIT. 100% no navegador: IA escreve o roteiro (JSON),
   Canvas renderiza a animação em código, MediaRecorder exporta. */

const $ = (id) => document.getElementById(id);
const PRESETS = {
  openai:     { base: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  gemini:     { base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash" },
  openrouter: { base: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  grok:       { base: "https://api.x.ai/v1", model: "grok-3-mini" },
  custom:     { base: "", model: "" },
};

const EXAMPLE = {
  nome: "MORDOMO 500g",
  dor: "O mato tomou seu quintal?",
  avisoSeguranca: "Siga as instruções do rótulo",
  descricao: "O mato tomou seu quintal? 🌿😱 Você roça, roça e ele volta pior! Conheça o MORDOMO: 2 colheres em 8 litros de água, aplica com pulverizador em dia seco e ele age pela raiz — em alguns dias o mato amarela e seca. Sem pagar diária de roçador toda semana! 👇 Garanta o seu no carrinho laranja 🧡 Siga as instruções do rótulo.",
  hashtags: ["#TikTokShop", "#Achadinhos", "#MataMato", "#Jardinagem", "#CasaEUtilidades"],
  cenas: [
    { narracao: "O mato tomou seu quintal? Você roça, roça... e o mato volta pior?", palavraChave: "QUINTAL TOMADO?", pilula: "o mato volta pior", tom: "problema" },
    { narracao: "Pagar diária de roçador toda vez sai caro.", palavraChave: "SAI CARO!", pilula: "diária toda semana", tom: "problema" },
    { narracao: "Esse é o Mordomo. Duas colheres em oito litros de água.", palavraChave: "MORDOMO", pilula: "2 colheres em 8 litros", tom: "neutro" },
    { narracao: "Ele age pela raiz, por baixo da terra.", palavraChave: "AGE PELA RAIZ", pilula: "por baixo da terra", tom: "neutro" },
    { narracao: "Aplica em dia seco e, em alguns dias, o mato amarela e seca.", palavraChave: "AMARELA E SECA", pilula: "em alguns dias", tom: "conclusao" },
    { narracao: "Sem roçar toda semana. Garanta o seu no carrinho laranja!", palavraChave: "GARANTA O SEU!", pilula: "siga as instruções do rótulo ✓", tom: "conclusao" },
  ],
};

const SYSTEM_PROMPT = `Você é roteirista de vídeos curtos de venda para TikTok Shop no Brasil.
Estude o produto a partir das informações recebidas: identifique o que ele é de verdade, como funciona e como se usa. Não presuma pelo nome.
Regras duras:
- NÃO invente preço, marca, desconto ou característica que não foi informada.
- NÃO garanta resultado absoluto nem prometa cura/milagre; use "ajuda", "em alguns dias", conforme o caso.
- Produto químico/forte: inclua aviso de segurança ("siga as instruções do rótulo", use luvas) no avisoSeguranca e na última cena.
- Narração em pt-BR, frases curtas, segunda pessoa, perguntas retóricas, tom de curiosidade/venda.
Responda SOMENTE com JSON válido neste formato:
{
 "nome": "nome curto do produto",
 "dor": "pergunta-gancho curta em maiúsculas",
 "avisoSeguranca": "aviso curto ou vazio",
 "descricao": "descrição pronta para TikTok: gancho + problema + como funciona em 1 frase + benefício + CTA carrinho laranja",
 "hashtags": ["#TikTokShop","#Achadinhos","#DoProblema","#DoNicho","#CasaEUtilidades"],
 "cenas": [
   {"narracao":"...","palavraChave":"2-3 PALAVRAS","pilula":"frase curta","tom":"problema|neutro|conclusao"}
 ]
}
Exatamente 6 cenas: 1 gancho/dor, 2 problema/custo, 3 produto e como prepara/usa, 4 mecanismo por dentro, 5 demonstração/resultado, 6 benefício + CTA carrinho laranja.
Exatamente 5 hashtags.`;

/* ---------- persistência local ---------- */
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem("video-shop") || "{}");
    $("preset").value = s.preset || "openai";
    $("baseUrl").value = s.baseUrl || PRESETS.openai.base;
    $("model").value = s.model || PRESETS.openai.model;
    $("apiKey").value = s.apiKey || "";
    $("useTts").checked = s.useTts !== false;
    $("ttsModel").value = s.ttsModel || "tts-1";
    $("ttsVoice").value = s.ttsVoice || "alloy";
  } catch (_) { /* localStorage indisponível */ }
}
function saveSettings() {
  try {
    localStorage.setItem("video-shop", JSON.stringify({
      preset: $("preset").value, baseUrl: $("baseUrl").value.trim(),
      model: $("model").value.trim(), apiKey: $("apiKey").value.trim(),
      useTts: $("useTts").checked, ttsModel: $("ttsModel").value.trim(),
      ttsVoice: $("ttsVoice").value.trim(),
    }));
  } catch (_) { /* ignora */ }
}
$("preset").addEventListener("change", () => {
  const p = PRESETS[$("preset").value];
  if (p && p.base) { $("baseUrl").value = p.base; $("model").value = p.model; }
  saveSettings();
});
["baseUrl","model","apiKey","useTts","ttsModel","ttsVoice"].forEach((id) =>
  $(id).addEventListener("change", saveSettings));

function status(msg) { $("status").textContent = msg; }

/* ---------- IA ---------- */
async function fetchProductText(url) {
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const title = doc.title || "";
  const meta = doc.querySelector('meta[name="description"]')?.content || "";
  const body = (doc.body?.innerText || "").replace(/\s+/g, " ").slice(0, 4000);
  return [title, meta, body].filter(Boolean).join("\n");
}

async function askAI(productInfo) {
  const base = $("baseUrl").value.trim().replace(/\/$/, "");
  const key = $("apiKey").value.trim();
  if (!base || !key) throw new Error("Preencha a base URL e a sua chave de API.");
  const res = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({
      model: $("model").value.trim(),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: "Produto:\n" + productInfo },
      ],
      temperature: 0.7,
    }),
  });
  if (!res.ok) throw new Error("IA respondeu HTTP " + res.status + ": " + (await res.text()).slice(0, 300));
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  const jsonText = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const parsed = JSON.parse(jsonText);
  if (!Array.isArray(parsed.cenas) || parsed.cenas.length < 1) throw new Error("A IA não devolveu cenas válidas.");
  parsed.cenas = parsed.cenas.slice(0, 6);
  while (parsed.cenas.length < 6) parsed.cenas.push(parsed.cenas[parsed.cenas.length - 1]);
  parsed.hashtags = (parsed.hashtags || []).slice(0, 5);
  return parsed;
}

async function fetchNarration(text) {
  if (!$("useTts").checked) return null;
  const base = $("baseUrl").value.trim().replace(/\/$/, "");
  const key = $("apiKey").value.trim();
  if (!base || !key) return null;
  try {
    const res = await fetch(base + "/audio/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ model: $("ttsModel").value.trim(), voice: $("ttsVoice").value.trim(), input: text }),
    });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch (_) { return null; }
}

/* ---------- renderizador Canvas ---------- */
const canvas = $("stage");
const ctx = canvas.getContext("2d");
const W = 1080, H = 1920;
const ease = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function wrapText(text, cx, y, maxWidth, lineHeight) {
  const words = String(text).split(/\s+/); const lines = []; let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, cx, y + i * lineHeight));
  return lines.length;
}
function sky(top, bottom) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function character(x, y, s, mood, t) {
  const bob = Math.sin(t * 3) * 8 * s;
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(s, s);
  ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.beginPath(); ctx.ellipse(0, 330, 120, 26, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "#2563eb"; rr(-70, 60, 140, 210, 45); ctx.fill();            // corpo
  ctx.fillStyle = "#1e3a8a"; rr(-65, 250, 55, 90, 20); ctx.fill(); rr(10, 250, 55, 90, 20); ctx.fill(); // pernas
  ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 34; ctx.lineCap = "round";      // braços
  ctx.beginPath();
  if (mood === "happy") { ctx.moveTo(-60, 100); ctx.lineTo(-150, -10); ctx.moveTo(60, 100); ctx.lineTo(150, -10); }
  else { ctx.moveTo(-60, 100); ctx.lineTo(55, 190); ctx.moveTo(60, 100); ctx.lineTo(-55, 190); }
  ctx.stroke();
  ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.arc(0, -20, 78, 0, 7); ctx.fill(); // cabeça
  ctx.fillStyle = "#111827";
  ctx.beginPath(); ctx.arc(-28, -32, 9, 0, 7); ctx.arc(28, -32, 9, 0, 7); ctx.fill();
  ctx.strokeStyle = "#111827"; ctx.lineWidth = 8;
  ctx.beginPath();
  if (mood === "happy") ctx.arc(0, 2, 34, 0.15 * Math.PI, 0.85 * Math.PI);
  else ctx.arc(0, 42, 30, 1.15 * Math.PI, 1.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = "#16a34a"; rr(-84, -104, 168, 34, 17); ctx.fill();            // boné
  ctx.restore();
}
function weeds(n, color, t, dry) {
  ctx.strokeStyle = color; ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const x = (i * 173) % W, h = 130 + ((i * 97) % 190), sway = Math.sin(t * 2 + i) * 14;
    ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(x, H - 260);
    ctx.quadraticCurveTo(x + sway, H - 260 - h / 2, x + sway * 2, H - 260 - h * (dry ? 0.55 : 1));
    ctx.stroke();
  }
}
function productPack(cx, cy, s, name, t) {
  const pop = 0.85 + 0.15 * ease(clamp01(t * 2));
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s * pop, s * pop); ctx.rotate(Math.sin(t * 1.6) * 0.03);
  ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.ellipse(0, 330, 240, 40, 0, 0, 7); ctx.fill();
  const g = ctx.createLinearGradient(-220, -320, 220, 320);
  g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#dbeafe");
  ctx.fillStyle = g; rr(-220, -320, 440, 640, 42); ctx.fill();
  ctx.fillStyle = "#16a34a"; rr(-220, -320, 440, 150, 42); ctx.fill(); ctx.fillRect(-220, -220, 440, 50);
  ctx.fillStyle = "#f97316"; ctx.beginPath(); ctx.arc(0, 40, 105, 0, 7); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "900 92px system-ui"; ctx.textAlign = "center";
  ctx.fillText("★", 0, 74);
  ctx.fillStyle = "#14532d"; ctx.font = "900 58px system-ui";
  wrapText(String(name || "PRODUTO").toUpperCase(), 0, 230, 390, 64);
  ctx.restore();
}
function particles(t, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < 70; i++) {
    const x = (i * 149 + t * (12 + (i % 5) * 7)) % W;
    const y = (i * 211 + Math.sin(t + i) * 22) % H;
    ctx.globalAlpha = 0.16 + (i % 4) * 0.09;
    ctx.beginPath(); ctx.arc(x, y, 3 + (i % 4), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function diagram(t, p) {
  sky("#020617", "#0b1e4b"); particles(t, "#93c5fd");
  // corte do solo / mecanismo
  ctx.fillStyle = "#78350f"; ctx.fillRect(90, 980, W - 180, 560);
  ctx.fillStyle = "#92400e"; ctx.fillRect(90, 980, W - 180, 90);
  ctx.fillStyle = "#22c55e"; ctx.fillRect(90, 940, W - 180, 48);
  // raízes / canais
  ctx.strokeStyle = "#fde68a"; ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    const x = 220 + i * 130;
    ctx.lineWidth = 15 - i;
    ctx.beginPath(); ctx.moveTo(W / 2, 985);
    ctx.quadraticCurveTo(x, 1180, x + Math.sin(i * 2.1) * 70, 1450); ctx.stroke();
  }
  // fluxo animado
  for (let i = 0; i < 26; i++) {
    const f = (p * 1.4 + i / 26) % 1;
    const x = W / 2 + Math.sin(i * 2.7) * 330 * f;
    const y = 960 + f * 520;
    ctx.fillStyle = "#4ade80"; ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill();
  }
  // setas
  ctx.fillStyle = "#facc15";
  [-260, 0, 260].forEach((dx) => {
    const y = 760 + Math.sin(t * 4 + dx) * 18;
    ctx.beginPath();
    ctx.moveTo(W / 2 + dx, y + 90); ctx.lineTo(W / 2 + dx - 42, y + 20);
    ctx.lineTo(W / 2 + dx - 16, y + 20); ctx.lineTo(W / 2 + dx - 16, y - 60);
    ctx.lineTo(W / 2 + dx + 16, y - 60); ctx.lineTo(W / 2 + dx + 16, y + 20);
    ctx.lineTo(W / 2 + dx + 42, y + 20); ctx.closePath(); ctx.fill();
  });
  productPack(W / 2, 520, 0.52, "", t);
}
function cartCTA(t) {
  const s = 1 + Math.sin(t * 5) * 0.04;
  ctx.save(); ctx.translate(W / 2, 1240); ctx.scale(s, s);
  ctx.fillStyle = "#f97316"; rr(-330, -110, 660, 220, 48); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "900 74px system-ui"; ctx.textAlign = "center";
  ctx.fillText("🛒 CARRINHO", 0, -8); ctx.fillText("LARANJA", 0, 76);
  ctx.restore();
}
function captions(scene, data, idx, p) {
  // pílula topo
  const pillColor = scene.tom === "conclusao" ? "#16a34a" : scene.tom === "problema" ? "#dc2626" : "#0f172a";
  ctx.font = "700 46px system-ui"; ctx.textAlign = "center";
  const pill = String(scene.pilula || "");
  const pw = Math.min(W - 90, ctx.measureText(pill).width + 90);
  ctx.globalAlpha = 0.92; ctx.fillStyle = pillColor;
  rr((W - pw) / 2, 74, pw, 88, 44); ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = "#fff"; ctx.fillText(pill, W / 2, 132);
  if (idx === 0) {
    // título-gancho vermelho enorme
    ctx.font = "900 118px system-ui";
    ctx.lineWidth = 22; ctx.strokeStyle = "#000"; ctx.fillStyle = "#ef4444";
    const title = String(data.dor || scene.palavraChave || "").toUpperCase();
    const words = title.split(/\s+/); const lines = []; let line = "";
    for (const w of words) {
      if (ctx.measureText(line + " " + w).width > W - 110 && line) { lines.push(line); line = w; }
      else line = line ? line + " " + w : w;
    }
    if (line) lines.push(line);
    lines.slice(0, 4).forEach((l, i) => {
      const y = 330 + i * 128, scale = 0.7 + 0.3 * ease(clamp01(p * 3 - i * 0.25));
      ctx.save(); ctx.translate(W / 2, y); ctx.scale(scale, scale);
      ctx.strokeText(l, 0, 0); ctx.fillText(l, 0, 0); ctx.restore();
    });
  } else {
    ctx.font = "900 96px system-ui";
    ctx.lineWidth = 20; ctx.strokeStyle = "#000"; ctx.fillStyle = "#fff";
    const kw = String(scene.palavraChave || "").toUpperCase();
    const words = kw.split(/\s+/); const lines = []; let line = "";
    for (const w of words) {
      if (ctx.measureText(line + " " + w).width > W - 120 && line) { lines.push(line); line = w; }
      else line = line ? line + " " + w : w;
    }
    if (line) lines.push(line);
    lines.slice(0, 3).forEach((l, i) => {
      ctx.strokeText(l, W / 2, 1560 + i * 104); ctx.fillText(l, W / 2, 1560 + i * 104);
    });
  }
}
function drawScene(data, idx, p, t) {
  const scene = data.cenas[idx];
  const zoom = 1 + p * 0.05;
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H / 2);
  if (idx === 3) {
    diagram(t, p);
  } else {
    sky(idx >= 4 ? "#7dd3fc" : "#38bdf8", "#e0f2fe");
    ctx.fillStyle = "#fde047"; ctx.beginPath(); ctx.arc(880, 300, 105, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.9)";
    [[240, 300], [700, 210]].forEach(([x, y], i) => {
      const cx = x + Math.sin(t * 0.5 + i) * 30;
      ctx.beginPath(); ctx.ellipse(cx, y, 150, 52, 0, 0, 7); ctx.ellipse(cx + 90, y + 16, 110, 42, 0, 0, 7); ctx.fill();
    });
    ctx.fillStyle = idx >= 4 ? "#86efac" : "#4ade80"; ctx.fillRect(0, H - 330, W, 330);
    ctx.fillStyle = "#d6d3d1"; ctx.fillRect(0, H - 330, W, 42);
    if (idx === 0) { weeds(16, "#15803d", t, false); character(W / 2, 1080, 1.25, "sad", t); }
    if (idx === 1) {
      weeds(10, "#16a34a", t, false); character(320, 1100, 1.1, "sad", t);
      // contador de custo
      ctx.fillStyle = "#fff"; rr(560, 760, 420, 240, 36); ctx.fill();
      ctx.fillStyle = "#dc2626"; ctx.font = "900 86px system-ui"; ctx.textAlign = "center";
      ctx.fillText("R$ " + Math.round(80 + ease(p) * 420), 770, 880);
      ctx.fillStyle = "#475569"; ctx.font = "700 42px system-ui"; ctx.fillText("toda vez 💸", 770, 945);
    }
    if (idx === 2) productPack(W / 2, 980, 1.15, data.nome, t);
    if (idx === 4) {
      const dry = ease(clamp01(p * 1.3));
      weeds(16, dry > 0.5 ? "#ca8a04" : "#16a34a", t, dry > 0.5);
      character(330, 1100, 1.1, "happy", t);
      productPack(760, 1010, 0.72, data.nome, t);
      // spray
      ctx.strokeStyle = "rgba(56,189,248,.85)"; ctx.lineWidth = 9; ctx.lineCap = "round";
      for (let i = 0; i < 7; i++) {
        ctx.beginPath(); ctx.moveTo(470, 1080);
        ctx.quadraticCurveTo(650, 980 + i * 36, 880, 1180 + i * 42 + Math.sin(t * 6 + i) * 12); ctx.stroke();
      }
    }
    if (idx === 5) {
      weeds(5, "#a16207", t, true); character(300, 1060, 1.15, "happy", t);
      productPack(760, 900, 0.8, data.nome, t);
      ctx.fillStyle = "#16a34a"; ctx.beginPath(); ctx.arc(880, 560, 92, 0, 7); ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 30; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(828, 562); ctx.lineTo(866, 604); ctx.lineTo(940, 516); ctx.stroke();
      cartCTA(t);
    }
  }
  ctx.restore();
  captions(scene, data, idx, p);
}
function drawPreview(data) { drawScene(data, 0, 0.5, 1); }

/* ---------- gravação ---------- */
function pickMime() {
  const candidates = [
    'video/mp4;codecs="avc1.42E01E,mp4a.40.2"', "video/mp4",
    "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm",
  ];
  return candidates.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}

async function recordVideo(data, audioBuffer) {
  const durations = data.cenas.map((c) => Math.max(2.6, c.narracao.length / 15));
  let total = durations.reduce((a, b) => a + b, 0);
  let audioCtx = null, audioSource = null, decoded = null;
  const stream = canvas.captureStream(30);
  if (audioBuffer) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    decoded = await audioCtx.decodeAudioData(audioBuffer.slice(0));
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = decoded;
    audioSource.connect(dest);
    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    // distribui a duração do áudio proporcionalmente ao texto de cada cena
    const chars = data.cenas.reduce((a, c) => a + c.narracao.length, 0);
    data.cenas.forEach((c, i) => { durations[i] = Math.max(1.8, decoded.duration * c.narracao.length / chars); });
    total = durations.reduce((a, b) => a + b, 0);
  }
  const mime = pickMime();
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((resolve) => { recorder.onstop = resolve; });
  recorder.start(250);
  if (audioSource) audioSource.start();
  const start = performance.now();
  await new Promise((resolve) => {
    function frame(now) {
      const elapsed = (now - start) / 1000;
      if (elapsed >= total) { resolve(); return; }
      let acc = 0, idx = 0;
      while (idx < 5 && elapsed > acc + durations[idx]) { acc += durations[idx]; idx++; }
      drawScene(data, idx, clamp01((elapsed - acc) / durations[idx]), elapsed);
      status("Renderizando cena " + (idx + 1) + "/6… " + Math.round(elapsed / total * 100) + "%");
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  recorder.stop();
  await done;
  if (audioCtx) audioCtx.close();
  const type = mime || "video/webm";
  return { blob: new Blob(chunks, { type }), ext: type.includes("mp4") ? "mp4" : "webm", hasAudio: !!decoded };
}

function showResult(data, video) {
  const url = URL.createObjectURL(video.blob);
  const a = $("download");
  a.href = url;
  a.download = "video-shop." + video.ext;
  a.textContent = "⬇ Baixar vídeo (" + video.ext.toUpperCase() + (video.hasAudio ? ", com narração" : ", sem áudio") + ")";
  a.classList.remove("hidden");
  $("caption").value = data.descricao + "\n\n" + data.hashtags.join(" ");
  $("script").textContent = data.cenas.map((c, i) => (i + 1) + ". " + c.narracao).join("\n");
}

async function produce(data, withNarration) {
  let audio = null;
  if (withNarration) {
    status("Gerando narração…");
    audio = await fetchNarration(data.cenas.map((c) => c.narracao).join(" "));
    if (!audio) status("Provedor sem narração disponível — gerando vídeo sem áudio; o roteiro fica abaixo para gravar.");
  }
  const video = await recordVideo(data, audio);
  showResult(data, video);
  status("Pronto! Baixe o vídeo e copie a descrição." + (video.hasAudio ? "" : " (sem áudio: grave a narração pelo roteiro)"));
}

async function run(fn) {
  $("generate").disabled = true; $("example").disabled = true;
  try { await fn(); }
  catch (err) { status("Erro: " + err.message); }
  finally { $("generate").disabled = false; $("example").disabled = false; }
}

$("generate").addEventListener("click", () => run(async () => {
  saveSettings();
  const url = $("productUrl").value.trim();
  const manual = [$("productName").value.trim(), $("productDesc").value.trim()].filter(Boolean).join("\n");
  let info = manual;
  if (url) {
    status("Lendo o link do produto…");
    try {
      const text = await fetchProductText(url);
      info = [url, text, manual].filter(Boolean).join("\n");
    } catch (_) {
      if (!manual) throw new Error("O site do produto bloqueou a leitura do link (CORS). Preencha nome + descrição manual e tente de novo.");
      status("Link bloqueou a leitura (CORS) — usando sua descrição manual.");
      info = [url, manual].join("\n");
    }
  }
  if (!info) throw new Error("Cole o link do produto ou preencha nome + descrição.");
  status("IA estudando o produto e escrevendo o roteiro…");
  const data = await askAI(info);
  drawPreview(data);
  await produce(data, true);
}));

$("example").addEventListener("click", () => run(async () => {
  status("Renderizando exemplo do Mordomo (sem IA)…");
  drawPreview(EXAMPLE);
  await produce(EXAMPLE, false);
}));

$("copyCaption").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("caption").value);
  status("Descrição copiada ✓");
});

loadSettings();
drawPreview(EXAMPLE);
