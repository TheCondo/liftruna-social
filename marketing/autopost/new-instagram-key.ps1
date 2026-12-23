# Asks for a new Instagram key without showing it, then checks and saves it.
Set-Location (Join-Path $PSScriptRoot "..\..")
$key = Read-Host "Paste the new Instagram key, then press Enter (it stays hidden)" -AsSecureString
$env:NEW_IG_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($key))
node marketing/autopost/new-instagram-key.mjs
Remove-Item Env:NEW_IG_TOKEN -ErrorAction SilentlyContinue
