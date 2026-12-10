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
import { workedMinutesForTotals } from '../engine/scheduleEngine';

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
            return `<td class="cell-pj"><span class="badge-pj">PJ Flex</span></td>`;
          }

          if (sched.shift) {
            totalMin += workedMinutesForTotals(
              da.dayOfWeek,
              da.day,
              store,
              sched
            );
            // Domingo / loja fechada: não exibe turno nem soma horas
            if (da.dayOfWeek === 0) {
              return `<td class="cell-off"><span class="badge-off">FOLGA</span></td>`;
            }
            const isPj = emp.contractType === 'PJ';
            return `<td class="${isPj ? 'cell-pj-shift' : 'cell-work'}">
              <div class="t-shift">
                <span class="t-in">${sched.shift.start}</span>
                <span class="t-out">${sched.shift.end}</span>
              </div>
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
      return `<td class="cell-mgr-off" title="${offNames.join(', ')}">
        <span class="mgr-n">${offNames.length}</span>
        <span class="mgr-names">${offNames.join(', ')}</span>
      </td>`;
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
      margin: 8mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 16px;
      background: #ffffff;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #1e293b;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .title {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin: 0;
    }
    .subtitle {
      font-size: 11px;
      color: #475569;
      margin-top: 3px;
    }
    .legend {
      display: flex;
      gap: 12px;
      align-items: center;
      font-size: 11px;
    }
    .leg-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 600;
    }
    .export-root {
      width: 2400px;
      max-width: none;
      background: #fff;
    }
    table.matrix {
      width: 2400px;
      min-width: 2400px;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 9px;
    }
    table.matrix th, table.matrix td {
      border: 1px solid #cbd5e1;
      padding: 4px 2px;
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
    th.th-col-emp {
      width: 170px !important;
      min-width: 170px !important;
      text-align: left !important;
      padding-left: 8px !important;
      font-size: 10px;
    }
    th.th-col-tot {
      width: 70px !important;
      min-width: 70px !important;
      font-size: 9px;
    }
    th.th-sun { background: #eff6ff !important; color: #1d4ed8 !important; }
    th.th-sat { background: #f8fafc !important; }
    th.th-fer { background: #e0f2fe !important; color: #0369a1 !important; }
    .d-num { font-size: 11px; font-weight: 800; line-height: 1.1; }
    .d-wk { font-size: 8px; text-transform: uppercase; color: #64748b; }
    .d-fer { font-size: 7px; font-weight: 800; color: #0284c7; margin-top: 1px; }
    .col-emp {
      text-align: left !important;
      padding: 5px 6px !important;
      background: #ffffff;
    }
    .emp-row { display: flex; align-items: center; gap: 6px; }
    .dot { width: 6px; height: 22px; border-radius: 3px; flex-shrink: 0; }
    .emp-name { font-size: 10.5px; font-weight: 700; color: #0f172a; }
    .emp-meta { font-size: 8.5px; color: #64748b; }
    .reg {
      font-size: 7.5px;
      padding: 1px 4px;
      border-radius: 4px;
      font-weight: 700;
      vertical-align: middle;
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
      letter-spacing: 0.02em;
      white-space: nowrap;
    }
    .cell-pj { background: #faf5ff !important; }
    .badge-pj {
      font-size: 7.5px;
      font-weight: 700;
      color: #7e22ce;
      white-space: nowrap;
    }
    .cell-work { background: #ffffff; }
    .cell-pj-shift { background: #faf5ff !important; }
    .t-shift {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0;
      white-space: nowrap;
    }
    .t-in {
      font-size: 8.5px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.15;
      white-space: nowrap;
    }
    .t-out {
      font-size: 8px;
      font-weight: 500;
      color: #475569;
      line-height: 1.15;
      white-space: nowrap;
    }
    .col-tot { background: #f8fafc; }
    .tot-off { font-size: 8.5px; font-weight: 700; color: #b91c1c; white-space: nowrap; }
    .tot-hr { font-size: 8.5px; font-weight: 700; color: #0f172a; margin-top: 2px; white-space: nowrap; }
    .mgr-row th, .mgr-row td { background: #f8fafc !important; }
    .cell-mgr-off {
      font-size: 7px;
      font-weight: 600;
      color: #991b1b;
      line-height: 1.15;
      padding: 2px 1px !important;
    }
    .mgr-n {
      display: block;
      font-size: 10px;
      font-weight: 800;
      color: #b91c1c;
    }
    .mgr-names {
      display: block;
      font-size: 6.5px;
      line-height: 1.15;
      max-height: 26px;
      overflow: hidden;
      word-break: keep-all;
      overflow-wrap: break-word;
    }
    .cell-mgr-cnt { font-size: 9.5px; font-weight: 800; color: #1e293b; white-space: nowrap; }
    .muted { color: #94a3b8; }
    .section-title {
      font-size: 12px;
      font-weight: 800;
      color: #1e293b;
      margin: 14px 0 8px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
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
      font-size: 10px;
      margin-bottom: 4px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 3px;
    }
    .emp-card-head span { color: #475569; font-size: 9px; }
    .emp-card-offs { font-size: 9px; color: #334155; line-height: 1.35; }
    .no-print {
      margin-bottom: 12px;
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
    }
    .btn-download { background: #0f172a; color: #fff; }
    .btn-print { background: #2563eb; color: #fff; }
    .hint { font-size: 11px; color: #64748b; }
    @media print {
      .no-print { display: none !important; }
      body { padding: 0; }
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
        <td class="col-emp"><strong>Folgas no dia (Gestor)</strong></td>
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

  <div class="section-title">Datas de Folga por Funcionário (${monthName} ${year})</div>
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
    // Fallback: HTML da mesma tela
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
  const RENDER_WIDTH = 2400;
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
    iframe.onload = () => setTimeout(done, 150);
    setTimeout(done, 600);
  });

  const root =
    (doc.getElementById('export-root') as HTMLElement | null) ?? doc.body;
  const toolbar = doc.querySelector('.no-print') as HTMLElement | null;
  if (toolbar) toolbar.style.display = 'none';

  const fullHeight = Math.max(root.scrollHeight, root.offsetHeight, 1000);
  iframe.style.height = `${fullHeight + 48}px`;
  await new Promise((r) => setTimeout(r, 100));

  const canvas = await html2canvas(root, {
    scale: 1.5,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    width: RENDER_WIDTH,
    windowWidth: RENDER_WIDTH,
    windowHeight: fullHeight + 48,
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
