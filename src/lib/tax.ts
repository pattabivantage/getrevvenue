/** Client-side mirror of public.compute_tax(), for previews only. The database computes the real figures. */
export function previewTax(net: number, components: { name: string; rate: number }[], inclusive: boolean) {
  const rate = components.reduce((s, c) => s + Number(c.rate), 0);
  const base = inclusive ? Math.round((net / (1 + rate / 100)) * 100) / 100 : net;
  const lines = components.map((c) => ({ ...c, amount: Math.round(base * c.rate) / 100 }));
  const tax = lines.reduce((s, l) => s + l.amount, 0);
  return { base, lines, tax, total: inclusive ? net : base + tax };
}
