import { expect, test } from '@playwright/test';

const SEARCH = '/?q=youth&postcode=E2+7DG&radius=5&size=any&country=ew&sort=match';
// Only the shell's borough layer: other modes (e.g. the Around search radius) also draw in this pane.
const boroughPaths = '.leaflet-map-pane .leaflet-placePolygons-pane path.place-poly-shell-london-boroughs-2021';

test.describe('Place shell', () => {
	test('/ loads today\'s workspace: search form, no Place panel', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByLabel('Purpose search')).toBeVisible();
		await expect(page.getByLabel('Postcode')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible();
		await expect(page.getByTestId('place-panel')).toHaveCount(0);
		await expect(page.locator('.leaflet-placePolygons-pane')).toHaveCount(0);
	});

	test('a search renders the map with no Place panel or layers until Place is switched on', async ({
		page
	}) => {
		await page.goto(SEARCH);
		await expect(page.locator('.peer-map.leaflet-container')).toBeVisible();
		await expect(page.getByTestId('place-panel')).toHaveCount(0);
		await expect(page.locator('.leaflet-placePolygons-pane')).toHaveCount(0);

		const toggle = page.getByRole('switch', { name: 'Place' });
		await expect(toggle).toHaveAttribute('aria-checked', 'false');

		await toggle.click();
		await expect(page.getByTestId('place-panel')).toBeVisible();
		await expect(page.locator(boroughPaths)).toHaveCount(33);
		await expect(page).toHaveURL(/[?&]place=1(&|$)/);
		await expect(page).toHaveURL(/[?&]q=youth/);

		await toggle.click();
		await expect(page.getByTestId('place-panel')).toHaveCount(0);
		await expect(page.locator(boroughPaths)).toHaveCount(0);
		await expect(page).not.toHaveURL(/place=1/);
		await expect(page).toHaveURL(/[?&]q=youth/);
	});

	test('/?place=1 shows the Place panel and the borough boundary layer', async ({ page }) => {
		await page.goto('/?place=1');
		const panel = page.getByTestId('place-panel');
		await expect(panel).toBeVisible();
		await expect(panel.getByRole('heading', { name: 'Place', exact: true })).toBeVisible();
		await expect(page.locator('.peer-map.leaflet-container')).toBeVisible();
		await expect(page.locator(boroughPaths)).toHaveCount(33);

		// Layer list: the boundary layer with its source.
		await expect(panel.getByText('London boroughs', { exact: true })).toBeVisible();
		await expect(
			panel.locator('summary', { hasText: 'Source: Office for National Statistics' })
		).toBeVisible();

		// Selecting a borough shows the Selected area card.
		await page.locator(boroughPaths).first().dispatchEvent('click');
		await expect(panel.getByText('Selected area')).toBeVisible();
		await expect(panel.locator('#place-area-title')).not.toBeEmpty();

		// Table alternative lists the same 33 areas.
		// Scoped to the borough layer's row: modes publish their own layers (and tables) too.
		const boroughLayer = panel.locator('li.pp-layer', {
			has: page.getByRole('checkbox', { name: 'London boroughs' })
		});
		await boroughLayer.getByRole('button', { name: 'Show as table' }).click();
		await expect(boroughLayer.getByRole('table').locator('tbody tr')).toHaveCount(33);

		// Hiding the layer removes it from the map.
		await panel.getByRole('checkbox', { name: 'London boroughs' }).uncheck();
		await expect(page.locator(boroughPaths)).toHaveCount(0);
		await expect(page).toHaveURL(/[?&]place=1/);
	});
});
