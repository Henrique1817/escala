import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  Cargo,
  DayAnalysis,
  Employee,
  ScheduleMode,
  Setor,
  StoreConfig,
} from '../types/schedule';
import {
  MONTH_NAMES,
  WEEKDAY_NAMES,
  formatMinutesToColonDuration,
  parseTimeToMinutes,
} from './time';
import { workedMinutesForTotals } from '../engine/scheduleEngine';
import type { ShiftWindow } from '../types/schedule';
import { FOURMED_SHIFTS, FOURMED_STORE } from '../data/fourMedData';

/** Faixas visuais (só apresentação) — definidas pela hora de entrada. */
type VisualBand = 'abertura' | 'intermediario' | 'tarde' | 'fechamento';

const BAND_STYLE: Record<
  VisualBand,
  { bg: string; text: string; chip: string; label: string }
> = {
  abertura: {
    bg: '#eaf3fc',
    text: '#164e7a',
    chip: '#e3f0fb',
    label: 'Abertura',
  },
  intermediario: {
    bg: '#fef6e3',
    text: '#8a5a00',
    chip: '#fdf1d6',
    label: 'Intermediário',
  },
  tarde: {
    bg: '#f2eefc',
    text: '#53389e',
    chip: '#ece7fb',
    label: 'Tarde',
  },
  fechamento: {
    bg: '#fdf0e8',
    text: '#9a4312',
    chip: '#fce8dc',
    label: 'Fechamento',
  },
};

/** Ordem e rótulos dos grupos (Henrique). */
const CARGO_GROUP_ORDER = [
  'Balconista',
  'Perfumista',
  'Atendente 2',
  'Atendente 1',
  'Farmacêuticos',
] as const;

const CARGO_BAR_COLOR: Record<string, string> = {
  Balconista: '#eab64a',
  Perfumista: '#5fd3b2',
  'Atendente 2': '#e8832a',
  'Atendente 1': '#eab64a',
  Farmacêuticos: '#5fd3b2',
  'Sem cargo': '#94a3b8',
};

function classifyVisualBandByStart(
  startHHmm: string,
  storeOpenHHmm: string
): VisualBand {
  const start = parseTimeToMinutes(startHHmm);
  const open = parseTimeToMinutes(storeOpenHHmm || '07:50');
  const openDelta = open - (7 * 60 + 50);

  const aberturaMax = 8 * 60 + openDelta;
  const interMin = 10 * 60 + openDelta;
  const interMax = 11 * 60 + openDelta;
  const fechamentoMin = 13 * 60 + 30 + openDelta;

  if (start <= aberturaMax) return 'abertura';
  if (start < interMin) {
    return start < 9 * 60 + 30 + openDelta ? 'abertura' : 'intermediario';
  }
  if (start <= interMax) return 'intermediario';
  if (start >= fechamentoMin) return 'fechamento';
  return 'tarde';
}

/** Normaliza o nome do cargo dos dados para o rótulo do PDF. */
function resolveGroupLabel(rawCargoName: string | undefined): string {
  if (!rawCargoName || !rawCargoName.trim()) return 'Sem cargo';
  const n = rawCargoName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (n.includes('balcon')) return 'Balconista';
  if (n.includes('perfum')) return 'Perfumista';
  if (n.includes('atendente') && (n.includes('2') || n.includes('ii'))) {
    return 'Atendente 2';
  }
  if (n.includes('atendente')) return 'Atendente 1';
  if (n.includes('farmac')) return 'Farmacêuticos';
  return rawCargoName.trim();
}

function groupBarColor(groupLabel: string): string {
  return CARGO_BAR_COLOR[groupLabel] ?? '#94a3b8';
}

