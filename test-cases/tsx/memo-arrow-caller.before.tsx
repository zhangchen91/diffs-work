export const Price = memo(({ amount, currency }: Props) => {
  const locale = useLocale();
  const formatter = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency }), [locale, currency]);
  return <span>{formatter.format(amount)}</span>;
});
