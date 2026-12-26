// MedSaarthi WhatsApp Chatbot Webhook — Vonage Messages API Sandbox
// Stack: Vercel Serverless (Node.js) + Groq Vision API + Vonage Messages Sandbox (Basic Auth)
// Privacy: Downloaded photo bytes are zeroed out in RAM immediately after encoding.

const WEB_APP_URL = (process.env.MEDSAARTHI_WEB_URL || 'https://done-ijd9.vercel.app').trim();

const SUPPORTED_LANGUAGES = {
  hi: { name: 'Hindi', script: 'Devanagari (हिन्दी)' },
  en: { name: 'English', script: 'English' },
  bn: { name: 'Bengali', script: 'Bengali (বাংলা)' },
  te: { name: 'Telugu', script: 'Telugu (తెలుగు)' },
  mr: { name: 'Marathi', script: 'Devanagari (मराठी)' },
  ta: { name: 'Tamil', script: 'Tamil (தமிழ்)' },
  gu: { name: 'Gujarati', script: 'Gujarati (ગુજરાતી)' },
  kn: { name: 'Kannada', script: 'Kannada (ಕನ್ನಡ)' },
  ml: { name: 'Malayalam', script: 'Malayalam (മലയാളം)' },
  pa: { name: 'Punjabi', script: 'Gurmukhi (ਪੰਜਾਬੀ)' },
  or: { name: 'Odia', script: 'Odia (ଓଡ଼ିଆ)' },
  ur: { name: 'Urdu', script: 'Urdu Arabic script (اردو)' },
};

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

function cleanE164Digits(num = '') {
  return String(num || '').replace(/\D/g, '').replace(/^00/, '');
}

function detectLanguage(text = '') {
  const lower = String(text || '').toLowerCase();
  if (/\b(english|en)\b/.test(lower)) return 'en';
  if (/\b(bengali|bangla|bn)\b/.test(lower)) return 'bn';
  if (/\b(telugu|te)\b/.test(lower)) return 'te';
  if (/\b(marathi|mr)\b/.test(lower)) return 'mr';
  if (/\b(tamil|ta)\b/.test(lower)) return 'ta';
  if (/\b(gujarati|gu)\b/.test(lower)) return 'gu';
  if (/\b(kannada|kn)\b/.test(lower)) return 'kn';
  if (/\b(malayalam|ml)\b/.test(lower)) return 'ml';
  if (/\b(punjabi|pa)\b/.test(lower)) return 'pa';
  if (/\b(odia|oriya|or)\b/.test(lower)) return 'or';
  if (/\b(urdu|ur)\b/.test(lower)) return 'ur';
  return 'hi';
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
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function parseInboundVonageMessage(body = {}) {
  // Ignore delivery/status callbacks if pointed to the same URL
  if (body.status && !body.message_type && !body.message?.content) {
    return { isStatusEvent: true };
  }

  // Vonage Messages API v1 format (default for modern Sandbox)
  if (body.message_type || typeof body.from === 'string') {
    const from = cleanE164Digits(body.from);
    const to = cleanE164Digits(body.to || process.env.VONAGE_SANDBOX_NUMBER);
    const type = String(body.message_type || '').toLowerCase();
    const text =
      type === 'image'
        ? String(body.image?.caption || '')
        : String(body.text || body.reply?.title || '');
    const imageUrl = type === 'image' ? String(body.image?.url || '') : '';
    const mimeType = type === 'image' ? 'image/jpeg' : '';
    return { isStatusEvent: false, from, to, type, text, imageUrl, mimeType };
  }

  // Vonage Messages API v0.1 fallback format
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
    const mimeType = type === 'image' ? 'image/jpeg' : '';
    return { isStatusEvent: false, from, to, type, text, imageUrl, mimeType };
  }

  return { isStatusEvent: true };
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
  const apiKey = (process.env.VONAGE_API_KEY || '').trim();
  const apiSecret = (process.env.VONAGE_API_SECRET || '').trim();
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
    throw new Error('Missing sender (VONAGE_SANDBOX_NUMBER) or recipient phone number.');
  }

  const endpoint = (process.env.VONAGE_SANDBOX_URL || 'https://messages-sandbox.nexmo.com/v1/messages').trim();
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

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = json?.detail || json?.title || `HTTP ${res.status}`;
    throw new Error(`Vonage Sandbox send failed (${res.status}): ${detail}`);
  }
  return json;
}

async function downloadVonageMedia(mediaUrl) {
  let res = await fetch(mediaUrl, { redirect: 'follow' });

  // Retry with Basic Auth if media endpoint requires authentication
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
  buffer.fill(0); // Immediately wipe raw image bytes from RAM
  return { base64, mimeType: contentType.startsWith('image/') ? contentType.split(';')[0] : 'image/jpeg' };
}

async function callGroqJson(messages, preferredModels) {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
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
  const visionModels = [
    ...(process.env.GROQ_MODEL ? [process.env.GROQ_MODEL.trim()] : []),
    'qwen/qwen3.8-27b',
    'meta-llama/llama-4-scout-17b-16e-instruct',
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
Never hallucinate drugs or numbers; if handwriting is unclear, set confidence < 0.70. Do NOT evaluate drug-drug interactions.`,
        },
        {
          type: 'image_url',
          image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${imageBase64}` },
        },
      ],
    },
  ];

  const extracted = await callGroqJson(messages, visionModels);

  // Translation safety net if Vision replied in English for a non-English language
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
        ['llama-3.3-70b-versatile', 'qwen/qwen3.8-27b']
      );
      if (tr.summaryLocalized) extracted.summaryLocalized = tr.summaryLocalized;
      if (tr.nextStep) extracted.nextStep = tr.nextStep;
    } catch {
      // Keep original text if translation fallback fails
    }
  }

  return extracted;
}

