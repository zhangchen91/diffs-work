function useCurrencyFormatter(currency: string) {
  const locale = useLocale();
  const formatter = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency }), [locale, currency]);
  return formatter;
}

export const Price = memo(({ amount, currency }: Props) => {
  const formatter = useCurrencyFormatter(currency);
  return <span>{formatter.format(amount)}</span>;
});
