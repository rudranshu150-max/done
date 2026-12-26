// MedSaarthi WhatsApp Chatbot Webhook (Twilio TwiML + Ephemeral In-Memory Processing)

const INDIAN_BRAND_TO_SALT = {
  warf: { genericSalt: 'Warfarin', defaultStrength: '5mg' },
  'warf 5': { genericSalt: 'Warfarin', defaultStrength: '5mg' },
  acitrom: { genericSalt: 'Acenocoumarol', defaultStrength: '2mg' },
  brufen: { genericSalt: 'Ibuprofen', defaultStrength: '400mg' },
  'brufen 400': { genericSalt: 'Ibuprofen', defaultStrength: '400mg' },
  combiflam: { genericSalt: 'Ibuprofen + Paracetamol', defaultStrength: '400mg/325mg' },
  ecosprin: { genericSalt: 'Aspirin', defaultStrength: '75mg' },
  dolo: { genericSalt: 'Paracetamol', defaultStrength: '650mg' },
  'dolo 650': { genericSalt: 'Paracetamol', defaultStrength: '650mg' },
  crocin: { genericSalt: 'Paracetamol', defaultStrength: '500mg' },
  glycomet: { genericSalt: 'Metformin', defaultStrength: '500mg' },
  telma: { genericSalt: 'Telmisartan', defaultStrength: '40mg' },
  amlong: { genericSalt: 'Amlodipine', defaultStrength: '5mg' },
  clopilet: { genericSalt: 'Clopidogrel', defaultStrength: '75mg' },
  'pan 40': { genericSalt: 'Pantoprazole', defaultStrength: '40mg' },
  'pan-d': { genericSalt: 'Pantoprazole + Domperidone', defaultStrength: '40mg/30mg' },
  omez: { genericSalt: 'Omeprazole', defaultStrength: '20mg' },
  atorva: { genericSalt: 'Atorvastatin', defaultStrength: '10mg' },
  azithral: { genericSalt: 'Azithromycin', defaultStrength: '500mg' },
  voveran: { genericSalt: 'Diclofenac', defaultStrength: '50mg' },
};

const DDI_RULES = [
  {
    pair: ['warfarin', 'ibuprofen'],
    severity: 'Critical',
    hi: 'गंभीर ब्लीडिंग का खतरा (GI bleeding / बढ़ा हुआ INR)। तुरंत डॉक्टर से सलाह लें।',
    en: 'High risk of severe gastrointestinal bleeding and elevated INR. Consult your doctor immediately.',
  },
  {
    pair: ['warfarin', 'aspirin'],
    severity: 'Critical',
    hi: 'गंभीर ब्लीडिंग का खतरा। साथ लेने से पहले डॉक्टर से पूछें।',
    en: 'Markedly increases major bleeding risk. Consult your doctor before combining.',
  },
  {
    pair: ['warfarin', 'diclofenac'],
    severity: 'Critical',
    hi: 'पेट में ब्लीडिंग का गंभीर खतरा। डॉक्टर से सुरक्षित दर्द की दवा पूछें।',
    en: 'High risk of gastrointestinal hemorrhage. Ask your doctor for a safer pain reliever.',
  },
  {
    pair: ['clopidogrel', 'omeprazole'],
    severity: 'Critical',
    hi: 'Omeprazole, Clopidogrel का असर कम कर सकता है। डॉक्टर से Pantoprazole के बारे में पूछें।',
    en: 'Omeprazole reduces Clopidogrel heart protection. Ask your doctor about Pantoprazole.',
  },
  {
    pair: ['telmisartan', 'ibuprofen'],
    severity: 'Moderate',
    hi: 'दर्द की दवा BP कंट्रोल कम कर सकती है और किडनी पर असर डाल सकती है।',
    en: 'NSAIDs may reduce BP control and strain kidneys. Avoid prolonged use.',
  },
];

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sendTwiml(res, messageText) {
  // Keep within WhatsApp/Twilio 1600-character safety limit
  const safeText = messageText.slice(0, 1550);
  const xml = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(safeText)}</Message></Response>`;
  res.setHeader('Content-Type', 'text/xml');
  return res.status(200).send(xml);
}

function mapBrandToSalt(brandName = '', extractedSalt = '') {
  const key = brandName.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim();
  if (INDIAN_BRAND_TO_SALT[key]) return INDIAN_BRAND_TO_SALT[key];
  for (const [k, info] of Object.entries(INDIAN_BRAND_TO_SALT)) {
    if (key.startsWith(k) || key.includes(k)) return info;
  }
  return { genericSalt: extractedSalt || brandName || 'Unidentified', defaultStrength: '' };
}

function checkDeterministicDdi(medications = []) {
  const salts = medications.map((m) => (m.genericSalt || '').toLowerCase());
  const clashes = [];
  for (const rule of DDI_RULES) {
    const [a, b] = rule.pair;
    if (salts.some((s) => s.includes(a)) && salts.some((s) => s.includes(b))) {
      clashes.push({
        drugA: a.charAt(0).toUpperCase() + a.slice(1),
        drugB: b.charAt(0).toUpperCase() + b.slice(1),
        ...rule,
      });
    }
  }
  return clashes;
}

async function downloadTwilioMedia(mediaUrl) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const headers = {};
  if (sid && token) {
    headers.Authorization = 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64');
  }

  const res = await fetch(mediaUrl, { headers });
  if (!res.ok) throw new Error(`Could not fetch WhatsApp image (HTTP ${res.status}). Check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in Vercel.`);
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const base64 = buffer.toString('base64');
  // Purge raw binary buffer immediately
  buffer.fill(0);
  return base64;
}

async function decodeWithGemini(imageBase64, mimeType, langHint = 'hi') {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY is missing in Vercel Environment Variables.');

  const models = [
    ...(process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL.trim()] : []),
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
  ];

  const prompt = `Decode this Indian medical prescription or diagnostic lab report into strict JSON.
