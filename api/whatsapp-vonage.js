// MedSaarthi WhatsApp Chatbot Webhook — Vonage Messages API Sandbox
// Stack: Vercel Serverless (Node.js) + Groq Vision API + Vonage Messages Sandbox (Basic Auth)
// Privacy: Downloaded photo bytes are zeroed out in RAM immediately after encoding.
// Diagnostic logging: Logs event metadata and exact API errors to Vercel Logs (never secrets or images).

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


const USER_LANG_SESSIONS = new Map();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const LANGUAGE_CHOICES = [
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'en', label: 'English', native: 'English' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
];

function getSavedUserLanguage(phone = '') {
  const key = cleanE164Digits(phone);
  if (!key) return null;
  const entry = USER_LANG_SESSIONS.get(key);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > SESSION_TTL_MS) {
    USER_LANG_SESSIONS.delete(key);
    return null;
  }
  return entry.langCode;
}

function setSavedUserLanguage(phone = '', langCode = 'hi') {
  const key = cleanE164Digits(phone);
  if (!key || !SUPPORTED_LANGUAGES[langCode]) return;
  USER_LANG_SESSIONS.set(key, { langCode, updatedAt: Date.now() });
}

function parseExplicitLanguageChoice(text = '') {
  const trimmed = String(text || '').trim().toLowerCase();
  if (!trimmed) return null;

  const numMatch = trimmed.match(/^(?:lang(?:uage)?\s*)?([1-9]|1[0-2])$/);
  if (numMatch) {
    const idx = Number(numMatch[1]) - 1;
    return LANGUAGE_CHOICES[idx]?.code || null;
  }
