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
      // 2ª folga Seg–Sex (semente rotativa) — igual em 8h24 e 9h
      secondRestDay: z.number().int().min(1).max(5),
      weekdayShift: shiftSchema,
      // OpenAI structured output exige todos os campos em required —
      // sábado de 6h é aplicado no app a partir do band, não deste campo.
      saturdayShift: shiftSchema,
    })
  ),
});

export type AiPlanResult = z.infer<typeof aiPlanSchema>;

function buildPrompt(payload: unknown): string {
  const data = payload as {
    rules?: {
      scheduleMode?: string;
      dailyWorkedLabel?: string;
      dailyWorkedMinutesTarget?: number;
      saturdayAlwaysWork?: boolean;
      secondRestDayMax?: number;
      storeOpen?: string;
      storeClose?: string;
    };
  };
  const rules = data?.rules ?? {};
  const nineHour =
    rules.scheduleMode === '5x2_9h' || rules.saturdayAlwaysWork === true;
  const dailyLabel = rules.dailyWorkedLabel ?? (nineHour ? '9h' : '8h24');
  const dailyMin =
    rules.dailyWorkedMinutesTarget ?? (nineHour ? 540 : 504);
  const restMax = rules.secondRestDayMax ?? 5;
  const open = rules.storeOpen ?? '07:50';
  const close = rules.storeClose ?? '21:00';

  const hoursBlock = nineHour
    ? `- Todo funcionário trabalha exatamente ${dailyLabel} ÚTEIS por dia de semana (${dailyMin} min).
- Carga semanal: 4×9h + sábado 6h = 42h (a 2ª folga é um dia Seg–Sex).
- PROIBIDO folgar no sábado: secondRestDay ∈ {1,2,3,4,5} apenas.`
    : `- Todo funcionário trabalha exatamente ${dailyLabel} ÚTEIS por dia (${dailyMin} min) → 42h/semana em 5 dias.
- A 2ª folga é Seg–Sex: secondRestDay ∈ {1,2,3,4,5} (igual ao modo 9h — folgas idênticas nas duas escalas).`;

  const restBlock = `- Domingo sempre folga (fixo).
- secondRestDay é a SEMENTE da 2ª folga (Seg–Sex, 1–5) — ROTATIVA a cada semana (não é folga fixa).
- Sábado NÃO é 2ª folga nos modos 5x2 (8h24 e 9h).${nineHour ? '\n- No modo 9h o sábado SEMPRE trabalha 6h (sem almoço).' : ''}
- No MESMO SETOR, as sementes de 2ª folga devem ter espaçamento de pelo menos 2 dias (circular Seg–Sex).
  Ex.: Atendente 1 semente Seg(1) → Atendente 2 semente Qua(3) ou Qui(4), nunca Ter(2).
- PROIBIDO: duas pessoas do MESMO CARGO (ex.: 2 balconistas) com o mesmo secondRestDay.
- As folgas devem ser as mesmas no modo 8h24 e no modo 9h.`;

  return `Você é um especialista em escala de farmácia (Brasil), regime 5x2${nineHour ? ' com jornada de 9h' : ''}.

REGRAS OBRIGATÓRIAS DE HORÁRIO:
- Loja: abertura ${open} · fechamento ${close} (use os horários do payload se diferentes).
${hoursBlock}
- TURNO MANHÃ (band=morning):
  - Cobre a ABERTURA.
  - Almoço de 1h20 (80 min).
  - Use o exampleShift de rules.morning.
- TURNO INTERMEDIÁRIO (band=mid):
  - ${dailyLabel} úteis + almoço 1h20.
  - Use o exampleShift de rules.mid (ou janela próxima).
  - Almoço NÃO pode coincidir com manhã (12:00–13:20) nem tarde (16:00–17:00) — sempre haver atendente.
  - Quem tem turnoPreferido=intermediario DEVE receber band=mid.
  - Cobre a lacuna do Atendente 1: a 2ª folga do intermediário NÃO é no mesmo dia do Atendente 1.
- TURNO TARDE (band=afternoon):
  - Cobre o FECHAMENTO.
  - Almoço de 1h00 (60 min).
  - Use o exampleShift de rules.afternoon.
- weekdayShift DEVE bater com esses minutos úteis e duração de almoço do turno.

SÁBADO (6h):
- No sábado a jornada é exatamente 6 horas, sem almoço.
- Manhã típica: 08:00–14:00 · Tarde típica: 14:00–20:00.
- NÃO use ${dailyLabel} / almoço de dia de semana no sábado.${nineHour ? '\n- No modo 9h o sábado NUNCA é folga.' : ''}

FOLGAS:
${restBlock}
- Espalhe folgas para não zerar cargos obrigatórios no mesmo dia.
- secondRestDay máximo permitido neste modo: ${restMax}.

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
`;
}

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
    prompt: buildPrompt(payload),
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
