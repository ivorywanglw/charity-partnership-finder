import { describe, expect, it } from 'vitest';
import { DEFAULT_MODE, parsePlaceUrl, placeEntries, placeKey, writePlaceUrl } from './url.js';

describe('parsePlaceUrl', () => {
	it('is off with defaults when the URL has no Place keys', () => {
		expect(parsePlaceUrl('?q=youth&postcode=E2+7DG')).toEqual({
			enabled: false,
			mode: DEFAULT_MODE,
			params: {}
		});
	});

	it('reads place=1, pmode and p.* params', () => {
		const s = parsePlaceUrl('?q=youth&place=1&pmode=needs&p.indicator=age65&p.area=E09000030');
		expect(s).toEqual({
			enabled: true,
			mode: 'needs',
			params: { indicator: 'age65', area: 'E09000030' }
		});
	});

	it('accepts URLSearchParams and ignores empty or malformed values', () => {
		const sp = new URLSearchParams('place=0&pmode=&p.=x&p.empty=&p.ok=1');
		expect(parsePlaceUrl(sp)).toEqual({ enabled: false, mode: DEFAULT_MODE, params: { ok: '1' } });
		expect(parsePlaceUrl('?place=true').enabled).toBe(true);
	});

	it('decodes encoded values', () => {
		expect(parsePlaceUrl('?place=1&p.q=older%20people%20%26%20care').params).toEqual({
			q: 'older people & care'
		});
	});
});

describe('writePlaceUrl', () => {
	it('adds Place keys and keeps every other parameter in order', () => {
		const sp = writePlaceUrl('?q=youth&postcode=E2+7DG&radius=5', {
			enabled: true,
			mode: 'needs',
			params: { indicator: 'age65' }
		});
		expect(sp.toString()).toBe(
			'q=youth&postcode=E2+7DG&radius=5&place=1&pmode=needs&p.indicator=age65'
		);
	});

	it('omits the default mode and sorts params for stable links', () => {
		const sp = writePlaceUrl('', { enabled: true, mode: DEFAULT_MODE, params: { b: '2', a: '1' } });
		expect(sp.toString()).toBe('place=1&p.a=1&p.b=2');
	});

	it('removes every Place key when Place is off, and only those', () => {
		const sp = writePlaceUrl('?q=youth&place=1&pmode=needs&p.indicator=age65&pageSize=3', {
			enabled: false,
			mode: 'needs',
			params: { indicator: 'age65' }
		});
		expect(sp.toString()).toBe('q=youth&pageSize=3');
	});

	it('replaces stale params instead of appending duplicates', () => {
		const sp = writePlaceUrl('?place=1&p.indicator=old&p.gone=1', {
			enabled: true,
			mode: DEFAULT_MODE,
			params: { indicator: 'new' }
		});
		expect(sp.getAll('p.indicator')).toEqual(['new']);
		expect(sp.has('p.gone')).toBe(false);
	});

	it('round-trips: parse(write(state)) equals state', () => {
		const state = { enabled: true, mode: 'expansion', params: { indicator: 'uc', activity: 'food & debt' } };
		expect(parsePlaceUrl(writePlaceUrl('?q=x', state))).toEqual(state);
	});
});

describe('placeKey / placeEntries', () => {
	it('is empty when off and ignores non-Place parameters', () => {
		expect(placeEntries({ enabled: false, mode: 'needs', params: { a: '1' } })).toEqual([]);
		expect(placeKey(parsePlaceUrl('?q=a&place=1'))).toBe(placeKey(parsePlaceUrl('?q=b&place=1&pmode=around')));
	});

	it('differs when mode or params differ', () => {
		const a = placeKey({ enabled: true, mode: 'needs', params: {} });
		const b = placeKey({ enabled: true, mode: 'needs', params: { indicator: 'x' } });
		expect(a).not.toBe(b);
	});
});
