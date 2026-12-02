import { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { evaluarProyecto } from './engine/financeEngine.js';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

const STEP_NAMES = [
  'Configuración general',
  'Activos y depreciación',
  'Inversión neta',
  'Flujos de efectivo',
  'Indicadores y fórmulas',
  'Comparativo y dictamen'
];

const demoConfig = () => ({
  tipoEstudio: 'reemplazo',
  modoFlujos: 'detallado',
  n: 7,
  isr: 0.30,
  k: 0.18,
  tasaSocios: 0.28,
  capitalTrabajo: 0,
  ahorroPerdidaOperativa: true,
  activoNuevo: {
    costo: 11800000,
    instalacion: 400000,
    desecho: 1200000,
    desechoMercado: 1200000,
    vidaUtil: 7
  },
  activoActual: {
    costo: 7600000,
    instalacion: 0,
    desecho: 0,
    desechoMercado: 0,
    vidaUtil: 10,
    anosUso: 5,
    precioVenta: 4000000
  },
  flujosInput: [
    { unidades: 6750000, ventas: 6750000, precioUnitario: 1, costoVarPct: 0.40, costoFijo: 800000, ingresosIncrementales: 6750000, ahorrosOperativos: 0 },
    { unidades: 6975000, ventas: 6975000, precioUnitario: 1, costoVarPct: 0.40, costoFijo: 840000, ingresosIncrementales: 6975000, ahorrosOperativos: 0 },
    { unidades: 7200000, ventas: 7200000, precioUnitario: 1, costoVarPct: 0.40, costoFijo: 880000, ingresosIncrementales: 7200000, ahorrosOperativos: 0 },
    { unidades: 8250000, ventas: 8250000, precioUnitario: 1, costoVarPct: 0.40, costoFijo: 920000, ingresosIncrementales: 8250000, ahorrosOperativos: 0 },
    { unidades: 8500000, ventas: 8500000, precioUnitario: 1, costoVarPct: 0.40, costoFijo: 960000, ingresosIncrementales: 8500000, ahorrosOperativos: 0 },
    { unidades: 8750000, ventas: 8750000, precioUnitario: 1, costoVarPct: 0.40, costoFijo: 1000000, ingresosIncrementales: 8750000, ahorrosOperativos: 0 },
    { unidades: 9000000, ventas: 9000000, precioUnitario: 1, costoVarPct: 0.40, costoFijo: 1040000, ingresosIncrementales: 9000000, ahorrosOperativos: 0 }
  ]
});

const money = (value, decimals = 2) =>
  Number.isFinite(value)
    ? new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      }).format(value)
    : '—';

const percent = (value, decimals = 2) =>
  Number.isFinite(value) ? `${(value * 100).toFixed(decimals)} %` : '—';

function cloneDemo() {
  return JSON.parse(JSON.stringify(demoConfig()));
}

function NumberField({ label, value, onChange, suffix, min, max, integer = false, allowNegative = false }) {
  const [error, setError] = useState('');

  const validateText = (text) => {
    const cleaned = text.trim();
    if (!cleaned) return 'Obligatorio';
    const pattern = allowNegative ? /^-?(?:\d+|\d*\.\d*)$/ : /^(?:\d+|\d*\.\d*)$/;
    if (!pattern.test(cleaned)) return 'Solo se aceptan números';
    const number = Number(cleaned);
    if (integer && !Number.isInteger(number)) return 'Debe ser un número entero';
    if (min !== undefined && number < min) return `Debe ser mayor o igual a ${min}`;
    if (max !== undefined && number > max) return `Debe ser menor o igual a ${max}`;
    return '';
  };

  const handleChange = (event) => {
    const text = event.target.value;
    const invalid = [...text].find((character) => !/[0-9.,]/.test(character) && !allowNegative);
    if (invalid) {
      setError(`${label}: se detectó el carácter «${invalid}». Solo se aceptan números`);
      return;
    }
    const normalized = text.replace(/,/g, '');
    const nextError = validateText(normalized);
    setError(nextError);
    if (!nextError) onChange(normalized === '' ? '' : Number(normalized));
  };

  return (
    <label className="field">
      <span>{label}</span>
      <div className={`input-shell ${error ? 'input-error' : ''}`}>
        <input
          value={value === '' ? '' : value}
          onChange={handleChange}
          onPaste={(event) => {
            event.preventDefault();
            handleChange({ target: { value: event.clipboardData.getData('text') } });
          }}
          inputMode="decimal"
          aria-invalid={Boolean(error)}
        />
        {suffix && <b>{suffix}</b>}
      </div>
      {error && <small className="field-error">▲ {label}: {error}</small>}
    </label>
  );
}

