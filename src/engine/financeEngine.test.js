import { describe, expect, it } from 'vitest';
import { calcularTIR, evaluarProyecto } from './financeEngine.js';

const casoDemo = {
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
    { ventas: 6750000, costoVarPct: 0.40, costoFijo: 800000 },
    { ventas: 6975000, costoVarPct: 0.40, costoFijo: 840000 },
    { ventas: 7200000, costoVarPct: 0.40, costoFijo: 880000 },
    { ventas: 8250000, costoVarPct: 0.40, costoFijo: 920000 },
    { ventas: 8500000, costoVarPct: 0.40, costoFijo: 960000 },
    { ventas: 8750000, costoVarPct: 0.40, costoFijo: 1000000 },
    { ventas: 9000000, costoVarPct: 0.40, costoFijo: 1040000 }
  ]
};

describe('motor financiero - caso demostrativo §8', () => {
  it('calcula I0, VPN, TIR, IR y PRI con precisión contractual', () => {
    const resultado = evaluarProyecto(casoDemo);
    expect(resultado.inversionNeta.I0).toBe(8260000);
    expect(resultado.indicadores.vpn).toBeCloseTo(3057671.70, 2);
    expect(resultado.indicadores.tir).toBeCloseTo(0.290428, 4);
    expect(resultado.indicadores.ir).toBeCloseTo(1.3702, 4);
    expect(resultado.indicadores.priAnos).toBeCloseTo(3.1649, 4);
    expect(resultado.indicadores.priTexto).toBe('3 años, 1 mes, 29 días');
    expect(resultado.indicadores.cumpleCriterios).toBe(true);
  });
});

describe('casos de borde', () => {
  it('calcula proyecto nuevo sin activo previo', () => {
    const resultado = evaluarProyecto({
      tipoEstudio: 'nuevo',
      modoFlujos: 'directo',
      n: 3,
      isr: 0.30,
      k: 0.10,
      tasaSocios: 0.12,
      activoNuevo: { costo: 1000000, instalacion: 100000, desecho: 100000, desechoMercado: 100000, vidaUtil: 3 },
      activoActual: {},
      capitalTrabajo: 0,
      ahorroPerdidaOperativa: true,
      flujosInput: [
        { ingresosIncrementales: 500000, ahorrosOperativos: 0, costoFijo: 100000 },
        { ingresosIncrementales: 550000, ahorrosOperativos: 0, costoFijo: 100000 },
        { ingresosIncrementales: 600000, ahorrosOperativos: 0, costoFijo: 100000 }
      ]
    });
    expect(resultado.inversionNeta.I0).toBe(1100000);
    expect(resultado.inversionNeta.vlActual).toBe(0);
  });

  it('soporta modo directo con ahorros operativos', () => {
    const resultado = evaluarProyecto({
      tipoEstudio: 'nuevo',
      modoFlujos: 'directo',
      n: 2,
      isr: 0.30,
      k: 0.10,
      tasaSocios: 0.10,
      activoNuevo: { costo: 500000, instalacion: 0, desecho: 0, desechoMercado: 0, vidaUtil: 5 },
      flujosInput: [
        { ingresosIncrementales: 0, ahorrosOperativos: 250000, costoFijo: 50000 },
        { ingresosIncrementales: 0, ahorrosOperativos: 300000, costoFijo: 50000 }
      ],
      ahorroPerdidaOperativa: true
    });
    expect(resultado.tablaAnual[0].utilidadBruta).toBe(200000);
  });

  it('incluye capital de trabajo en I0 y su recuperación en n', () => {
    const resultado = evaluarProyecto({
      tipoEstudio: 'nuevo',
      modoFlujos: 'directo',
      n: 2,
      isr: 0.30,
      k: 0.10,
      tasaSocios: 0.10,
      capitalTrabajo: 100000,
      activoNuevo: { costo: 500000, instalacion: 0, desecho: 0, desechoMercado: 0, vidaUtil: 5 },
      flujosInput: [
        { ingresosIncrementales: 300000, ahorrosOperativos: 0, costoFijo: 100000 },
        { ingresosIncrementales: 300000, ahorrosOperativos: 0, costoFijo: 100000 }
      ]
    });
    expect(resultado.inversionNeta.I0).toBe(600000);
    expect(resultado.tablaAnual[1].recuperacionCapitalTrabajo).toBe(100000);
  });

  it('informa una TIR no convergente sin lanzar excepción', () => {
    const resultado = calcularTIR([-100, -100], 1000);
    expect(resultado.ok).toBe(false);
    expect(resultado.msg).toBeDefined();
  });
});
