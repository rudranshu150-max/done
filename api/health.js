export default function handler(_req, res) {
  res.status(200).json({
    status: 'ok',
    service: 'MedSaarthi Serverless API (Vercel + Groq Vision)',
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    ephemeralPrivacy: true,
  });
}