function Formula({ children }) {
  const html = katex.renderToString(children, { throwOnError: false, displayMode: false });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function App() {
  const [activeStep, setActiveStep] = useState(0);
  const [completed, setCompleted] = useState([]);
  const [config, setConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('presupuesto-capital-config');
      return saved ? JSON.parse(saved) : cloneDemo();
    } catch {
      return cloneDemo();
    }
  });
  const [alternatives, setAlternatives] = useState(() => [
    { id: 1, name: 'Alternativa 1', config: cloneDemo() },
    { id: 2, name: 'Alternativa 2', config: { ...cloneDemo(), n: 5 } }
  ]);
  const [decimalMode, setDecimalMode] = useState(2);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [status, setStatus] = useState('Cambios guardados');
  const [saveTick, setSaveTick] = useState(0);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const timeout = setTimeout(() => {
      localStorage.setItem('presupuesto-capital-config', JSON.stringify(config));
      setStatus('Guardado automático');
      setSaveTick((value) => value + 1);
    }, 250);
    return () => clearTimeout(timeout);
  }, [config]);

  const synchronizedAlternatives = useMemo(
    () => alternatives.map((item, index) =>
      index === 0 ? { ...item, config } : item
    ),
    [alternatives, config]
  );

  const resizeFlows = (n) => {
    setConfig((previous) => {
      const nextFlows = Array.from({ length: n }, (_, index) => {
        if (previous.flujosInput[index]) return previous.flujosInput[index];
        const previousIndex = previous.flujosInput.length - 1;
        const base = previous.flujosInput[Math.max(0, previousIndex)] || demoConfig().flujosInput[0];
        return {
          ...base,
          ventas: 0,
          unidades: 0,
          ingresosIncrementales: 0,
          ahorrosOperativos: 0,
          costoFijo: 0
        };
      });
      return { ...previous, n, flujosInput: nextFlows };
    });
  };

  const updateConfig = (updates) => setConfig((previous) => ({ ...previous, ...updates }));

  const updateNested = (group, updates) =>
    setConfig((previous) => ({
      ...previous,
      [group]: { ...previous[group], ...updates }
    }));

  const updateFlow = (index, updates) => {
    setConfig((previous) => {
      const next = [...previous.flujosInput];
      next[index] = { ...next[index], ...updates };
      if (previous.modoFlujos === 'detallado') {
        next[index].ventas =
          Number(next[index].unidades || 0) * Number(next[index].precioUnitario || 0);
      }
      return { ...previous, flujosInput: next };
    });
  };

  const result = useMemo(() => evaluarProyecto(config), [config]);
  const indicators = result.indicadores;

  const missingFields = useMemo(() => {
    let missing = 0;
    if (!config.n) missing += 1;
    if (!config.isr && config.isr !== 0) missing += 1;
    if (!config.k) missing += 1;
    if (!config.tasaSocios && config.tasaSocios !== 0) missing += 1;
    if (config.activoNuevo.costo === '' || config.activoNuevo.vidaUtil === '') missing += 1;
    return missing;
  }, [config]);

  const hasValidationError = missingFields > 0
    || config.n < 1 || config.n > 30
    || config.k <= 0 || config.k > 1
    || config.isr < 0 || config.isr > 1
    || config.tasaSocios < 0 || config.tasaSocios > 1;

  const kpis = hasValidationError ? {
    vpn: '—',
    tir: '—',
    ir: '—',
    priTexto: '—'
  } : indicators;

  const chartData = useMemo(() => {
    const rates = Array.from({ length: 21 }, (_, index) => index * 0.05 - 0.10);
    const values = rates.map((rate) => {
      const discounted = result.tablaAnual.reduce(
        (sum, row) => sum + row.fneDescontar / Math.pow(1 + rate, row.año),
        0
      );
      return discounted - result.inversionNeta.I0;
    });
    return {
      labels: rates.map((rate) => `${(rate * 100).toFixed(0)}%`),
      datasets: [{
        label: 'VPN',
        data: values,
        borderColor: '#4A5D3A',
        backgroundColor: 'rgba(169,184,143,0.25)',
        pointRadius: rates.map((rate) => Math.abs(rate - config.k) < 0.025 ? 6 : 2),
        pointBackgroundColor: rates.map((rate) =>
          Math.abs(rate - config.k) < 0.025 ? '#B08A3E' : '#4A5D3A'
        ),
        tension: 0.25,
        fill: true
      }]
    };
  }, [config.k, result]);

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (context) => `VPN: ${money(context.parsed.y)}`
        }
      }
    },
    scales: {
      y: { grid: { color: '#E9EDDF' }, ticks: { callback: (value) => money(value, 0) } },
      x: { grid: { display: false } }
    }
  };

  const loadDemo = () => {
    setConfig(cloneDemo());
    setAlternatives([
      { id: 1, name: 'Alternativa 1', config: cloneDemo() },
      { id: 2, name: 'Alternativa 2', config: { ...cloneDemo(), n: 5 } }
    ]);
    setActiveStep(0);
    setStatus('Caso demostrativo cargado');
  };

  const saveProject = () => {
    localStorage.setItem('presupuesto-capital-config', JSON.stringify(config));
    setStatus('Proyecto guardado');
  };

  const exportJson = () => {
    const payload = { config, alternatives: synchronizedAlternatives, indicators };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'presupuesto-capital.json';
    link.click();
    URL.revokeObjectURL(url);
    setStatus('JSON descargado');
  };

  const importJson = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(String(reader.result));
        const nextConfig = payload.config || payload;
        if (!nextConfig.activoNuevo || !nextConfig.activoActual || !nextConfig.flujosInput) return;
        setConfig(nextConfig);
        if (Array.isArray(payload.alternatives)) setAlternatives(payload.alternatives);
        setStatus('Proyecto JSON importado');
      } catch {
        setStatus('El JSON no tiene el formato esperado');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const exportExcel = () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
      ['Configuración', 'Valor'],
      ['Tipo', config.tipoEstudio],
      ['Horizonte', config.n],
      ['ISR', config.isr],
      ['Costo de capital', config.k],
      ['Tasa socios', config.tasaSocios]
    ]), 'Configuración');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(
      result.tablaAnual.map((row) => ({
        Año: row.año,
        Ventas: row.ventas,
        'Costo variable': row.costoVariable,
        'Costo fijo': row.costoFijo,
        'Utilidad bruta': row.utilidadBruta,
        'Delta depreciación': row.deltaDepreciacion,
        'Base gravable': row.uai,
        ISR: row.isr,
        'Utilidad neta': row.utilidadNeta,
        'FNE a descontar': row.fneDescontar,
        'VP': row.vp
      }))
    ), 'Flujos');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
      { Indicador: 'VPN', Valor: indicators.vpn },
      { Indicador: 'TIR', Valor: indicators.tir },
      { Indicador: 'IR', Valor: indicators.ir },
      { Indicador: 'PRI', Valor: indicators.priTexto },
      { Indicador: 'Dictamen', Valor: indicators.dictamen }
    ]), 'Indicadores');
    XLSX.writeFile(workbook, 'presupuesto-capital.xlsx');
    setStatus('Excel descargado');
  };

  const exportPdf = () => {
    const pdf = new jsPDF();
    pdf.setFillColor(46, 59, 42);
    pdf.rect(0, 0, 210, 24, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(16);
    pdf.text('Reporte ejecutivo - Presupuesto de Capital', 14, 16);
    pdf.setTextColor(34, 42, 31);
    pdf.setFontSize(11);
    pdf.text(`VPN: ${money(indicators.vpn)}  |  TIR: ${percent(indicators.tir)}  |  IR: ${indicators.ir?.toFixed(4) || '—'}`, 14, 34);
    pdf.text(`PRI: ${indicators.priTexto}`, 14, 42);
    pdf.text(indicators.dictamen, 14, 50);
    autoTable(pdf, {
      startY: 58,
      head: [['Año', 'Utilidad bruta', 'ΔD', 'Base gravable', 'ISR', 'FNE', 'VP']],
      body: result.tablaAnual.map((row) => [
        row.año,
        row.utilidadBruta.toFixed(2),
        row.deltaDepreciacion.toFixed(2),
        row.uai.toFixed(2),
        row.isr.toFixed(2),
        row.fneDescontar.toFixed(2),
        row.vp.toFixed(2)
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [74, 93, 58] }
    });
    pdf.save('presupuesto-capital.pdf');
    setStatus('PDF descargado');
  };

  const exportMenu = () => (
    <div className="export-menu">
      <button onClick={exportJson}>Descargar JSON</button>
      <button onClick={exportExcel}>Descargar Excel</button>
      <button onClick={exportPdf}>Descargar PDF</button>
    </div>
  );

  const setStepComplete = () => {
    setCompleted((previous) => [...new Set([...previous, activeStep])]);
    if (activeStep < 5) setActiveStep(activeStep + 1);
  };

  const alternativeResults = synchronizedAlternatives.map((item) => ({
    ...item,
    result: evaluarProyecto(item.config)
  }));

  const recommended = alternativeResults
    .filter((item) => item.result.indicadores.cumpleCriterios)
    .sort((a, b) => b.result.indicadores.vpn - a.result.indicadores.vpn)[0];

  const renderStep = () => {
    if (activeStep === 0) {
      return (
        <div className="step-grid">
          <section className="card wide">
            <h2>Tipo de estudio</h2>
            <div className="segmented">
              <button className={config.tipoEstudio === 'nuevo' ? 'active' : ''} onClick={() => updateConfig({ tipoEstudio: 'nuevo' })}>Proyecto nuevo</button>
              <button className={config.tipoEstudio === 'reemplazo' ? 'active' : ''} onClick={() => updateConfig({ tipoEstudio: 'reemplazo' })}>Reemplazo de activo</button>
            </div>
          </section>

          <section className="card wide">
            <h2>Horizonte del proyecto</h2>
            <div className="horizon-row">
              <button className="icon-button" onClick={() => resizeFlows(Math.max(1, config.n - 1))}>−</button>
              <NumberField label="Años" value={config.n} onChange={(value) => resizeFlows(Math.max(1, Math.min(30, Number(value || 1))))} min={1} max={30} integer />
              <button className="icon-button" onClick={() => resizeFlows(Math.min(30, config.n + 1))}>+</button>
            </div>
            <input className="range" type="range" min="1" max="30" value={config.n} onChange={(event) => resizeFlows(Number(event.target.value))} />
            <div className="chips">
              {[3, 5, 7, 10, 15].map((value) => (
                <button key={value} className={config.n === value ? 'active' : ''} onClick={() => resizeFlows(value)}>{value} años</button>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>Parámetros fiscales</h2>
            <div className="field-grid">
              <NumberField label="ISR" value={Math.round(config.isr * 100)} onChange={(value) => updateConfig({ isr: Number(value || 0) / 100 })} suffix="%" min={0} max={100} />
              <NumberField label="Costo de capital k" value={Math.round(config.k * 100)} onChange={(value) => updateConfig({ k: Number(value || 0) / 100 })} suffix="%" min={0.0001} max={100} />
              <NumberField label="Tasa mínima de socios" value={Math.round(config.tasaSocios * 100)} onChange={(value) => updateConfig({ tasaSocios: Number(value || 0) / 100 })} suffix="%" min={0} max={100} />
            </div>
          </section>

          <section className="card">
            <h2>Pérdida operativa</h2>
            <label className="switch-row">
              <input type="checkbox" checked={config.ahorroPerdidaOperativa} onChange={(event) => updateConfig({ ahorroPerdidaOperativa: event.target.checked })} />
              <span>{config.ahorroPerdidaOperativa ? '✓' : '○'} Aplicar ahorro fiscal</span>
            </label>
            <p className="help">Si la base gravable es negativa, reconoce el ahorro fiscal generado por la pérdida operativa.</p>
          </section>
        </div>
      );
    }

    if (activeStep === 1) {
      const totalNuevo = config.activoNuevo.costo + config.activoNuevo.instalacion;
      const depNuevo = config.activoNuevo.vidaUtil > 0
        ? (totalNuevo - config.activoNuevo.desecho) / config.activoNuevo.vidaUtil
        : 0;
      const totalActual = config.activoActual.costo + config.activoActual.instalacion;
      const depActual = config.activoActual.vidaUtil > 0
        ? (totalActual - config.activoActual.desecho) / config.activoActual.vidaUtil
        : 0;
      const accumulated = depActual * Math.min(config.activoActual.anosUso, config.activoActual.vidaUtil);
      const warning = config.activoActual.anosUso > config.activoActual.vidaUtil;

      return (
        <div className="asset-grid">
          <section className="card">
            <div className="card-heading"><h2>Equipo nuevo</h2><span className="tag">Activo a adquirir</span></div>
            <div className="field-grid">
              <NumberField label="Costo de compra" value={config.activoNuevo.costo} onChange={(value) => updateNested('activoNuevo', { costo: value })} min={0} />
              <NumberField label="Instalación" value={config.activoNuevo.instalacion} onChange={(value) => updateNested('activoNuevo', { instalacion: value })} min={0} />
              <NumberField label="Valor de desecho" value={config.activoNuevo.desecho} onChange={(value) => updateNested('activoNuevo', { desecho: value })} min={0} />
              <NumberField label="Vida útil" value={config.activoNuevo.vidaUtil} onChange={(value) => updateNested('activoNuevo', { vidaUtil: value })} min={1} max={100} integer />
            </div>
            <div className="metric-lines">
              <div><span>Adquisición total</span><b>{money(totalNuevo)}</b></div>
              <div><span>Depreciación anual</span><b>{money(depNuevo)}</b></div>
              <div><span>Valor depreciable</span><b>{money(totalNuevo - config.activoNuevo.desecho)}</b></div>
            </div>
          </section>

          {config.tipoEstudio === 'reemplazo' && (
            <section className="card">
              <div className="card-heading"><h2>Equipo actual</h2><span className="tag neutral">Activo existente</span></div>
              <div className="field-grid">
                <NumberField label="Costo original" value={config.activoActual.costo} onChange={(value) => updateNested('activoActual', { costo: value })} min={0} />
                <NumberField label="Vida útil" value={config.activoActual.vidaUtil} onChange={(value) => updateNested('activoActual', { vidaUtil: value })} min={1} max={100} integer />
                <NumberField label="Años de uso" value={config.activoActual.anosUso} onChange={(value) => updateNested('activoActual', { anosUso: value })} min={0} integer />
                <NumberField label="Precio de venta" value={config.activoActual.precioVenta} onChange={(value) => updateNested('activoActual', { precioVenta: value })} min={0} />
              </div>
              {warning && <div className="warning">▲ Advertencia: los años de uso superan la vida útil.</div>}
              <div className="metric-lines">
                <div><span>Depreciación anual</span><b>{money(depActual)}</b></div>
                <div><span>Acumulada limitada</span><b>{money(accumulated)}</b></div>
                <div><span>Valor en libros</span><b>{money(totalActual - accumulated)}</b></div>
              </div>
            </section>
          )}
        </div>
      );
    }

    if (activeStep === 2) {
      const inv = result.inversionNeta;
      return (
        <div className="investment-layout">
          <section className="card investment-breakdown">
            <h2>Desglose de inversión neta</h2>
            <div className="line-item"><span>Equipo nuevo: costo</span><b>{money(config.activoNuevo.costo)}</b></div>
            <div className="line-item"><span>Gastos de instalación</span><b>{money(config.activoNuevo.instalacion)}</b></div>
            {config.tipoEstudio === 'reemplazo' && (
              <>
                <div className="line-item"><span>Capital de trabajo</span><b>{money(config.capitalTrabajo)}</b></div>
                <div className="line-item"><span>Menos: precio de venta usado</span><b>− {money(config.activoActual.precioVenta)}</b></div>
                <div className="line-item"><span>Utilidad / (pérdida) en venta</span><b>{money(inv.utilidadVenta)}</b></div>
                <div className="line-item"><span>ISR fiscal por venta</span><b>{money(inv.efectoFiscal)}</b></div>
              </>
            )}
            {config.tipoEstudio === 'nuevo' && (
              <div className="line-item editable">
                <span>Capital de trabajo opcional</span>
                <NumberField label="Capital de trabajo" value={config.capitalTrabajo} onChange={(value) => updateConfig({ capitalTrabajo: value })} min={0} />
              </div>
            )}
            <div className="investment-total"><span>Inversión neta I₀</span><b>{money(inv.I0)}</b></div>
          </section>
          {config.tipoEstudio === 'reemplazo' && (
            <aside className="card fiscal-banner">
              <span className="banner-icon">%</span>
              <h3>Efecto fiscal de la venta</h3>
              <p>
                {inv.utilidadVenta >= 0
                  ? 'Existe una utilidad fiscal: el impuesto se suma a la inversión inicial.'
                  : 'Existe una pérdida fiscal: el ahorro se resta de la inversión inicial.'}
              </p>
              <b>{money(inv.efectoFiscal)}</b>
            </aside>
          )}
        </div>
      );
    }

    if (activeStep === 3) {
      const format = (value) => value === undefined || value === null
        ? '—'
        : decimalMode === 0
          ? new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(value)
          : money(value);

      return (
        <div className="flows-layout">
          <section className="card flows-toolbar">
            <div className="segmented">
              <button className={config.modoFlujos === 'detallado' ? 'active' : ''} onClick={() => updateConfig({ modoFlujos: 'detallado' })}>Detallado</button>
              <button className={config.modoFlujos === 'directo' ? 'active' : ''} onClick={() => updateConfig({ modoFlujos: 'directo' })}>Directo / Ahorros</button>
            </div>
            <div className="toolbar-actions">
              <label>Decimales
                <select value={decimalMode} onChange={(event) => setDecimalMode(Number(event.target.value))}>
                  <option value={0}>0</option>
                  <option value={2}>2</option>
                </select>
              </label>
              {config.modoFlujos === 'detallado' && (
                <button onClick={() => setConfig((previous) => ({
                  ...previous,
                  flujosInput: previous.flujosInput.map((row, index) => ({
                    ...row,
                    costoFijo: Number(row.costoFijo || 0) * (index === 0 ? 1 : 1.05)
                  }))
                }))}>Incrementar costos 5%</button>
              )}
            </div>
          </section>

          <section className="card table-card">
            <div className="table-scroll">
              <table className="flows-table">
                <thead>
                  <tr>
                    <th>Concepto</th>
                    {result.tablaAnual.map((row) => <th key={row.año}>Año {row.año}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {config.modoFlujos === 'detallado' ? (
                    <>
                      <tr>
                        <td>Unidades / Ventas</td>
                        {config.flujosInput.map((row, index) => (
                          <td key={index}>
                            <input className="cell-input" value={row.unidades ?? 0} onChange={(event) => updateFlow(index, { unidades: Number(event.target.value) })} />
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>Precio unitario</td>
                        {config.flujosInput.map((row, index) => (
                          <td key={index}>
                            <input className="cell-input" value={row.precioUnitario ?? 1} onChange={(event) => updateFlow(index, { precioUnitario: Number(event.target.value) })} />
                          </td>
                        ))}
                      </tr>
                      <tr className="calculated"><td>Ventas</td>{result.tablaAnual.map((row) => <td key={row.año}>{format(row.ventas)}</td>)}</tr>
                      <tr>
                        <td>% costo variable</td>
                        {config.flujosInput.map((row, index) => (
                          <td key={index}>
                            <input className="cell-input" value={Math.round((row.costoVarPct || 0) * 100)} onChange={(event) => updateFlow(index, { costoVarPct: Number(event.target.value) / 100 })} />
                          </td>
                        ))}
                      </tr>
                    </>
                  ) : (
                    <>
                      <tr>
                        <td>Ingresos incrementales</td>
                        {config.flujosInput.map((row, index) => (
                          <td key={index}><input className="cell-input" value={row.ingresosIncrementales || 0} onChange={(event) => updateFlow(index, { ingresosIncrementales: Number(event.target.value) })} /></td>
                        ))}
                      </tr>
                      <tr>
                        <td>Ahorros operativos</td>
                        {config.flujosInput.map((row, index) => (
                          <td key={index}><input className="cell-input" value={row.ahorrosOperativos || 0} onChange={(event) => updateFlow(index, { ahorrosOperativos: Number(event.target.value) })} /></td>
                        ))}
                      </tr>
                    </>
                  )}
                  <tr>
                    <td>Costo fijo</td>
                    {config.flujosInput.map((row, index) => (
                      <td key={index}><input className="cell-input" value={row.costoFijo || 0} onChange={(event) => updateFlow(index, { costoFijo: Number(event.target.value) })} /></td>
                    ))}
                  </tr>
                  <tr className="calculated"><td>Utilidad bruta</td>{result.tablaAnual.map((row) => <td key={row.año}>{format(row.utilidadBruta)}</td>)}</tr>
                  <tr className="calculated"><td>− Δ Depreciación</td>{result.tablaAnual.map((row) => <td key={row.año}>{format(row.deltaDepreciacion)}</td>)}</tr>
                  <tr className="calculated"><td>Base gravable</td>{result.tablaAnual.map((row) => <td key={row.año}>{format(row.uai)}</td>)}</tr>
                  <tr className="calculated"><td>− ISR</td>{result.tablaAnual.map((row) => <td key={row.año}>{format(row.isr)}</td>)}</tr>
                  <tr className="calculated"><td>Utilidad neta</td>{result.tablaAnual.map((row) => <td key={row.año}>{format(row.utilidadNeta)}</td>)}</tr>
                  <tr className="calculated"><td>+ Δ Depreciación</td>{result.tablaAnual.map((row) => <td key={row.año}>{format(row.deltaDepreciacion)}</td>)}</tr>
                  <tr className="terminal-row">
                    <td>Valor de desecho + recuperación KT</td>
                    {result.tablaAnual.map((row) => <td key={row.año}>{row.año === config.n ? format(row.desecho + row.recuperacionCapitalTrabajo) : '—'}</td>)}
                  </tr>
                  <tr className="fne-row"><td>FNE a descontar</td>{result.tablaAnual.map((row) => <td key={row.año}><b>{format(row.fneDescontar)}</b></td>)}</tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      );
    }

    if (activeStep === 4) {
      const inv = result.inversionNeta;
      const vpnFormula = String.raw`VPN = \sum_{t=1}^{n}\frac{FNE_t}{(1+k)^t}-I_0`;
      const substitution = `VPN = ${money(inv.I0)} I₀; valor actual = ${money(result.tablaAnual.reduce((sum, row) => sum + row.vp, 0))}`;

      return (
        <div className="indicators-layout">
          <section className="kpi-grid">
            {[
              { label: 'VPN', value: kpis.vpn === '—' ? '—' : money(kpis.vpn), icon: '✓', tone: kpis.vpn > 0 ? 'good' : 'warn' },
              { label: 'TIR', value: kpis.tir === '—' ? '—' : percent(kpis.tir), icon: '%', tone: indicators.tirDetalle?.ok ? 'good' : 'warn' },
              { label: 'IR', value: kpis.ir === '—' ? '—' : Number(kpis.ir).toFixed(4), icon: '↗', tone: kpis.ir > 1 ? 'good' : 'warn' },
              { label: 'PRI', value: kpis.priTexto, icon: '◷', tone: kpis.priTexto !== 'No se recupera dentro del horizonte' ? 'good' : 'warn' }
            ].map((kpi) => (
              <article className={`kpi ${kpi.tone}`} key={kpi.label}>
                <div className="kpi-icon">{kpi.icon}</div>
                <span>{kpi.label}</span>
                <b>{kpi.value}</b>
                {kpi.label === 'VPN' && <button onClick={() => setFormulaOpen(true)}>Ver fórmula y procedimiento</button>}
                {kpi.label === 'TIR' && <button onClick={() => setFormulaOpen(true)}>Ver fórmula y procedimiento</button>}
              </article>
            ))}
          </section>

          {hasValidationError && (
            <div className="validation-summary">
              ▲ Faltan o tienen errores {missingFields} campo(s). Los KPIs se muestran como «—».
            </div>
          )}

          <section className="card chart-card">
            <div className="card-heading">
              <div><h2>Perfil del VPN</h2><p>Curva de sensibilidad frente a la tasa de descuento</p></div>
              {indicators.tirDetalle?.advertencia && <span className="warning-inline">▲ {indicators.tirDetalle.advertencia}</span>}
            </div>
            <div className="chart-wrap"><Line data={chartData} options={chartOptions} /></div>
          </section>

          {formulaOpen && (
            <div className="formula-overlay" role="dialog" aria-modal="true">
              <aside className="formula-panel">
                <button className="close-button" onClick={() => setFormulaOpen(false)}>×</button>
                <h2>Fórmula y procedimiento</h2>
                <h3>VPN</h3>
                <div className="formula"><Formula>{vpnFormula}</Formula></div>
                <p>{substitution}</p>
                <h3>TIR</h3>
                <div className="formula"><Formula>{String.raw`\sum_{t=1}^{n}\frac{FNE_t}{(1+r)^t}-I_0=0`}</Formula></div>
                <p>{indicators.tirDetail?.ok ? '' : ''}TIR calculada: <b>{percent(indicators.tir)}</b>. Método: <b>{indicators.tirDetalle?.metodo || 'No converge'}</b>.</p>
                <h3>IR</h3>
                <div className="formula"><Formula>{String.raw`IR=\frac{\sum VP(FNE_t)}{I_0}`}</Formula></div>
                <p>IR = <b>{Number(indicators.ir || 0).toFixed(4)}</b></p>
                <h3>PRI</h3>
                <p>Se acumula directamente el FNE y se calcula la fracción comercial de 360 días.</p>
                <p><b>{indicators.priTexto}</b></p>
              </aside>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="comparison-layout">
        <section className="card">
          <div className="card-heading">
            <div><h2>Alternativas</h2><p>Agrega escenarios para comparar el presupuesto de capital.</p></div>
            <button className="primary" onClick={() => setAlternatives((previous) => [
              ...previous,
              { id: Date.now(), name: `Alternativa ${previous.length + 1}`, config: cloneDemo() }
            ])}>+ Agregar alternativa</button>
          </div>
          <div className="table-scroll">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th>Alternativa</th>
                  <th>VPN</th>
                  <th>TIR</th>
                  <th>IR</th>
                  <th>PRI</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {alternativeResults.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <input className="name-input" value={item.name} onChange={(event) => setAlternatives((previous) =>
                        previous.map((alternative) => alternative.id === item.id
                          ? { ...alternative, name: event.target.value }
                          : alternative
                        )
                      )} />
                    </td>
                    <td>{money(item.result.indicadores.vpn)}</td>
                    <td>{percent(item.result.indicadores.tir)}</td>
                    <td>{item.result.indicadores.ir.toFixed(4)}</td>
                    <td>{item.result.indicadores.priTexto}</td>
                    <td>
                      <span className={item.result.indicadores.cumpleCriterios ? 'status accept' : 'status reject'}>
                        {item.result.indicadores.cumpleCriterios ? '✓ Aceptar' : '▲ Revisar'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`dictamen-card ${recommended ? 'recommend' : ''}`}>
          <span className="dictamen-icon">{recommended ? '✓' : '▲'}</span>
          <div>
            <h2>Dictamen ejecutivo</h2>
            {recommended
              ? <p>Se recomienda <b>{recommended.name}</b>: presenta el mayor VPN entre las alternativas que cumplen los cuatro criterios financieros.</p>
              : <p>Ninguna alternativa cumple simultáneamente VPN &gt; 0, IR &gt; 1, TIR &gt; k y TIR ≥ tasa mínima de socios.</p>}
          </div>
        </section>
      </div>
    );
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">P</div>
          <div><strong>Presupuesto</strong><span>de Capital</span></div>
        </div>
        <nav>
          {STEP_NAMES.map((name, index) => (
            <button
              key={name}
              className={`${activeStep === index ? 'active' : ''} ${completed.includes(index) ? 'completed' : ''}`}
              onClick={() => setActiveStep(index)}
            >
              <span className="step-number">{completed.includes(index) ? '✓' : index + 1}</span>
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="safe-entry">
          <span>🛡</span>
          <div><b>Entrada segura</b><small>Validación V-01 a V-08</small></div>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div>
            <span className="eyebrow">Estudio financiero</span>
            <h1>{config.tipoEstudio === 'nuevo' ? 'Proyecto nuevo' : 'Reemplazo de activo'} · Maquinaria</h1>
          </div>
          <div className="top-actions">
            <button onClick={loadDemo}>Cargar caso demo (§8)</button>
            <button onClick={() => fileInputRef.current?.click()}>Importar JSON</button>
            <input ref={fileInputRef} type="file" accept=".json,application/json" hidden onChange={importJson} />
            <div className="export-wrap">
              <button>Exportar PDF / Excel ▾</button>
              {exportMenu()}
            </div>
            <button className="save-button" onClick={saveProject}>Guardar</button>
          </div>
        </header>

        <div className="content">
          <div className="content-heading">
            <div>
              <span>Paso {activeStep + 1} de 6</span>
              <h2>{STEP_NAMES[activeStep]}</h2>
            </div>
            <div className="save-status"><span className="save-dot"></span>{status}<small>#{saveTick}</small></div>
          </div>
          {renderStep()}
          <div className="step-footer">
            <button disabled={activeStep === 0} onClick={() => setActiveStep((value) => value - 1)}>Anterior</button>
            <button className="primary" onClick={setStepComplete}>
              {activeStep === 5 ? 'Completar dictamen' : 'Guardar y continuar'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
