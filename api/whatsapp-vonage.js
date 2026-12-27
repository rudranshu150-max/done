// MedSaarthi WhatsApp Chatbot Webhook — Vonage Messages API Sandbox
// Stack: Vercel Serverless (Node.js) + Groq Vision API + Vonage Messages Sandbox (Basic Auth)
// Flow: Language-first onboarding -> Prescription / Lab Photo OCR + Drug Clash Shield
// Privacy: Downloaded photo bytes are zeroed out in RAM immediately after encoding.

const SUPPORTED_LANGUAGES = {
  hi: { name: 'Hindi', native: 'हिन्दी', script: 'Devanagari (हिन्दी)' },
  en: { name: 'English', native: 'English', script: 'English' },
  bn: { name: 'Bengali', native: 'বাংলা', script: 'Bengali (বাংলা)' },
  te: { name: 'Telugu', native: 'తెలుగు', script: 'Telugu (తెలుగు)' },
  mr: { name: 'Marathi', native: 'मराठी', script: 'Devanagari (मराठी)' },
  ta: { name: 'Tamil', native: 'தமிழ்', script: 'Tamil (தமிழ்)' },
  gu: { name: 'Gujarati', native: 'ગુજરાતી', script: 'Gujarati (ગુજરાતી)' },
  kn: { name: 'Kannada', native: 'ಕನ್ನಡ', script: 'Kannada (ಕನ್ನಡ)' },
  ml: { name: 'Malayalam', native: 'മലയാളം', script: 'Malayalam (മലയാളം)' },
  pa: { name: 'Punjabi', native: 'ਪੰਜਾਬੀ', script: 'Gurmukhi (ਪੰਜਾਬੀ)' },
  or: { name: 'Odia', native: 'ଓଡ଼ିଆ', script: 'Odia (ଓଡ଼ିଆ)' },
  ur: { name: 'Urdu', native: 'اردو', script: 'Urdu Arabic script (اردو)' },
};

const LANGUAGE_ORDER = ['hi', 'en', 'bn', 'te', 'mr', 'ta', 'gu', 'kn', 'ml', 'pa', 'or', 'ur'];

// In-memory session store (lasts while Vercel serverless instance stays warm)
const USER_SESSIONS = new Map();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const INDIAN_BRAND_TO_SALT = {
  warf: { genericSalt: 'Warfarin', defaultStrength: '5mg' },
  'warf 5': { genericSalt: 'Warfarin', defaultStrength: '5mg' },
  acitrom: { genericSalt: 'Acenocoumarol', defaultStrength: '2mg' },
  brufen: { genericSalt: 'Ibuprofen', defaultStrength: '400mg' },
  'brufen 400': { genericSalt: 'Ibuprofen', defaultStrength: '400mg' },
  combiflam: { genericSalt: 'Ibuprofen + Paracetamol', defaultStrength: '400mg/325mg' },
  ecosprin: { genericSalt: 'Aspirin', defaultStrength: '75mg' },
  disprin: { genericSalt: 'Aspirin', defaultStrength: '325mg' },
  dolo: { genericSalt: 'Paracetamol', defaultStrength: '650mg' },
  'dolo 650': { genericSalt: 'Paracetamol', defaultStrength: '650mg' },
  crocin: { genericSalt: 'Paracetamol', defaultStrength: '500mg' },
  calpol: { genericSalt: 'Paracetamol', defaultStrength: '500mg' },
  glycomet: { genericSalt: 'Metformin', defaultStrength: '500mg' },
  'glycomet gp': { genericSalt: 'Metformin + Glimepiride', defaultStrength: '500mg/1mg' },
  telma: { genericSalt: 'Telmisartan', defaultStrength: '40mg' },
  amlong: { genericSalt: 'Amlodipine', defaultStrength: '5mg' },
  clopilet: { genericSalt: 'Clopidogrel', defaultStrength: '75mg' },
  'pan 40': { genericSalt: 'Pantoprazole', defaultStrength: '40mg' },
  'pan-d': { genericSalt: 'Pantoprazole + Domperidone', defaultStrength: '40mg/30mg' },
  omez: { genericSalt: 'Omeprazole', defaultStrength: '20mg' },
  atorva: { genericSalt: 'Atorvastatin', defaultStrength: '10mg' },
  azithral: { genericSalt: 'Azithromycin', defaultStrength: '500mg' },
  augmentin: { genericSalt: 'Amoxicillin + Clavulanate', defaultStrength: '625mg' },
  voveran: { genericSalt: 'Diclofenac', defaultStrength: '50mg' },
  shelcal: { genericSalt: 'Calcium + Vitamin D3', defaultStrength: '500mg' },
};