Rules:
1. Detect "detectedMode": "prescription" or "lab".
2. Never hallucinate drugs or numbers. If handwriting is unclear, set confidence < 0.70.
3. Do NOT decide drug interactions (deterministic code handles safety checks).
4. Include a short plain-language summary in ${langHint === 'en' ? 'English' : 'simple Hindi (हिन्दी)'} in "summaryLocalized".`;

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: prompt },
          { inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          detectedMode: { type: 'STRING', enum: ['prescription', 'lab'] },
          summaryLocalized: { type: 'STRING' },
          medications: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                brandName: { type: 'STRING' },
                genericSalt: { type: 'STRING' },
                strength: { type: 'STRING' },
                confidence: { type: 'NUMBER' },
                morning: { type: 'BOOLEAN' },
                afternoon: { type: 'BOOLEAN' },
                night: { type: 'BOOLEAN' },
                foodCue: { type: 'STRING' },
              },
              required: ['brandName', 'confidence'],
            },
          },
          markers: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                name: { type: 'STRING' },
                value: { type: 'STRING' },
                unit: { type: 'STRING' },
                status: { type: 'STRING' },
              },
              required: ['name', 'value', 'status'],
            },
          },
          nextStep: { type: 'STRING' },
        },
        required: ['detectedMode'],
      },
    },
  };

  let lastErr = '';
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
      return JSON.parse(cleaned);
    }
    lastErr = `${model}: ${json?.error?.message || res.status}`;
    if ([400, 401, 403].includes(res.status)) throw new Error(lastErr);
  }
  throw new Error(`Gemini error: ${lastErr}`);
}

function formatPrescriptionReply(meds, clashes, summaryLocalized, isEnglish) {
  const lines = ['🩺 *MedSaarthi Prescription Decoder*'];

  if (clashes.length > 0) {
    lines.push('\n🚨 *CRITICAL SAFETY SHIELD ALERT*');
    for (const c of clashes) {
      lines.push(`• *${c.drugA} ⚡ ${c.drugB}* (${c.severity})`);
      lines.push(`  ${isEnglish ? c.en : c.hi}`);
    }
  } else {
    lines.push('\n✅ *Safety Shield:* No known critical clashes detected.');
  }

  lines.push('\n💊 *Schedule:*');
  for (const m of meds) {
    const slots = [
      m.morning ? '☀ Morning' : null,
      m.afternoon ? '🌤 Afternoon' : null,
      m.night ? '☾ Night' : null,
    ].filter(Boolean);
    const timing = slots.length ? slots.join(' | ') : 'Check timing with pharmacist';
    const warn = m.confidence < 0.75 ? ' ⚠️ *(Verify handwriting)*' : '';
    lines.push(`• *${m.brandName}* → ${m.genericSalt} ${m.strength || ''}${warn}`);
    lines.push(`  ${timing}${m.foodCue ? ` (${m.foodCue})` : ''}`);
  }

  if (summaryLocalized) lines.push(`\n🗣️ ${summaryLocalized}`);
  lines.push('\n🔒 _Photo auto-purged. Informational aid only — confirm with your doctor or pharmacist._');
  return lines.join('\n');
}

function formatLabReply(data) {
  const lines = ['🧪 *MedSaarthi Lab Report Decoder*\n'];
  for (const m of (data.markers || []).slice(0, 6)) {
    const icon = /high|critical/i.test(m.status) ? '🔺' : /low/i.test(m.status) ? '🔻' : '🟢';
    lines.push(`${icon} *${m.name}:* ${m.value} ${m.unit || ''} (${m.status})`);
  }
  if (data.summaryLocalized) lines.push(`\n🗣️ *Summary:* ${data.summaryLocalized}`);
  if (data.nextStep) lines.push(`\n👉 *Next Step:* ${data.nextStep}`);
  lines.push('\n🔒 _Photo auto-purged. Confirm all results with your doctor._');
  return lines.join('\n');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).send('MedSaarthi WhatsApp Webhook is active.');
  }

  let imageBase64 = null;
  try {
    const body = req.body || {};
    const text = String(body.Body || '').trim();
    const lower = text.toLowerCase();
    const numMedia = Number(body.NumMedia || 0);
    const isEnglish = lower.includes('english') || lower.includes('en');

    // 1. Handle Demo Commands & Greeting
    if (numMedia === 0) {
      if (lower.includes('sample rx') || lower === '1') {
        const sampleMeds = [
          { brandName: 'Warf 5', genericSalt: 'Warfarin', strength: '5mg', confidence: 0.95, night: true, foodCue: 'After dinner' },
          { brandName: 'Brufen 400', genericSalt: 'Ibuprofen', strength: '400mg', confidence: 0.91, morning: true, night: true, foodCue: 'After food' },
          { brandName: 'Pan-D', genericSalt: 'Pantoprazole + Domperidone', strength: '40mg/30mg', confidence: 0.68, morning: true, foodCue: 'Before breakfast' },
        ];
        const clashes = checkDeterministicDdi(sampleMeds);
        return sendTwiml(
          res,
          formatPrescriptionReply(
            sampleMeds,
            clashes,
            'वॉरफेरिन और इबुप्रोफेन साथ लेने से ब्लीडिंग का खतरा है। तुरंत डॉक्टर से सलाह लें।',
            isEnglish
          )
        );
      }

      if (lower.includes('sample lab') || lower === '2') {
        return sendTwiml(
          res,
          formatLabReply({
            markers: [
              { name: 'HbA1c', value: '8.4', unit: '%', status: 'High' },
              { name: 'Fasting Glucose', value: '162', unit: 'mg/dL', status: 'High' },
              { name: 'eGFR (Kidney)', value: '88', unit: 'mL/min', status: 'Normal' },
              { name: 'Hemoglobin', value: '11.2', unit: 'g/dL', status: 'Low' },
            ],
            summaryLocalized: '3 महीने की औसत शुगर (HbA1c) बढ़ी हुई है, जबकि किडनी सामान्य है।',
            nextStep: 'Review diabetes dosage with your doctor within 7 days.',
          })
        );
      }

      return sendTwiml(
        res,
        `🩺 *Welcome to MedSaarthi WhatsApp Bot!*\n\n📸 *Send a photo* of any handwritten prescription or blood test report to decode it instantly.\n\n⚡ *Try 1-Tap Demo Presets:*\n• Reply *1* for Sample Rx (Warf + Brufen Clash)\n• Reply *2* for Sample Lab (HbA1c 8.4% Report)\n\n_(Tip: Add the word "english" in your photo caption for English output; default is Hindi.)_`
      );
    }

    // 2. Handle Live Prescription / Lab Photo Upload
    const mediaUrl = body.MediaUrl0;
    const mimeType = body.MediaContentType0 || 'image/jpeg';
    if (!mimeType.startsWith('image/')) {
      return sendTwiml(res, '⚠️ Please send an *image photo* (JPG/PNG) of your prescription or lab report.');
    }

    imageBase64 = await downloadTwilioMedia(mediaUrl);
    const extracted = await decodeWithGemini(imageBase64, mimeType, isEnglish ? 'en' : 'hi');

    if (extracted.detectedMode === 'lab') {
      return sendTwiml(res, formatLabReply(extracted));
    }

    const enrichedMeds = (extracted.medications || []).map((m) => {
      const mapped = mapBrandToSalt(m.brandName, m.genericSalt);
      return {
        ...m,
        genericSalt: mapped.genericSalt,
        strength: m.strength || mapped.defaultStrength,
      };
    });
    const clashes = checkDeterministicDdi(enrichedMeds);
    return sendTwiml(res, formatPrescriptionReply(enrichedMeds, clashes, extracted.summaryLocalized, isEnglish));
  } catch (err) {
    return sendTwiml(res, `⚠️ MedSaarthi could not process that right now: ${err.message}\n\nReply *1* or *2* to test the demo presets.`);
  } finally {
    imageBase64 = null;
  }
}
