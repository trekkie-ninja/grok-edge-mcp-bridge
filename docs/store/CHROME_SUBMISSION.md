# Chrome Web Store submission

The same extension package can be submitted to the Chrome Web Store if Max decides to publish there. Edge remains the primary browser.

1. Use a Chrome Web Store developer account.
2. Upload the same store zip produced by `yarn build`.
3. Use the listing text, permission justifications, and data-usage disclosure in this folder.
4. Upload a 1280x800 screenshot, a 440x280 small promo tile, and a 1400x560 marquee from `docs/store/assets/`.
5. Set the privacy policy URL to the published `privacy.html` page.
6. After Google assigns the extension ID, put it in `product.json` and `CHROME_WEB_STORE_EXTENSION_ID`, rebuild, and re-run the bridge installer.
7. Re-run the bridge installer after adding the Chrome ID. The installer registers the native messaging host for both Edge and Chrome.