const DDI_RULES = [
  {
    pair: ['warfarin', 'ibuprofen'],
    severity: 'Critical',
    hi: 'गंभीर पेट ब्लीडिंग और INR बढ़ने का खतरा। डॉक्टर की अनुमति के बिना साथ न लें।',
    en: 'High risk of severe gastrointestinal bleeding and elevated INR. Consult your doctor before combining.',
  },
  {
    pair: ['warfarin', 'aspirin'],
    severity: 'Critical',
    hi: 'गंभीर अंदरूनी ब्लीडिंग का खतरा। साथ लेने से पहले डॉक्टर से सलाह लें।',
    en: 'Markedly increases major bleeding risk. Consult your doctor before combining.',
  },
  {
    pair: ['warfarin', 'diclofenac'],
    severity: 'Critical',
    hi: 'पेट में ब्लीडिंग का गंभीर खतरा। सुरक्षित दर्द निवारक के लिए डॉक्टर से पूछें।',
    en: 'High risk of gastrointestinal hemorrhage. Ask your doctor for a safer pain reliever.',
  },
  {
    pair: ['clopidogrel', 'omeprazole'],
    severity: 'Critical',
    hi: 'Omeprazole, Clopidogrel का असर कम कर सकता है। डॉक्टर से Pantoprazole के बारे में पूछें।',
    en: 'Omeprazole reduces Clopidogrel efficacy. Ask your doctor about Pantoprazole.',
  },
  {
    pair: ['telmisartan', 'ibuprofen'],
    severity: 'Moderate',
    hi: 'दर्द की दवा BP नियंत्रण कम कर सकती है और किडनी पर दबाव डाल सकती है।',
    en: 'NSAIDs may reduce BP control and strain kidneys. Avoid prolonged use.',
  },
  {
    pair: ['aspirin', 'ibuprofen'],
    severity: 'Moderate',
    hi: 'Ibuprofen, Aspirin का हृदय सुरक्षा असर कम कर सकता है और पेट में जलन बढ़ा सकता है।',
    en: 'Ibuprofen may blunt Aspirin cardioprotective effect and raise ulcer risk.',
  },
  {
    pair: ['metformin', 'ibuprofen'],
    severity: 'Moderate',
    hi: 'बार-बार दर्द की दवा किडनी फिल्ट्रेशन कम कर सकती है। 2-3 दिन से ज़्यादा लेने से पहले डॉक्टर से पूछें।',
    en: 'Frequent NSAID use can temporarily strain kidneys. Check with your doctor if used >2-3 days.',
  },
  {
    pair: ['atorvastatin', 'azithromycin'],
    severity: 'Moderate',
    hi: 'कभी-कभी मांसपेशियों में दर्द या कमज़ोरी का खतरा बढ़ सकता है।',
    en: 'Rarely increases statin-related muscle pain risk.',
  },
];

function cleanEnv(val = '') {
  return String(val || '').trim().replace(/^['"]+|['"]+$/g, '');
}

function cleanE164Digits(num = '') {
  return cleanEnv(num).replace(/\D/g, '').replace(/^00/, '');
}

function maskPhone(num = '') {
  const s = String(num || '');
  return s.length > 4 ? `***${s.slice(-4)}` : '***';
}

function getWebAppUrl(req) {
  const custom = cleanEnv(process.env.MEDSAARTHI_WEB_URL);
  if (custom) return custom.replace(/\/+$/, '');
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  if (host) return `https://${String(host).split(',')[0].trim()}`;
  return 'https://done-f12h.vercel.app';
}

function getUserSession(phone = '') {
  const key = cleanE164Digits(phone);
  if (!key) return null;
  const session = USER_SESSIONS.get(key);
  if (!session) return null;
  if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
    USER_SESSIONS.delete(key);
    return null;
  }
  return session;
}

function setUserSession(phone = '', updates = {}) {
  const key = cleanE164Digits(phone);
  if (!key) return;
  const existing = getUserSession(key) || { langCode: null, awaitingLanguage: true };
  USER_SESSIONS.set(key, { ...existing, ...updates, updatedAt: Date.now() });
}

function parseLanguageName(text = '') {
  const trimmed = String(text || '').trim().toLowerCase();
  if (!trimmed) return null;

  const exactMap = {
    hindi: 'hi', 'हिन्दी': 'hi', 'हिंदी': 'hi',
    english: 'en',
    bengali: 'bn', bangla: 'bn', 'বাংলা': 'bn',
    telugu: 'te', 'తెలుగు': 'te',
    marathi: 'mr', 'मराठी': 'mr',
    tamil: 'ta', 'தமிழ்': 'ta',
    gujarati: 'gu', 'ગુજરાતી': 'gu',
    kannada: 'kn', 'ಕನ್ನಡ': 'kn',
    malayalam: 'ml', 'മലയാളം': 'ml',
    punjabi: 'pa', 'ਪੰਜਾਬੀ': 'pa',
    odia: 'or', oriya: 'or', 'ଓଡ଼ିଆ': 'or',
    urdu: 'ur', 'اردو': 'ur',
  };
  if (exactMap[trimmed]) return exactMap[trimmed];

  // Match full language names only (avoid matching greetings like "hi" or words like "or")
  if (/\benglish\b/.test(trimmed)) return 'en';
  if (/\bhindi\b/.test(trimmed)) return 'hi';
  if (/\b(bengali|bangla)\b/.test(trimmed)) return 'bn';
  if (/\btelugu\b/.test(trimmed)) return 'te';
  if (/\bmarathi\b/.test(trimmed)) return 'mr';
  if (/\btamil\b/.test(trimmed)) return 'ta';
  if (/\bgujarati\b/.test(trimmed)) return 'gu';
  if (/\bkannada\b/.test(trimmed)) return 'kn';
  if (/\bmalayalam\b/.test(trimmed)) return 'ml';
  if (/\bpunjabi\b/.test(trimmed)) return 'pa';
  if (/\b(odia|oriya)\b/.test(trimmed)) return 'or';
  if (/\burdu\b/.test(trimmed)) return 'ur';

  return null;
}

function parseLanguageNumber(text = '') {
  const trimmed = String(text || '').trim().toLowerCase();
  const match = trimmed.match(/^(?:lang(?:uage)?\s*)?([1-9]|1[0-2])$/);
  if (!match) return null;
  return LANGUAGE_ORDER[Number(match[1]) - 1] || null;
}

function buildLanguagePromptMessage(webUrl) {
  const listLines = LANGUAGE_ORDER.map((code, idx) => {
    const info = SUPPORTED_LANGUAGES[code];
    return `${idx + 1}. ${info.name} (${info.native})`;
  });
  return [
    '*Namaste! Welcome to MedSaarthi*',
    'कृपया पहले अपनी भाषा चुनें / Please select your language first:',
    '',
    ...listLines,
    '',
    'Reply with a *number (1–12)* or language name (e.g., *1* for Hindi, *2* for English).',
    `Web app: ${webUrl}`,
  ].join('\n');
}

function buildLanguageConfirmedMessage(langCode, webUrl) {
  const info = SUPPORTED_LANGUAGES[langCode] || SUPPORTED_LANGUAGES.hi;
  if (langCode === 'hi') {
    return [
      `भाषा *${info.name} (${info.native})* सेट हो गई है।`,
      '',
      'आप ये सब कर सकते हैं:',
      '• किसी भी पर्चे या लैब रिपोर्ट की *फ़ोटो* भेजें',
      '• किसी भी दवा के बारे में *सवाल पूछें* (जैसे: _"Dolo 650 किस काम आती है?"_ या _"क्या Warf और Brufen साथ ले सकते हैं?"_)',
      '• *1* — सैंपल पर्चा (Warf + Brufen टकराव)',
      '• *2* — सैंपल लैब (HbA1c 8.4% रिपोर्ट)',
      '• *lang* — कभी भी भाषा बदलें',
      '',
      `विज़ुअल डैशबोर्ड और वॉइस प्लेयर: ${webUrl}`,
    ].join('\n');
  }
  return [
    `Language set to *${info.name} (${info.native})*.`,
    '',
    'Here is what you can do now:',
    '• Send a *photo* of any prescription or lab report',
    '• *Ask any medicine question* (e.g., _"What is Dolo 650 used for?"_, _"Side effects of Pan-D?"_, or _"Can I take Warf with Brufen?"_)',
    '• *1* — Sample Rx (Warf + Brufen Clash)',
    '• *2* — Sample Lab (HbA1c 8.4% Report)',
    '• *lang* — Change language anytime',
    '',
    `Visual dashboard & voice player: ${webUrl}`,
  ].join('\n');
}


function detectLangFromScript(text = '') {
  const s = String(text || '');
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/[\u0980-\u09FF]/.test(s)) return 'bn';
  if (/[\u0C00-\u0C7F]/.test(s)) return 'te';
  if (/[\u0B80-\u0BFF]/.test(s)) return 'ta';
  if (/[\u0A80-\u0AFF]/.test(s)) return 'gu';
  if (/[\u0C80-\u0CFF]/.test(s)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(s)) return 'ml';
  if (/[\u0A00-\u0A7F]/.test(s)) return 'pa';
  if (/[\u0B00-\u0B7F]/.test(s)) return 'or';
  if (/[\u0600-\u06FF]/.test(s)) return 'ur';
  return 'en';
}