function formatPrescriptionReply(meds, clashes, summaryLocalized, langCode) {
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
    `\nVoice audio, print & phone alarms (.ics): ${WEB_APP_URL}`,
    '_Photo auto-purged. Informational aid only — confirm with your doctor or pharmacist._'
  );
  return lines.join('\n');
}

function formatLabReply(data) {
  const lines = ['*MedSaarthi — Lab Report Decoder*\n'];
  for (const m of (data.markers || []).slice(0, 8)) {
    const tag = /high|critical/i.test(m.status) ? '[HIGH]' : /low/i.test(m.status) ? '[LOW]' : '[OK]';
    lines.push(`${tag} *${m.name}:* ${m.value} ${m.unit || ''} (${m.status})`);
  }
  if (data.summaryLocalized) lines.push(`\n*Summary:* ${data.summaryLocalized}`);
  if (data.nextStep) lines.push(`\n*Next Step:* ${data.nextStep}`);
  lines.push(
    `\nVisual range sliders & voice playback: ${WEB_APP_URL}`,
    '_Photo auto-purged. Confirm all results with your doctor._'
  );
  return lines.join('\n');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).json({
      status: 'ok',
      service: 'MedSaarthi WhatsApp Webhook (Vonage Messages Sandbox + Groq Vision)',
      groqConfigured: Boolean(process.env.GROQ_API_KEY),
      vonageConfigured: Boolean(
        process.env.VONAGE_API_KEY &&
          process.env.VONAGE_API_SECRET &&
          process.env.VONAGE_SANDBOX_NUMBER
      ),
      webCompanion: WEB_APP_URL,
    });
  }

  let imageBase64 = null;
  let fromUser = '';
  let toBot = '';

  try {
    const body = await parseJsonBody(req);
    const msg = parseInboundVonageMessage(body);

    // Acknowledge status callbacks with 200 so Vonage doesn't retry for 24h
    if (msg.isStatusEvent || !msg.from) {
      return res.status(200).json({ ok: true, ignored: true });
    }

    fromUser = msg.from;
    toBot = msg.to || cleanE164Digits(process.env.VONAGE_SANDBOX_NUMBER || '');
    const text = String(msg.text || '').trim();
    const lower = text.toLowerCase();
    const langCode = detectLanguage(text);
    const isEnglish = langCode === 'en';

    let replyText = '';

    if (msg.type === 'image' && msg.imageUrl) {
      const media = await downloadVonageMedia(msg.imageUrl);
      imageBase64 = media.base64;
      const extracted = await decodeWithGroqVision(imageBase64, media.mimeType, langCode);

      if (extracted.detectedMode === 'lab') {
        replyText = formatLabReply(extracted);
      } else {
        const enrichedMeds = (extracted.medications || []).map((m) => {
          const mapped = mapBrandToSalt(m.brandName, m.genericSalt);
          return {
            ...m,
            genericSalt: mapped.genericSalt,
            strength: m.strength || mapped.defaultStrength,
          };
        });
        const clashes = checkDeterministicDdi(enrichedMeds);
        replyText = formatPrescriptionReply(enrichedMeds, clashes, extracted.summaryLocalized, langCode);
      }
    } else if (lower.includes('sample rx') || lower === '1') {
      const sampleMeds = [
        { brandName: 'Warf 5', genericSalt: 'Warfarin', strength: '5mg', confidence: 0.95, night: true, foodCue: 'After dinner' },
        { brandName: 'Brufen 400', genericSalt: 'Ibuprofen', strength: '400mg', confidence: 0.91, morning: true, night: true, foodCue: 'After food' },
        { brandName: 'Pan-D', genericSalt: 'Pantoprazole + Domperidone', strength: '40mg/30mg', confidence: 0.68, morning: true, foodCue: 'Before breakfast' },
      ];
      const clashes = checkDeterministicDdi(sampleMeds);
      replyText = formatPrescriptionReply(
        sampleMeds,
        clashes,
        isEnglish
          ? 'Warfarin and Ibuprofen together sharply increase bleeding risk. Consult your doctor immediately.'
          : 'वॉरफेरिन और इबुप्रोफेन साथ लेने से ब्लीडिंग का गंभीर खतरा है। तुरंत अपने डॉक्टर से सलाह लें।',
        langCode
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
      });
    } else {
      replyText = [
        '*Welcome to MedSaarthi WhatsApp Bot!*',
        '',
        'Send a *photo* of any handwritten prescription or blood test report to decode it instantly.',
        '',
        '*1-Tap Demo Presets:*',
        '• Reply *1* for Sample Rx (Warf + Brufen Clash)',
        '• Reply *2* for Sample Lab (HbA1c 8.4% Report)',
        '',
        `Full visual dashboard & voice player: ${WEB_APP_URL}`,
        '_Tip: Replies default to Hindi. Add "english", "bengali", "tamil", "telugu", "marathi", etc. in your message or photo caption to switch language._',
      ].join('\n');
    }

    const vonageRes = await sendVonageWhatsAppReply({
      to: fromUser,
      from: toBot,
      bodyText: replyText,
    });

    return res.status(200).json({ ok: true, messageUuid: vonageRes.message_uuid || null });
  } catch (err) {
    if (fromUser && toBot) {
      try {
        await sendVonageWhatsAppReply({
          to: fromUser,
          from: toBot,
          bodyText: `MedSaarthi could not process that right now: ${err.message}\n\nReply *1* or *2* to test the demo presets.`,
        });
      } catch {
        // Return 200 below so Vonage does not infinitely retry this failed event
      }
    }
    return res.status(200).json({ ok: false, error: err.message });
  } finally {
    imageBase64 = null;
  }
}