function contractTag(emp: Employee, mode: ScheduleMode): {
  label: string;
  className: string;
} {
  if (emp.contractType === 'PJ') {
    return { label: 'PJ', className: 'reg-pj' };
  }
  return {
    label:
      mode === '6x1' ? '6x1' : mode === '5x2_9h' ? '5x2·9h' : '5x2',
    className: 'reg-fixo',
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Horário habitual Seg–Sex (cadastro 5x2 / 6x1). */
function resolveWeekdayShift(emp: Employee): ShiftWindow | null {
  if (emp.contractType === 'PJ' && emp.pjNoFixedSchedule) return null;
  const win = emp.optimizedShift5x2 ?? {
    start: emp.current6x1.start,
    lunchStart: emp.current6x1.lunchStart,
    lunchEnd: emp.current6x1.lunchEnd,
    end: emp.current6x1.end,
  };
  if (!win?.start || !win?.end) return null;
  return win;
}

function buildWeekdayHoursOverviewHtml(params: {
  store: StoreConfig;
  employees: Employee[];
  setores: Setor[];
}): string {
  const { store, employees, setores } = params;
  const openMin = parseTimeToMinutes(store.openTime || '08:00');
  const closeMin = parseTimeToMinutes(store.closeTime || '19:00');
  const span = Math.max(60, closeMin - openMin);
  const pctNum = (m: number) =>
    Math.max(0, Math.min(100, ((m - openMin) / span) * 100));
  const pct = (m: number) => `${pctNum(m)}%`;
  const widthPct = (from: number, to: number) =>
    `${Math.max(0.4, pctNum(to) - pctNum(from))}%`;

  const hourMarks: string[] = [];
  for (let h = Math.ceil(openMin / 60); h * 60 <= closeMin; h++) {
    hourMarks.push(
      `<span class="hov-tick" style="left:${pct(h * 60)}">${String(h).padStart(2, '0')}:00</span>`
    );
  }

  const setorMap = new Map(setores.map((s) => [s.id, s]));
  const bySetor = new Map<string, Employee[]>();
  for (const emp of employees) {
    const key = emp.setorId || '_none';
    const list = bySetor.get(key) ?? [];
    list.push(emp);
    bySetor.set(key, list);
  }

  const orderedSetorIds = [
    ...setores.map((s) => s.id).filter((id) => bySetor.has(id)),
    ...[...bySetor.keys()].filter((id) => !setores.some((s) => s.id === id)),
  ];

  type Block = { title: string; color: string; rowsHtml: string };
  const blocks: Block[] = [];

  for (const setorId of orderedSetorIds) {
    const emps = (bySetor.get(setorId) ?? []).slice().sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
    if (!emps.length) continue;
    const setor = setorMap.get(setorId);
    const title = setor?.name ?? 'Sem setor';
    const color = setor?.color ?? '#64748B';

    const rowsHtml = emps
      .map((emp) => {
        const shift = resolveWeekdayShift(emp);
        const sat = emp.current6x1?.saturday;
        const satNote =
          sat?.start && sat?.end
            ? `<div class="hov-sat">Sáb ${escapeHtml(sat.start)}–${escapeHtml(sat.end)}</div>`
            : '';
        const coringa = emp.isCoringa
          ? `<span class="hov-coringa">Coringa</span>`
          : '';
        const barColor = emp.isCoringa ? '#1D4ED8' : '#3B82F6';

        if (!shift) {
          return `<div class="hov-row">
            <div class="hov-name">
              <strong>${escapeHtml(emp.name)}</strong>
              ${coringa}
              <div class="hov-range">PJ flexível</div>
              ${satNote}
            </div>
            <div class="hov-track">
              <div class="hov-flex">Horário flexível / sob demanda</div>
            </div>
            <div class="hov-lunch muted">—</div>
          </div>`;
        }

        const sMin = parseTimeToMinutes(shift.start);
        const eMin = parseTimeToMinutes(shift.end);
        const hasLunch =
          Boolean(shift.lunchStart && shift.lunchEnd) &&
          parseTimeToMinutes(shift.lunchEnd!) >
            parseTimeToMinutes(shift.lunchStart!);
        const lStart = hasLunch
          ? parseTimeToMinutes(shift.lunchStart!)
          : -1;
        const lEnd = hasLunch ? parseTimeToMinutes(shift.lunchEnd!) : -1;
        const lunchLabel = hasLunch
          ? `${shift.lunchStart}–${shift.lunchEnd}`
          : 'almoço a definir';

        const bars: string[] = [];
        if (hasLunch) {
          bars.push(
            `<div class="hov-bar" style="left:${pct(sMin)};width:${widthPct(sMin, lStart)};background:${barColor}"></div>`
          );
          bars.push(
            `<div class="hov-lunch-gap" style="left:${pct(lStart)};width:${widthPct(lStart, lEnd)}" title="Almoço ${escapeHtml(lunchLabel)}"></div>`
          );
          bars.push(
            `<div class="hov-bar" style="left:${pct(lEnd)};width:${widthPct(lEnd, eMin)};background:${barColor}"></div>`
          );
        } else {
          bars.push(
            `<div class="hov-bar" style="left:${pct(sMin)};width:${widthPct(sMin, eMin)};background:${barColor}"></div>`
          );
          bars.push(
            `<div class="hov-lunch-miss" style="left:${pct(Math.min(eMin, openMin + span * 0.45))}">almoço a definir</div>`
          );
        }

        const rangeLabel = `${shift.start}–${shift.end}`;
        return `<div class="hov-row${emp.isCoringa ? ' hov-row-coringa' : ''}">
          <div class="hov-name">
            <strong>${escapeHtml(emp.name)}</strong>
            ${coringa}
            <div class="hov-range">${escapeHtml(rangeLabel)}</div>
            ${satNote}
          </div>
          <div class="hov-track">
            ${bars.join('')}
            <span class="hov-edge hov-edge-l" style="left:${pct(sMin)}">${escapeHtml(shift.start)}</span>
            <span class="hov-edge hov-edge-r" style="left:${pct(eMin)}">${escapeHtml(shift.end)}</span>
          </div>
          <div class="hov-lunch${hasLunch ? '' : ' hov-lunch-warn'}">${escapeHtml(lunchLabel)}</div>
        </div>`;
      })
      .join('');

    blocks.push({ title, color, rowsHtml });
  }

  // Duas colunas: metade dos blocos à esquerda
  const mid = Math.ceil(blocks.length / 2);
  const left = blocks.slice(0, mid);
  const right = blocks.slice(mid);

  const renderCol = (colBlocks: Block[]) =>
    colBlocks
      .map(
        (b) => `<div class="hov-setor">
          <div class="hov-setor-head">
            <span class="hov-setor-dot" style="background:${b.color}"></span>
            Setor: ${escapeHtml(b.title)}
          </div>
          <div class="hov-axis">${hourMarks.join('')}</div>
          ${b.rowsHtml}
        </div>`
      )
      .join('');

  // Legenda: turnos oficiais (entrada/saída + almoço) — não é parâmetro global
  type LegendRow = {
    code: string;
    jornada: string;
    almoco: string;
  };
  const isFourMed =
    store.id === FOURMED_STORE.id || store.id.startsWith('fourmed-');
  let legendRows: LegendRow[] = [];
  if (isFourMed) {
    legendRows = (Object.keys(FOURMED_SHIFTS) as (keyof typeof FOURMED_SHIFTS)[]).map(
      (code) => {
        const s = FOURMED_SHIFTS[code];
        return {
          code,
          jornada: `${s.start}–${s.end}`,
          almoco: `${s.lunchStart}–${s.lunchEnd}`,
        };
      }
    );
  } else {
    const seen = new Map<string, LegendRow>();
    for (const emp of employees) {
      const shift = resolveWeekdayShift(emp);
      if (!shift) continue;
      const code = emp.shiftCode || `${shift.start}-${shift.end}`;
      const key = `${shift.start}|${shift.end}|${shift.lunchStart || ''}|${shift.lunchEnd || ''}`;
      if (seen.has(key)) continue;
      const hasLunch =
        Boolean(shift.lunchStart && shift.lunchEnd) &&
        parseTimeToMinutes(shift.lunchEnd!) >
          parseTimeToMinutes(shift.lunchStart!);
      seen.set(key, {
        code,
        jornada: `${shift.start}–${shift.end}`,
        almoco: hasLunch
          ? `${shift.lunchStart}–${shift.lunchEnd}`
          : 'sem almoço fixo',
      });
    }
    legendRows = [...seen.values()];
  }

  const legendTableHtml = legendRows.length
    ? `<div class="hov-shift-legend">
        <div class="hov-shift-legend-title">Legenda de turnos</div>
        <table class="hov-shift-table">
          <thead>
            <tr>
              <th>Turno</th>
              <th>Entrada – Saída</th>
              <th>Almoço</th>
            </tr>
          </thead>
          <tbody>
            ${legendRows
              .map(
                (r) => `<tr>
              <td class="hov-shift-code">${escapeHtml(r.code)}</td>
              <td>${escapeHtml(r.jornada)}</td>
              <td>${escapeHtml(r.almoco)}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
    : '';

  return `
  <div class="hov-section page-break">
    <div class="hov-banner">
      <div>
        <h2 class="hov-title">Horários dos colaboradores e almoço</h2>
        <div class="hov-sub">Jornada habitual de segunda a sexta · expediente ${escapeHtml(store.openTime)}–${escapeHtml(store.closeTime)}</div>
      </div>
      <div class="hov-legend">
        <span class="hov-leg"><i class="hov-leg-work"></i> Jornada de trabalho</span>
        <span class="hov-leg"><i class="hov-leg-lunch"></i> Almoço</span>
        <span class="hov-leg"><i class="hov-leg-coringa"></i> Coringa / essencial</span>
      </div>
    </div>
    ${legendTableHtml}
    <div class="hov-grid">
      <div class="hov-col">${renderCol(left)}</div>
      <div class="hov-col">${renderCol(right)}</div>
    </div>
  </div>`;
}

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildEmployeeDayCells(params: {
  emp: Employee;
  dayAnalyses: DayAnalysis[];
  store: StoreConfig;
  monthNum: string;
  offDates: string[];
  addMinutes: (min: number) => void;
}): string {
  const { emp, dayAnalyses, store, monthNum, offDates, addMinutes } = params;

  return dayAnalyses
    .map((da) => {
      const sched = da.schedules.find((s) => s.employee.id === emp.id);
      const dayStr = String(da.day).padStart(2, '0');
      const wk = WEEKDAY_NAMES[da.dayOfWeek].slice(0, 3);

      if (!sched) {
        return `<td class="cell-empty${da.dayOfWeek === 0 ? ' cell-sun' : ''}">—</td>`;
      }

      if (sched.isOff) {
        offDates.push(`${dayStr}/${monthNum} (${wk})`);
        const sunClass =
          da.dayOfWeek === 0 || da.isHoliday ? ' cell-sun' : '';
        return `<td class="cell-off${sunClass}"><span class="badge-off">FOLGA</span></td>`;
      }

      if (sched.isPjFlexible && !sched.shift) {
        return `<td class="cell-pj"><span class="badge-pj">PJ Flex</span></td>`;
      }

      if (sched.shift) {
        addMinutes(
          workedMinutesForTotals(da.dayOfWeek, da.day, store, sched)
        );
        if (da.dayOfWeek === 0) {
          return `<td class="cell-sun"><span class="badge-off">FOLGA</span></td>`;
        }
        const band = classifyVisualBandByStart(
          sched.shift.start,
          da.effectiveOpenTime || store.openTime
        );
        const style = BAND_STYLE[band];
        return `<td class="cell-band" style="background:${style.bg}">
          <div class="t-shift">
            <span class="t-in" style="color:${style.text}">${sched.shift.start || '—'}</span>
            <span class="t-out">${sched.shift.end || '—'}</span>
          </div>
        </td>`;
      }

      return `<td class="cell-empty">—</td>`;
    })
    .join('');
}

export async function exportScheduleToPdf(params: {
  year: number;
  monthIndex: number;
  mode: ScheduleMode;
  store: StoreConfig;
  employees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  dayAnalyses: DayAnalysis[];
}) {
  const {
    year,
    monthIndex,
    mode,
    store,
    employees,
    cargos,
    setores,
    dayAnalyses,
  } = params;

  const weekdayHoursHtml = buildWeekdayHoursOverviewHtml({
    store,
    employees,
    setores,
  });

  const monthName = MONTH_NAMES[monthIndex];
  const monthNameUpper = monthName.toUpperCase();
  const monthNum = String(monthIndex + 1).padStart(2, '0');
  const modeLabel =
    mode === '6x1' ? '6X1' : mode === '5x2_9h' ? '5X2 · 9h' : '5X2 · 8h24';
  const hoursLabel =
    mode === '6x1' ? '44h/sem' : `${store.targetWeeklyHours5x2}h/sem`;
  const satOpen = store.saturdayOpenTime ?? '08:00';
  const satClose = store.saturdayCloseTime ?? '20:00';
  const colSpan = dayAnalyses.length + 2;

  const dayHeadersHtml = dayAnalyses
    .map((d) => {
      const wk = WEEKDAY_NAMES[d.dayOfWeek].slice(0, 3).toUpperCase();
      const cls = d.isHoliday ? 'th-fer' : d.dayOfWeek === 0 ? 'th-sun' : '';
      return `<th class="${cls}">
        <div class="d-num">${String(d.day).padStart(2, '0')}</div>
        <div class="d-wk">${wk}</div>
        ${d.isHoliday ? '<div class="d-fer">FER</div>' : ''}
      </th>`;
    })
    .join('');

  // Agrupa funcionários na ordem definida
  type EmpRow = {
    emp: Employee;
    groupLabel: string;
    barColor: string;
    offDates: string[];
    totalHours: string;
    orderInGroup: number;
  };

  const byGroup = new Map<string, Employee[]>();
  for (const emp of employees) {
    const cargoName = cargos.find((c) => c.id === emp.cargoId)?.name;
    const label = resolveGroupLabel(cargoName);
    const list = byGroup.get(label) ?? [];
    list.push(emp);
    byGroup.set(label, list);
  }

  const orderedLabels: string[] = [];
  for (const label of CARGO_GROUP_ORDER) {
    if (byGroup.has(label)) orderedLabels.push(label);
  }
  for (const label of byGroup.keys()) {
    if (!orderedLabels.includes(label)) orderedLabels.push(label);
  }

  if (byGroup.has('Sem cargo')) {
    console.warn(
      '[exportScheduleToPdf] Há funcionários sem cargo — grupo "Sem cargo" incluído no final.'
    );
  }

  const employeeSummaryList: EmpRow[] = [];
  const matrixParts: string[] = [];
  let globalRowIndex = 0;

  for (const groupLabel of orderedLabels) {
    const groupEmps = byGroup.get(groupLabel) ?? [];
    if (groupEmps.length === 0) continue;

    const n = groupEmps.length;
    const m = n; // sem vaga extra cadastrada → M = N
    const barColor = groupBarColor(groupLabel);
    const showOrder = groupLabel !== 'Farmacêuticos';

    matrixParts.push(`<tr class="group-row">
      <td colspan="${colSpan}">
        <div class="group-head">
          <span class="group-dot" style="background:${barColor}"></span>
          <span class="group-name">${escapeHtml(groupLabel)}</span>
          <span class="group-count">${n} de ${m}</span>
        </div>
      </td>
    </tr>`);

    groupEmps.forEach((emp, idx) => {
      const offDates: string[] = [];
      let totalMin = 0;
      const cellsHtml = buildEmployeeDayCells({
        emp,
        dayAnalyses,
        store,
        monthNum,
        offDates,
        addMinutes: (min) => {
          totalMin += min;
        },
      });
      const totalHoursStr = formatMinutesToColonDuration(totalMin);
      const orderInGroup = idx + 1;
      employeeSummaryList.push({
        emp,
        groupLabel,
        barColor,
        offDates,
        totalHours: totalHoursStr,
        orderInGroup,
      });

      const tag = contractTag(emp, mode);
      const isHire = !!emp.isSimulatedHire;
      const altClass = globalRowIndex % 2 === 1 ? 'row-alt' : '';
      globalRowIndex += 1;
      const nameClass = isHire ? 'emp-name emp-name-hire' : 'emp-name';
      const tagOpacity = isHire ? ' style="opacity:0.7"' : '';
      const orderHtml = showOrder
        ? `<span class="emp-order">${orderInGroup}</span>`
        : '';

      matrixParts.push(`<tr class="emp-data-row ${altClass}">
        <td class="col-emp">
          <div class="emp-row">
            <span class="dot" style="background:${barColor}"></span>
            <div class="emp-text">
              <div class="${nameClass}">
                ${orderHtml}
                <span class="emp-name-text">${escapeHtml(emp.name || '—')}</span>
                <span class="reg ${tag.className}"${tagOpacity}>${tag.label}</span>
              </div>
            </div>
          </div>
        </td>
        ${cellsHtml}
        <td class="col-tot">
          <div class="tot-off">${offDates.length} folgas</div>
          <div class="tot-hr">${totalHoursStr}</div>
        </td>
      </tr>`);
    });
  }

  const matrixRowsHtml = matrixParts.join('');

  const offSummaryRowHtml = dayAnalyses
    .map((da) => {
      const isSpecial = da.dayOfWeek === 0 || da.isHoliday;
      const offPeople = da.schedules.filter((s) => s.isOff);
      const cellClass = `cell-mgr-off${isSpecial ? ' cell-mgr-sun-off' : ''}`;
      if (offPeople.length === 0) {
        return `<td class="${cellClass}"><span class="muted">—</span></td>`;
      }

      // Quando todos folgam (ou domingo/feriado), lista um nome por linha
      const everyoneOff =
        isSpecial ||
        offPeople.length >= da.schedules.length ||
        da.schedules.every((s) => s.isOff || da.dayOfWeek === 0);

      if (everyoneOff || isSpecial) {
        const names = offPeople.map(
          (s) => s.employee.name.split(' ')[0] || s.employee.name
        );
        return `<td class="${cellClass}" title="${escapeHtml(names.join(', '))}">
          <div class="mgr-names-stack">${names
            .map((n) => `<span>${escapeHtml(n)}</span>`)
            .join('')}</div>
        </td>`;
      }

      const shortNames = offPeople.map(
        (s) => s.employee.name.split(' ')[0] || s.employee.name
      );
      return `<td class="${cellClass}" title="${escapeHtml(shortNames.join(', '))}">
        <span class="mgr-n">${offPeople.length}</span>
        <span class="mgr-names">${escapeHtml(shortNames.join(', '))}</span>
      </td>`;
    })
    .join('');

  const workingSummaryRowHtml = dayAnalyses
    .map((da) => {
      const isSpecial = da.dayOfWeek === 0 || da.isHoliday;
      const count = da.schedules.filter(
        (s) => !s.isOff && (!s.isPjFlexible || s.shift !== null)
      ).length;
      return `<td class="cell-mgr-cnt${isSpecial ? ' cell-mgr-sun-team' : ''}">${count}</td>`;
    })
    .join('');

  const employeeCardsHtml = employeeSummaryList
    .map((item) => {
      const tag = contractTag(item.emp, mode);
      const tags =
        item.offDates.length > 0
          ? item.offDates
              .map((d) => `<span class="off-tag">${escapeHtml(d)}</span>`)
              .join('')
          : '<span class="muted">—</span>';
      const nameClass = item.emp.isSimulatedHire
        ? 'card-name card-name-hire'
        : 'card-name';
      return `<div class="emp-card">
        <div class="emp-card-head">
          <strong class="${nameClass}">${escapeHtml(item.emp.name || '—')}</strong>
          <span>${escapeHtml(item.groupLabel)} (${tag.label}) · ${item.totalHours || '—'}</span>
        </div>
        <div class="emp-card-offs">
          <span class="offs-label">Folgas (${item.offDates.length}):</span>
          <span class="offs-tags">${tags}</span>
        </div>
      </div>`;
    })
    .join('');

  const legendHtml = `
    <span class="leg-item">
      <span class="leg-swatch" style="background:#fbe3e3;border-color:#f3c4c4"></span>
      Dia de descanso
    </span>
    <span class="leg-item">
      <span class="reg reg-fixo">5x2</span> · Turno fixo
    </span>
    <span class="leg-item">
      <span class="reg reg-pj">PJ</span> · Flexível
    </span>
    <span class="leg-item">
      <span class="leg-swatch" style="background:#e3f0fb;border-color:#c5d8ef"></span>
      Abertura
    </span>
    <span class="leg-item">
      <span class="leg-swatch" style="background:#fdf1d6;border-color:#edd9a3"></span>
      Intermediário
    </span>
    <span class="leg-item">
      <span class="leg-swatch" style="background:#ece7fb;border-color:#d4c8f5"></span>
      Tarde
    </span>
    <span class="leg-item">
      <span class="leg-swatch" style="background:#fce8dc;border-color:#f0c9b0"></span>
      Fechamento
    </span>
    <span class="leg-item">
      <span class="leg-swatch" style="background:#e6eef8;border-color:#b9cbe3"></span>
      Domingo / feriado
    </span>`;

  const missingCargoNote = byGroup.has('Sem cargo')
    ? `<div class="warn-note">Atenção: há funcionários no grupo "Sem cargo".</div>`
    : '';

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Escala ${escapeHtml(monthName)} ${year} — ${escapeHtml(store.name)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..800&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A3 landscape;
      margin: 7mm 9mm 6mm 9mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #1f2937;
      font-family: 'Inter', 'DejaVu Sans', sans-serif;
      font-feature-settings: "tnum" 1;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .no-print {
      margin: 10px 14px;
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      align-items: center;
      flex-wrap: wrap;
    }
    .btn-print, .btn-download {
      border: none;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
    }
    .btn-download { background: #0f2440; color: #fff; }
    .btn-print { background: #2558a8; color: #fff; }
    .hint { font-size: 11px; color: #64748b; }
    .warn-note {
      font-size: 10px;
      color: #9a4312;
      background: #fdf0e8;
      border: 1px solid #fce8dc;
      border-radius: 6px;
      padding: 4px 8px;
      margin: 0 0 6px;
    }
    .export-root {
      width: 1600px;
      max-width: none;
      background: #fff;
      padding: 0;
      color: #1f2937;
      font-family: 'Inter', 'DejaVu Sans', sans-serif;
      font-feature-settings: "tnum" 1;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      border-bottom: 0.6mm solid #1e3a5f;
      padding-bottom: 4px;
      margin-bottom: 4px;
    }
    .title {
      font-size: 21pt;
      font-weight: 750;
      letter-spacing: -0.3px;
      margin: 0;
      color: #0f2440;
      line-height: 1.12;
    }
    .subtitle {
      font-size: 8.5pt;
      color: #475569;
      margin-top: 2px;
      line-height: 1.3;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: center;
      justify-content: flex-end;
      font-size: 8pt;
      color: #334155;
      max-width: 58%;
    }
    .leg-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-weight: 600;
      white-space: nowrap;
    }
    .leg-swatch {
      display: inline-block;
      width: 5mm;
      height: 3.4mm;
      border-radius: 0.9mm;
      border: 0.2mm solid #cbd5e1;
      flex-shrink: 0;
    }
    .matrix-wrap {
      border: 0.25mm solid #d5dde7;
      border-radius: 2mm;
      overflow: hidden;
      width: 100%;
    }
    table.matrix {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 8pt;
    }
    table.matrix th, table.matrix td {
      border: 0.18mm solid #e1e7ee;
      padding: 1px;
      text-align: center;
      vertical-align: middle;
      overflow: hidden;
    }
    table.matrix thead th {
      background: #f7f9fb;
      color: #1e293b;
      font-weight: 700;
      padding: 2px 1px;
    }
    th.th-col-emp {
      width: 150px;
      text-align: left !important;
      padding-left: 4px !important;
      font-size: 8pt;
    }
    th.th-col-tot {
      width: 54px;
      font-size: 7.5pt;
    }
    th.th-sun {
      background: #dfeaf7 !important;
      color: #1d5fa8 !important;
    }
    th.th-sun .d-wk { color: #1d5fa8 !important; }
    th.th-fer {
      background: #d6e6f8 !important;
      color: #1d5fa8 !important;
    }
    th.th-fer .d-wk { color: #1d5fa8 !important; }
    .d-num { font-size: 9.5pt; font-weight: 700; line-height: 1.05; }
    .d-wk {
      font-size: 6.3pt;
      font-weight: 600;
      text-transform: uppercase;
      color: #64748b;
      line-height: 1.1;
    }
    .d-fer {
      display: inline-block;
      margin-top: 1px;
      font-size: 5.4pt;
      font-weight: 700;
      color: #ffffff;
      background: #2f6fbf;
      border-radius: 0.7mm;
      padding: 0.5px 3px;
      line-height: 1.2;
    }
    tr.group-row td {
      background: #f1f5f9 !important;
      border-top: 0.25mm solid #cfd8e3 !important;
      border-bottom: 0.25mm solid #cfd8e3 !important;
      padding: 0 !important;
      height: 6mm;
    }
    .group-head {
      display: flex;
      align-items: center;
      gap: 5px;
      height: 6mm;
      padding-left: 4.2mm;
      text-align: left;
    }
    .group-dot {
      width: 1.3mm;
      height: 4mm;
      border-radius: 1mm;
      flex-shrink: 0;
    }
    .group-name {
      font-size: 9.5pt;
      font-weight: 750;
      color: #0f2440;
      line-height: 1;
    }
    .group-count {
      font-size: 7.4pt;
      font-weight: 600;
      color: #94a3b8;
      line-height: 1;
    }
    tr.emp-data-row td {
      height: 10.8mm;
    }
    tr.row-alt > td { background: #fafbfd; }
    tr.row-alt > td.cell-band,
    tr.row-alt > td.cell-off,
    tr.row-alt > td.cell-sun,
    tr.row-alt > td.cell-pj {
      background-image: none;
    }
    .col-emp {
      text-align: left !important;
      padding: 2px 3px !important;
      background: #ffffff;
    }
    tr.row-alt .col-emp { background: #fafbfd; }
    .emp-row { display: flex; align-items: center; gap: 4px; }
    .dot {
      width: 1.3mm;
      min-width: 1.3mm;
      align-self: stretch;
      min-height: 12px;
      border-radius: 0.6mm;
      flex-shrink: 0;
    }
    .emp-text { min-width: 0; }
    .emp-name {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 10pt;
      font-weight: 700;
      color: #111827;
      line-height: 1.1;
      flex-wrap: wrap;
    }
    .emp-order {
      font-size: 7.5pt;
      font-weight: 600;
      color: #94a3b8;
      min-width: 10px;
    }
    .emp-name-text { font-weight: 700; }
    .emp-name-hire .emp-name-text {
      font-style: italic;
      font-weight: 600;
      color: #94a3b8;
    }
    .reg {
      display: inline-block;
      font-size: 5.8pt;
      padding: 0.5px 3.5px;
      border-radius: 1mm;
      font-weight: 700;
      vertical-align: middle;
      line-height: 1.25;
    }
    .reg-fixo { background: #eef1f5; color: #64748b; }
    .reg-pj { background: #f0e6fb; color: #7a3fb5; }
    .cell-off { background: #fdf1f1 !important; }
    .cell-sun { background: #f1f6fc !important; }
    .badge-off {
      display: inline-block;
      background: #f6d3d3;
      color: #a8282c;
      font-weight: 750;
      font-size: 6.8pt;
      letter-spacing: 0.5px;
      padding: 1.5px 3.5px;
      border-radius: 1.1mm;
      white-space: nowrap;
      line-height: 1.2;
    }
    .cell-pj { background: #faf5ff !important; }
    .badge-pj {
      font-size: 6.5pt;
      font-weight: 700;
      color: #7a3fb5;
      white-space: nowrap;
    }
    .cell-band { background: #ffffff; }
    .t-shift {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0;
      white-space: nowrap;
      line-height: 1.1;
    }
    .t-in {
      font-size: 8.8pt;
      font-weight: 650;
      white-space: nowrap;
    }
    .t-out {
      font-size: 7.8pt;
      font-weight: 500;
      color: #64748b;
      white-space: nowrap;
    }
    .col-tot { background: #f8fafc; }
    tr.row-alt .col-tot { background: #f3f6f9; }
    .tot-off {
      font-size: 8pt;
      font-weight: 700;
      color: #b23a3e;
      white-space: nowrap;
      line-height: 1.15;
    }
    .tot-hr {
      font-size: 9pt;
      font-weight: 700;
      color: #111827;
      margin-top: 1px;
      white-space: nowrap;
      line-height: 1.15;
    }
    .mgr-row .col-emp {
      font-size: 8.3pt;
      font-weight: 700;
      color: #1e3a5f;
      background: #f8fafc !important;
    }
    .cell-mgr-off {
      font-size: 6.4pt;
      font-weight: 600;
      color: #991b1b;
      line-height: 1.15;
      padding: 2px 1px !important;
      background: #f8fafc !important;
    }
    .cell-mgr-sun-off {
      background: #f3e9ea !important;
      vertical-align: top;
    }
    .mgr-n {
      display: block;
      font-size: 9pt;
      font-weight: 800;
      color: #b23a3e;
    }
    .mgr-names {
      display: block;
      font-size: 5.8pt;
      line-height: 1.15;
      max-height: 22px;
      overflow: hidden;
    }
    .mgr-names-stack {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0;
      font-size: 5.6pt;
      font-weight: 600;
      color: #991b1b;
      line-height: 1.2;
      white-space: nowrap;
      overflow: visible;
    }
    .cell-mgr-cnt {
      font-size: 9pt;
      font-weight: 800;
      color: #1e293b;
      white-space: nowrap;
      background: #f8fafc !important;
    }
    .cell-mgr-sun-team { background: #e9f0f8 !important; }
    .muted { color: #94a3b8; }
    .section-head {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 6px 0 4px;
    }
    .section-title {
      font-size: 10pt;
      font-weight: 750;
      color: #0f2440;
      text-transform: uppercase;
      letter-spacing: 0.02em;
      white-space: nowrap;
      margin: 0;
    }
    .section-line {
      flex: 1;
      height: 0;
      border-top: 0.25mm solid #dbe2ea;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 2.6mm;
      width: 100%;
    }
    .emp-card {
      border: 0.25mm solid #dbe2ea;
      border-radius: 2mm;
      padding: 1.8mm 3mm;
      background: #ffffff;
      break-inside: avoid;
    }
    .emp-card-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      font-size: 8.5pt;
      margin-bottom: 2px;
    }
    .card-name {
      font-size: 9pt;
      font-weight: 700;
      color: #111827;
    }
    .card-name-hire {
      font-style: italic;
      font-weight: 600;
      color: #94a3b8;
    }
    .emp-card-head span {
      color: #64748b;
      font-size: 7.2pt;
      text-align: right;
      white-space: nowrap;
    }
    .emp-card-offs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 3px 4px;
      font-size: 7.2pt;
      color: #334155;
      line-height: 1.3;
    }
    .offs-label { font-weight: 700; margin-right: 2px; }
    .offs-tags {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 3px;
    }
    .off-tag {
      display: inline-block;
      font-size: 7.2pt;
      font-weight: 600;
      background: #fdf1f1;
      color: #9f2d31;
      border: 0.2mm solid #f4d6d6;
      border-radius: 1.2mm;
      padding: 1px 4px;
      white-space: nowrap;
    }

    /* —— Horários habituais + almoço (final do PDF) —— */
    .page-break { margin-top: 6mm; padding-top: 4mm; border-top: 0.4mm solid #dbe2ea; }
    .hov-section { width: 100%; }
    .hov-banner {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
      background: linear-gradient(90deg, #1e3a5f 0%, #2563eb 100%);
      color: #fff;
      border-radius: 2.2mm;
      padding: 3mm 4mm;
      margin-bottom: 3mm;
    }
    .hov-title {
      margin: 0;
      font-size: 12pt;
      font-weight: 800;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .hov-sub { font-size: 8pt; opacity: 0.9; margin-top: 1px; }
    .hov-legend { display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 7.5pt; }
    .hov-leg { display: inline-flex; align-items: center; gap: 5px; }
    .hov-leg i {
      display: inline-block;
      width: 14px;
      height: 8px;
      border-radius: 1px;
    }
    .hov-leg-work { background: #3B82F6; }
    .hov-leg-lunch {
      background: #fef3c7;
      border: 1px dashed #d97706;
      box-sizing: border-box;
    }
    .hov-leg-coringa { background: #1D4ED8; }
    .hov-shift-legend {
      margin: 0 0 3.5mm;
      padding: 2.5mm 3mm;
      background: #f8fafc;
      border: 0.25mm solid #dbe2ea;
      border-radius: 2mm;
      break-inside: avoid;
    }
    .hov-shift-legend-title {
      font-size: 8.5pt;
      font-weight: 800;
      color: #0f2440;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      margin-bottom: 1.5mm;
    }
    .hov-shift-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
    }
    .hov-shift-table th {
      text-align: left;
      font-size: 7pt;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 1mm 2.5mm 1.2mm 0;
      border-bottom: 0.3mm solid #cbd5e1;
    }
    .hov-shift-table td {
      padding: 1.4mm 2.5mm 1.4mm 0;
      border-bottom: 0.15mm solid #e2e8f0;
      color: #0f172a;
      font-weight: 600;
      white-space: nowrap;
    }
    .hov-shift-table tr:last-child td { border-bottom: 0; }
    .hov-shift-code {
      font-weight: 800;
      color: #1e3a5f;
      min-width: 28mm;
    }
    .hov-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4mm;
      width: 100%;
    }
    .hov-col { min-width: 0; }
    .hov-setor {
      border: 0.25mm solid #dbe2ea;
      border-radius: 2mm;
      padding: 2mm 2.5mm 2.5mm;
      margin-bottom: 3mm;
      background: #fff;
      break-inside: avoid;
    }
    .hov-setor-head {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 8.5pt;
      font-weight: 750;
      color: #0f2440;
      margin-bottom: 1.5mm;
    }
    .hov-setor-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .hov-axis {
      position: relative;
      height: 12px;
      margin: 0 0 1mm 0;
      margin-left: 42mm;
      margin-right: 28mm;
      border-bottom: 0.2mm solid #e2e8f0;
    }
    .hov-tick {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      font-size: 6pt;
      color: #94a3b8;
      font-weight: 600;
    }
    .hov-row {
      display: grid;
      grid-template-columns: 42mm 1fr 28mm;
      gap: 2mm;
      align-items: center;
      padding: 1.2mm 0;
      border-top: 0.15mm solid #f1f5f9;
    }
    .hov-row-coringa { background: #eff6ff; border-radius: 1.2mm; }
    .hov-name { min-width: 0; }
    .hov-name strong {
      font-size: 8pt;
      font-weight: 700;
      color: #0f172a;
      display: inline;
    }
    .hov-coringa {
      display: inline-block;
      margin-left: 4px;
      font-size: 6pt;
      font-weight: 800;
      background: #1D4ED8;
      color: #fff;
      border-radius: 1mm;
      padding: 0 4px;
      vertical-align: middle;
    }
    .hov-range {
      font-size: 7pt;
      color: #64748b;
      font-weight: 600;
      margin-top: 1px;
    }
    .hov-sat {
      font-size: 6.2pt;
      color: #94a3b8;
      margin-top: 1px;
    }
    .hov-track {
      position: relative;
      height: 16px;
      background: #f8fafc;
      border: 0.2mm solid #e2e8f0;
      border-radius: 1.2mm;
      overflow: visible;
    }
    .hov-bar {
      position: absolute;
      top: 2px;
      height: 12px;
      border-radius: 1mm;
      min-width: 1px;
    }
    .hov-lunch-gap {
      position: absolute;
      top: 1px;
      height: 14px;
      background: repeating-linear-gradient(
        -45deg,
        #fef3c7,
        #fef3c7 2px,
        #fde68a 2px,
        #fde68a 4px
      );
      border: 0.25mm dashed #d97706;
      border-radius: 1mm;
      box-sizing: border-box;
    }
    .hov-lunch-miss {
      position: absolute;
      top: 1px;
      font-size: 5.5pt;
      font-weight: 700;
      color: #b45309;
      background: #fffbeb;
      border: 0.25mm dashed #f59e0b;
      border-radius: 1mm;
      padding: 1px 3px;
      white-space: nowrap;
      transform: translateX(-20%);
    }
    .hov-edge {
      position: absolute;
      top: -1px;
      font-size: 5.5pt;
      font-weight: 700;
      color: #334155;
      white-space: nowrap;
      pointer-events: none;
    }
    .hov-edge-l { transform: translateX(2px); }
    .hov-edge-r { transform: translateX(calc(-100% - 2px)); }
    .hov-flex {
      font-size: 7pt;
      color: #7c3aed;
      font-weight: 600;
      padding: 2px 6px;
    }
    .hov-lunch {
      font-size: 7.2pt;
      font-weight: 700;
      color: #0f172a;
      text-align: right;
      white-space: nowrap;
    }
    .hov-lunch-warn { color: #b45309; }
    .hov-lunch.muted { color: #94a3b8; font-weight: 600; }

    @media print {
      .no-print { display: none !important; }
      .export-root { width: auto !important; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="btn-download" type="button" id="btn-download-html">Baixar HTML</button>
    <button class="btn-print" type="button" onclick="window.print()">Imprimir / Salvar PDF</button>
    <span class="hint">O PDF já foi baixado automaticamente. Use a impressão se quiser outra cópia.</span>
  </div>

  <div class="export-root" id="export-root">
  ${missingCargoNote}
  <div class="header">
    <div>
      <h1 class="title">Matriz de Escala &amp; Folgas — ${escapeHtml(monthName)} ${year}</h1>
      <div class="subtitle">
        <strong>${escapeHtml(store.name || '—')}</strong>
        &nbsp;&nbsp;Escala ${modeLabel} (${hoursLabel})
        &nbsp;&nbsp;Seg–Sex/Dom: ${store.openTime}–${store.closeTime}
        &nbsp;&nbsp;Sáb/Feriados: ${satOpen}–${satClose}
      </div>
    </div>
    <div class="legend">${legendHtml}</div>
  </div>

  <div class="matrix-wrap">
  <table class="matrix">
    <thead>
      <tr>
        <th class="th-col-emp">Funcionário</th>
        ${dayHeadersHtml}
        <th class="th-col-tot">Resumo Mês</th>
      </tr>
    </thead>
    <tbody>
      ${matrixRowsHtml}
      <tr class="mgr-row">
        <td class="col-emp">Folgas no dia (Gestor)</td>
        ${offSummaryRowHtml}
        <td class="col-tot">—</td>
      </tr>
      <tr class="mgr-row">
        <td class="col-emp">Equipe trabalhando</td>
        ${workingSummaryRowHtml}
        <td class="col-tot">—</td>
      </tr>
    </tbody>
  </table>
  </div>

  <div class="section-head">
    <h2 class="section-title">Datas de Folga por Funcionário (${escapeHtml(monthNameUpper)} ${year})</h2>
    <div class="section-line"></div>
  </div>
  <div class="cards-grid">
    ${employeeCardsHtml}
  </div>

  ${weekdayHoursHtml}
  </div>

  <script>
    (function () {
      var fileName = ${JSON.stringify(
        `escala-folgas-${mode}-${MONTH_NAMES[monthIndex].toLowerCase()}-${year}.html`
      )};
      var btn = document.getElementById('btn-download-html');
      if (btn) {
        btn.addEventListener('click', function () {
          var blob = new Blob([document.documentElement.outerHTML], {
            type: 'text/html;charset=utf-8',
          });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        });
      }
    })();
  </script>
</body>
</html>`;

  const fileBase = `escala-folgas-${mode}-${MONTH_NAMES[monthIndex].toLowerCase()}-${year}`;

  try {
    await renderHtmlToPdfDownload(html, `${fileBase}.pdf`);
  } catch (err) {
    console.error('Falha ao gerar PDF:', err);
    downloadTextFile(html, `${fileBase}.html`, 'text/html;charset=utf-8');
  }

  const win = window.open('', '_blank', 'width=1400,height=900');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}

async function renderHtmlToPdfDownload(html: string, filename: string) {
  const RENDER_WIDTH = 1600;
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-14000px;top:0;width:${RENDER_WIDTH}px;background:#fff;z-index:-1;`;
  document.body.appendChild(host);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('scrolling', 'no');
  iframe.style.cssText = `width:${RENDER_WIDTH}px;height:2000px;border:0;`;
  host.appendChild(iframe);

  const doc = iframe.contentDocument;
  if (!doc) {
    host.remove();
    throw new Error('iframe indisponível');
  }

  doc.open();
  doc.write(html);
  doc.close();

  await new Promise<void>((resolve) => {
    const done = () => resolve();
    iframe.onload = () => setTimeout(done, 250);
    setTimeout(done, 900);
  });
  try {
    const fonts = (doc as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.ready) {
      await Promise.race([
        fonts.ready,
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    }
  } catch {
    /* ignore */
  }

  const root =
    (doc.getElementById('export-root') as HTMLElement | null) ?? doc.body;
  const toolbar = doc.querySelector('.no-print') as HTMLElement | null;
  if (toolbar) toolbar.style.display = 'none';

  const fullHeight = Math.max(root.scrollHeight, root.offsetHeight, 900);
  iframe.style.height = `${fullHeight + 24}px`;
  await new Promise((r) => setTimeout(r, 80));

  const canvas = await html2canvas(root, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    width: RENDER_WIDTH,
    windowWidth: RENDER_WIDTH,
    windowHeight: fullHeight + 24,
    scrollX: 0,
    scrollY: 0,
  });

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a3',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 9;
  const marginTop = 7;
  const marginBottom = 6;
  const usableWidth = pageWidth - marginX * 2;
  const usableHeight = pageHeight - marginTop - marginBottom;

  // Largura fixa na página; altura pode ocupar várias páginas (sem encolher)
  const imgWidth = usableWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const pageCount = Math.max(1, Math.ceil(imgHeight / usableHeight));
  const pxPerPage = Math.floor(canvas.height / pageCount);

  for (let page = 0; page < pageCount; page++) {
    if (page > 0) pdf.addPage();
    const srcY = page * pxPerPage;
    const srcH = Math.min(pxPerPage, canvas.height - srcY);
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = srcH;
    const ctx = slice.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(
      canvas,
      0,
      srcY,
      canvas.width,
      srcH,
      0,
      0,
      canvas.width,
      srcH
    );
    const sliceH = (srcH * imgWidth) / canvas.width;
    const imgData = slice.toDataURL('image/jpeg', 0.96);
    pdf.addImage(imgData, 'JPEG', marginX, marginTop, imgWidth, sliceH);
  }
  pdf.save(filename);
  host.remove();
}

export function exportScheduleToCsv(params: {
  year: number;
  monthIndex: number;
  mode: ScheduleMode;
  store: StoreConfig;
  employees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  dayAnalyses: DayAnalysis[];
}) {
  const {
    year,
    monthIndex,
    mode,
    store,
    employees,
    cargos,
    setores,
    dayAnalyses,
  } = params;

  const monthNum = String(monthIndex + 1).padStart(2, '0');

  const dayHeaders = dayAnalyses.map((d) => {
    const dayStr = String(d.day).padStart(2, '0');
    const wk = WEEKDAY_NAMES[d.dayOfWeek].slice(0, 3);
    return `${dayStr}/${monthNum} (${wk}${d.isHoliday ? ' - FER' : ''})`;
  });

  const headers = [
    'Funcionário',
    'Regime',
    'Cargo',
    'Setor',
    'Regra de Folga',
    'Qtd. Folgas',
    'Datas das Folgas (Funcionário)',
    'Domingos de Folga',
    'Total Horas',
    ...dayHeaders,
  ];

  const employeeRows = employees.map((emp) => {
    const cargo = cargos.find((c) => c.id === emp.cargoId)?.name ?? 'Sem cargo';
    const setor = setores.find((s) => s.id === emp.setorId)?.name ?? 'Sem setor';
    const restRule =
      emp.contractType === 'PJ' && emp.pjNoFixedSchedule
        ? 'PJ Flexível'
        : emp.restMode === 'fixa'
          ? 'Fixa'
          : 'Rotativa';

    let totalMin = 0;
    const offDates: string[] = [];
    const sundayOffDates: string[] = [];

    const dayCols = dayAnalyses.map((da) => {
      const sched = da.schedules.find((s) => s.employee.id === emp.id);
      const dayStr = String(da.day).padStart(2, '0');
      const wk = WEEKDAY_NAMES[da.dayOfWeek].slice(0, 3);

      if (!sched) return '-';
      if (sched.isOff) {
        offDates.push(`${dayStr}/${monthNum} (${wk})`);
        if (da.dayOfWeek === 0) {
          sundayOffDates.push(`${dayStr}/${monthNum}`);
        }
        return 'FOLGA';
      }
      if (sched.isPjFlexible && !sched.shift) {
        return 'PJ Flexível (sem turno)';
      }
      if (sched.shift) {
        totalMin += workedMinutesForTotals(
          da.dayOfWeek,
          da.day,
          store,
          sched
        );
        if (da.dayOfWeek === 0) return 'FOLGA';
        const lunchText =
          sched.shift.lunchStart && sched.shift.lunchEnd
            ? ` (Almoço ${sched.shift.lunchStart}-${sched.shift.lunchEnd})`
            : '';
        return `${sched.shift.start}-${sched.shift.end}${lunchText}`;
      }
      return '-';
    });

    return [
      emp.name,
      emp.contractType,
      cargo,
      setor,
      restRule,
      String(offDates.length),
      offDates.length > 0 ? offDates.join(', ') : 'Nenhuma folga',
      sundayOffDates.length > 0 ? sundayOffDates.join(', ') : 'Nenhum',
      formatMinutesToColonDuration(totalMin),
      ...dayCols,
    ];
  });

  const blankRow = Array(headers.length).fill('');
  const managerSectionTitle = [
    'RESUMO DIÁRIO DE FOLGAS PARA O GESTOR',
    ...Array(headers.length - 1).fill(''),
  ];

  const offNamesRow = [
    'Quem folga no dia',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    ...dayAnalyses.map((da) => {
      const names = da.schedules
        .filter((s) => s.isOff)
        .map((s) => s.employee.name);
      return names.length > 0 ? names.join(', ') : 'Ninguém de folga';
    }),
  ];

  const workingCountRow = [
    'Total trabalhando',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    ...dayAnalyses.map((da) => {
      const count = da.schedules.filter(
        (s) => !s.isOff && (!s.isPjFlexible || s.shift !== null)
      ).length;
      return `${count} pessoa(s)`;
    }),
  ];

  const allRows = [
    headers,
    ...employeeRows,
    blankRow,
    managerSectionTitle,
    offNamesRow,
    workingCountRow,
  ];

  const csvContent =
    '\uFEFF' +
    allRows
      .map((r) =>
        r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';')
      )
      .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `escala-folgas-${mode}-${MONTH_NAMES[monthIndex].toLowerCase()}-${year}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
