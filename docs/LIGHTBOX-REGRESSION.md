# Native image lightbox regression

Skin's unconditional max-width/max-height overrode the native zoomed class; the dialog also used full viewport width inside the legacy rail-constrained overlay. Keep the cap only in the initial state, constrain the dialog to the overlay, and call the existing native close control on soft navigation. No new lightbox or gesture handling.

Browser validation uses the actual public site image_lightbox JS/CSS modules, supplied as local paths (not redistributed in this repo), plus synthetic images and the built Extra package. Capture the modules between explicit public asset comment boundaries. Set LIGHTBOX_NATIVE_JS and LIGHTBOX_NATIVE_CSS and run node scripts/lightbox-browser-smoke.mjs. The smoke intercepts all network requests and checks both skin modes on desktop and touch, actual image dimensions and pan, zoom-out, double-click, reset, navigation, close/reopen, scroll-lock restoration and route change.

Observed public asset captures: plugins.js SHA256 06ca73b2e842907370b90b787a768fad9d3cce341f9da032d92733c497551753; plugins.css SHA256 677a12f2fa1077028f7ef93d60edb584629323848c90fff3b64186603a6483ca. Both from https://linux.sb/app/assets/; exact module boundaries image_lightbox and invite_center.

## Compact inline previews (2.4.24)
Default-enabled skin setting compactPostImages limits only site-marked published content images to min(100%,540px) width and min(340px,55vh) height, retaining intrinsic/author dimensions and object-fit contain. Site-native stickers/blur, avatars, emoji, badges, code and editor images are excluded; the lightbox is outside this selector and uses original media. No new watcher or request. Turn off the setting to restore native dimensions. Run scripts/post-image-preview-browser-smoke.mjs with the same native asset inputs to verify real visual size, ratios, dynamic replies, exclusions, zoom and settings toggle in both skins at desktop and narrow touch widths.
