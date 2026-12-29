/** Client-side mirror of public.compute_tax(), for previews only. The database computes the real figures. */
export function previewTax(net: number, components: { name: string; rate: number }[], inclusive: boolean) {
  const rate = components.reduce((s, c) => s + Number(c.rate), 0);
  const base = inclusive ? Math.round((net / (1 + rate / 100)) * 100) / 100 : net;
  const lines = components.map((c) => ({ ...c, amount: Math.round(base * c.rate) / 100 }));
  const tax = lines.reduce((s, l) => s + l.amount, 0);
  return { base, lines, tax, total: inclusive ? net : base + tax };
}

type TaxSettings = { tax_enabled: boolean; tax_components: { name: string; rate: number }[]; prices_include_tax: boolean; tax_label: string };

/** The tax set-up previews should use: no components when the business has tax switched off. */
export function taxConfig(t: TaxSettings) {
  return t.tax_enabled
    ? { enabled: true, components: t.tax_components, inclusive: t.prices_include_tax, label: t.tax_label }
    : { enabled: false, components: [] as { name: string; rate: number }[], inclusive: false, label: t.tax_label };
}
