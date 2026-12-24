# Quest 3S with a trusted certificate (nothing to install on the headset)

## One-time setup on the PC
1. Sign in at https://www.duckdns.org and add a name, for example `mytdtcgame`.
2. In that name's "current ip" box enter `192.168.0.161` and press update ip.
3. In PowerShell, inside the game folder:

       powershell -ExecutionPolicy Bypass -File .\setup-public-cert.ps1 -Name mytdtcgame

   (The Bypass applies to this one run of this script, not to browser security.)
   Allow the Posh-ACME install if asked, then paste the token from the Duck DNS
   page. Keep the token private. The DNS check can take a few minutes.
4. `py start.py 192.168.0.161`
5. On the Quest (same Wi-Fi) open `https://mytdtcgame.duckdns.org:8000`
   There should be no warning. Press ENTER VR.

Also give the PC a fixed address in your router (DHCP reservation).
If the address changes, update it on duckdns.org and in the start.py command.

## Renewing (about every 90 days)
Run the command in step 3 again after about 60 days, then restart start.py.

## If the name does not load
start.py warns if the name does not give your PC's address. Some routers block
this ("DNS rebinding protection"). You can allow duckdns.org in the router, or:

## Fallback: GitHub Pages (game files become public)
1. Run start.py once so `vendor/three.module.js` exists.
2. On github.com create a public repository.
3. Use "uploading an existing file" and drag in `index.html`, `css`, `js` and
   `vendor`. Upload nothing else, and never any .key file.
4. Settings > Pages > Deploy from a branch > main > / (root) > Save.
5. Open the https://YOURNAME.github.io/REPOSITORY/ address on the Quest.
The PC can then be off. Upload again after changing the game.
