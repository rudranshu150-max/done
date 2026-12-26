// MedSaarthi Dose Reminder & Schedule Sender — Vonage Messages API Sandbox
// Endpoint: POST /api/reminders
// Called by ReminderModal in index.html with { phone, channel, language, medications }

function cleanEnv(val = '') {
  return String(val || '').trim().replace(/^['"]+|['"]+$/g, '');
}

function cleanPhone(num = '') {
  const digits = String(num || '').replace(/\D/g, '').replace(/^00/, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function buildSchedulePayload(medications = [], language = 'hi') {
  const isHindi = language === 'hi';
  const slotLabels = isHindi
    ? { morning: 'सुबह (Morning)', afternoon: 'दोपहर (Afternoon)', night: 'रात (Night)' }
    : { morning: 'Morning', afternoon: 'Afternoon', night: 'Night' };

  const foodLabels = isHindi
    ? { before_food: 'खाने से पहले', after_food: 'खाने के बाद', anytime: 'किसी भी समय' }
    : { before_food: 'Before food', after_food: 'After food', anytime: 'Anytime' };

  const previewMessages = [];
  const lines = [
    isHindi ? '*MedSaarthi — आपका दवा शेड्यूल*' : '*MedSaarthi — Your Medicine Schedule*',
    '',
  ];

  for (const med of medications.slice(0, 10)) {
    const brand = med.brandName || 'Medicine';
    const salt = med.genericSalt ? ` (${med.genericSalt}${med.strength ? ' ' + med.strength : ''})` : '';
    const activeSlots = [];

    for (const slot of ['morning', 'afternoon', 'night']) {
      const entry = med.schedule?.[slot];
      if (entry?.take) {
        const cue = foodLabels[entry.foodCue] || '';
        const slotText = `${slotLabels[slot]}${cue ? ` - ${cue}` : ''}`;
        activeSlots.push(slotText);
        previewMessages.push({
          slot: slotLabels[slot],
          body: `${brand}${salt}${cue ? ` (${cue})` : ''}`,
        });
      }
    }

    const timing = activeSlots.length
      ? activeSlots.join(' | ')
      : (isHindi ? 'फार्मासिस्ट से समय की पुष्टि करें' : 'Confirm timing with pharmacist');

    lines.push(`• *${brand}*${salt}`);
    lines.push(`  ${timing}`);
    if (med.durationDays) {
      lines.push(`  ${isHindi ? 'अवधि' : 'Duration'}: ${med.durationDays} ${isHindi ? 'दिन' : 'days'}`);
    }
  }

  lines.push(
    '',
    isHindi
      ? '_केवल जानकारी के लिए — कृपया डॉक्टर या फार्मासिस्ट से खुराक की पुष्टि करें।_'
      : '_Informational aid only — confirm all dosages with your doctor or pharmacist._'
  );

  return {
    messageText: lines.join('\n').slice(0, 3900),
    previewMessages: previewMessages.length
      ? previewMessages
      : [{ slot: 'Schedule', body: 'Medicine schedule sent to WhatsApp.' }],
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { phone, channel = 'whatsapp', language = 'hi', medications = [] } = body;

    const to = cleanPhone(phone);
    if (!to || to.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid mobile number with country code (e.g. +919876543210).' });
    }

    if (!Array.isArray(medications) || medications.length === 0) {
      return res.status(400).json({ error: 'No medicines found to schedule.' });
    }

    const apiKey = cleanEnv(process.env.VONAGE_API_KEY);
    const apiSecret = cleanEnv(process.env.VONAGE_API_SECRET);
    const from = cleanPhone(process.env.VONAGE_SANDBOX_NUMBER);
    const endpoint = cleanEnv(
      process.env.VONAGE_SANDBOX_URL || 'https://messages-sandbox.nexmo.com/v1/messages'
    );

    if (!apiKey || !apiSecret || !from) {
      return res.status(500).json({
        error: 'Vonage environment variables (VONAGE_API_KEY, VONAGE_API_SECRET, VONAGE_SANDBOX_NUMBER) are missing on Vercel.',
      });
    }

    const { messageText, previewMessages } = buildSchedulePayload(medications, language);
    const authHeader = 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');

    const vonageRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        from,
        to,
        channel: 'whatsapp',
        message_type: 'text',
        text: messageText,
      }),
    });

    const data = await vonageRes.json().catch(() => ({}));
    if (!vonageRes.ok) {
      const detail = data?.detail || data?.title || `HTTP ${vonageRes.status}`;
      const hint =
        vonageRes.status === 400 || vonageRes.status === 422
          ? ' Make sure this phone number has joined the Vonage WhatsApp Sandbox first (send "Join gray shy" to +1 415 738 6102).'
          : '';
      return res.status(vonageRes.status).json({
        error: `Vonage send failed (${vonageRes.status}): ${detail}.${hint}`,
      });
    }

    return res.status(200).json({
      ok: true,
      scheduledCount: previewMessages.length,
      mode: channel === 'sms' ? 'WhatsApp Sandbox (SMS fallback)' : 'WhatsApp Sandbox',
      sessionId: data.message_uuid || `ms-${Date.now()}`,
      previewMessages,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Could not send medicine schedule.' });
  }
}
