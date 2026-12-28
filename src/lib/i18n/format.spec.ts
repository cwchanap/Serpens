import { describe, expect, it } from 'vitest';
import { createLocaleFormatters } from './format';

describe('createLocaleFormatters', () => {
	it('formats USD currency with the requested locale', () => {
		expect.assertions(2);
		expect(createLocaleFormatters('en').currency(12345)).toBe('$12,345');
		expect(createLocaleFormatters('ja').currency(12345)).toContain('$');
	});

	it('formats signed currency with an explicit sign except at zero', () => {
		expect.assertions(13);
		expect(createLocaleFormatters('en').signedCurrency(120)).toBe('+$120');
		expect(createLocaleFormatters('en').signedCurrency(-45)).toBe('-$45');
		expect(createLocaleFormatters('en').signedCurrency(0)).toBe('$0');
		expect(createLocaleFormatters('en').signedUnitCurrency(-2.08)).toBe('-$2');
		expect(createLocaleFormatters('en').signedUnitCurrency(-0.32)).toBe('-$0.32');
		expect(createLocaleFormatters('en').signedUnitCurrency(0.4)).toBe('+$0.40');
		expect(createLocaleFormatters('en').signedUnitCurrency(0)).toBe('$0');
		expect(createLocaleFormatters('ja').signedCurrency(120)).toBe('+$120');
		expect(createLocaleFormatters('ja').signedCurrency(-45)).toBe('-$45');
		expect(createLocaleFormatters('ja').signedCurrency(0)).toBe('$0');
		expect(createLocaleFormatters('zh-Hant').signedCurrency(120)).toBe('+$120');
		expect(createLocaleFormatters('zh-Hant').signedCurrency(-45)).toBe('-$45');
		expect(createLocaleFormatters('zh-Hant').signedCurrency(0)).toBe('$0');
	});

	it('formats a number of days with its unit', () => {
		expect.assertions(4);
		expect(createLocaleFormatters('en').days(1)).toBe('1 day');
		expect(createLocaleFormatters('en').days(14)).toBe('14 days');
		expect(createLocaleFormatters('ja').days(14).replace(/\s/g, '')).toBe('14日');
		expect(createLocaleFormatters('zh-Hant').days(14).replace(/\s/g, '')).toBe('14天');
	});

	it('names a day by its distance from today', () => {
		expect.assertions(3);
		const { daysFromNow } = createLocaleFormatters('en');
		expect([0, 1, 5].map((days) => daysFromNow(days))).toEqual(['today', 'tomorrow', 'in 5 days']);
		expect(createLocaleFormatters('zh-Hant').daysFromNow(0)).toBe('今天');
		expect(createLocaleFormatters('ja').daysFromNow(0)).toBe('今日');
	});

	it('formats integers, percents, dates, and lists', () => {
		expect.assertions(5);
		const format = createLocaleFormatters('en');
		expect(format.integer(12345)).toBe('12,345');
		expect(format.decimal(1234.5)).toBe('1,234.5');
		expect(format.percent(0.42)).toBe('42%');
		expect(format.dateTime('2026-07-08T12:30:00.000Z')).toContain('2026');
		expect(format.list(['Retail', 'World'])).toContain('Retail');
	});
});
