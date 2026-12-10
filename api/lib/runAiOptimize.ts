import { createOpenAI } from '@ai-sdk/openai';
import { generateText, Output } from 'ai';
import { z } from 'zod';

const shiftSchema = z.object({
  start: z.string(),
  lunchStart: z.string(),
  lunchEnd: z.string(),
  end: z.string(),
});

export const aiPlanSchema = z.object({
  rationale: z.string(),
  assignments: z.array(
    z.object({
      employeeId: z.string(),
      band: z.enum(['morning', 'afternoon', 'mid']),
      secondRestDay: z.number().int().min(1).max(6),
      weekdayShift: shiftSchema,
      // OpenAI structured output exige todos os campos em required —
      // sábado de 6h é aplicado no app a partir do band, não deste campo.
      saturdayShift: shiftSchema,
    })
  ),
});

export type AiPlanResult = z.infer<typeof aiPlanSchema>;

export async function runAiOptimize(payload: unknown): Promise<AiPlanResult> {
  const apiKey = process.env.OPENAI_API_KEY?.replace(/^["']|["']$/g, '').trim();
  if (!apiKey) {
    throw new Error(
      'OPENAI_API_KEY não configurada. Defina no .env ou nas variáveis da Vercel.'
    );
  }

  const data = payload as {
    employees?: { id: string }[];
  };
  if (!data?.employees?.length) {
    throw new Error('Payload inválido: sem funcionários.');
  }

  const openai = createOpenAI({ apiKey });

  const { output } = await generateText({
    model: openai('gpt-4o'),
    output: Output.object({ schema: aiPlanSchema }),
    temperature: 0.2,
    prompt: `Você é um especialista em escala de farmácia (Brasil), regime 5x2.

REGRAS OBRIGATÓRIAS DE HORÁRIO:
- Loja: abertura 07:50 · fechamento 21:00 (use os horários do payload se diferentes).
- Todo funcionário trabalha exatamente 8h24 ÚTEIS por dia (504 min) → 42h/semana em 5 dias.
- TURNO MANHÃ (band=morning):
  - Cobre a ABERTURA.
  - Almoço de 1h20 (80 min).
  - Use o exampleShift de rules.morning (ex.: 07:50–17:34 com almoço 12:00–13:20).
- TURNO INTERMEDIÁRIO (band=mid):
  - Janela perto de 10:00–19:00 (referência da 6x1); 8h24 úteis + almoço 1h20.
  - Exemplo canônico: 10:00–19:44 com almoço 14:00–15:20.
  - Adeque sem fugir muito dessa janela.
  - Almoço NÃO pode coincidir com manhã (12:00–13:20) nem tarde (16:00–17:00) — sempre haver atendente.
  - Quem tem turnoPreferido=intermediario DEVE receber band=mid.
  - Cobre a lacuna do Atendente 1: a 2ª folga do intermediário NÃO é no mesmo dia do Atendente 1.
- TURNO TARDE (band=afternoon):
  - Cobre o FECHAMENTO.
  - Almoço de 1h00 (60 min).
  - Use o exampleShift de rules.afternoon (ex.: 11:36–21:00 com almoço 16:00–17:00).
- weekdayShift DEVE bater com esses minutos úteis e duração de almoço do turno.

SÁBADO (6h):
- No sábado a jornada é exatamente 6 horas, sem almoço.
- Manhã típica: 08:00–14:00 · Tarde típica: 14:00–20:00.
- NÃO use 8h24 / almoço de dia de semana no sábado.

FOLGAS:
- Domingo sempre folga (fixo).
- Uma 2ª folga entre segunda(1) e sábado(6).
- No MESMO SETOR, as 2ªs folgas devem ter espaçamento de pelo menos 2 dias (circular Seg–Sáb).
  Ex.: Atendente 1 folga Seg(1) → Atendente 2 folga Qua(3) ou Qui(4), nunca Ter(2).
- Espalhe folgas para não zerar cargos obrigatórios no mesmo dia.

EQUIPE E CARGOS (IMUTÁVEIS):
- NÃO altere cargo, setor, nome ou contrato de ninguém.
- NÃO invente funcionários, NÃO remova ninguém, NÃO reutilize IDs antigos fora da lista.
- Retorne assignment SOMENTE para os employeeId do payload (um por pessoa da lista).
- Sua saída muda apenas: band, secondRestDay e horários (weekdayShift/saturdayShift).

FARMACÊUTICO (multi-função):
- Farmacêutico no turno cobre VÁRIOS cargos ao mesmo tempo (balcão, atendente 1/2, caixa e demais essenciais).
- Com farmacêutico presente, falta desses cargos NÃO é lacuna crítica — priorize manter farmacêutico na loja o dia inteiro (exceto domingo).
- Não force CLT só para “preencher” cargo se o farmacêutico já cobre.

DISTRIBUIÇÃO:
- Respeite turnoPreferido/bandHint do funcionário sempre que possível (manha→morning, intermediario→mid, tarde→afternoon).
- Equilibre manhã, intermediário e tarde.
- Retorne assignment para CADA employeeId do payload (não invente IDs).
- band pode ser morning | mid | afternoon.

DADOS:
${JSON.stringify(payload, null, 2)}
`,
  });

  if (!output) {
    throw new Error('A IA não retornou um plano válido.');
  }

  const employeeIds = new Set(data.employees.map((e) => e.id));
  return {
    rationale: output.rationale,
    assignments: output.assignments.filter((a) =>
      employeeIds.has(a.employeeId)
    ),
  };
}
