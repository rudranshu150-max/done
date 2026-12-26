// MedSaarthi Vercel Serverless Pipeline — Powered by Groq Vision API
// Zero persistent image storage + Deterministic Clinical DDI Safety Shield + Full 12-Language Output

const SUPPORTED_LANGUAGES = {
  hi: { name: 'Hindi', native: 'हिन्दी', speechCode: 'hi-IN' },
  en: { name: 'English', native: 'English', speechCode: 'en-IN' },
  bn: { name: 'Bengali', native: 'বাংলা', speechCode: 'bn-IN' },
  te: { name: 'Telugu', native: 'తెలుగు', speechCode: 'te-IN' },
  mr: { name: 'Marathi', native: 'मराठी', speechCode: 'mr-IN' },
  ta: { name: 'Tamil', native: 'தமிழ்', speechCode: 'ta-IN' },
  gu: { name: 'Gujarati', native: 'ગુજરાતી', speechCode: 'gu-IN' },
  kn: { name: 'Kannada', native: 'ಕನ್ನಡ', speechCode: 'kn-IN' },
  ml: { name: 'Malayalam', native: 'മലയാളം', speechCode: 'ml-IN' },
  pa: { name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speechCode: 'pa-IN' },
  or: { name: 'Odia', native: 'ଓଡ଼ିଆ', speechCode: 'or-IN' },
  ur: { name: 'Urdu', native: 'اردو', speechCode: 'ur-IN' },
};

const INDIAN_BRAND_TO_SALT = {
  warf: { genericSalt: 'Warfarin', defaultStrength: '5mg', rxcui: '11289' },
  'warf 5': { genericSalt: 'Warfarin', defaultStrength: '5mg', rxcui: '11289' },
  acitrom: { genericSalt: 'Acenocoumarol', defaultStrength: '2mg', rxcui: '154' },
  brufen: { genericSalt: 'Ibuprofen', defaultStrength: '400mg', rxcui: '5640' },
  'brufen 400': { genericSalt: 'Ibuprofen', defaultStrength: '400mg', rxcui: '5640' },
  combiflam: { genericSalt: 'Ibuprofen + Paracetamol', defaultStrength: '400mg/325mg', rxcui: '5640' },
  ecosprin: { genericSalt: 'Aspirin', defaultStrength: '75mg', rxcui: '1191' },
  disprin: { genericSalt: 'Aspirin', defaultStrength: '325mg', rxcui: '1191' },
  dolo: { genericSalt: 'Paracetamol', defaultStrength: '650mg', rxcui: '161' },
  'dolo 650': { genericSalt: 'Paracetamol', defaultStrength: '650mg', rxcui: '161' },
  crocin: { genericSalt: 'Paracetamol', defaultStrength: '500mg', rxcui: '161' },
  calpol: { genericSalt: 'Paracetamol', defaultStrength: '500mg', rxcui: '161' },
  glycomet: { genericSalt: 'Metformin', defaultStrength: '500mg', rxcui: '6809' },
  'glycomet gp': { genericSalt: 'Metformin + Glimepiride', defaultStrength: '500mg/1mg', rxcui: '6809' },
  telma: { genericSalt: 'Telmisartan', defaultStrength: '40mg', rxcui: '73494' },
  amlong: { genericSalt: 'Amlodipine', defaultStrength: '5mg', rxcui: '17767' },
  clopilet: { genericSalt: 'Clopidogrel', defaultStrength: '75mg', rxcui: '32968' },
  'pan 40': { genericSalt: 'Pantoprazole', defaultStrength: '40mg', rxcui: '40790' },
  'pan-d': { genericSalt: 'Pantoprazole + Domperidone', defaultStrength: '40mg/30mg', rxcui: '40790' },
  omez: { genericSalt: 'Omeprazole', defaultStrength: '20mg', rxcui: '7646' },
  atorva: { genericSalt: 'Atorvastatin', defaultStrength: '10mg', rxcui: '83367' },
  azithral: { genericSalt: 'Azithromycin', defaultStrength: '500mg', rxcui: '18631' },
  augmentin: { genericSalt: 'Amoxicillin + Clavulanate', defaultStrength: '625mg', rxcui: '19711' },
  voveran: { genericSalt: 'Diclofenac', defaultStrength: '50mg', rxcui: '3355' },
  shelcal: { genericSalt: 'Calcium + Vitamin D3', defaultStrength: '500mg', rxcui: '1895' },
};

