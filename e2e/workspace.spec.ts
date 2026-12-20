import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";

async function imageFixture(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 400; canvas.height = 200;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#6550c8"; context.fillRect(0, 0, 400, 200);
    context.fillStyle = "#eeebfa"; context.fillRect(40, 40, 180, 120);
    return canvas.toDataURL("image/png");
  });
  return { data, buffer: Buffer.from(data.split(",")[1], "base64") };
}

async function navigate(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: new RegExp(name) }).click();
}

async function choose(page: Page, label: string, name: string | RegExp) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name, exact: typeof name === "string" }).click();
}

async function pasteExtractor(page: Page, html: string) {
  await page.getByRole("textbox", { name: "Image source content" }).evaluate((editor, html) => {
    const clipboard = new DataTransfer();
    clipboard.setData("text/html", html);
    editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, html);
}

async function settleDialog(dialog: Locator) {
  await expect(dialog).toBeVisible();
  // Visible dialogs can still be mid-fade, temporarily reducing text contrast.
  await dialog.evaluate(async element => {
    await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished));
  });
  await expect(dialog).toHaveCSS("opacity", "1");
}

async function saved(page: Page, key: string, kind?: string) {
  return page.evaluate(({ key, kind }) => new Promise<boolean>((resolve, reject) => {
    const open = indexedDB.open("folio-workspace", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const get = db.transaction("drafts", "readonly").objectStore("drafts").get(key);
      get.onsuccess = () => { resolve(kind ? get.result?.kind === kind : get.result !== undefined && get.result !== null); db.close(); };
      get.onerror = () => { reject(get.error); db.close(); };
    };
  }), { key, kind });
}

