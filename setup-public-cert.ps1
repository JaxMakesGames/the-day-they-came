# Gets (or renews) a free, publicly trusted certificate for yourname.duckdns.org
param([Parameter(Mandatory)][string]$Name)
$ErrorActionPreference = 'Stop'
$Name = $Name -replace '\.duckdns\.org$', ''
$domain = "$Name.duckdns.org"
if (-not (Get-Module -ListAvailable Posh-ACME)) { Install-Module Posh-ACME -Scope CurrentUser }
Import-Module Posh-ACME
Set-PAServer LE_PROD
$token = Read-Host 'Paste your Duck DNS token' -AsSecureString
New-PACertificate $domain -AcceptTOS -UseSerialValidation -Plugin DuckDNS -PluginArgs @{ DuckToken = $token; DuckDomain = $Name } | Out-Null
$cert = Get-PACertificate $domain
if (-not $cert) { throw 'No certificate was issued. Read the messages above.' }
$folder = Join-Path $env:USERPROFILE '.tdtc-certs'   # outside the game folder
New-Item -ItemType Directory -Force $folder | Out-Null
Copy-Item $cert.FullChainFile (Join-Path $folder 'public.crt') -Force
Copy-Item $cert.KeyFile (Join-Path $folder 'public.key') -Force
Set-Content (Join-Path $folder 'public-name.txt') $domain
Write-Host "Done. Expires $($cert.NotAfter). Now run: py start.py 192.168.0.161"
