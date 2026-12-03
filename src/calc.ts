export type Op = '+' | '-' | '×' | '÷';

export type CalcState = {
  display: string;
  acc: number | null;
  op: Op | null;
  fresh: boolean;
};

export function initialCalc(): CalcState {
  return { display: '0', acc: null, op: null, fresh: true };
}

function formatResult(value: number): string {
  if (!Number.isFinite(value)) return 'Error';
  const rounded = Math.round(value * 1e10) / 1e10;
  return String(rounded);
}

function compute(acc: number, op: Op, current: number): number | null {
  if (op === '+') return acc + current;
  if (op === '-') return acc - current;
  if (op === '×') return acc * current;
  if (current === 0) return null;
  return acc / current;
}

export function pressCalc(state: CalcState, key: string): CalcState {
  if (key === 'C') return initialCalc();
  if (state.display === 'Error' && key !== 'C') {
    if (!'0123456789.+-×÷'.includes(key)) return state;
    return pressCalc(initialCalc(), key);
  }
  if (key === '⌫' || key === '←') {
    if (state.fresh) return state;
    const next = state.display.slice(0, -1);
    return { ...state, display: next === '' || next === '-' ? '0' : next };
  }
  if (/^\d$/.test(key)) {
    if (state.fresh) return { ...state, display: key, fresh: false };
    if (state.display.replace('-', '').replace('.', '').length >= 12) return state;
    return { ...state, display: state.display === '0' ? key : state.display + key };
  }
  if (key === '.') {
    if (state.fresh) return { ...state, display: '0.', fresh: false };
    if (state.display.includes('.')) return state;
    return { ...state, display: `${state.display}.` };
  }
  if (key === '+' || key === '-' || key === '×' || key === '÷') {
    const current = Number(state.display);
    if (state.acc !== null && state.op && !state.fresh) {
      const result = compute(state.acc, state.op, current);
      if (result === null) return { ...initialCalc(), display: 'Error' };
      return { display: formatResult(result), acc: result, op: key, fresh: true };
    }
    return { ...state, acc: current, op: key, fresh: true };
  }
  if (key === '=') {
    if (state.acc === null || !state.op) return state;
    const result = compute(state.acc, state.op, Number(state.display));
    if (result === null) return { ...initialCalc(), display: 'Error' };
    return { display: formatResult(result), acc: null, op: null, fresh: true };
  }
  return state;
}
