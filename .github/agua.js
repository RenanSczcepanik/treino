// Envia o lembrete de água para quem ligou os avisos e ainda está abaixo da meta.
const fs = require('fs');
const webpush = require(process.env.WEBPUSH_MOCK || 'web-push');

const VAPID_PUBLIC = 'BEeDXljpyg74cRTONrIVOs8BuE2LvkVR3cgSa_xzpOv-lr21p-4EPWbMXSyTGIWZKfJUzAVekwJ72AAxj6Z6amY';
const API = (fs.readFileSync('config.js', 'utf8').match(/api:\s*"([^"]+)"/) || [])[1];
const forcar = String(process.env.FORCAR) === 'true';

const FRASES = [
  'A Olivinha já bebeu água hoje. E você? 😼',
  'Hidratação em dia, trilha em dia. 🏍️',
  'Um copo agora e a Olivinha para de te encarar. 👀',
  'Pausa rápida: um copo d’água e de volta ao trabalho. 💻',
  'Músculo gosta de água. A Olivinha também. 🐾',
  'Bora? Um copo e você fica mais perto da meta. 💪'
];

async function chamar(acao, extra) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ acao, chave: process.env.ROBO_CHAVE }, extra || {}))
  });
  const j = await r.json();
  if (!j.ok) throw new Error('API: ' + j.erro);
  return j.data;
}

(async () => {
  if (!API) throw new Error('config.js sem endereço da API');
  if (!process.env.VAPID_PRIVATE || !process.env.ROBO_CHAVE) throw new Error('Faltam os segredos VAPID_PRIVATE e ROBO_CHAVE');
  webpush.setVapidDetails('https://renansczcepanik.github.io/treino/', VAPID_PUBLIC, process.env.VAPID_PRIVATE);
  const lista = await chamar('lembretesAgua', { forcar });
  let enviados = 0;
  for (const x of lista) {
    // Compatível com a API antiga (copos) e a nova (ml)
    const temMl = x.faltamMl !== undefined;
    const faltando = temMl ? x.faltamMl : x.faltam;
    if (faltando <= 0 && !forcar) { console.log(x.pessoa + ': meta batida, sem lembrete'); continue; }
    const frase = FRASES[(new Date().getUTCHours() + x.pessoa.length) % FRASES.length];
    const L = v => (Math.round(v / 100) / 10).toString().replace('.', ',') + ' L';
    let corpo;
    if (temMl) corpo = faltando > 0
      ? 'Você está em ' + L(x.ml) + ' de ' + L(x.meta) + '. Faltam ' + L(x.faltamMl) + ' (≈ ' + x.faltam + ' × ' + x.dose + ' ml). ' + frase
      : 'Meta batida (' + L(x.ml) + ' de ' + L(x.meta) + '). Isto é só um teste. 😺';
    else corpo = faltando > 0
      ? 'Você está em ' + x.copos + ' de ' + x.metaC + ' copos. Faltam ' + x.faltam + '. ' + frase
      : 'Meta batida (' + x.copos + ' de ' + x.metaC + '). Isto é só um teste. 😺';
    const payload = JSON.stringify({ tipo: 'agua', titulo: '💧 Hora da água, ' + x.pessoa, corpo, dose: x.dose || 250 });
    try {
      await webpush.sendNotification(x.sub, payload, { TTL: 7200, urgency: 'high' });
      enviados++; console.log(x.pessoa + ': enviado');
    } catch (e) {
      console.log(x.pessoa + ': falhou (' + e.statusCode + ')');
      if (e.statusCode === 404 || e.statusCode === 410) await chamar('desassinar', { id: x.id });
    }
  }
  if (!lista.length) console.log('Nada a enviar agora (fora do horário ou lembrete já enviado há pouco).');
  console.log('Lembretes enviados: ' + enviados);
})().catch(e => { console.error(e.message); process.exit(1); });