function hasNonLatinScript(text = '') {
  return /[\u0600-\u06FF\u0900-\u0D7F]/.test(String(text || ''));
}

async function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  let raw = '';
  if (typeof req.body === 'string') {
    raw = req.body;
  } else if (Buffer.isBuffer(req.body)) {
    raw = req.body.toString('utf8');
  } else {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (!raw) return {};
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      console.error('[MedSaarthi] Failed to parse inbound JSON body, length:', trimmed.length);
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(trimmed).entries());
}

function parseInboundVonageMessage(body = {}) {
  if (body.status && !body.message_type && !body.message?.content) {
    return { isStatusEvent: true, status: body.status };
  }

  if (body.message_type || typeof body.from === 'string') {
    const from = cleanE164Digits(body.from);
    const to = cleanE164Digits(body.to || process.env.VONAGE_SANDBOX_NUMBER);
    const type = String(body.message_type || '').toLowerCase();
    const text =
      type === 'image'
        ? String(body.image?.caption || '')
        : String(body.text || body.reply?.title || '');
    const imageUrl = type === 'image' ? String(body.image?.url || '') : '';
    const audioUrl = type === 'audio' ? String(body.audio?.url || '') : '';
    const mimeType = type === 'image' ? 'image/jpeg' : (type === 'audio' ? 'audio/ogg' : '');
    return { isStatusEvent: false, from, to, type, text, imageUrl, audioUrl, mimeType };
  }

  if (body.message?.content) {
    const content = body.message.content;
    const from = cleanE164Digits(body.from?.number || '');
    const to = cleanE164Digits(body.to?.number || process.env.VONAGE_SANDBOX_NUMBER);
    const type = String(content.type || '').toLowerCase();
    const text =
      type === 'image'
        ? String(content.image?.caption || '')
        : String(content.text || '');
    const imageUrl = type === 'image' ? String(content.image?.url || '') : '';
    const audioUrl = type === 'audio' ? String(content.audio?.url || '') : '';
    const mimeType = type === 'image' ? 'image/jpeg' : (type === 'audio' ? 'audio/ogg' : '');
    return { isStatusEvent: false, from, to, type, text, imageUrl, audioUrl, mimeType };
  }

  return { isStatusEvent: true, status: 'unrecognized_payload', keys: Object.keys(body || {}) };
}

function mapBrandToSalt(brandName = '', extractedSalt = '') {
  const key = String(brandName).toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim();
  if (INDIAN_BRAND_TO_SALT[key]) return INDIAN_BRAND_TO_SALT[key];
  for (const [k, info] of Object.entries(INDIAN_BRAND_TO_SALT)) {
    if (key.startsWith(k) || key.includes(k)) return info;
  }
  return { genericSalt: extractedSalt || brandName || 'Unidentified', defaultStrength: '' };
}

