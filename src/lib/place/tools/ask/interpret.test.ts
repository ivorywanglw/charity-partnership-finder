import { describe, expect, it } from 'vitest';
import { interpret, type QueryResponse } from './interpret.js';
import { parseQuery } from './parse.js';

const Q = "older people's services near E1 with high deprivation";
const reply = (body: QueryResponse, status = 200) =>
	(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('interpret', () => {
	it('uses valid model filters', async () => {
		const r = await interpret(Q, {
			fetch: reply({
				source: 'model',
				model: 'test-model',
				filters: { mode: 'needs', indicator: 'census21_age_65_plus', assetTypes: [], radiusKm: null, borough: null, near: 'E1' }
			})
		});
		expect(r.source).toBe('model');
		expect(r.model).toBe('test-model');
		expect(r.filters.indicator).toBe('census21_age_65_plus');
	});

	it('falls back to keywords when model filters fail validation', async () => {
		const r = await interpret(Q, { fetch: reply({ source: 'model', filters: { indicator: 'unmet_need' } }) });
		expect(r.source).toBe('keywords');
		expect(r.filters).toEqual(parseQuery(Q).filters);
		expect(r.fallback).toBeTruthy();
	});

	it('keeps keywords when the route has no model', async () => {
		const r = await interpret(Q, { fetch: reply({ source: 'keywords', filters: {} }) });
		expect(r.source).toBe('keywords');
		expect(r.fallback).toBeUndefined();
	});

	it('keeps keywords on a server error or network failure', async () => {
		expect((await interpret(Q, { fetch: reply({ source: 'model' }, 500) })).source).toBe('keywords');
		const failing = (async () => {
			throw new Error('offline');
		}) as unknown as typeof fetch;
		expect((await interpret(Q, { fetch: failing })).filters).toEqual(parseQuery(Q).filters);
	});
});
