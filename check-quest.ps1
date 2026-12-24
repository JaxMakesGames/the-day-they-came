# Read-only checks. Changes nothing.
param([string]$Name = 'thedaytheycame.duckdns.org', [string]$IP = '192.168.0.161')
"--- This PC's addresses and network profile (should include $IP and say Private)"
Get-NetIPAddress -AddressFamily IPv4 | Where-Object IPAddress -notlike '127.*' | Select-Object IPAddress, InterfaceAlias
Get-NetConnectionProfile | Select-Object InterfaceAlias, NetworkCategory
"--- Name lookup: router, then Cloudflare (both should give $IP, and no IPv6 address)"
nslookup $Name
nslookup $Name 1.1.1.1
"--- Is the server listening? (run while start.py is running)"
Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort
"--- Firewall rules that BLOCK Python (should be empty)"
Get-NetFirewallRule -Direction Inbound -Action Block -Enabled True | Where-Object DisplayName -match 'python' | Select-Object DisplayName, Profile