const DETERMINISTIC_DDI_RULES = [
  {
    pair: ['warfarin', 'ibuprofen'],
    severity: 'Critical',
    mechanism:
      'NSAIDs like Ibuprofen impair platelet function and irritate gastric mucosa while Warfarin inhibits clotting, sharply increasing risk of severe gastrointestinal bleeding and elevated INR.',
    action: 'Consult your doctor before taking together. Do not combine without explicit physician approval.',
  },
  {
    pair: ['warfarin', 'aspirin'],
    severity: 'Critical',
    mechanism: 'Dual antithrombotic effect markedly increases major internal bleeding risk.',
    action: 'Consult your cardiologist or doctor before taking both together.',
  },
  {
    pair: ['warfarin', 'diclofenac'],
    severity: 'Critical',
    mechanism: 'High risk of gastrointestinal hemorrhage and destabilized INR levels.',
    action: 'Consult your doctor for a safer pain-relief alternative.',
  },
  {
    pair: ['clopidogrel', 'omeprazole'],
    severity: 'Critical',
    mechanism: 'Omeprazole blocks CYP2C19 activation of Clopidogrel, reducing heart-protective antiplatelet efficacy.',
    action: 'Ask your doctor about switching Omeprazole to Pantoprazole.',
  },
  {
    pair: ['telmisartan', 'ibuprofen'],
    severity: 'Moderate',
    mechanism: 'NSAIDs can blunt the blood-pressure lowering effect of Telmisartan and strain kidney perfusion.',
    action: 'Monitor blood pressure and avoid prolonged NSAID use; check with your doctor.',
  },
  {
    pair: ['aspirin', 'ibuprofen'],
    severity: 'Moderate',
    mechanism: 'Ibuprofen can competitively block Aspirin cardioprotective antiplatelet action and raise stomach ulcer risk.',
    action: 'Discuss dose spacing or alternatives with your doctor.',
  },
  {
    pair: ['metformin', 'ibuprofen'],
    severity: 'Moderate',
    mechanism: 'Frequent NSAID use can temporarily reduce kidney filtration, increasing Metformin accumulation risk.',
    action: 'Stay hydrated and consult your doctor if taking painkillers for more than 2–3 days.',
  },
  {
    pair: ['atorvastatin', 'azithromycin'],
    severity: 'Moderate',
    mechanism: 'Rarely increases statin-related muscle toxicity (myopathy) risk.',
    action: 'Report unexplained muscle pain or weakness to your doctor.',
  },
];

const SAMPLE_PRESETS = {
  rx_warf_brufen: {
    isSample: true,
    detectedMode: 'prescription',
    medications: [
      {
        rawText: 'Tab Warf 5mg  0-0-1  (After dinner x 30 days)',
        brandName: 'Warf 5',
        genericSalt: 'Warfarin',
        strength: '5mg',
        confidence: 0.95,
        schedule: {
          morning: { take: false, foodCue: null },
          afternoon: { take: false, foodCue: null },
          night: { take: true, foodCue: 'after_food' },
        },
        durationDays: 30,
        notes: 'Take at the same time every night. Monitor INR regularly.',
      },
      {
        rawText: 'Tab Brufen 400mg  1-0-1  PC x 5 days',
        brandName: 'Brufen 400',
        genericSalt: 'Ibuprofen',
        strength: '400mg',
        confidence: 0.91,
        schedule: {
          morning: { take: true, foodCue: 'after_food' },
          afternoon: { take: false, foodCue: null },
          night: { take: true, foodCue: 'after_food' },
        },
        durationDays: 5,
        notes: 'Prescribed for joint pain after meals.',
      },
      {
        rawText: 'Cap Pan-D  1-0-0  AC (Before breakfast)',
        brandName: 'Pan-D',
        genericSalt: 'Pantoprazole + Domperidone',
        strength: '40mg/30mg',
        confidence: 0.68,
        schedule: {
          morning: { take: true, foodCue: 'before_food' },
          afternoon: { take: false, foodCue: null },
          night: { take: false, foodCue: null },
        },
        durationDays: 14,
        notes: 'Handwriting partially smudged — verify brand & strength with pharmacist.',
      },
    ],
  },
  lab_hba1c: {
    isSample: true,
    detectedMode: 'lab',
    markers: [
      {
        name: 'HbA1c (Glycated Hemoglobin)',
        value: 8.4,
        unit: '%',
        refMin: 4.0,
        refMax: 5.6,
        status: 'High',
        confidence: 0.98,
        plainMeaning: '3-month average blood sugar is elevated (diabetes target is typically <6.5%–7.0%).',
      },
      {
        name: 'Fasting Blood Glucose',
        value: 162,
        unit: 'mg/dL',
        refMin: 70,
        refMax: 99,
        status: 'High',
        confidence: 0.96,
        plainMeaning: 'Morning empty-stomach blood sugar is above the normal range.',
      },
      {
        name: 'eGFR (Kidney Function)',
        value: 88,
        unit: 'mL/min/1.73m²',
        refMin: 60,
        refMax: 120,
        status: 'Normal',
        confidence: 0.97,
        plainMeaning: 'Kidney filtration rate is healthy and within normal limits.',
      },
      {
        name: 'Hemoglobin (Hb)',
        value: 11.2,
        unit: 'g/dL',
        refMin: 12.0,
        refMax: 16.0,
        status: 'Low',
        confidence: 0.93,
        plainMeaning: 'Slightly low iron/blood count (mild anemia).',
      },
    ],
    plainSummary:
      'Your 3-month average blood sugar (HbA1c 8.4%) and fasting glucose are elevated, while kidney function (eGFR 88) is normal. Hemoglobin is mildly low.',
    actionableNextStep:
      'Review your diabetes medication dosage and diet plan with your doctor within 7 days.',
  },
};