function checkDeterministicDdi(medications = []) {
  const salts = medications.map((m) => String(m.genericSalt || '').toLowerCase());
  const clashes = [];
  for (const rule of DDI_RULES) {
    const [a, b] = rule.pair;
    if (salts.some((s) => s.includes(a)) && salts.some((s) => s.includes(b))) {
      clashes.push({
        drugA: a.charAt(0).toUpperCase() + a.slice(1),
        drugB: b.charAt(0).toUpperCase() + b.slice(1),
        severity: rule.severity,
        hi: rule.hi,
        en: rule.en,
      });
    }
  }
  return clashes;
}

function getVonageAuthHeader() {
  const apiKey = cleanEnv(process.env.VONAGE_API_KEY);
  const apiSecret = cleanEnv(process.env.VONAGE_API_SECRET);
  if (!apiKey || !apiSecret) {
    throw new Error('Missing VONAGE_API_KEY or VONAGE_API_SECRET in Vercel Environment Variables.');
  }
  return 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
}

async function sendVonageWhatsAppReply({ to, from, bodyText }) {
  const authHeader = getVonageAuthHeader();
  const sender = cleanE164Digits(from || process.env.VONAGE_SANDBOX_NUMBER || '');
  const recipient = cleanE164Digits(to || '');

  if (!sender || !recipient) {
    const err = new Error('Missing sender (VONAGE_SANDBOX_NUMBER) or recipient phone number.');
    err.isVonageSendError = true;
    throw err;
  }

  const endpoint = cleanEnv(
    process.env.VONAGE_SANDBOX_URL || 'https://messages-sandbox.nexmo.com/v1/messages'
  );
  const safeText = String(bodyText || '').slice(0, 3900);

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      from: sender,
      to: recipient,
      channel: 'whatsapp',
      message_type: 'text',
      text: safeText,
    }),
  });

  const rawBody = await res.text().catch(() => '');
  let json = {};
  try {
    json = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const detail = json?.detail || json?.title || json?.error_title || rawBody.slice(0, 240) || `HTTP ${res.status}`;
    const err = new Error(`Vonage Sandbox send failed (${res.status}): ${detail}`);
    err.isVonageSendError = true;
    err.statusCode = res.status;
    console.error('[MedSaarthi] Vonage send error:', JSON.stringify({
      status: res.status,
      detail,
      from: maskPhone(sender),
      to: maskPhone(recipient),
      endpoint,
    }));
    throw err;
  }
  return json;
}

async function downloadVonageMedia(mediaUrl) {
  let res = await fetch(mediaUrl, { redirect: 'follow' });

  if (res.status === 401 || res.status === 403) {
    res = await fetch(mediaUrl, {
      headers: { Authorization: getVonageAuthHeader() },
      redirect: 'follow',
    });
  }

  if (!res.ok) {
    throw new Error(`Could not download WhatsApp photo (HTTP ${res.status}).`);
  }

  const contentType = res.headers.get('content-type') || 'image/jpeg';
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const base64 = buffer.toString('base64');
  buffer.fill(0);
  return { base64, mimeType: contentType.startsWith('image/') ? contentType.split(';')[0] : 'image/jpeg' };
}


async function downloadVonageAudio(audioUrl) {
  let res = await fetch(audioUrl, { redirect: 'follow' });

  if (res.status === 401 || res.status === 403) {
    res = await fetch(audioUrl, {
      headers: { Authorization: getVonageAuthHeader() },
      redirect: 'follow',
    });
  }

  if (!res.ok) {
    throw new Error(`Could not download WhatsApp voice note (HTTP ${res.status}).`);
  }

  const rawType = (res.headers.get('content-type') || 'audio/ogg').split(';')[0].trim().toLowerCase();
  const mimeType = rawType.startsWith('audio/') ? rawType : 'audio/ogg';
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return { buffer, mimeType };
}

async function transcribeAudioWithGroq(audioBuffer, mimeType = 'audio/ogg') {
  const apiKey = cleanEnv(process.env.GROQ_API_KEY);
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is missing in Vercel Environment Variables.');
  }

  const extMap = {
    'audio/ogg': 'ogg',
    'audio/opus': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/mp4': 'm4a',
    'audio/m4a': 'm4a',
    'audio/aac': 'm4a',
    'audio/wav': 'wav',
    'audio/webm': 'webm',
  };
  const ext = extMap[mimeType] || 'ogg';
  const models = ['whisper-large-v3-turbo', 'whisper-large-v3'];

  let lastErr = '';
  try {
    for (const model of models) {
      const form = new FormData();
      const blob = new Blob([audioBuffer], { type: mimeType });
      form.append('file', blob, `voice.${ext}`);
      form.append('model', model);
      form.append('response_format', 'json');

      try {
        const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
          body: form,
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && typeof json?.text === 'string') {
          const transcript = json.text.trim();
          if (transcript) return transcript;
        }
        lastErr = `${model}: ${json?.error?.message || res.status}`;
        if (res.status === 401 || res.status === 403) throw new Error(lastErr);
      } catch (err) {
        if (String(err.message).includes('401') || String(err.message).includes('403')) throw err;
        lastErr = `${model}: ${err.message}`;
      }
    }
    throw new Error(`Voice transcription failed (${lastErr || 'empty audio'}).`);
  } finally {
    if (audioBuffer && typeof audioBuffer.fill === 'function') {
      audioBuffer.fill(0); // Immediately wipe raw voice bytes from RAM
    }
  }
}

