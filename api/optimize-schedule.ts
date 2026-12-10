import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runAiOptimize } from '../shared/runAiOptimize';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const plan = await runAiOptimize(body?.payload);
    res.status(200).json(plan);
  } catch (err) {
    console.error('optimize-schedule error', err);
    const message =
      err instanceof Error ? err.message : 'Falha ao otimizar com IA';
    const status = message.includes('OPENAI_API_KEY') ? 500 : 500;
    res.status(status).json({ error: message });
  }
}
