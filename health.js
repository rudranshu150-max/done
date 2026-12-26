export default function handler(_req, res) {
  res.status(200).json({
    status: 'ok',
    service: 'MedSaarthi Serverless API (Vercel)',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    ephemeralPrivacy: true,
  });
}