async function callGroqJson(messages, preferredModels) {
  const apiKey = cleanEnv(process.env.GROQ_API_KEY);
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is missing in Vercel Environment Variables.');
  }

  let lastErr = '';
  for (const model of preferredModels) {
    const payload = {
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      ...(model.includes('qwen') ? { reasoning_effort: 'none' } : {}),
      ...(model.includes('gpt-oss') ? { reasoning_effort: 'low', max_tokens: 1800 } : {}),
      messages,
    };

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const raw = json?.choices?.[0]?.message?.content || '';
        const cleaned = raw
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```\s*$/, '')
          .trim();
        return JSON.parse(cleaned);
      }
      lastErr = `${model}: ${json?.error?.message || res.status}`;
      if (res.status === 401 || res.status === 403) throw new Error(lastErr);
    } catch (err) {
      if (String(err.message).includes('401') || String(err.message).includes('403')) throw err;
      lastErr = `${model}: ${err.message}`;
    }
  }
  throw new Error(`Groq Vision failed (${lastErr}).`);
}

async function decodeWithGroqVision(imageBase64, mimeType, langCode) {
  const langObj = SUPPORTED_LANGUAGES[langCode] || SUPPORTED_LANGUAGES.hi;
  const customModel = cleanEnv(process.env.GROQ_MODEL);
  const visionModels = [
    ...(customModel ? [customModel] : []),
    'qwen/qwen3.8-27b',
  ];

  const messages = [
    {
      role: 'system',
      content: `You are MedSaarthi, a clinical document OCR engine for Indian prescriptions and lab reports.
Write "summaryLocalized" and "nextStep" strictly in ${langObj.name} using ${langObj.script} script.
Keep "detectedMode", "brandName", "genericSalt", and "status" in English for deterministic safety rules.
Return ONLY valid JSON.`,
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `Decode this prescription or lab report into JSON:
{
  "detectedMode": "prescription" | "lab",
  "summaryLocalized": "concise 2-sentence patient summary strictly in ${langObj.name} (${langObj.script})",
  "nextStep": "short doctor follow-up step strictly in ${langObj.name} (${langObj.script})",
  "medications": [
    {
      "brandName": "brand name in English",
      "genericSalt": "generic salt in English",
      "strength": "e.g. 500mg",
      "confidence": 0.9,
      "morning": true,
      "afternoon": false,
      "night": true,
      "foodCue": "After food / Before food"
    }
  ],
  "markers": [
    { "name": "test name", "value": "8.4", "unit": "%", "status": "Low" | "Normal" | "High" | "Critical" }
  ]
}
STRICT ZERO-HALLUCINATION: Never guess or fabricate drugs, dosages, or lab numbers. If the image is blurry, unreadable, or not a medical document, return empty medications/markers arrays and clearly state in summaryLocalized (in ${langObj.name}) that you could not read it clearly and cannot guess, so please send a clearer photo or consult a doctor/pharmacist. If handwriting is partially unclear, set confidence < 0.70. Do NOT evaluate drug-drug interactions.`,
        },
        {
          type: 'image_url',
          image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${imageBase64}` },
        },
      ],
    },
  ];

  const extracted = await callGroqJson(messages, visionModels);

  if (
    langCode !== 'en' &&
    ((extracted.summaryLocalized && !hasNonLatinScript(extracted.summaryLocalized)) ||
      (extracted.nextStep && !hasNonLatinScript(extracted.nextStep)))
  ) {
    try {
      const tr = await callGroqJson(
        [
          {
            role: 'system',
            content: `Translate every value in the JSON object into simple, natural ${langObj.name} using ONLY ${langObj.script}. Return ONLY valid JSON with identical keys.`,
          },
          {
            role: 'user',
            content: JSON.stringify({
              summaryLocalized: extracted.summaryLocalized || '',
              nextStep: extracted.nextStep || '',
            }),
          },
        ],
        ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b']
      );
      if (tr.summaryLocalized) extracted.summaryLocalized = tr.summaryLocalized;
      if (tr.nextStep) extracted.nextStep = tr.nextStep;
    } catch (trErr) {
      console.warn('[MedSaarthi] Translation fallback skipped:', trErr.message);
    }
  }

  return extracted;
}


function findMentionedMedsInText(text = '') {
  const lower = String(text || '').toLowerCase();
  const found = [];
  const seenSalts = new Set();

  for (const [brand, info] of Object.entries(INDIAN_BRAND_TO_SALT)) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(lower)) {
      const saltKey = info.genericSalt.toLowerCase();
      if (!seenSalts.has(saltKey)) {
        seenSalts.add(saltKey);
        found.push({ brandName: brand, genericSalt: info.genericSalt, strength: info.defaultStrength });
      }
    }
  }

  // Also check raw generic salts directly mentioned in DDI rules
  const knownSalts = ['warfarin', 'ibuprofen', 'aspirin', 'diclofenac', 'clopidogrel', 'omeprazole', 'telmisartan', 'metformin', 'atorvastatin', 'azithromycin', 'paracetamol', 'pantoprazole'];
  for (const salt of knownSalts) {
    if (new RegExp(`\\b${salt}\\b`, 'i').test(lower) && !seenSalts.has(salt)) {
      seenSalts.add(salt);
      found.push({ brandName: salt, genericSalt: salt.charAt(0).toUpperCase() + salt.slice(1), strength: '' });
    }
  }

  return found;
}

