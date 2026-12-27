/**
 * Both players choose at once, so the best plan is often a mix. Regret matching finds a near-optimal
 * mixed strategy for the row player of a zero-sum payoff table.
 */
export function solveMatrix(payoff: number[][], iterations = 600): number[] {
  const rows = payoff.length;
  const cols = payoff[0].length;
  const regretRow = new Array<number>(rows).fill(0);
  const regretCol = new Array<number>(cols).fill(0);
  const total = new Array<number>(rows).fill(0);
  const strategy = (regret: number[]) => {
    const sum = regret.reduce((a, r) => a + Math.max(0, r), 0);
    return regret.map(r => (sum ? Math.max(0, r) / sum : 1 / regret.length));
  };
  for (let n = 0; n < iterations; n++) {
    const p = strategy(regretRow);
    const q = strategy(regretCol);
    const rowValue = payoff.map(row => row.reduce((a, v, j) => a + v * q[j], 0));
    const colValue = q.map((_, j) => payoff.reduce((a, row, i) => a + row[j] * p[i], 0));
    const rowMean = rowValue.reduce((a, v, i) => a + v * p[i], 0);
    const colMean = colValue.reduce((a, v, j) => a + v * q[j], 0);
    rowValue.forEach((v, i) => (regretRow[i] = Math.max(0, regretRow[i] + v - rowMean)));
    colValue.forEach((v, j) => (regretCol[j] = Math.max(0, regretCol[j] + colMean - v)));
    p.forEach((v, i) => (total[i] += v));
  }
  return total.map(v => v / iterations);
}
