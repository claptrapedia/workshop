# Claptrapedia Page Capture

The workshop's Chrome extension, copied from Borderlens Page Capture 1.3.0 and rebranded. Manifest V3. It only talks to the workshop on `127.0.0.1` and `localhost`, and it only captures Borderlands Wiki and LootLemon pages.

## Install

1. Open `chrome://extensions/` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder (`src/extension` in the workshop repo, the one holding `manifest.json`).
3. Pin **Claptrapedia Page Capture** from Chrome's puzzle-piece menu.
4. Reload the workshop tab at `http://127.0.0.1:7914`.

## Use

1. In the workshop, click **Open** on a saved source. The extension opens the page in a new tab with a 30-minute capture ticket.
2. Click the pinned extension.
   - **Capture whole page** sends all loaded article text and tables straight away.
   - **Select content on page** opens a panel. Hold **Ctrl** and drag around what you want, up to 30 boxes, check the preview, then **Send to Claptrapedia**.
3. The workshop stores what you sent as that URL's capture, marked **extension**. It replaces an earlier capture of the same URL. **Back to workshop** returns to the item.

The extension sends only the selected text and HTML. No screenshots, no cookies, nothing the page has not rendered. A capture is evidence; it is never copied into a prose field.

## After an update

Open `chrome://extensions/`, click **Reload** on Claptrapedia Page Capture, then refresh the workshop tab and open the source again for a new ticket.
