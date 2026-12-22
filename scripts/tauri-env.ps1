param(
    [Parameter(Position = 0)]
    [ValidateSet("dev", "build", "check", "clean")]
    [string]$Action = "dev"
)

$env:CARGO_HOME = "D:\code\BuildTools\cargo"
$env:RUSTUP_HOME = "D:\code\BuildTools\rustup"
$env:CARGO_TARGET_DIR = "D:\code\BuildTools\target-inkisle"
$env:PATH = "D:\code\BuildTools\cargo\bin;$env:PATH"

$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

switch ($Action) {
    "dev" {
        pnpm tauri dev
    }
    "build" {
        pnpm tauri build
    }
    "check" {
        pnpm tsc --noEmit
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Set-Location -LiteralPath (Join-Path $root "src-tauri")
        cargo check
    }
    "clean" {
        if (Test-Path $env:CARGO_TARGET_DIR) {
            Remove-Item -LiteralPath $env:CARGO_TARGET_DIR -Recurse -Force
            Write-Output "Cleaned: $env:CARGO_TARGET_DIR"
        }
    }
}
