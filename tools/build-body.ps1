# Rebuilds data/body-m.json and data/body-f.json from tools/BodyGen.cs. Only needed when the body shape changes.
# Scale above 1 gives a coarser, faster preview.
param([double]$Scale = 1, [string]$Only = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$src = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'BodyGen.cs'), [Text.Encoding]::UTF8)
Add-Type -TypeDefinition $src -Language CSharp -ReferencedAssemblies 'System.Core', 'System'
if ($Only -ne 'f') { [BodyGen]::Run((Join-Path $root 'data\body-m.json'), $false, $Scale) }
if ($Only -ne 'm') { [BodyGen]::Run((Join-Path $root 'data\body-f.json'), $true, $Scale) }