async function callGroqText(messages, preferredModels) {
  const apiKey = cleanEnv(process.env.GROQ_API_KEY);
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is missing in Vercel Environment Variables.');
  }

  let lastErr = '';
  for (const model of preferredModels) {
    const payload = {
      model,
      temperature: 0.25,
      max_tokens: 700,
      ...(model.includes('qwen') ? { reasoning_effort: 'none' } : {}),
      ...(model.includes('gpt-oss') ? { reasoning_effort: 'low' } : {}),
      messages,
    };

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const raw = json?.choices?.[0]?.message?.content || '';
        const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        if (cleaned) return cleaned;
      }
      lastErr = `${model}: ${json?.error?.message || res.status}`;
      if (res.status === 401 || res.status === 403) throw new Error(lastErr);
    } catch (err) {
      if (String(err.message).includes('401') || String(err.message).includes('403')) throw err;
      lastErr = `${model}: ${err.message}`;
    }
  }
  throw new Error(`Groq Medicine Q&A failed (${lastErr}).`);
}

async function answerMedicineQuestion({ question, langCode, lastMeds = [], webUrl }) {
  const langObj = SUPPORTED_LANGUAGES[langCode] || SUPPORTED_LANGUAGES.hi;
  const isEnglish = langCode === 'en';

  // Run deterministic safety check on any medicines mentioned in the question + recent prescription
  const mentioned = findMentionedMedsInText(question);
  const combinedMeds = [...mentioned, ...(Array.isArray(lastMeds) ? lastMeds : [])];
  const clashes = checkDeterministicDdi(combinedMeds);

  const hasScannedRx = Array.isArray(lastMeds) && lastMeds.length > 0;
  const recentContext = hasScannedRx
    ? `ONLY these medicines are in the user's scanned prescription: [${lastMeds
        .map((m) => `${m.brandName} (${m.genericSalt} ${m.strength || ''})`)
        .join(', ')}]. Any other medicine the user asks about is NOT in their scanned prescription.`
    : 'NO prescription has been scanned in this session. Do NOT claim any medicine is in the user\'s prescription.';

  const clashContext =
    clashes.length > 0
      ? `CRITICAL DETERMINISTIC SAFETY ALERTS DETECTED: ${clashes
          .map((c) => `${c.drugA} + ${c.drugB} (${c.severity}): ${c.en}`)
          .join(' | ')}`
      : '';

  const qaModels = [
    'llama-3.3-70b-versatile',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-120b',
  ];

  const messages = [
    {
      role: 'system',
      content: `You are MedSaarthi, a helpful, safe, and clear Indian medicine & health information assistant on WhatsApp.
Rules:
1. Reply STRICTLY in ${langObj.name} using ${langObj.script} script.
2. Keep the reply concise and easy to read on WhatsApp (use short bullet points and *bold* for medicine names/headings, under 160 words).
3. Answer questions about Indian medicine brands, generic salts, uses, common side effects, food timing (before/after food), missed doses, and drug interactions ONLY when you are certain of the facts.
4. STRICT HONESTY / ZERO WRONG ADVICE: If the user's message is unclear, incomplete, gibberish, misspelled beyond recognition, or asks about a medicine/brand/composition you are NOT 100% sure about, NEVER guess or give wrong advice. Clearly say (in ${langObj.name}) that you could not understand or do not have confirmed information about it, and ask them to send a clearer question or prescription photo and consult a doctor or pharmacist.
5. STRICT PRESCRIPTION ACCURACY: NEVER say a medicine is in the user's prescription unless it is explicitly listed in the scanned prescription list below. If the user asks about a separate medicine that is NOT in their scanned prescription (or if no prescription was scanned), clearly state that it is NOT in their prescription before answering their question.
6. Never prescribe new medicines, never tell a patient to stop a prescribed medicine without consulting their doctor, and never diagnose serious conditions.
7. If emergency symptoms are mentioned (chest pain, severe bleeding, trouble breathing, fainting), advise immediate emergency medical care.
8. End with a 1-line reminder to confirm with a doctor or pharmacist.
${recentContext}
${clashContext}`.trim(),
    },
    {
      role: 'user',
      content: question,
    },
  ];

  const aiReply = await callGroqText(messages, qaModels);

  const parts = [];
  if (clashes.length > 0) {
    parts.push('*SAFETY SHIELD ALERT*');
    for (const c of clashes) {
      parts.push(`• *${c.drugA} + ${c.drugB}* (${c.severity}): ${isEnglish ? c.en : c.hi}`);
    }
    parts.push('');
  }
  parts.push(aiReply);
  parts.push('', `_Reply *menu* for options or *lang* to switch language._`);
  return parts.join('\n');
}

function formatPrescriptionReply(meds, clashes, summaryLocalized, langCode, webUrl) {
  const isEnglish = langCode === 'en';
  const lines = ['*MedSaarthi — Prescription Decoder*'];

  if (clashes.length > 0) {
    lines.push('\n*CRITICAL SAFETY SHIELD ALERT*');
    for (const c of clashes) {
      lines.push(`• *${c.drugA} vs ${c.drugB}* (${c.severity})`);
      lines.push(`  ${isEnglish ? c.en : c.hi}`);
    }
  } else {
    lines.push('\n*Safety Shield:* No known critical clashes detected.');
  }

  lines.push('\n*Visual Schedule:*');
  for (const m of meds.slice(0, 8)) {
    const slots = [
      m.morning ? 'Morning' : null,
      m.afternoon ? 'Afternoon' : null,
      m.night ? 'Night' : null,
    ].filter(Boolean);
    const timing = slots.length ? slots.join(' | ') : 'Verify timing with pharmacist';
    const warn = m.confidence < 0.75 ? ' [Verify handwriting]' : '';
    lines.push(`• *${m.brandName}* → ${m.genericSalt} ${m.strength || ''}${warn}`);
    lines.push(`  ${timing}${m.foodCue ? ` (${m.foodCue})` : ''}`);
  }

  if (summaryLocalized) lines.push(`\n${summaryLocalized}`);
  lines.push(
    `\nVoice audio, print & phone alarms (.ics): ${webUrl}`,
    '_Reply *lang* anytime to switch language. Photo auto-purged. Confirm with your doctor or pharmacist._'
  );
  return lines.join('\n');
}

