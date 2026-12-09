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
} from './time';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function scheduleFileBase(
  mode: ScheduleMode,
  monthIndex: number,
  year: number
) {
  return `escala-folgas-${mode}-${MONTH_NAMES[monthIndex].toLowerCase()}-${year}`;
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
  const monthNum = String(monthIndex + 1).padStart(2, '0');

  const dayHeadersHtml = dayAnalyses
    .map((d) => {
      const wk = WEEKDAY_NAMES[d.dayOfWeek].slice(0, 3);
      const isSun = d.dayOfWeek === 0;
      const isSat = d.dayOfWeek === 6;
      const cls = d.isHoliday
        ? 'th-fer'
        : isSun
        ? 'th-sun'
        : isSat
        ? 'th-sat'
        : '';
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
    .map((emp) => {
      const cargoObj = cargos.find((c) => c.id === emp.cargoId);
      const setorObj = setores.find((s) => s.id === emp.setorId);
      const cargoName = cargoObj?.name ?? 'Sem cargo';
      const setorName = setorObj?.name ?? 'Sem setor';
      const cargoColor = cargoObj?.color ?? '#64748B';

      let totalMin = 0;
      const offDates: string[] = [];

      const cellsHtml = dayAnalyses
        .map((da) => {
          const sched = da.schedules.find((s) => s.employee.id === emp.id);
          const dayStr = String(da.day).padStart(2, '0');
          const wk = WEEKDAY_NAMES[da.dayOfWeek].slice(0, 3);

          if (!sched) return '<td class="cell-empty">-</td>';

          if (sched.isOff) {
            offDates.push(`${dayStr}/${monthNum} (${wk})`);
            return `<td class="cell-off"><span class="badge-off">FOLGA</span></td>`;
          }

          if (sched.isPjFlexible && !sched.shift) {
            return `<td class="cell-pj"><span class="badge-pj">PJ</span></td>`;
          }

          if (sched.shift) {
            totalMin += sched.workedMinutes;
            const isPj = emp.contractType === 'PJ';
            return `<td class="${isPj ? 'cell-pj-shift' : 'cell-work'}">
              <span class="t-shift">${sched.shift.start}–${sched.shift.end}</span>
            </td>`;
          }

          return '<td class="cell-empty">-</td>';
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

      return `<tr>
        <td class="col-emp">
          <div class="emp-row">
            <span class="dot" style="background:${cargoColor}"></span>
            <div>
              <div class="emp-name">${emp.name} <span class="reg ${
                emp.contractType === 'PJ' ? 'reg-pj' : 'reg-clt'
              }">${emp.contractType}</span></div>
              <div class="emp-meta">${cargoName} · ${setorName}</div>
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
      const offNames = da.schedules
        .filter((s) => s.isOff)
        .map((s) => s.employee.name.split(' ')[0]);
      if (offNames.length === 0) {
        return `<td class="cell-mgr-off"><span class="muted">—</span></td>`;
      }
      const label = offNames.join(', ');
      return `<td class="cell-mgr-off" title="${label}"><span class="mgr-count">${offNames.length}</span><span class="mgr-names">${label}</span></td>`;
    })
    .join('');

  const workingSummaryRowHtml = dayAnalyses
    .map((da) => {
      const count = da.schedules.filter(
        (s) => !s.isOff && (!s.isPjFlexible || s.shift !== null)
      ).length;
      return `<td class="cell-mgr-cnt">${count}</td>`;
    })
    .join('');

  const employeeCardsHtml = employeeSummaryList
    .map(
      (item) => `<div class="emp-card">
        <div class="emp-card-head">
          <strong>${item.name}</strong>
          <span>${item.cargo} (${item.regime}) · ${item.totalHours}</span>
        </div>
        <div class="emp-card-offs">
          <strong>Folgas (${item.offDates.length}):</strong>
          ${
            item.offDates.length > 0
              ? item.offDates.join(' · ')
              : 'Sem folgas programadas'
          }
        </div>
      </div>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Escala ${monthName} ${year} — ${store.name}</title>
  <style>
    @page {
      size: A3 landscape;
      margin: 6mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #0f172a;
      padding: 12px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sheet {
      width: max-content;
      min-width: 100%;
      max-width: none;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      border-bottom: 2px solid #1e293b;
      padding-bottom: 8px;
      margin-bottom: 10px;
      width: 100%;
      min-width: 2400px;
    }
    .title {
      font-size: 18px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin: 0;
      white-space: nowrap;
    }
    .subtitle {
      font-size: 11px;
      color: #475569;
      margin-top: 3px;
      white-space: nowrap;
    }
    .legend {
      display: flex;
      gap: 12px;
      align-items: center;
      font-size: 11px;
      flex-shrink: 0;
    }
    .leg-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .matrix-wrap {
      width: max-content;
      overflow: visible;
    }
    table.matrix {
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 9px;
      width: max-content;
      min-width: 2400px;
    }
    table.matrix th, table.matrix td {
      border: 1px solid #94a3b8;
      padding: 3px 2px;
      text-align: center;
      vertical-align: middle;
      overflow: hidden;
      word-break: keep-all;
      overflow-wrap: normal;
      hyphens: none;
    }
    table.matrix thead th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 700;
    }
    table.matrix thead th:not(.th-col-emp):not(.th-col-tot),
    table.matrix tbody td:not(.col-emp):not(.col-tot) {
      width: 58px;
      min-width: 58px;
      max-width: 58px;
    }
    th.th-col-emp, td.col-emp {
      width: 168px !important;
      min-width: 168px !important;
      max-width: 168px !important;
      text-align: left !important;
      padding-left: 6px !important;
      padding-right: 4px !important;
    }
    th.th-col-tot, td.col-tot {
      width: 70px !important;
      min-width: 70px !important;
      max-width: 70px !important;
      font-size: 9px;
      background: #f8fafc;
    }
    th.th-sun { background: #dbeafe !important; color: #1d4ed8 !important; }
    th.th-sat { background: #f8fafc !important; }
    th.th-fer { background: #e0f2fe !important; color: #0369a1 !important; }
    .d-num { font-size: 11px; font-weight: 800; line-height: 1.1; white-space: nowrap; }
    .d-wk { font-size: 8px; text-transform: uppercase; color: #64748b; white-space: nowrap; }
    .d-fer { font-size: 7px; font-weight: 800; color: #0284c7; margin-top: 1px; white-space: nowrap; }
    .emp-row { display: flex; align-items: center; gap: 6px; }
    .dot { width: 6px; height: 22px; border-radius: 3px; flex-shrink: 0; }
    .emp-name {
      font-size: 10px;
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 145px;
    }
    .emp-meta {
      font-size: 8px;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 145px;
    }
    .reg {
      font-size: 7px;
      padding: 1px 3px;
      border-radius: 3px;
      font-weight: 700;
      white-space: nowrap;
    }
    .reg-clt { background: #dbeafe; color: #1d4ed8; }
    .reg-pj { background: #f3e8ff; color: #7e22ce; }
    .cell-off { background: #fef2f2 !important; }
    .badge-off {
      display: inline-block;
      background: #dc2626;
      color: #ffffff;
      font-weight: 800;
      font-size: 8px;
      padding: 2px 4px;
      border-radius: 3px;
      white-space: nowrap;
      letter-spacing: 0.02em;
    }
    .cell-pj { background: #faf5ff !important; }
    .badge-pj {
      font-size: 8px;
      font-weight: 700;
      color: #7e22ce;
      white-space: nowrap;
    }
    .cell-work, .cell-pj-shift, .cell-empty {
      white-space: nowrap;
    }
    .cell-pj-shift { background: #faf5ff !important; }
    .t-shift {
      display: inline-block;
      font-size: 8px;
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
      letter-spacing: -0.02em;
    }
    .tot-off { font-size: 8px; font-weight: 700; color: #b91c1c; white-space: nowrap; }
    .tot-hr { font-size: 9px; font-weight: 700; color: #0f172a; margin-top: 2px; white-space: nowrap; }
    .mgr-row td { background: #f8fafc !important; }
    .cell-mgr-off {
      font-size: 7px;
      font-weight: 600;
      color: #991b1b;
      line-height: 1.15;
      padding: 2px 1px !important;
    }
    .mgr-count {
      display: block;
      font-size: 10px;
      font-weight: 800;
      color: #b91c1c;
      line-height: 1.1;
    }
    .mgr-names {
      display: block;
      font-size: 6.5px;
      font-weight: 600;
      color: #7f1d1d;
      line-height: 1.15;
      max-height: 28px;
      overflow: hidden;
      word-break: keep-all;
      overflow-wrap: break-word;
    }
    .cell-mgr-cnt { font-size: 11px; font-weight: 800; color: #1e293b; white-space: nowrap; }
    .muted { color: #94a3b8; }
    .section-title {
      font-size: 12px;
      font-weight: 800;
      color: #1e293b;
      margin: 14px 0 8px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      min-width: 2400px;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(280px, 1fr));
      gap: 8px;
      min-width: 2400px;
      width: 2400px;
    }
    .emp-card {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 7px 9px;
      background: #f8fafc;
      break-inside: avoid;
    }
    .emp-card-head {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 10px;
      margin-bottom: 4px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 3px;
    }
    .emp-card-head span { color: #475569; font-size: 9px; white-space: nowrap; }
    .emp-card-offs { font-size: 9px; color: #334155; line-height: 1.35; }
    .no-print {
      margin-bottom: 12px;
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      align-items: center;
      min-width: 2400px;
    }
    .btn-print, .btn-dl {
      border: none;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-print { background: #2563eb; color: #fff; }
    .btn-dl { background: #0f172a; color: #fff; }
    .hint { font-size: 11px; color: #64748b; }
    @media print {
      .no-print { display: none !important; }
      body { padding: 0; }
      .sheet { transform-origin: top left; }
    }
  </style>
</head>
<body>
  <div class="sheet">
  <div class="no-print">
    <button class="btn-dl" type="button" id="btn-download-html">Baixar HTML</button>
    <button class="btn-print" type="button" onclick="window.print()">Imprimir / Salvar PDF</button>
    <span class="hint">No diálogo de impressão, escolha “Salvar como PDF”.</span>
  </div>

  <div class="header">
    <div>
      <h1 class="title">Matriz de Escala &amp; Folgas — ${monthName} ${year}</h1>
      <div class="subtitle">
        <strong>${store.name}</strong> · Escala <strong>${mode.toUpperCase()}</strong> (${
    mode === '6x1' ? '44h' : `${store.targetWeeklyHours5x2}h`
  }/sem) · Seg–Sex/Dom: ${store.openTime}–${store.closeTime} · Sáb/Feriados: ${
    store.saturdayOpenTime ?? '09:00'
  }–${store.saturdayCloseTime ?? '20:00'}
      </div>
    </div>
    <div class="legend">
      <span class="leg-item"><span class="badge-off">FOLGA</span> Dia de descanso</span>
      <span class="leg-item"><span class="reg reg-clt">CLT</span> Turno fixo</span>
      <span class="leg-item"><span class="reg reg-pj">PJ</span> Flexível</span>
    </div>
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
        <td class="col-emp"><strong>Folgas no dia</strong></td>
        ${offSummaryRowHtml}
        <td class="col-tot">—</td>
      </tr>
      <tr class="mgr-row">
        <td class="col-emp"><strong>Equipe trabalhando</strong></td>
        ${workingSummaryRowHtml}
        <td class="col-tot">—</td>
      </tr>
    </tbody>
  </table>
  </div>

  <div class="section-title">Datas de Folga por Funcionário (${monthName} ${year})</div>
  <div class="cards-grid">
    ${employeeCardsHtml}
  </div>
  </div>

  <script>
    (function () {
      const fileName = ${JSON.stringify(`${scheduleFileBase(mode, monthIndex, year)}.html`)};
      const btn = document.getElementById('btn-download-html');
      if (btn) {
        btn.addEventListener('click', function () {
          const blob = new Blob([document.documentElement.outerHTML], {
            type: 'text/html;charset=utf-8',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
        });
      }
    })();
  </script>
</body>
</html>`;

  const base = scheduleFileBase(mode, monthIndex, year);

  // Sempre baixa o HTML (funciona mesmo com popup bloqueado)
  downloadBlob(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
    `${base}.html`
  );

  // Gera e baixa PDF real via captura da matriz
  try {
    await downloadSchedulePdfFromHtml(html, `${base}.pdf`);
  } catch (err) {
    console.error('Falha ao gerar PDF:', err);
  }

  const win = window.open('', '_blank', 'width=1400,height=900');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}

async function downloadSchedulePdfFromHtml(html: string, filename: string) {
  const RENDER_WIDTH = 2800;
  const host = document.createElement('div');
  host.style.cssText =
    `position:fixed;left:-12000px;top:0;width:${RENDER_WIDTH}px;background:#fff;z-index:-1;overflow:visible;`;
  document.body.appendChild(host);

  const iframe = document.createElement('iframe');
  iframe.style.cssText = `width:${RENDER_WIDTH}px;height:2400px;border:0;`;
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
    iframe.onload = () => setTimeout(done, 120);
    setTimeout(done, 500);
  });

  const sheet =
    (doc.querySelector('.sheet') as HTMLElement | null) ?? doc.body;
  const toolbar = doc.querySelector('.no-print') as HTMLElement | null;
  if (toolbar) toolbar.style.display = 'none';

  // Ajusta altura do iframe para o conteúdo real (evita corte)
  const fullHeight = Math.max(sheet.scrollHeight, sheet.offsetHeight, 900);
  iframe.style.height = `${fullHeight + 40}px`;
  await new Promise((r) => setTimeout(r, 80));

  const canvas = await html2canvas(sheet, {
    scale: 1.35,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    width: Math.max(RENDER_WIDTH, sheet.scrollWidth),
    windowWidth: Math.max(RENDER_WIDTH, sheet.scrollWidth),
    windowHeight: fullHeight + 40,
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
  const margin = 5;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  const imgWidth = usableWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/jpeg', 0.95);

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, 'JPEG', margin, position, imgWidth, imgHeight);
  heightLeft -= usableHeight;

  while (heightLeft > 2) {
    position = margin - (imgHeight - heightLeft);
    pdf.addPage();
    pdf.addImage(imgData, 'JPEG', margin, position, imgWidth, imgHeight);
    heightLeft -= usableHeight;
  }

  pdf.save(filename);
  host.remove();
}

export function exportScheduleToCsv(params: {
  year: number;
  monthIndex: number;
  mode: ScheduleMode;
  employees: Employee[];
  cargos: Cargo[];
  setores: Setor[];
  dayAnalyses: DayAnalysis[];
}) {
  const {
    year,
    monthIndex,
    mode,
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
        totalMin += sched.workedMinutes;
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

  // Seção extra para o Gestor: quem folga em cada dia e quantos trabalham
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
