# Connecting the Quest 3S (v12)

## Launch
    py start.py 192.168.0.161
Check that it shows your .duckdns.org name, a recognised issuer such as
Let's Encrypt, and "Self-test: passed". On the Quest open exactly
    https://thedaytheycame.duckdns.org:8000
Not the IP address: the certificate is only for the name.

## Watch the PowerShell window while the Quest loads
| It shows | Meaning |
|---|---|
| Secure connection from 192.168.0.223 and no refusal | Network and certificate reached the Quest |
| 192.168.0.223 did not accept the secure connection | Network works, the Quest rejected the certificate or the address typed |
| Nothing from .223 | It never arrived: name lookup, Wi-Fi or firewall |

## "This site can't be reached / check for typos"
This usually means the name did not resolve. Run:
    powershell -ExecutionPolicy Bypass -File .\check-quest.ps1
If only the 1.1.1.1 lookup gives 192.168.0.161, your router is blocking it.
On the Quest, edit the Wi-Fi network's advanced settings: IP settings Static,
IP 192.168.0.223, gateway = the "Default Gateway" shown by ipconfig on the PC,
prefix 24, DNS 1 = 1.1.1.1.

## Firewall (only if nothing arrives from .223)
In PowerShell opened as Administrator:
    New-NetFirewallRule -DisplayName "TDTC 8000" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Private -RemoteAddress LocalSubnet
A Block rule for Python (shown by check-quest.ps1) overrides this; disable it in
Windows Defender Firewall. The network profile must be Private. Also check the
router is not isolating wireless devices (guest network / AP isolation).
