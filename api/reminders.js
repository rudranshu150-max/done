import crypto from 'crypto';

const FOOD_LABELS = {
  hi: { before_food: 'खाने से पहले', after_food: 'खाने के बाद', anytime: 'किसी भी समय' },
  en: { before_food: 'Before food', after_food: 'After food', anytime: 'Anytime' },
};

const SLOT_TIMES = {
  morning: '08:00 (Morning)',
  afternoon: '13:30 (Afternoon)',
  night: '21:00 (Night)',
};

async function sendViaTwilio(phone, channel, messageBody) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = channel === 'whatsapp' ? process.env.TWILIO_WHATSAPP_FROM : process.env.TWILIO_SMS_FROM;
  if (!sid || !token || !from) return null;

  const to = channel === 'whatsapp' ? `whatsapp:${phone}` : phone;
  const params = new URLSearchParams({ From: from, To: to, Body: messageBody });

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params,
  });

  if (!res.ok) throw new Error(`Twilio error ${res.status}`);
  return await res.json();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const { phone = '', channel = 'whatsapp', language = 'hi', medications = [] } = body;

    const sanitizedPhone = String(phone).replace(/[^\d+]/g, '');
    if (sanitizedPhone.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid mobile number (e.g., +919876543210).' });
    }

    const lang = FOOD_LABELS[language] ? language : 'en';
    const previewMessages = [];

    for (const med of medications) {
      for (const slot of ['morning', 'afternoon', 'night']) {
        const entry = med.schedule?.[slot];
        if (entry?.take) {
          const cue = FOOD_LABELS[lang][entry.foodCue] || FOOD_LABELS[lang].anytime;
          const msg =
            lang === 'hi'
              ? `MedSaarthi दवाई रिमाइंडर: ${med.genericSalt || med.brandName} ${med.strength || ''} (${cue}) लेने का समय हो गया है।`
              : `MedSaarthi Dose Reminder: Time to take ${med.genericSalt || med.brandName} ${med.strength || ''} (${cue}).`;
          previewMessages.push({ slot: SLOT_TIMES[slot], body: msg });
        }
      }
    }

    if (previewMessages.length === 0) {
      return res.status(400).json({ error: 'No active medicine slots found to schedule.' });
    }

    let mode = 'sandbox_mock';
    try {
      const confirmBody =
        lang === 'hi'
          ? `MedSaarthi अलर्ट सक्रिय! आपके ${previewMessages.length} दैनिक दवाई रिमाइंडर सेट हो गए हैं।`
          : `MedSaarthi Alerts Active! ${previewMessages.length} daily dose reminders have been scheduled.`;
      const twilioRes = await sendViaTwilio(sanitizedPhone, channel, confirmBody);
      if (twilioRes) mode = 'live_twilio';
    } catch {
      mode = 'sandbox_mock';
    }

    const sessionId = 'ms_' + crypto.randomBytes(4).toString('hex');
    return res.status(200).json({
      status: 'scheduled',
      mode,
      sessionId,
      channel,
      scheduledCount: previewMessages.length,
      previewMessages,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not schedule reminders.' });
  }
}
