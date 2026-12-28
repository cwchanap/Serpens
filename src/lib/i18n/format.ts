import type { SupportedLocale } from './locales';

export interface LocaleFormatters {
	currency(value: number): string;
	signedCurrency(value: number): string;
	/** Shows cents where whole dollars would read as zero and hide the sign. */
	signedUnitCurrency(value: number): string;
	integer(value: number): string;
	decimal(value: number): string;
	percent(value: number): string;
	apr(basisPoints: number): string;
	/** A number of days with its unit, such as "5 days". */
	days(value: number): string;
	/** A coming day by its distance, such as "today" or "in 5 days". */
	daysFromNow(value: number): string;
	dateTime(value: string | number | Date): string;
	list(values: readonly string[]): string;
}

export function createLocaleFormatters(locale: SupportedLocale): LocaleFormatters {
	const currencyFormatter = new Intl.NumberFormat(locale, {
		style: 'currency',
		currency: 'USD',
		currencyDisplay: 'narrowSymbol',
		maximumFractionDigits: 0
	});
	const signedCurrencyFormatter = new Intl.NumberFormat(locale, {
		style: 'currency',
		currency: 'USD',
		currencyDisplay: 'narrowSymbol',
		signDisplay: 'exceptZero',
		maximumFractionDigits: 0
	});
	const signedCentsFormatter = new Intl.NumberFormat(locale, {
		style: 'currency',
		currency: 'USD',
		currencyDisplay: 'narrowSymbol',
		signDisplay: 'exceptZero'
	});
	const integerFormatter = new Intl.NumberFormat(locale, {
		maximumFractionDigits: 0
	});
	const decimalFormatter = new Intl.NumberFormat(locale, {
		maximumFractionDigits: 2
	});
	const percentFormatter = new Intl.NumberFormat(locale, {
		style: 'percent',
		maximumFractionDigits: 0
	});
	const aprFormatter = new Intl.NumberFormat(locale, {
		style: 'percent',
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	});
	const dayFormatter = new Intl.NumberFormat(locale, {
		style: 'unit',
		unit: 'day',
		unitDisplay: 'long',
		maximumFractionDigits: 0
	});
	const relativeFormatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
	const dateTimeFormatter = new Intl.DateTimeFormat(locale, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});
	const listFormatter = new Intl.ListFormat(locale, {
		style: 'long',
		type: 'conjunction'
	});

	return {
		currency: (value) => currencyFormatter.format(value),
		signedCurrency: (value) => signedCurrencyFormatter.format(value),
		signedUnitCurrency: (value) =>
			(value !== 0 && Math.abs(value) < 0.5
				? signedCentsFormatter
				: signedCurrencyFormatter
			).format(value),
		integer: (value) => integerFormatter.format(value),
		decimal: (value) => decimalFormatter.format(value),
		percent: (value) => percentFormatter.format(value),
		days: (value) => dayFormatter.format(value),
		daysFromNow: (value) => relativeFormatter.format(value, 'day'),
		apr: (basisPoints) => aprFormatter.format(basisPoints / 10_000),
		dateTime: (value) => dateTimeFormatter.format(new Date(value)),
		list: (values) => listFormatter.format([...values])
	};
}
