import { test, expect } from '@playwright/test';
import { restoreJourney, transitionJourney, nextFoodStop } from '../food-journey.js';

test('delivery state enforces order and resets downstream choices correctly', () => {
    let state = restoreJourney();
    expect(nextFoodStop(state)).toBe('farm');
    state = transitionJourney(state, { type: 'dispatch' });
    state = transitionJourney(state, { type: 'serve' });
    expect(state.dispatched).toBe(false);
    expect(state.served).toBe(false);
    state = transitionJourney(state, { type: 'pack' });
    expect(nextFoodStop(state)).toBe('riverside');
    state = transitionJourney(state, { type: 'dispatch' });
    state = transitionJourney(state, { type: 'serve' });
    expect(state.served).toBe(true);
    state = transitionJourney(state, { type: 'meal', meal: 1 });
    expect(state.served).toBe(false);
    expect(state.dispatched).toBe(true);
    state = transitionJourney(state, { type: 'crop', crop: 'greens' });
    expect(state).toEqual({ active: true, crop: 'greens', meal: 0, packed: false, dispatched: false, served: false });
    expect(restoreJourney({ crop: '__proto__', meal: 50, packed: false, dispatched: true, served: true }))
        .toEqual(restoreJourney());
});

test('farm, riverside and kitchen share crop, origin, recipe and persisted results', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/?interface=full');
    await expect(page.locator('#map-loading')).toBeHidden();
    await page.locator('#follow-food').click();
    await expect(page.locator('#journey-panel')).toBeVisible();
    await page.locator('#continue-food').click();
    await expect(page.locator('#scene-title')).toHaveText('Breakfast begins out here.');
    await page.locator('#harvest-crop').selectOption('greens');
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('Leafy greens');
    await page.screenshot({ path: 'test-results/farm-desktop.png' });
    await page.locator('#scene-route-next').click();
    await expect(page.locator('#scene-route-status')).toContainText('Leafy greens from the Edge Farm');
    await expect(page.locator('#scene-action')).toBeEnabled();
    await page.locator('#scene-action').click();
    await page.locator('#scene-route-next').click();
    await expect(page.locator('#scene-route-status')).toContainText('via the Riverside Exchange');
    await page.locator('#breakfast-meal').selectOption('1');
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('Warm greens bowl');
    await expect(page.locator('#action-status')).toContainText('Edge Farm harvest');
    await page.locator('#scene-route-next').click();
    await expect(page.locator('#scene-dialog')).toBeHidden();
    await expect(page).not.toHaveURL(/#kitchen/);
    await expect(page.locator('#journey-summary')).toContainText('journey from the Edge Farm is complete');
    await expect(page.locator('#journey-steps [data-complete="true"]')).toHaveCount(3);
    await page.reload();
    await expect(page.locator('#map-loading')).toBeHidden();
    await expect(page.locator('#journey-summary')).toContainText('Warm greens bowl is shared');
    await page.locator('[data-route-place="farm"]').click();
    await page.locator('#harvest-crop').selectOption('tomatoes');
    await expect(page.locator('#scene-route-next')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#journey-steps [data-complete="true"]')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('riverside is readable out of order but cannot dispatch a nonexistent crate', async ({ page }) => {
    await page.goto('/?interface=full#riverside');
    await expect(page.locator('#scene-description')).toBeVisible();
    await expect(page.locator('#scene-action')).toBeDisabled();
    await expect(page.locator('#scene-route-status')).toContainText('No crate');
    await page.locator('#route-prerequisite').click();
    await expect(page.locator('#harvest-crop')).toBeVisible();
});

test('regional navigation and all five new scenes have distinct usable interactions', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/?interface=full');
    await expect(page.locator('#map-loading')).toBeHidden();
    for (const region of ['farmland', 'village', 'suburbs', 'industry', 'waterfront']) {
        await page.locator(`[data-region="${region}"]`).click();
        await expect(page.locator(`[data-region="${region}"]`)).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#zoom-level')).toHaveText('280%');
        await page.screenshot({ path: `test-results/region-${region}.png` });
    }
    for (const id of ['farm', 'riverside', 'village', 'suburb', 'factory']) {
        await page.getByRole('button', { name: '◈ Places', exact: true }).click();
        await page.locator(`#district-list [data-place="${id}"]`).click();
        await expect(page.locator('#scene-canvas canvas')).toHaveCount(1);
        await expect(page.locator('#scene-description')).toBeVisible();
        await page.locator('#scene-action').click();
        await expect(page.locator('#action-status')).not.toHaveText('A moment in motion…');
        await page.keyboard.press('Escape');
    }
    await page.locator('[data-region="overview"]').click();
    await page.screenshot({ path: 'test-results/region-overview.png' });
    expect(errors).toEqual([]);
});

test('mobile food journey works without WebGL or session storage', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            return type.startsWith('webgl') ? null : original.call(this, type, ...args);
        };
        Storage.prototype.setItem = () => { throw new Error('Storage blocked'); };
    });
    await page.goto('/?interface=full#riverside');
    await expect(page.locator('#scene-action')).toBeDisabled();
    await page.locator('#route-prerequisite').click();
    await page.locator('#scene-action').click();
    await page.locator('#scene-route-next').click();
    await page.locator('#scene-action').click();
    await page.locator('#scene-route-next').click();
    await page.locator('#breakfast-meal').selectOption('1');
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('Warm tomato bowl');
    await page.locator('#scene-route-next').click();
    await expect(page.locator('#journey-steps [data-complete="true"]')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('mobile 3D farm controls and route results remain reachable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?interface=full#farm');
    await expect(page.locator('#scene-canvas canvas')).toHaveCount(1);
    await page.locator('#harvest-crop').selectOption('greens');
    await page.locator('#scene-action').click();
    await page.screenshot({ path: 'test-results/farm-mobile.png' });
    await page.locator('#scene-route-next').click();
    await page.locator('#scene-action').click();
    await page.screenshot({ path: 'test-results/riverside-mobile.png' });
    await page.locator('#scene-route-next').click();
    await page.locator('#breakfast-meal').selectOption('1');
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('Warm greens bowl');
    await page.locator('#scene-route-next').click();
    await expect(page.locator('#scene-dialog')).toBeHidden();
    await expect(page.locator('#journey-summary')).toContainText('complete');
    await page.screenshot({ path: 'test-results/journey-mobile.png' });
});