test("real conversion, resize/download, image handoff, and all drafts survive switching and reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  const document = page.getByRole("textbox", { name: "Word document content" });
  await document.fill("A calmer workday. Keep this unfinished draft.");
  await expect(page.locator(".w2h-code-view")).toContainText("<p>A calmer workday. Keep this unfinished draft.</p>");
  await page.getByRole("radio", { name: "Blogs", exact: true }).check();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const paragraphDisplay = await document.evaluate(editor => getComputedStyle(editor.querySelector("p") || editor).display);
  const fixture = await imageFixture(page);

  await navigate(page, "Image Resizer");
  await page.getByLabel("Upload images").setInputFiles({ name: "Été — 商品_photo 01.PNG", mimeType: "image/png", buffer: fixture.buffer });
  await expect(page.getByRole("list", { name: "Selected images" })).toContainText("Été — 商品_photo 01.PNG");
  await page.getByLabel("Width (px)", { exact: true }).fill("200");
  await expect(page.getByLabel("Height (px)", { exact: true })).toHaveValue("100");
  await choose(page, "Output format", "WebP");
  await page.getByRole("button", { name: "Toggle crop and export settings" }).click();
  await page.getByLabel(/Quality ceiling/).focus();
  for (let step = 0; step < 3; step++) await page.getByLabel(/Quality ceiling/).press("ArrowLeft");
  await page.getByRole("button", { name: "Resize image", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download image", exact: true })).toBeEnabled();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download image", exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("Été — 商品_photo 01.webp");
  const encoded = await readFile((await download.path())!);
  expect(encoded.subarray(0, 4).toString()).toBe("RIFF");
  expect(encoded.subarray(8, 12).toString()).toBe("WEBP");

  await navigate(page, "Image Extractor");
  await pasteExtractor(page, `<div><img src="${fixture.data}" alt="Desk shot"><img src="${fixture.data}" alt="Another view"></div>`);
  await expect(page.getByRole("checkbox", { name: "Select Desk shot.png" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Select Desk shot.png" }).check();
  await page.getByRole("button", { name: "Send to Resizer", exact: true }).click();
  await expect(page.getByRole("list", { name: "Selected images" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByLabel("Width (px)", { exact: true })).toHaveValue("200");
  await expect(page.getByLabel("Height (px)", { exact: true })).toHaveValue("100");
  await page.getByRole("button", { name: "Toggle crop and export settings" }).click();
  await expect(page.getByLabel(/Quality ceiling/)).toHaveValue("70");
  await page.getByRole("button", { name: "Resize images", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download ZIP (2)" })).toBeEnabled();
  const zipEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP (2)" }).click();
  const zipDownload = await zipEvent;
  const zip = await JSZip.loadAsync(await readFile((await zipDownload.path())!));
  expect(Object.keys(zip.files).filter(name => !zip.files[name].dir)).toEqual([
    "1-200x100/Été — 商品_photo 01.webp", "2-200x100/Desk shot.webp",
  ]);

  await navigate(page, "Word to HTML");
  await expect(document).toContainText("Keep this unfinished draft.");
  await expect(page.getByRole("button", { name: "Preview", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await document.evaluate(editor => getComputedStyle(editor.querySelector("p") || editor).display)).toBe(paragraphDisplay);
  // A visited, now-hidden resizer must not steal an image paste from another tool.
  const prevented = await document.evaluate(editor => {
    const clipboard = new DataTransfer();
    clipboard.items.add(new File(["not a real image"], "wrong-tool.png", { type: "image/png" }));
    const event = new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true });
    editor.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false);
  await navigate(page, "Image Resizer");
  await expect(page.getByRole("list", { name: "Selected images" }).getByRole("listitem")).toHaveCount(2);
  await expect.poll(() => saved(page, "resizer.completed")).toBe(true);
  await expect.poll(() => saved(page, "extractor.draft")).toBe(true);
  await page.reload();
  await expect(page.getByRole("list", { name: "Selected images" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByLabel("Width (px)", { exact: true })).toHaveValue("200");
  await expect(page.getByRole("button", { name: "Download ZIP (2)" })).toBeEnabled();
  await navigate(page, "Image Extractor");
  await expect(page.getByRole("checkbox", { name: "Select Desk shot.png" })).toBeChecked();
  await navigate(page, "Word to HTML");
  await expect(document).toContainText("Keep this unfinished draft.");
  await expect(page.getByRole("radio", { name: "Blogs", exact: true })).toBeChecked();
  expect(errors).toEqual([]);
});

test("ZIP image blobs, custom grouping, selection, and real combine/export remain usable after reload", async ({ page }) => {
  await page.goto("./");
  const fixture = await imageFixture(page);
  const zip = new JSZip();
  zip.file("document/index.html", '<div><img src="images/a.png" alt="First"><img src="images/b.png" alt="Second"></div>');
  zip.file("document/images/a.png", fixture.buffer);
  zip.file("document/images/b.png", fixture.buffer);
  await navigate(page, "Image Extractor");
  await page.getByRole("button", { name: "Import Google Docs ZIP" }).click();
  await page.getByLabel("Upload Google Docs zip file").focus();
  await page.getByLabel("Upload Google Docs zip file").setInputFiles({
    name: "workspace.zip", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await expect(page.getByRole("checkbox", { name: "Select First.png" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import Google Docs ZIP" })).toBeFocused();
  await page.getByRole("button", { name: "Image Combiner", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Combine Images", exact: true });
  await expect(dialog).toBeVisible();
  const combinedEvent = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Combine & Download" }).click();
  const combined = await combinedEvent;
  expect((await readFile((await combined.path())!)).length).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select First.png" }).check();
  await page.getByRole("button", { name: "Split selected", exact: true }).click();
  await expect(page.getByText("2 groups", { exact: false })).toBeVisible();
  await page.getByRole("checkbox", { name: "Select Second.png" }).check();
  await expect.poll(() => saved(page, "extractor.draft")).toBe(true);
  await page.reload();
  await expect(page.getByText("2 groups", { exact: false })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Select Second.png" })).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Image source content" }).locator("img")).toHaveCount(2);
  expect(await page.getByRole("textbox", { name: "Image source content" }).locator("img").evaluateAll(images =>
    images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth === 400))).toBe(true);
});

test("Word preserves native underline link boundaries in every conversion mode", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("textbox", { name: "Word document content" }).evaluate(element => {
    element.innerHTML = '<p><a href="https://example.com/guide" style="color:inherit;text-decoration:none"><u>First</u> and <em><u>Second</u></em></a></p>';
    element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  for (const mode of ["Regular", "Blogs", "Shoppables"]) {
    await page.getByRole("radio", { name: mode, exact: true }).check();
    await expect.poll(() => page.locator(".w2h-code-view").evaluate(element =>
      [...new DOMParser().parseFromString(element.textContent || "", "text/html").querySelectorAll("a")]
        .map(anchor => ({ text: anchor.textContent, href: anchor.getAttribute("href") }))
    )).toEqual([
      { text: "First", href: "https://example.com/guide" },
      { text: "Second", href: "https://example.com/guide" },
    ]);
  }
});

test("temporary Word image URLs are saved as bytes and restored with fresh URLs", async ({ page }) => {
  await page.goto("./");
  const fixture = await imageFixture(page);
  const editor = page.getByRole("textbox", { name: "Word document content" });
  const oldUrl = await editor.evaluate(async (element, data) => {
    const blob = await (await fetch(data)).blob();
    const url = URL.createObjectURL(blob);
    element.replaceChildren();
    const paragraph = document.createElement("p");
    paragraph.textContent = "A draft with a temporary image.";
    const image = document.createElement("img");
    image.src = url; image.alt = "Local draft image";
    element.append(paragraph, image);
    element.dispatchEvent(new InputEvent("input", { bubbles: true }));
    return url;
  }, fixture.data);
  await expect(editor.locator("img")).toHaveJSProperty("naturalWidth", 400);
  await expect.poll(() => saved(page, "word.html", "folio-html-assets-v1")).toBe(true);
  await page.reload();
  await expect(editor).toContainText("A draft with a temporary image.");
  await expect(editor.locator("img")).toHaveJSProperty("naturalWidth", 400);
  expect(await editor.locator("img").getAttribute("src")).not.toBe(oldUrl);
});

test("dark, headerless workspaces use a three-icon rail and all available desktop/mobile space", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio:theme", "light"));
  await page.goto("./");
  await expect(page.locator("html")).toHaveClass("dark");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  const navigation = page.getByRole("navigation", { name: "Tools" });
  await expect(navigation.getByRole("button")).toHaveCount(3);
  await expect(navigation.locator("svg")).toHaveCount(3);
  await expect(navigation).toHaveText("");
  for (const width of [1440, 390, 1920]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    for (const name of ["Word to HTML", "Image Extractor", "Image Resizer"]) {
      await navigate(page, name);
      await expect(page.getByRole("banner")).toHaveCount(0);
      await expect(page.locator(".folio-topbar, .folio-brand, .folio-tagline, .nav-label, .workspace-label, .sidebar-bottom, .continuity, .topbar-actions, .w2h-app-header, .page-heading, .session-strip")).toHaveCount(0);
      await expect(navigation.getByRole("button", { name, exact: true })).toHaveAttribute("aria-current", "page");
      const rail = (await page.locator(".folio-sidebar").boundingBox())!;
      const main = (await page.getByRole("main").boundingBox())!;
      expect(width > 720 ? rail.width : rail.height).toBeLessThanOrEqual(64);
      expect(main.y).toBeLessThanOrEqual(width > 720 ? 1 : 60);
      expect(main.width).toBeGreaterThanOrEqual(width - (width > 720 ? 64 : 0));
      if (name === "Word to HTML") {
        await expect(page.locator(".w2h-code-dark")).toHaveCount(1);
        await expect(page.locator(".w2h-code-light")).toHaveCount(0);
        const workspace = (await page.locator(".w2h-workspace").boundingBox())!;
        expect(workspace.width).toBeGreaterThanOrEqual(main.width - (width > 720 ? 32 : 24));
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(scan.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }))).toEqual([]);
      await page.screenshot({ path: `test-results/folio-${name.replaceAll(" ", "-").toLowerCase()}-${width}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.keyboard.press("Alt+Shift+Digit1");
  await expect(page.getByRole("textbox", { name: "Word document content" })).toBeVisible();
});

test("dark document content, heading labels, and portaled settings retain readable contrast", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("textbox", { name: "Word document content" }).evaluate(element => {
    element.innerHTML = '<h1>Sample document</h1><h2>Project notes</h2><h3>Next steps</h3><h4>References</h4><h5>Details</h5><h6>Footnotes</h6><p>Keep this sample readable in the dark workspace. <a href="https://example.com/guide">Read the guide.</a></p>';
    element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  for (const view of ["Code", "Preview"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    if (view === "Preview") await page.getByRole("button", { name: "Show Heading Labels", exact: true }).click();
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(scan.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }))).toEqual([]);
  }
  await page.screenshot({ path: "test-results/folio-dark-document-1440.png", fullPage: true });
  await page.getByRole("button", { name: "Custom CSS", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Custom CSS", exact: true });
  await settleDialog(dialog);
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }))).toEqual([]);
});

test("minimal image workspaces keep populated desktop/mobile layouts and keyboard controls usable", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  const fixture = await imageFixture(page);
  await navigate(page, "Image Extractor");
  const source = page.getByRole("textbox", { name: "Image source content" });
  await pasteExtractor(page, `<p><img src="${fixture.data}" alt="Été — 商品_photo 01"><img src="${fixture.data}" alt="Second view"></p><p><img src="${fixture.data}" alt="Third view"></p>`);
  const selected = page.getByRole("checkbox", { name: "Select Été — 商品_photo 01.png" });
  await expect(selected).toBeVisible();
  const dismiss = page.getByRole("button", { name: "Dismiss notification" });
  await dismiss.focus();
  await expect(dismiss).toBeFocused();
  await dismiss.press("Enter");
  await expect(dismiss).toBeHidden();
  await selected.focus();
  await selected.press("Space");
  await expect(selected).toBeChecked();
  const originalDownload = page.getByRole("button", { name: "Download original Été — 商品_photo 01.png" });
  await originalDownload.focus();
  await expect(originalDownload).toHaveCSS("opacity", "1");
  const originalEvent = page.waitForEvent("download");
  await originalDownload.press("Enter");
  const original = await originalEvent;
  expect(original.suggestedFilename()).toBe("Été — 商品_photo 01.png");
  expect(await readFile((await original.path())!)).toEqual(fixture.buffer);
  const importAction = page.getByRole("button", { name: "Import Google Docs ZIP" });
  await importAction.focus();
  await importAction.press("Enter");
  await expect(source).toBeHidden();
  await expect(page.getByLabel("Upload Google Docs zip file")).toBeVisible();
  await page.getByRole("button", { name: "Back to source" }).press("Enter");
  await expect(source.locator("img")).toHaveCount(3);
  await expect(selected).toBeChecked();

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await navigate(page, "Image Extractor");
    await expect(selected).toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(scan.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }))).toEqual([]);
    await page.screenshot({ path: `test-results/folio-extractor-populated-${width}.png`, fullPage: true });
    const help = page.getByRole("button", { name: "Image Extractor help" });
    await help.focus();
    await help.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Image Extractor", exact: true });
    await settleDialog(dialog);
    await expect(dialog).toContainText("Downloads keep the original image bytes");
    const helpScan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(helpScan.violations.map(issue => issue.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(help).toBeFocused();
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await navigate(page, "Image Resizer");
  await expect(page.getByRole("button", { name: "Toggle crop and export settings" })).toHaveAttribute("aria-expanded", "false");
  await page.getByLabel("Upload images").setInputFiles([
    { name: "Été — 商品_photo 01.PNG", mimeType: "image/png", buffer: fixture.buffer },
    { name: "Second view.png", mimeType: "image/png", buffer: fixture.buffer },
  ]);
  await expect(page.getByRole("list", { name: "Selected images" }).getByRole("listitem")).toHaveCount(2);
  const lock = page.getByRole("button", { name: "Lock aspect ratio" });
  await lock.focus();
  await lock.press("Space");
  await expect(lock).toHaveAttribute("aria-pressed", "false");
  await page.getByLabel("Width (px)", { exact: true }).fill("160");
  await page.getByLabel("Height (px)", { exact: true }).fill("160");
  await choose(page, "Output format", "WebP");
  const exportToggle = page.getByRole("button", { name: "Toggle crop and export settings" });
  await exportToggle.focus();
  await exportToggle.press("Enter");
  const crop = page.getByLabel("Horizontal crop position (50%)");
  await crop.focus();
  await crop.press("ArrowRight");
  await expect(page.getByLabel("Horizontal crop position (51%)")).toHaveValue("51");
  await page.getByLabel("Maximum file size (KB)").fill("200");
  await page.getByLabel("Maximum file size (KB)").focus();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(exportToggle).toHaveAttribute("aria-expanded", "false");
  await expect(exportToggle).toBeFocused();
  await exportToggle.press("Enter");
  await expect(page.getByLabel("Maximum file size (KB)")).toHaveValue("200");
  await expect(page.getByLabel("Horizontal crop position (51%)")).toHaveValue("51");
  await exportToggle.press("Enter");
  await page.getByRole("button", { name: "Resize images", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download ZIP (2)" })).toBeEnabled();

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await expect(page.getByAltText("Encoded result preview")).toHaveJSProperty("naturalWidth", 160);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(scan.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }))).toEqual([]);
    await page.screenshot({ path: `test-results/folio-resizer-populated-${width}.png`, fullPage: true });
    const help = page.getByRole("button", { name: "Image Resizer help" });
    await help.focus();
    await help.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Image Resizer", exact: true });
    await settleDialog(dialog);
    await expect(dialog).toContainText("20 MB each");
    const helpScan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(helpScan.violations.map(issue => issue.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(help).toBeFocused();
  }
  expect(errors).toEqual([]);
});

test("resizer dropdowns stay readable and preset editing is a separate, draft-preserving dialog", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  await navigate(page, "Image Resizer");
  const fixture = await imageFixture(page);
  await page.getByLabel("Upload images").setInputFiles({ name: "Preset check.png", mimeType: "image/png", buffer: fixture.buffer });
  await expect(page.getByRole("list", { name: "Selected images" })).toContainText("Preset check.png");
  await choose(page, "Resize for", "Popular sizes");
  const popular = page.getByRole("combobox", { name: "Popular size", exact: true });
  await expect(popular).toHaveText("Square post / product image");
  await popular.focus();
  await popular.press("Enter");
  await expect(page.getByRole("option", { name: "Square post / product image 1080 × 1080 px", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Square post / product image 1080 × 1080 px", exact: true })).toBeFocused();
  await expect(page.getByRole("listbox")).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "test-results/folio-resizer-popular-menu-1440.png" });
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Portrait social post 1080 × 1350 px", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(popular).toHaveText("Portrait social post");
  await choose(page, "Resize for", "Percentage");
  await page.getByLabel("Scale (%)").fill("75");
  await expect(page.getByRole("region", { name: "Output comparison" })).toContainText("300 × 150 px");
  await choose(page, "Resize for", "Client presets");
  const manager = page.getByRole("button", { name: "Manage client presets" });
  await manager.click();
  const dialog = page.getByRole("dialog", { name: "Client presets", exact: true });
  await settleDialog(dialog);
  expect(await dialog.evaluate(element => element.closest(".resizer-inspector"))).toBeNull();
  await page.keyboard.press("Tab");
  expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  const clientName = "Café 商品 — Winter catalogue / seasonal product images";
  const placementName = "Product listing — editorial / wide format preview";
  await dialog.getByLabel("New client name").fill(clientName);
  await page.keyboard.press("Escape");
  await expect(manager).toBeFocused();
  await manager.press("Enter");
  await expect(dialog.getByLabel("New client name")).toHaveValue(clientName);
  await dialog.getByRole("button", { name: "Add client", exact: true }).click();
  const client = dialog.locator(".resize-preset-client").filter({ hasText: clientName });
  await client.getByRole("button", { name: "Add placement", exact: true }).click();
  await dialog.getByLabel("Placement name").fill(placementName);
  await dialog.getByLabel("Width (px)", { exact: true }).fill("320");
  await dialog.getByLabel("Height (px)", { exact: true }).fill("160");
  await dialog.getByRole("button", { name: "Save placement" }).click();
  await client.getByRole("button", { name: "Add placement", exact: true }).click();
  await dialog.getByLabel("Placement name").fill("Unsaved variant");
  await dialog.getByLabel("Width (px)", { exact: true }).fill("640");
  await dialog.getByLabel("Height (px)", { exact: true }).fill("320");
  await page.keyboard.press("Escape");
  await expect(manager).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Client", exact: true })).toHaveText(clientName);
  await expect(page.getByRole("combobox", { name: "Placement", exact: true })).toHaveText(placementName);
  expect(await page.locator(".resizer-inspector form").count()).toBe(0);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    const sizeToggle = page.getByRole("button", { name: "Toggle size settings" });
    if (width === 390) await sizeToggle.click();
    expect(await page.locator(".resizer-inspector").evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.getByRole("combobox", { name: "Placement", exact: true }).click();
    const menu = page.getByRole("listbox");
    await expect(menu).toHaveCSS("opacity", "1");
    await expect(page.getByRole("option", { name: `${placementName} 320 × 160 px`, exact: true })).toBeVisible();
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(await menu.locator(".resize-select-option").evaluateAll(options =>
      options.every(option => option.scrollWidth <= option.clientWidth))).toBe(true);
    const menuScan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(menuScan.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }))).toEqual([]);
    await page.screenshot({ path: `test-results/folio-resizer-placement-menu-${width}.png` });
    await page.keyboard.press("Escape");
    await manager.click();
    await settleDialog(dialog);
    await expect(dialog.getByLabel("Placement name")).toHaveValue("Unsaved variant");
    await expect(dialog.getByLabel("Width (px)", { exact: true })).toHaveValue("640");
    const dialogBounds = (await dialog.boundingBox())!;
    expect(dialogBounds.width).toBeLessThanOrEqual(width - 24);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    const dialogScan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(dialogScan.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }))).toEqual([]);
    await page.screenshot({ path: `test-results/folio-resizer-presets-dialog-${width}.png`, fullPage: true });
    await page.keyboard.press("Escape");
    await expect(manager).toBeFocused();
  }
  await page.getByRole("button", { name: "Resize image", exact: true }).click();
  await expect(page.getByAltText("Encoded result preview")).toHaveJSProperty("naturalWidth", 320);
  await expect(page.getByAltText("Encoded result preview")).toHaveJSProperty("naturalHeight", 160);
  await page.reload();
  await page.getByRole("button", { name: "Toggle size settings" }).click();
  await expect(page.getByRole("combobox", { name: "Client", exact: true })).toHaveText(clientName);
  await expect(page.getByRole("combobox", { name: "Placement", exact: true })).toHaveText(placementName);
  await expect(page.getByRole("list", { name: "Selected images" })).toContainText("Preset check.png");
  await page.getByRole("combobox", { name: "Resize for", exact: true }).click();
  await page.keyboard.press("Alt+Shift+Digit1");
  await expect(page.getByRole("textbox", { name: "Word document content" })).toBeVisible();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await navigate(page, "Image Resizer");
  await expect(page.getByRole("combobox", { name: "Placement", exact: true })).toHaveText(placementName);
  expect(errors).toEqual([]);
});

test("unavailable browser storage warns once and still permits switching without losing the session draft", async ({ context, page }) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { get() { throw new DOMException("Blocked", "SecurityError"); } });
  });
  await page.goto("./");
  await expect(page.getByText("Progress is kept for this session only", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Word document content" }).fill("Session work.");
  await navigate(page, "Image Extractor");
  await navigate(page, "Word to HTML");
  await expect(page.getByRole("textbox", { name: "Word document content" })).toContainText("Session work.");
  await expect(page.locator(".topbar-actions, #save-status")).toHaveCount(0);
});
