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

/**
 * Classifica o grupo visual pela hora de entrada.
 * Limites padrão (loja ~07:50–21:00): ≤08:00 abertura · 10:00–11:00 intermediário ·
 * ~11:30 tarde · ≥13:30 fechamento. Desloca levemente se a abertura da loja mudar.
 */
function classifyVisualBandByStart(
  startHHmm: string,
  storeOpenHHmm: string
): VisualBand {
  const start = parseTimeToMinutes(startHHmm);
  const open = parseTimeToMinutes(storeOpenHHmm || '07:50');
  const openDelta = open - (7 * 60 + 50);

  const aberturaMax = 8 * 60 + openDelta; // até ~08:00
  const interMin = 10 * 60 + openDelta; // 10:00
  const interMax = 11 * 60 + openDelta; // 11:00
  const fechamentoMin = 13 * 60 + 30 + openDelta; // 13:30+

  if (start <= aberturaMax) return 'abertura';
  if (start < interMin) {
    // 08:01–09:59: ainda abertura cedo / pré-intermediário
    return start < 9 * 60 + 30 + openDelta ? 'abertura' : 'intermediario';
  }
  if (start <= interMax) return 'intermediario';
  if (start >= fechamentoMin) return 'fechamento';
  // ~11:30 até antes de 13:30
  return 'tarde';
}