function normalizeKey(str = '') {
  return str.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim();
}

function mapIndianBrandToSalt(brandName = '', extractedSalt = '') {
  const key = normalizeKey(brandName);
  if (INDIAN_BRAND_TO_SALT[key]) return INDIAN_BRAND_TO_SALT[key];
  for (const [brandKey, info] of Object.entries(INDIAN_BRAND_TO_SALT)) {
    if (key.startsWith(brandKey) || key.includes(brandKey)) return info;
  }
  return {
    genericSalt: extractedSalt || brandName || 'Unidentified Drug',
    defaultStrength: '',
    rxcui: null,
  };
}

function normalizeSlot(slot) {
  if (typeof slot === 'boolean') return { take: slot, foodCue: null };
  if (slot && typeof slot === 'object') {
    const validCue = ['before_food', 'after_food', 'anytime'].includes(slot.foodCue)
      ? slot.foodCue
      : null;
    return { take: Boolean(slot.take), foodCue: validCue };
  }
  return { take: false, foodCue: null };
}

function toNumberOrFallback(val, fallback) {
  const n = typeof val === 'number' ? val : parseFloat(String(val || '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : fallback;
}

async function fetchJsonWithTimeout(url, ms = 1600) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveRxCui(saltName, fallbackRxcui) {
  if (!saltName) return fallbackRxcui || null;
  const primarySalt = saltName.split('+')[0].trim();
  const data = await fetchJsonWithTimeout(
    `https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(primarySalt)}&search=1`,
    1400
  );
  return data?.idGroup?.rxnormId?.[0] || fallbackRxcui || null;
}

async function checkOpenFdaInteraction(drugA, drugB) {
  const a = drugA.split('+')[0].trim().toLowerCase();
  const b = drugB.split('+')[0].trim().toLowerCase();
  const url = `https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${encodeURIComponent(a)}"+AND+drug_interactions:"${encodeURIComponent(b)}"&limit=1`;
  const data = await fetchJsonWithTimeout(url, 1800);
  const snippet = data?.results?.[0]?.drug_interactions?.[0];
  if (!snippet) return null;
  return {
    drugA,
    drugB,
    severity: /bleed|hemorrhage|fatal|contraindicat|severe/i.test(snippet) ? 'Critical' : 'Moderate',
    mechanism: snippet.slice(0, 220).trim() + (snippet.length > 220 ? '...' : ''),
    action: 'Consult your doctor or pharmacist before taking these medicines together.',
    source: 'OpenFDA Drug Label Database',
  };
}

async function runDeterministicSafetyShield(rawMedications = []) {
  const enriched = await Promise.all(
    rawMedications.map(async (med) => {
      const mapped = mapIndianBrandToSalt(med.brandName || med.rawText, med.genericSalt);
      const genericSalt = mapped.genericSalt;
      const rxcui = await resolveRxCui(genericSalt, mapped.rxcui);
      const confidence = toNumberOrFallback(med.confidence, 0.72);

      return {
        rawText: med.rawText || med.brandName || 'Unidentified entry',
        brandName: med.brandName || med.rawText || 'Unidentified',
        genericSalt,
        strength: med.strength || mapped.defaultStrength || 'Verify strength',
        rxcui,
        confidence,
        needsVerification: confidence < 0.75,
        schedule: {
          morning: normalizeSlot(med.schedule?.morning),
          afternoon: normalizeSlot(med.schedule?.afternoon),
          night: normalizeSlot(med.schedule?.night),
        },
        durationDays: med.durationDays ? toNumberOrFallback(med.durationDays, null) : null,
        notes: med.notes || '',
      };
    })
  );

  const salts = enriched.map((m) => m.genericSalt);
  const normalizedSalts = salts.map((s) => s.toLowerCase());
  const interactions = [];

  for (const rule of DETERMINISTIC_DDI_RULES) {
    const [a, b] = rule.pair;
    if (normalizedSalts.some((s) => s.includes(a)) && normalizedSalts.some((s) => s.includes(b))) {
      interactions.push({
        drugA: a.charAt(0).toUpperCase() + a.slice(1),
        drugB: b.charAt(0).toUpperCase() + b.slice(1),
        severity: rule.severity,
        mechanism: rule.mechanism,
        action: rule.action,
        source: 'RxNorm + Deterministic Clinical DDI Rules',
      });
    }
  }

  const coveredPairs = new Set(
    interactions.map((i) => [i.drugA.toLowerCase(), i.drugB.toLowerCase()].sort().join('|'))
  );
  const fdaChecks = [];
  for (let i = 0; i < salts.length; i++) {
    for (let j = i + 1; j < salts.length; j++) {
      const key = [salts[i].toLowerCase(), salts[j].toLowerCase()].sort().join('|');
      if (!coveredPairs.has(key) && salts[i].toLowerCase() !== salts[j].toLowerCase()) {
        fdaChecks.push(checkOpenFdaInteraction(salts[i], salts[j]));
      }
    }
  }
  const fdaFound = (await Promise.all(fdaChecks)).filter(Boolean);
  const allInteractions = [...interactions, ...fdaFound];

  let overallSeverity = 'Safe';
  if (allInteractions.some((i) => i.severity === 'Critical')) overallSeverity = 'Critical';
  else if (allInteractions.some((i) => i.severity === 'Moderate')) overallSeverity = 'Moderate';

  return {
    medications: enriched,
    safetyShield: { overallSeverity, interactions: allInteractions },
  };
}

async function extractWithGroqVision(imageBase64, mimeType, requestedMode, languageCode) {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'Server GROQ_API_KEY is not configured in Vercel Environment Variables. Add GROQ_API_KEY in Vercel Project Settings -> Environment Variables and redeploy.'
    );
  }

  const langObj = SUPPORTED_LANGUAGES[languageCode] || SUPPORTED_LANGUAGES.hi;
  const models = [
    ...(process.env.GROQ_MODEL ? [process.env.GROQ_MODEL.trim()] : []),
    'qwen/qwen3.8-27b',
    'meta-llama/llama-4-scout-17b-16e-instruct',
  ];

  const prompt = `You are a clinical document OCR extraction engine specialized in Indian handwritten prescriptions and diagnostic lab reports.
Return ONLY a valid JSON object matching this exact structure (no markdown, no extra commentary):

{
  "detectedMode": "prescription" | "lab",
  "voiceSummaryLocalized": "Warm, clear 2-sentence patient voice summary in ${langObj.name} (${langObj.native}) with no markdown",
  "medications": [
    {
      "rawText": "original line from prescription",
      "brandName": "brand name written in English/Latin script for pharmacy safety",
      "genericSalt": "active generic salt in English for RxNorm lookup",
      "strength": "e.g. 500mg",
      "confidence": 0.9,
      "durationDays": 5,
      "notes": "short patient-friendly note written in ${langObj.name} (${langObj.native})",
      "schedule": {
        "morning": { "take": true, "foodCue": "before_food" | "after_food" | "anytime" | null },
        "afternoon": { "take": false, "foodCue": null },
        "night": { "take": true, "foodCue": "after_food" }
      }
    }
  ],
  "markers": [
    {
      "name": "test name",
      "value": 8.4,
      "unit": "%",
      "refMin": 4.0,
      "refMax": 5.6,
      "status": "Low" | "Normal" | "High" | "Critical",
      "confidence": 0.95,
      "plainMeaning": "simple 1-sentence explanation written in ${langObj.name} (${langObj.native})"
    }
  ],
  "plainSummary": "clear plain-language summary written in ${langObj.name} (${langObj.native})",
  "actionableNextStep": "clear doctor follow-up timeline written in ${langObj.name} (${langObj.native})"
}

Rules:
1. Mode hint: "${requestedMode}". If "auto", detect whether this image is a "prescription" or "lab" report.
2. NEVER hallucinate drugs, strengths, or numbers. If handwriting is unclear, set confidence below 0.70 and note uncertainty in "notes" in ${langObj.name}.
3. Keep "brandName", "genericSalt", and "status" ("Low"/"Normal"/"High"/"Critical") in standard English so deterministic safety rules work accurately, while writing all patient explanations ("notes", "plainMeaning", "plainSummary", "actionableNextStep", "voiceSummaryLocalized") in natural ${langObj.name} (${langObj.native}).
4. Do NOT evaluate drug-drug interactions (a deterministic safety engine handles safety checks downstream).
5. For Indian prescriptions, parse OD/BD/TDS, 1-0-1, 0-0-1, AC (before_food), PC (after_food), HS (night).
6. For prescriptions, populate "medications" and leave "markers" as []. For lab reports, populate "markers", "plainSummary", and "actionableNextStep" and leave "medications" as [].`;

  let lastErr = '';
  for (const model of models) {
    const bodyPayload = {
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      ...(model.includes('qwen') ? { reasoning_effort: 'none' } : {}),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: {
                url: `data:${mimeType || 'image/jpeg'};base64,${imageBase64}`,
              },
            },
          ],
        },
      ],
    };

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });

      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const rawText = json?.choices?.[0]?.message?.content || '';
        if (!rawText) throw new Error('Empty response from Groq Vision. Try a clearer photo.');
        const cleaned = rawText
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```\s*$/, '')
          .trim();
        return { ...JSON.parse(cleaned), modelUsed: model };
      }

      const apiMsg = json?.error?.message || `HTTP ${res.status}`;
      lastErr = `${model}: ${apiMsg}`;
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Groq API Auth Error (${res.status}): ${apiMsg}`);
      }
    } catch (err) {
      if (err.message.startsWith('Groq API Auth Error')) throw err;
      lastErr = `${model}: ${err.message}`;
    }
  }

  throw new Error(`Groq Vision failed (${lastErr}).`);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const startedAt = Date.now();
  let body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};

  try {
    const { sampleId, mode = 'auto', language = 'hi', imageBase64, mimeType } = body;
    let extracted;

    if (sampleId && SAMPLE_PRESETS[sampleId]) {
      extracted = JSON.parse(JSON.stringify(SAMPLE_PRESETS[sampleId]));
    } else if (imageBase64) {
      extracted = await extractWithGroqVision(imageBase64, mimeType, mode, language);
    } else {
      return res.status(400).json({ error: 'Upload a photo or tap one of the 1-Click Sample Presets.' });
    }

    const detectedMode =
      mode !== 'auto'
        ? mode
        : extracted.detectedMode || (extracted.markers?.length ? 'lab' : 'prescription');

    let prescription = null;
    let labReport = null;

    if (detectedMode === 'prescription') {
      prescription = await runDeterministicSafetyShield(extracted.medications || []);
    } else {
      labReport = {
        markers: (extracted.markers || []).map((m) => {
          const conf = toNumberOrFallback(m.confidence, 0.85);
          return {
            name: m.name || 'Lab Marker',
            value: toNumberOrFallback(m.value, 0),
            unit: m.unit || '',
            refMin: m.refMin !== undefined && m.refMin !== null ? toNumberOrFallback(m.refMin, 0) : 0,
            refMax: m.refMax !== undefined && m.refMax !== null ? toNumberOrFallback(m.refMax, 100) : 100,
            status: ['Low', 'Normal', 'High', 'Critical'].includes(m.status) ? m.status : 'Normal',
            confidence: conf,
            plainMeaning: m.plainMeaning || 'Confirm interpretation with your doctor.',
            needsVerification: conf < 0.75,
          };
        }),
        plainSummary: extracted.plainSummary || 'Lab values extracted successfully.',
        actionableNextStep:
          extracted.actionableNextStep || 'Share this summary with your doctor at your next visit.',
      };
    }

    return res.status(200).json({
      pipelineMs: Math.max(150, Date.now() - startedAt),
      imagePurged: true,
      detectedMode,
      language,
      isSample: Boolean(extracted.isSample),
      modelUsed: extracted.modelUsed || null,
      localizedSummary: extracted.voiceSummaryLocalized || '',
      localizedSummaryLang: language,
      prescription,
      labReport,
    });
  } catch (err) {
    return res.status(502).json({
      error: err.message || 'Unable to process document right now.',
      imagePurged: true,
    });
  } finally {
    if (body) body.imageBase64 = null;
    body = null;
  }
}
