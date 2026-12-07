import { test, expect } from '@playwright/test';

test('bottom dock selects exteriors, enters and leaves a kitchen, and follows the launch', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('#map-loading')).toBeHidden();
    const canvas = page.locator('#map-canvas canvas');
    await expect(canvas).toBeVisible();
    await expect(page.getByRole('button')).toHaveCount(2);
    await page.getByRole('button', { name: 'Places', exact: true }).click();
    await page.getByRole('button', { name: 'Farmland', exact: true }).click();
    await expect(page.locator('#dock-tray')).toBeVisible();
    await expect(page.locator('#dock-tray [aria-current="location"]')).toHaveText('Farmland');
    await page.getByRole('button', { name: 'City', exact: true }).click();
    await page.getByRole('button', { name: 'Common Table', exact: true }).click();
    await expect(page.locator('#scene-dialog')).toBeHidden();
    // Compare the street, excluding the dock's keyboard-focus/hover styling.
    const clip = { x: 0, y: 0, width: page.viewportSize().width, height: page.viewportSize().height - 120 };
    const street = await page.screenshot({ clip });
    await page.getByRole('button', { name: 'Enter →' }).click();
    await page.getByRole('button', { name: 'Serve breakfast →' }).click();
    await expect(page.locator('#interior-note')).toContainText('is ready');
    await page.getByRole('button', { name: 'Return to street' }).click();
    await expect(page.locator('#scene-dialog')).toBeHidden();
    expect((await page.screenshot({ clip })).equals(street)).toBe(true);
    await page.locator('#dock-back').click();
    await expect(page.locator('#dock-tray')).toBeVisible();
    await page.locator('#dock-routes').click();
    await page.getByRole('button', { name: 'Leafy greens' }).click();
    await page.locator('#route-playback').click();
    await expect(page.locator('#route-playback')).toHaveText('Resume');
    await page.locator('#route-playback').click();
    for (const label of ['Packing the crate', 'Farm lane → Riverside Exchange', 'Loading the river launch',
        'Upstream to the city landing', 'Unloading at the quay', 'The last stretch to the kitchen', 'Breakfast is shared']) {
        await expect(page.locator('#route-caption')).toHaveText(label, { timeout: 10000 });
    }
    await expect(page.locator('#route-player')).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('common-ground-food')))).toMatchObject({ crop: 'greens', served: true });
    await page.locator('#dock-back').click();
    await page.locator('#dock-routes').click();
    await page.getByRole('button', { name: 'Tomatoes', exact: true }).click();
    await expect(page.locator('#route-caption')).toHaveText('Packing the crate');
    await page.locator('#route-exit').click();
    await expect(page.locator('#scene-dialog')).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('common-ground-food')))).toMatchObject({ crop: 'greens', served: true });
    await page.locator('#dock-places').click();
    await page.getByRole('button', { name: 'River launch' }).click();
    await page.getByRole('button', { name: 'Follow →' }).click();
    await expect(page.locator('#dock-action')).toHaveText('Release');
    await page.mouse.move(140, 180);
    await page.mouse.down();
    await page.mouse.move(200, 185, { steps: 3 });
    await page.mouse.up();
    await expect(page.locator('#dock-action')).toHaveText('Follow →');
});

test('3D atlas renders locally; camera, night, routes and stories work', async ({ page }) => {
    const errors = [];
    const external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
        // Existing optional Google Fonts are unrelated to the local 3D runtime.
        if (!request.url().startsWith('http://127.0.0.1:4173') && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(request.url())) external.push(request.url());
    });
    await page.goto('/?interface=full');
    await expect(page.locator('#map-loading')).toBeHidden();
    await expect(page.locator('#map-canvas canvas')).toHaveCount(1);
    const visibleLandmarks = page.locator('#map-markers .map-marker:not([hidden])');
    await expect(visibleLandmarks).toHaveCount(0);
    await expect(page.locator('#motion-toggle')).toHaveAttribute('aria-pressed', 'true');
    const before = await page.locator('[data-place="kitchen"].map-marker').getAttribute('style');
    await page.locator('#rotate-left').click();
    expect(await page.locator('[data-place="kitchen"].map-marker').getAttribute('style')).not.toBe(before);
    await page.locator('#map-canvas').focus();
    await page.keyboard.press('e');
    await page.keyboard.press('+');
    await expect(page.locator('#zoom-level')).toHaveText('122%');
    await expect(visibleLandmarks).toHaveCount(0);
    await page.locator('[data-region="city"]').click();
    const kitchen = page.getByRole('button', { name: 'Enter The Common Table' });
    await expect(kitchen).toBeVisible();
    await expect(kitchen.locator('.marker-name')).toBeHidden();
    await kitchen.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(kitchen).toBeFocused();
    await expect(kitchen.locator('.marker-name')).toBeVisible();
    await expect(kitchen.locator('.marker-id')).toHaveCount(0);
    await page.locator('#reset-view').click();
    await expect(page.locator('#zoom-level')).toHaveText('100%');
    await expect(visibleLandmarks).toHaveCount(0);
    await page.locator('#day-toggle').click();
    await expect(page.locator('body')).toHaveClass('night');
    await page.locator('#routes-toggle').click();
    await expect(page.locator('#routes-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: '◈ Places', exact: true }).click();
    await page.locator('#discover-story').click();
    await expect(page.locator('#street-story')).toBeVisible();
    await expect(page.locator('#street-title')).toHaveText('One cup, no hurry.');
    await expect(page.locator('#zoom-level')).toHaveText('280%');
    await page.keyboard.press('Escape');
    await expect(page.locator('#street-story')).toBeHidden();
    await page.locator('#reset-view').click();
    await page.locator('#day-toggle').click();
    await page.screenshot({ path: 'test-results/atlas-desktop.png' });
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
});

