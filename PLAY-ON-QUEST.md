# Play on Quest 3S (no PC server, router changes, DuckDNS or cable)

## Publish (on the PC)
1. In this folder run:  `py make_web.py`
2. Sign in at https://github.com (free account), choose New repository,
   name it `the-day-they-came`, choose Public, and create it.
3. Click "uploading an existing file". Open the `web-upload` folder, select
   EVERYTHING INSIDE it, drag it onto the page, then Commit changes.
   The list must show paths such as `js/main.js` and `vendor/three.module.js`.
4. Settings > Pages > Source: Deploy from a branch > Branch: main, / (root) > Save.
5. Wait a few minutes until the Pages screen shows your address:
   https://YOURNAME.github.io/the-day-they-came/

## Test
1. Open the address on the PC. The menu should appear and say version 13.
2. Open the same address in the Quest Browser, then press ENTER VR.
3. Check arms, movement, shop and bots. Bookmark the page.
4. Offline: after one full load, turn off Quest Wi-Fi and reload.

## Updating later
Run `py make_web.py` again and upload the contents of `web-upload` again.

Your game's code is publicly visible. Never upload .key files.
