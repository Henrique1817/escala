import type { VercelRequest, VercelResponse } from '@vercel/node';
// Dentro de api/ para o bundle da Vercel incluir o módulo (ESM exige .js)
import { runAiOptimize } from './lib/runAiOptimize.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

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
    res.status(500).json({ error: message });
  }
}