test('all six scenes have 3D geometry, narrative, actions, and focus return', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/?interface=full');
    await expect(page.locator('#map-loading')).toBeHidden();
    await page.locator('[data-region="city"]').click();
    for (const id of ['kitchen', 'workshop', 'transit', 'garden', 'commons', 'care']) {
        const marker = page.locator(`#map-markers [data-place="${id}"]`);
        await marker.click();
        await expect(page.locator('#scene-dialog')).toBeVisible();
        await expect(page.locator('#scene-canvas canvas')).toHaveCount(1);
        await expect(page.locator('#scene-description')).toBeVisible();
        await page.locator('#scene-action').click();
        await expect(page.locator('#action-status')).not.toHaveText('A moment in motion…');
        await page.locator('.scene-notes summary').click();
        await page.locator('[data-moment="2"]').click();
        await expect(page.locator('[data-moment="2"]')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#scene-canvas').focus();
        await page.keyboard.press('q');
        await page.keyboard.press('+');
        await page.keyboard.press('Home');
        if (id === 'kitchen') await page.screenshot({ path: 'test-results/kitchen-desktop.png' });
        await page.keyboard.press('Escape');
        await expect(page.locator('#scene-dialog')).toBeHidden();
        await expect(marker).toBeFocused();
    }
    await expect(page.locator('#progress')).toHaveText('06 / 11 EXPLORED');
    expect(errors).toEqual([]);
});

test('mobile layout and direct scene link work', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?interface=full#garden');
    await expect(page.locator('#scene-canvas canvas')).toHaveCount(1);
    await expect(page.locator('#scene-dialog')).toBeVisible();
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('People choose');
    await page.screenshot({ path: 'test-results/garden-mobile.png' });
    await page.locator('#close-scene').click();
    await expect(page.locator('#map-canvas canvas')).toHaveCount(1);
    await page.screenshot({ path: 'test-results/atlas-mobile.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('no WebGL still offers every scene and text action through Places', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
            if (kind === 'webgl' || kind === 'webgl2') return null;
            return original.call(this, kind, ...args);
        };
    });
    await page.goto('/?interface=full');
    await expect(page.locator('#map-loading')).toContainText('Use Places');
    await page.getByRole('button', { name: '◈ Places', exact: true }).click();
    await expect(page.locator('#district-list button')).toHaveCount(11);
    await page.locator('#district-list [data-place="kitchen"]').click();
    await expect(page.locator('#scene-description')).toBeVisible();
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('resident chose');
});

test('animated actions complete, pause freezes the canvas, orbit drag is not a click', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/?interface=full#kitchen');
    await expect(page.locator('#scene-canvas canvas')).toHaveCount(1);
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('resident chose', { timeout: 15000 });
    await page.locator('#scene-motion').click();
    const canvas = page.locator('#scene-canvas canvas');
    const frozen = await canvas.screenshot();
    await expect.poll(async () => (await canvas.screenshot()).equals(frozen)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#scene-dialog')).toBeHidden();
    const marker = page.locator('#map-markers [data-place="kitchen"]');
    const before = await marker.getAttribute('style');
    expect(await page.evaluate(() => document.elementFromPoint(500, 120)?.tagName)).toBe('CANVAS');
    await page.mouse.move(500, 120);
    await page.keyboard.down('Shift');
    await page.mouse.down();
    await page.mouse.move(650, 160, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    expect(await marker.getAttribute('style')).not.toBe(before);
    await expect(page.locator('#scene-dialog')).toBeHidden();
    await expect(page.locator('#street-story')).toBeHidden();
});

test('3D module load failure still keeps the HTML scene usable', async ({ page }) => {
    await page.route('**/city-3d.js', route => route.abort());
    await page.goto('/?interface=full#workshop');
    await expect(page.locator('#map-loading')).toContainText('Use Places');
    await expect(page.locator('#scene-description')).toBeVisible();
    await expect(page.locator('.render-message')).toBeVisible();
    await page.locator('#scene-action').click();
    await expect(page.locator('#action-status')).toContainText('resident guides');
});

test('touch pan and pinch move the camera without opening scenes', async ({ browser }) => {
    const context = await browser.newContext({
        hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce'
    });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:4173/?interface=full');
    await expect(page.locator('#map-loading')).toBeHidden();
    const session = await context.newCDPSession(page);
    const marker = page.locator('#map-markers [data-place="kitchen"]');
    const before = await marker.getAttribute('style');
    const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x: 80, y: 220, id: 1 }]);
    await touch('touchMove', [{ x: 130, y: 250, id: 1 }]);
    await touch('touchEnd', []);
    expect(await marker.getAttribute('style')).not.toBe(before);
    await touch('touchStart', [{ x: 110, y: 220, id: 1 }, { x: 220, y: 220, id: 2 }]);
    await touch('touchMove', [{ x: 70, y: 220, id: 1 }, { x: 260, y: 220, id: 2 }]);
    await touch('touchEnd', []);
    await expect(page.locator('#zoom-level')).not.toHaveText('100%');
    await expect(page.locator('#scene-dialog')).toBeHidden();
    await expect(page.locator('#street-story')).toBeHidden();
    await context.close();
});