function formatLabReply(data, webUrl) {
  const lines = ['*MedSaarthi — Lab Report Decoder*\n'];
  for (const m of (data.markers || []).slice(0, 8)) {
    const tag = /high|critical/i.test(m.status) ? '[HIGH]' : /low/i.test(m.status) ? '[LOW]' : '[OK]';
    lines.push(`${tag} *${m.name}:* ${m.value} ${m.unit || ''} (${m.status})`);
  }
  if (data.summaryLocalized) lines.push(`\n*Summary:* ${data.summaryLocalized}`);
  if (data.nextStep) lines.push(`\n*Next Step:* ${data.nextStep}`);
  lines.push(
    `\nVisual range sliders & voice playback: ${webUrl}`,
    '_Reply *lang* anytime to switch language. Photo auto-purged. Confirm all results with your doctor._'
  );
  return lines.join('\n');
}

export default async function handler(req, res) {
  const webUrl = getWebAppUrl(req);
  const vKey = cleanEnv(process.env.VONAGE_API_KEY);
  const vSecret = cleanEnv(process.env.VONAGE_API_SECRET);
  const vNumber = cleanE164Digits(process.env.VONAGE_SANDBOX_NUMBER);

  if (req.method !== 'POST') {
    return res.status(200).json({
      status: 'ok',
      service: 'MedSaarthi WhatsApp Webhook (Vonage Messages Sandbox + Groq Vision)',
      version: '2026-12-strict-rx-v10',
      groqConfigured: Boolean(cleanEnv(process.env.GROQ_API_KEY)),
      vonageKeyConfigured: Boolean(vKey),
      vonageSecretConfigured: Boolean(vSecret),
      vonageSandboxNumberConfigured: Boolean(vNumber),
      sandboxNumberLast4: vNumber ? vNumber.slice(-4) : null,
      vonageConfigured: Boolean(vKey && vSecret && vNumber),
      webCompanion: webUrl,
    });
  }

  let imageBase64 = null;
  let fromUser = '';
  let toBot = '';

  try {
    const body = await parseJsonBody(req);
    const msg = parseInboundVonageMessage(body);

    if (msg.isStatusEvent || !msg.from) {
      return res.status(200).json({ ok: true, ignored: true });
    }

    fromUser = msg.from;
    toBot = msg.to || vNumber;
    let text = String(msg.text || '').trim();
    let wasVoiceNote = false;

    if (msg.type === 'audio' && msg.audioUrl) {
      const audioMedia = await downloadVonageAudio(msg.audioUrl);
      text = await transcribeAudioWithGroq(audioMedia.buffer, audioMedia.mimeType);
      wasVoiceNote = true;
      console.log('[MedSaarthi] Voice note transcribed, len:', text.length);
    }

    const lower = text.toLowerCase();

    const session = getUserSession(fromUser);
    const wantsLangMenu = /^(lang|language|change language|bhasha|भाषा)$/i.test(lower);
    const isGreeting = /^(hi+|hello+|hey+|namaste|namaskar|start|good\s*(morning|afternoon|evening)|प्रणाम|नमस्ते|नमस्कार)[!.\s]*$/i.test(lower);
    const namedLang = parseLanguageName(text);
    const numberedLang = parseLanguageNumber(text);

    console.log('[MedSaarthi] Inbound:', JSON.stringify({
      type: msg.type,
      from: maskPhone(fromUser),
      hasImage: Boolean(msg.imageUrl),
      savedLang: session?.langCode || null,
      awaitingLanguage: Boolean(session?.awaitingLanguage),
    }));

    let replyText = '';

    // STEP 1: Any greeting or explicit language request -> always show language selection menu
    if ((wantsLangMenu || isGreeting) && msg.type !== 'image') {
      setUserSession(fromUser, { awaitingLanguage: true });
      replyText = buildLanguagePromptMessage(webUrl);
    }
    // STEP 2: User is choosing a language (first-time user or awaitingLanguage === true)
    else if (!session || session.awaitingLanguage || !session.langCode) {
      const pickedLang = numberedLang || namedLang;
      if (pickedLang && msg.type !== 'image') {
        setUserSession(fromUser, { langCode: pickedLang, awaitingLanguage: false });
        replyText = buildLanguageConfirmedMessage(pickedLang, webUrl);
      } else if (msg.type === 'image' && msg.imageUrl) {
        // If they sent a photo immediately, decode in caption language or Hindi, and remember it
        const langCode = namedLang || 'hi';
        setUserSession(fromUser, { langCode, awaitingLanguage: false });
        const media = await downloadVonageMedia(msg.imageUrl);
        imageBase64 = media.base64;
        const extracted = await decodeWithGroqVision(imageBase64, media.mimeType, langCode);
        if (extracted.detectedMode === 'lab') {
          replyText = formatLabReply(extracted, webUrl);
        } else {
          const enrichedMeds = (extracted.medications || []).map((m) => {
            const mapped = mapBrandToSalt(m.brandName, m.genericSalt);
            return { ...m, genericSalt: mapped.genericSalt, strength: m.strength || mapped.defaultStrength };
          });
          setUserSession(fromUser, { lastMeds: enrichedMeds });
          const clashes = checkDeterministicDdi(enrichedMeds);
          replyText = formatPrescriptionReply(enrichedMeds, clashes, extracted.summaryLocalized, langCode, webUrl);
        }
      } else if (wasVoiceNote || text.split(/\s+/).filter(Boolean).length >= 3) {
        const inferredLang = session?.langCode || detectLangFromScript(text);
        setUserSession(fromUser, { langCode: inferredLang, awaitingLanguage: false });
        replyText = await answerMedicineQuestion({
          question: text,
          langCode: inferredLang,
          lastMeds: session?.lastMeds || [],
          webUrl,
        });
      } else {
        setUserSession(fromUser, { awaitingLanguage: true });
        replyText = buildLanguagePromptMessage(webUrl);
      }
    }
    // STEP 3: Language is already chosen — handle photo, 1/2 demos, or language name switch
    else if (namedLang && msg.type !== 'image' && !lower.includes('sample')) {
      setUserSession(fromUser, { langCode: namedLang, awaitingLanguage: false });
      replyText = buildLanguageConfirmedMessage(namedLang, webUrl);
    } else {
      const langCode = namedLang || session.langCode || 'hi';
      const isEnglish = langCode === 'en';

      if (msg.type === 'image' && msg.imageUrl) {
        const media = await downloadVonageMedia(msg.imageUrl);
        imageBase64 = media.base64;
        const extracted = await decodeWithGroqVision(imageBase64, media.mimeType, langCode);

        if (extracted.detectedMode === 'lab') {
          replyText = formatLabReply(extracted, webUrl);
        } else {
          const enrichedMeds = (extracted.medications || []).map((m) => {
            const mapped = mapBrandToSalt(m.brandName, m.genericSalt);
            return {
              ...m,
              genericSalt: mapped.genericSalt,
              strength: m.strength || mapped.defaultStrength,
            };
          });
          setUserSession(fromUser, { lastMeds: enrichedMeds });
          const clashes = checkDeterministicDdi(enrichedMeds);
          replyText = formatPrescriptionReply(enrichedMeds, clashes, extracted.summaryLocalized, langCode, webUrl);
        }
      } else if (lower.includes('sample rx') || lower === '1') {
        const sampleMeds = [
          { brandName: 'Warf 5', genericSalt: 'Warfarin', strength: '5mg', confidence: 0.95, night: true, foodCue: 'After dinner' },
          { brandName: 'Brufen 400', genericSalt: 'Ibuprofen', strength: '400mg', confidence: 0.91, morning: true, night: true, foodCue: 'After food' },
          { brandName: 'Pan-D', genericSalt: 'Pantoprazole + Domperidone', strength: '40mg/30mg', confidence: 0.68, morning: true, foodCue: 'Before breakfast' },
        ];
        setUserSession(fromUser, { lastMeds: sampleMeds });
        const clashes = checkDeterministicDdi(sampleMeds);
        replyText = formatPrescriptionReply(
          sampleMeds,
          clashes,
          isEnglish
            ? 'Warfarin and Ibuprofen together sharply increase bleeding risk. Consult your doctor immediately.'
            : 'वॉरफेरिन और इबुप्रोफेन साथ लेने से ब्लीडिंग का गंभीर खतरा है। तुरंत अपने डॉक्टर से सलाह लें।',
          langCode,
          webUrl
        );
      } else if (lower.includes('sample lab') || lower === '2') {
        replyText = formatLabReply({
          markers: [
            { name: 'HbA1c', value: '8.4', unit: '%', status: 'High' },
            { name: 'Fasting Glucose', value: '162', unit: 'mg/dL', status: 'High' },
            { name: 'eGFR (Kidney)', value: '88', unit: 'mL/min', status: 'Normal' },
            { name: 'Hemoglobin', value: '11.2', unit: 'g/dL', status: 'Low' },
          ],
          summaryLocalized: isEnglish
            ? 'Your 3-month average blood sugar (HbA1c 8.4%) is elevated, while kidney function is normal.'
            : '3 महीने की औसत शुगर (HbA1c 8.4%) बढ़ी हुई है, जबकि किडनी की कार्यक्षमता सामान्य है।',
          nextStep: isEnglish
            ? 'Review diabetes dosage with your doctor within 7 days.'
            : '7 दिनों के भीतर डॉक्टर से डायबिटीज दवा की खुराक की समीक्षा करें।',
        }, webUrl);
      } else if (/^(menu|help)$/i.test(lower)) {
        replyText = buildLanguageConfirmedMessage(langCode, webUrl);
      } else {
        replyText = await answerMedicineQuestion({
          question: text,
          langCode,
          lastMeds: session.lastMeds || [],
          webUrl,
        });
      }
    }

    if (wasVoiceNote && text) {
      replyText = `🎤 _Heard: "${text}"_\n\n${replyText}`;
    }

    const vonageRes = await sendVonageWhatsAppReply({
      to: fromUser,
      from: toBot,
      bodyText: replyText,
    });

    console.log('[MedSaarthi] Reply sent OK, uuid:', vonageRes.message_uuid || null);
    return res.status(200).json({ ok: true, messageUuid: vonageRes.message_uuid || null });
  } catch (err) {
    console.error('[MedSaarthi] ERROR:', err.message);
    if (!err.isVonageSendError && fromUser && toBot) {
      try {
        await sendVonageWhatsAppReply({
          to: fromUser,
          from: toBot,
          bodyText: `MedSaarthi could not process that right now: ${err.message}\n\nReply *lang* to choose your language.`,
        });
      } catch (secondaryErr) {
        console.error('[MedSaarthi] Fallback reply failed:', secondaryErr.message);
      }
    }
    return res.status(200).json({ ok: false, error: err.message });
  } finally {
    imageBase64 = null;
  }
}