function barColorForEmployee(emp: Employee, setores: Setor[]): string {
  const setor = setores.find((s) => s.id === emp.setorId);
  const name = (setor?.name ?? '').toLowerCase();
  if (name.includes('técnica') || name.includes('farmácia') || name.includes('farmacia')) {
    return '#eab64a';
  }
  return '#5fd3b2';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

  const monthName = MONTH_NAMES[monthIndex];
  const monthNameUpper = monthName.toUpperCase();
  const monthNum = String(monthIndex + 1).padStart(2, '0');
  const modeLabel = mode === '6x1' ? '6X1' : '5X2';
  const hoursLabel =
    mode === '6x1' ? '44h/sem' : `${store.targetWeeklyHours5x2}h/sem`;
  const satOpen = store.saturdayOpenTime ?? '08:00';
  const satClose = store.saturdayCloseTime ?? '20:00';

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

  const employeeSummaryList: {
    name: string;
    cargo: string;
    regime: string;
    offDates: string[];
    totalHours: string;
  }[] = [];

  const matrixRowsHtml = employees
    .map((emp, rowIndex) => {
      const cargoObj = cargos.find((c) => c.id === emp.cargoId);
      const setorObj = setores.find((s) => s.id === emp.setorId);
      const cargoName = cargoObj?.name || '—';
      const setorName = setorObj?.name || '—';
      const barColor = barColorForEmployee(emp, setores);
      const altClass = rowIndex % 2 === 1 ? 'row-alt' : '';

      let totalMin = 0;
      const offDates: string[] = [];

      const cellsHtml = dayAnalyses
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
            totalMin += workedMinutesForTotals(
              da.dayOfWeek,
              da.day,
              store,
              sched
            );
            // Domingo / loja fechada: não exibe turno colorido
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

      const totalHoursStr = formatMinutesToColonDuration(totalMin);
      employeeSummaryList.push({
        name: emp.name,
        cargo: cargoName,
        regime: emp.contractType,
        offDates,
        totalHours: totalHoursStr,
      });

      const empName = escapeHtml(emp.name || '—');
      const meta = escapeHtml(`${cargoName} · ${setorName}`);
      const regClass = emp.contractType === 'PJ' ? 'reg-pj' : 'reg-clt';

      return `<tr class="${altClass}">
        <td class="col-emp">
          <div class="emp-row">
            <span class="dot" style="background:${barColor}"></span>
            <div class="emp-text">
              <div class="emp-name">${empName} <span class="reg ${regClass}">${emp.contractType}</span></div>
              <div class="emp-meta">${meta}</div>
            </div>
          </div>
        </td>
        ${cellsHtml}
        <td class="col-tot">
          <div class="tot-off">${offDates.length} folgas</div>
          <div class="tot-hr">${totalHoursStr}</div>
        </td>
      </tr>`;
    })
    .join('');

  const offSummaryRowHtml = dayAnalyses
    .map((da) => {
      const isSpecial = da.dayOfWeek === 0 || da.isHoliday;
      const offNames = da.schedules
        .filter((s) => s.isOff)
        .map((s) => s.employee.name.split(' ')[0] || s.employee.name);
      const cellClass = `cell-mgr-off${isSpecial ? ' cell-mgr-sun-off' : ''}`;
      if (offNames.length === 0) {
        return `<td class="${cellClass}"><span class="muted">—</span></td>`;
      }
      if (isSpecial) {
        return `<td class="${cellClass}" title="${escapeHtml(offNames.join(', '))}">
          <div class="mgr-names-stack">${offNames
            .map((n) => `<span>${escapeHtml(n)}</span>`)
            .join('')}</div>
        </td>`;
      }
      return `<td class="${cellClass}" title="${escapeHtml(offNames.join(', '))}">
        <span class="mgr-n">${offNames.length}</span>
        <span class="mgr-names">${escapeHtml(offNames.join(', '))}</span>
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
      const tags =
        item.offDates.length > 0
          ? item.offDates
              .map(
                (d) =>
                  `<span class="off-tag">${escapeHtml(d)}</span>`
              )
              .join('')
          : '<span class="muted">—</span>';
      return `<div class="emp-card">
        <div class="emp-card-head">
          <strong>${escapeHtml(item.name || '—')}</strong>
          <span>${escapeHtml(item.cargo || '—')} (${escapeHtml(item.regime)}) · ${item.totalHours || '—'}</span>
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
      <span class="reg reg-clt">CLT</span> · Turno fixo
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
      margin: 9mm 9mm 8mm 9mm;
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
      gap: 12px;
      border-bottom: 0.6mm solid #1e3a5f;
      padding-bottom: 5px;
      margin-bottom: 6px;
    }
    .title {
      font-size: 21pt;
      font-weight: 750;
      letter-spacing: -0.3px;
      margin: 0;
      color: #0f2440;
      line-height: 1.15;
    }
    .subtitle {
      font-size: 8.5pt;
      color: #475569;
      margin-top: 3px;
      line-height: 1.35;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 5px 9px;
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
      padding: 2px 1px;
      text-align: center;
      vertical-align: middle;
      overflow: hidden;
    }
    table.matrix thead th {
      background: #f7f9fb;
      color: #1e293b;
      font-weight: 700;
      padding: 3px 1px;
    }
    th.th-col-emp {
      width: 148px;
      text-align: left !important;
      padding-left: 6px !important;
      font-size: 8pt;
    }
    th.th-col-tot {
      width: 58px;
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
    tr.row-alt > td { background: #fafbfd; }
    tr.row-alt > td.cell-band,
    tr.row-alt > td.cell-off,
    tr.row-alt > td.cell-sun,
    tr.row-alt > td.cell-pj {
      background-image: none;
    }
    .col-emp {
      text-align: left !important;
      padding: 3px 4px !important;
      background: #ffffff;
    }
    tr.row-alt .col-emp { background: #fafbfd; }
    .emp-row { display: flex; align-items: center; gap: 5px; }
    .dot {
      width: 1.3mm;
      min-width: 1.3mm;
      align-self: stretch;
      min-height: 14px;
      border-radius: 0.6mm;
      flex-shrink: 0;
    }
    .emp-text { min-width: 0; }
    .emp-name {
      font-size: 10pt;
      font-weight: 700;
      color: #111827;
      line-height: 1.15;
    }
    .emp-meta {
      font-size: 6.6pt;
      color: #64748b;
      line-height: 1.2;
      margin-top: 1px;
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
    .reg-clt { background: #e3edfb; color: #2558a8; }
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
      line-height: 1.12;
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
      margin: 8px 0 5px;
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
      padding: 2.4mm 3.2mm;
      background: #ffffff;
      break-inside: avoid;
    }
    .emp-card-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      font-size: 8.5pt;
      margin-bottom: 3px;
    }
    .emp-card-head strong {
      font-size: 9pt;
      font-weight: 700;
      color: #111827;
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
        <th class="th-col-emp">Funcionário / Cargo</th>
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
  // Largura ~ A3 landscape útil (420mm − margens) em ~112 dpi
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

  // Aguarda fontes (Inter) quando possível
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    iframe.onload = () => setTimeout(done, 250);
    setTimeout(done, 900);
  });
  try {
    const fonts = (doc as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.ready) await Promise.race([fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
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
  const marginTop = 9;
  const marginBottom = 8;
  const usableWidth = pageWidth - marginX * 2;
  const usableHeight = pageHeight - marginTop - marginBottom;

  // Uma página: reduz proporcionalmente se necessário (espaços já compactos no CSS)
  let imgWidth = usableWidth;
  let imgHeight = (canvas.height * imgWidth) / canvas.width;
  if (imgHeight > usableHeight) {
    const scale = usableHeight / imgHeight;
    imgHeight = usableHeight;
    imgWidth = imgWidth * scale;
  }
  const x = marginX + (usableWidth - imgWidth) / 2;
  const y = marginTop;
  const imgData = canvas.toDataURL('image/jpeg', 0.96);
  pdf.addImage(imgData, 'JPEG', x, y, imgWidth, imgHeight);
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
